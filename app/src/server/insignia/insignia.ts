// La insignia de quien entró a un evento: darla, llevarla a una billetera y contarla en su página. El servidor paga la transacción y
// guarda cuál es la de cada credencial, y no decide nada: si la puerta no dejó entrar a esa cuenta, el contrato dice que no.
//
// Se da cuando la persona abre su credencial encendida, y no en la puerta: así la fila no espera a la red por esto.
import { StrKey } from "@stellar/stellar-sdk";
import { badgePath, type BadgeAnswer, type BadgeView } from "../../lib/insignia.ts";
import { DevAccountProvider, SignsOnDevice, getAccountProvider } from "../accounts.ts";
import { serialized } from "../compartido.ts";
import { baseUrl } from "../env.ts";
import { arrivalOf, type Arrival } from "../evento/llegada.ts";
import { isListOnly } from "../evento/por-lista.ts";
import { isSolanaAddress } from "../solana/index.ts";
import { explorerUrl, reportNetwork } from "../explorador.ts";
import { getRepo, type EventRecord, type PassView } from "../repo.ts";
import { isPermanentContractError, type AuthSigner } from "../stellar.ts";
import { BADGE_WASM, badgeChain, badgeErrorOf, type BadgeOnChain } from "./contrato.ts";
import { badgesReady, collectionAt, findBadge, findCollection, saveBadge, saveCollection, saveWallet, type BadgeCollection, type SavedBadge } from "./tabla.ts";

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

async function shown(view: PassView, { contract, number, txHash, wallet }: SavedBadge): Promise<BadgeView> {
  const network = reportNetwork();
  return {
    contract,
    number,
    path: badgePath(contract, number),
    checkUrl: txHash ? explorerUrl(network, "tx", txHash) : explorerUrl(network, "contract", contract),
    wallet,
    canMove: wallet === null && (await signerFor(view)) !== null,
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
  return { passId, contract, number: chainNumber, txHash: null, wallet: given.owner === account ? null : given.owner };
}

export type GiveResult = BadgeAnswer | { state: "off" | "outside" };

/**
 * La insignia de esta credencial. Si no la tiene, se la pide a la red. Repetirlo no da otra.
 * - off: acá no hay insignias, o las de ese contrato son de otro evento.
 * - outside: la puerta no la leyó.
 */
export async function giveBadge(view: PassView): Promise<GiveResult> {
  if (isSolanaAddress(view.contractId) || !(await badgesReady())) return { state: "off" };
  const saved = await findBadge(view.pass.id);
  if (saved) return { state: "ready", badge: await shown(view, saved), isNew: false };
  const { contractId } = view;
  const { account } = view.pass;
  if (!contractId || !account) return { state: "off" };
  if (!(await hasEntered(view))) return { state: "outside" };

  const known = await findCollection(contractId, BADGE_WASM);
  // Crear el contrato del evento se paga una vez: antes, que la red ya tenga anotada esta entrada
  if (!known && !(await badgeChain().entered(contractId, account))) return { state: "waiting" };
  const { contract, eventId } = known ?? (await ensureCollection(view.event.id, contractId));
  if (eventId !== view.event.id) return { state: "off" };
  return serialized(`badge:${view.pass.id}`, async () => {
    let badge = await findBadge(view.pass.id);
    const isNew = badge === null;
    if (!badge) {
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
    }
    return { state: "ready", badge: await shown(view, badge), isNew };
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
  if (isSolanaAddress(view.contractId) || !(await badgesReady())) return { ok: false, error: "none" };
  return serialized(`badge:${view.pass.id}`, async () => {
    const saved = await findBadge(view.pass.id);
    if (!saved) return { ok: false, error: "none" };
    if (saved.wallet) return { ok: false, error: "moved" };
    const signer = await signerFor(view);
    if (!signer) return { ok: false, error: "yours" };
    let owner = wallet;
    let txHash: string | null = null;
    try {
      txHash = (await badgeChain().transfer(saved.contract, signer, wallet, saved.number)).hash;
    } catch (error) {
      const reason = badgeErrorOf(error);
      if (reason !== "NotYours" && reason !== "AlreadyMoved") throw error;
      // Una vez anterior entró y se cortó antes de guardarla: la red sabe a dónde fue. Un nodo atrasado todavía la ve en su lugar
      const now = (await badgeChain().badge(saved.contract, saved.number))?.owner;
      if (!now || now === view.pass.account) throw error;
      owner = now;
    }
    await saveWallet(view.pass.id, owner, txHash);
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
  if (!given?.owner || !event) return null;
  const isPrivate = isListOnly(event);
  const pass = isPrivate ? null : await repo.findPassByAccount(event.id, given.attendee);
  return {
    contract,
    number,
    event: isPrivate ? null : event,
    arrival: pass && arrivalOf(await repo.listPasses(event.id), pass.id),
    givenAt: given.givenAt,
    isInWallet: given.owner !== given.attendee,
    checkUrl: explorerUrl(reportNetwork(), "contract", contract),
  };
}
