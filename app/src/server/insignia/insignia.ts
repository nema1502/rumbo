// La insignia de quien entró a un evento: darla, llevarla a una billetera y contarla en su página. El servidor paga la transacción y
// guarda cuál es la de cada credencial, y no decide nada: si la puerta no dejó entrar a esa cuenta, el contrato dice que no.
//
// Se da cuando la persona abre su credencial encendida, y no en la puerta: así la fila no espera a la red por esto.
import { StrKey } from "@stellar/stellar-sdk";
import { badgePath, type BadgeAnswer, type BadgeView } from "../../lib/insignia.ts";
import { DevAccountProvider, SignsOnDevice, getAccountProvider } from "../accounts.ts";
import { serialized } from "../compartido.ts";
import { baseUrl } from "../env.ts";
import { isAccessKeyShaped } from "../evento/acceso.ts";
import { arrivalOf, type Arrival } from "../evento/llegada.ts";
import { isListOnly } from "../evento/por-lista.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { getRepo, type EventRecord, type PassView } from "../repo.ts";
import { isPermanentContractError, type AuthSigner } from "../stellar.ts";
import { isSampleScreen } from "../vivo/acceso.ts";
import { BADGE_WASM, badgeChain, badgeErrorOf, type BadgeOnChain } from "./contrato.ts";
import { badgesReady, badgeRecord, beginBurn, burnAccess, cancelPendingBurn, collectionAt, findCollection, saveBadge, saveBurn, saveCollection, saveWallet, wasBurned, type BadgeCollection, type SavedBadge } from "./tabla.ts";

/** Lo que entra en el nombre de una colección: queda en la red y se paga por letra. */
const MAX_NAME = 80;
/** El nombre de la colección de un evento del que no se dice nada en público. */
const UNNAMED = "Rumbo";

/** La puerta la leyó, según la base. Una lectura que la red rechazó para siempre no es una entrada. */
const hasEntered = async ({ pass }: PassView): Promise<boolean> =>
  pass.status === "checked_in" || (await getRepo().listCheckInsForPass(pass.id)).some(({ error }) => !isPermanentContractError(error));

/** El contrato de las insignias de un evento. Lo crea la primera vez que hace falta. */
export async function ensureCollection(eventId: string, pass: string): Promise<BadgeCollection> {
  const known = await findCollection(pass, BADGE_WASM);
  if (known) return known;
  return serialized(`badge-contract:${pass}`, async () => {
    const found = await findCollection(pass, BADGE_WASM);
    if (found) return found;
    // El nombre queda en la red para siempre: se lee ahora, y no antes de esperar el turno, por si recién lo hicieron privado
    const event = await getRepo().getEventById(eventId);
    const name = !event || isListOnly(event) ? UNNAMED : [...event.name].slice(0, MAX_NAME).join("");
    const contract = await badgeChain().deploy({ pass, name, base: `${baseUrl()}/api/insignia/` });
    const collection = { contract, eventId, pass };
    await saveCollection(collection, BADGE_WASM);
    return (await findCollection(pass, BADGE_WASM)) ?? collection;
  });
}

/** Quien firma por la cuenta que entró, o null si la llave la tiene la persona y no este servidor. */
async function signerFor({ person, pass }: PassView): Promise<AuthSigner | null> {
  const repo = getRepo();
  const link = await repo.getWalletLink(person.id);
  if (link?.publicKey === pass.account) return null;
  // Quien ligó su cuenta después de esta inscripción conserva acá la de prueba, y la llave de esa la guarda el servidor
  const accounts = link ? new DevAccountProvider(repo) : getAccountProvider(repo);
  if (!(await accounts.getForPerson(person.id))) return null;
  try {
    const signer = await accounts.authSigner(person.id);
    return signer.address === pass.account ? signer : null;
  } catch (error) {
    if (error instanceof SignsOnDevice) return null;
    throw error;
  }
}

// En SQLite serialized no toma un turno: en el mismo proceso también van de a una.
const turns = new Map<string, Promise<void>>();
async function badgeTurn<T>(passId: string, work: () => Promise<T>): Promise<T> {
  const previous = turns.get(passId) ?? Promise.resolve();
  const result = previous.then(() => serialized(`badge:${passId}`, work));
  const turn = result.then(() => {}, () => {});
  turns.set(passId, turn);
  try {
    return await result;
  } finally {
    if (turns.get(passId) === turn) turns.delete(passId);
  }
}

async function shown(view: PassView, { contract, number, txHash, wallet, burnState }: SavedBadge): Promise<BadgeView> {
  const network = reportNetwork();
  const canMove = wallet === null && (await signerFor(view)) !== null;
  return {
    contract,
    number,
    path: badgePath(contract, number),
    checkUrl: txHash ? explorerUrl(network, "tx", txHash) : explorerUrl(network, "contract", contract),
    wallet,
    canMove,
    canBurn: canMove && burnState !== undefined && number === view.pass.chainNumber,
  };
}

/**
 * La red ya la dio, y acá no figura: la pidió otra persona, o se cortó antes de guardarla. El número es el de la credencial. Null si esa
 * no es la de esta cuenta, que con los contratos de acá no pasa.
 */
async function alreadyGiven(view: PassView, contract: string): Promise<SavedBadge | null> {
  const { id: passId, account, chainNumber } = view.pass;
  const given = chainNumber === null ? null : await badgeChain().badge(contract, chainNumber);
  if (chainNumber === null || !given || given.attendee !== account) return null;
  return { passId, contract, number: chainNumber, txHash: null, wallet: given.owner === account ? null : given.owner, burnState: given.owner === null ? "burned" : null };
}

export type GiveResult = BadgeAnswer | { state: "off" | "outside" };

/**
 * La insignia de esta credencial. Si no la tiene, se la pide a la red. Repetirlo no da otra.
 * - off: acá no hay insignias, o las de ese contrato son de otro evento.
 * - outside: la puerta no la leyó.
 */
export async function giveBadge(view: PassView): Promise<GiveResult> {
  if (!(await badgesReady())) return { state: "off" };
  const saved = await badgeRecord(view.pass.id);
  if (saved && saved.burnState !== "pending") {
    if (saved.burnState === "burned") return { state: "off" };
    return { state: "ready", badge: await shown(view, saved), isNew: false };
  }
  // Mientras esperamos el turno, otra instancia puede haberla emitido o terminado de borrar.
  return badgeTurn<GiveResult>(view.pass.id, async () => {
    let badge = await badgeRecord(view.pass.id);
    const isNew = badge === null;
    if (!badge) {
      const { contractId } = view;
      const { account } = view.pass;
      if (!contractId || !account) return { state: "off" };
      if (!(await hasEntered(view))) return { state: "outside" };

      const known = await findCollection(contractId, BADGE_WASM);
      // Crear el contrato del evento se paga una vez: antes, que la red ya tenga anotada esta entrada
      if (!known && !(await badgeChain().entered(contractId, account))) return { state: "waiting" };
      const { contract, eventId } = known ?? (await ensureCollection(view.event.id, contractId));
      if (eventId !== view.event.id) return { state: "off" };
      try {
        const { number, hash } = await badgeChain().claim(contract, account);
        badge = { passId: view.pass.id, contract, number, txHash: hash, wallet: null };
      } catch (error) {
        const reason = badgeErrorOf(error);
        // La puerta la leyó y la red todavía no se enteró: son unos segundos
        if (reason === "NotCheckedIn") return { state: "waiting" };
        badge = reason === "AlreadyGiven" ? await alreadyGiven(view, contract) : null;
        if (!badge) throw error;
      }
      await saveBadge(badge);
      if (badge.burnState === "burned") return { state: "off" };
      badge = await badgeRecord(view.pass.id);
    }
    if (!badge || await deleted(view, badge)) return { state: "off" };
    return { state: "ready", badge: await shown(view, badge), isNew };
  });
}

/** NoBadge también significa que ese número nunca se dio. Solo una insignia de esa persona sin dueña confirma el borrado. */
async function currentOwner(view: PassView, badge: SavedBadge): Promise<string | null> {
  const given = await badgeChain().badge(badge.contract, badge.number);
  if (!given || given.attendee !== view.pass.account || (!given.owner && given.owner !== null)) throw new Error("No se pudo comprobar la insignia");
  if (given.owner === null && badge.burnState !== undefined) await saveBurn(badge);
  return given.owner;
}

async function deleted(view: PassView, badge: SavedBadge): Promise<boolean> {
  return badge.burnState === "burned" || (badge.burnState === "pending" && !badge.wallet && (await currentOwner(view, badge)) === null);
}

type BurnResult = "burned" | "none" | "moved" | "yours" | "revoked";

class BurnDenied extends Error {
  readonly reason: "none" | "revoked" | "yours";

  constructor(reason: BurnDenied["reason"]) {
    super(reason);
    this.reason = reason;
  }
}

/** Solo la de esa credencial, mientras siga en la cuenta cuya llave guarda este servidor. */
export async function burnBadge(view: PassView, key: unknown): Promise<BurnResult> {
  if (!isAccessKeyShaped(key) || !(await badgesReady())) return "none";
  return badgeTurn<BurnResult>(view.pass.id, async () => {
    const saved = await badgeRecord(view.pass.id);
    if (!saved || saved.burnState === undefined || saved.number !== view.pass.chainNumber) return "none";
    const collection = await collectionAt(saved.contract);
    if (!collection || collection.pass !== view.contractId || collection.eventId !== view.event.id) return "none";
    if (saved.burnState === "burned") return "burned";
    if (saved.wallet) return "moved";
    const signer = await signerFor(view);
    if (!signer) return "yours";
    const owner = await currentOwner(view, saved);
    if (owner === null) return "burned";
    if (owner !== signer.address) {
      await saveWallet(saved, owner, null);
      return "moved";
    }
    // Tanto la lectura de la dueña como la preparación de la transacción pueden tardar.
    const checkAccess = async () => {
      const current = await signerFor(view);
      // Obtener la llave también espera a la base: la foto conjunta del acceso y la custodia va al final.
      const denied = await burnAccess(saved, collection, view.person.id, signer.address, key);
      if (denied) throw new BurnDenied(denied);
      if (!current) throw new BurnDenied("yours");
      return current;
    };
    let created = false;
    // Cada intento confirmado sin efecto libera solo su marca antes de volver
    // a simular. No se llama ante un corte con resultado incierto.
    const cancelAttempt = async () => {
      if (created) await cancelPendingBurn(saved);
      created = false;
    };
    try {
      await checkAccess();
      // La espera del canal y cada simulación (incluido un reintento) ocurren antes de pedir la firma.
      const guarded: AuthSigner = {
        address: signer.address,
        async signAuthEntry(entry, validUntilLedger) {
          const current = await checkAccess();
          return current.signAuthEntry(entry, validUntilLedger);
        },
      };
      await badgeChain().burn(saved.contract, guarded, saved.number, async () => {
        await checkAccess();
        created = await beginBurn(saved);
        // La baja o el cambio de cuenta pueden llegar mientras la base guarda el pendiente.
        // Este control debe ser lo último antes de enviar.
        try {
          await checkAccess();
        } catch (error) {
          await cancelAttempt();
          throw error;
        }
      }, cancelAttempt);
    } catch (error) {
      if (error instanceof BurnDenied) return error.reason;
      const now = await currentOwner(view, saved);
      if (now === null) return "burned";
      if (now === signer.address) throw error;
      await saveWallet(saved, now, null);
      return "moved";
    }
    await saveBurn(saved);
    return "burned";
  });
}

/** Una cuenta de Stellar, o el contrato de una billetera con passkey. */
export const isWallet = (value: unknown): value is string => typeof value === "string" && (StrKey.isValidEd25519PublicKey(value) || StrKey.isValidContract(value));

/**
 * - none: todavía no tiene insignia.
 * - moved: ya se la llevó, y es una sola vez.
 * - yours: la llave de esa cuenta la tiene la persona: ya está en su billetera.
 * - wallet: esa no es una billetera, o es la misma cuenta.
 */
export type MoveResult = { ok: true; badge: BadgeView } | { ok: false; error: "none" | "moved" | "yours" | "wallet" };

/** Se la lleva a su billetera. Es una sola vez, y lo cuida el contrato. */
export async function moveBadge(view: PassView, wallet: unknown): Promise<MoveResult> {
  if (!isWallet(wallet) || wallet === view.pass.account) return { ok: false, error: "wallet" };
  if (!(await badgesReady())) return { ok: false, error: "none" };
  return badgeTurn<MoveResult>(view.pass.id, async () => {
    const saved = await badgeRecord(view.pass.id);
    if (!saved || await deleted(view, saved)) return { ok: false, error: "none" };
    if (saved.wallet) return { ok: false, error: "moved" };
    const signer = await signerFor(view);
    if (!signer) return { ok: false, error: "yours" };
    let owner = wallet;
    let txHash: string | null = null;
    try {
      txHash = (await badgeChain().transfer(saved.contract, signer, wallet, saved.number)).hash;
    } catch (error) {
      const reason = badgeErrorOf(error);
      if (reason !== "NotYours" && reason !== "AlreadyMoved" && reason !== "NoBadge") throw error;
      // Una vez anterior entró y se cortó antes de guardarla: la red sabe a dónde fue. Un nodo atrasado todavía la ve en su lugar
      const now = await currentOwner(view, saved);
      if (now === null) return { ok: false, error: "none" };
      if (now === view.pass.account) throw error;
      owner = now;
    }
    await saveWallet(saved, owner, txHash);
    if (owner !== wallet) return { ok: false, error: "moved" };
    return { ok: true, badge: await shown(view, { ...saved, wallet: owner }) };
  });
}

/** Lo que cuenta la página de una insignia. Ningún nombre: quién es lo sabe solo quien la muestra. */
export interface PublicBadge {
  contract: string;
  number: number;
  /** Null si es de un evento del que no se dice nada en público. */
  event: EventRecord | null;
  /** A qué hora la leyó la puerta y en qué lugar entró. Null si esa credencial ya no está, o si del evento no se dice nada. */
  arrival: Arrival | null;
  /** Cuándo se dio, en ISO, según la red. */
  givenAt: string;
  /** Si es de un evento de muestra, donde la puerta la abre cualquiera: ahí la insignia no dice que alguien haya ido a ningún lado. */
  isSample: boolean;
  /** Si está en la billetera de la persona, y no en la cuenta con la que entró. */
  isInWallet: boolean;
  /** El contrato en el explorador, donde se comprueba. */
  checkUrl: string;
}

const NUMBER_RE = /^[1-9]\d{0,9}$/;
const UINT32_MAX = 4_294_967_295;

/**
 * La insignia de una dirección, preguntándole a la red. Null si no existe, si la borró su dueña o si ese contrato no lo creó este servidor:
 * con el mismo código cualquiera puede publicar otro que diga lo que quiera. Lanza si la red no contesta.
 */
export async function publicBadge(contract: string, idText: string): Promise<PublicBadge | null> {
  const number = NUMBER_RE.test(idText) ? Number(idText) : 0;
  if (number === 0 || number > UINT32_MAX || !StrKey.isValidContract(contract) || !(await badgesReady())) return null;
  const collection = await collectionAt(contract);
  if (!collection) return null;
  const repo = getRepo();
  const [given, event]: [BadgeOnChain | null, EventRecord | null] = await Promise.all([badgeChain().badge(contract, number), repo.getEventById(collection.eventId)]);
  if (!given?.owner || !event || await wasBurned(contract, number)) return null;
  const isPrivate = isListOnly(event);
  const [pass, isSample] = await Promise.all([isPrivate ? null : repo.findPassByAccount(event.id, given.attendee), isSampleScreen(event.id)]);
  return {
    contract,
    number,
    event: isPrivate ? null : event,
    arrival: pass && arrivalOf(await repo.listPasses(event.id), pass.id),
    givenAt: given.givenAt,
    isSample,
    isInWallet: given.owner !== given.attendee,
    checkUrl: explorerUrl(reportNetwork(), "contract", contract),
  };
}
