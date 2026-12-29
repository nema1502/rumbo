// In English: sign-up, from a name and an email to a pass. It finds or creates the person, gets their account, and calls
// register or buy.
//
// La inscripción: de un nombre y un correo a un pase con su credencial. Lo usan la página del evento
// (la acción del formulario) y la API. Crea o busca a la persona, le pide su cuenta al AccountProvider,
// llama a register (gratis) o a buy (paga: la plata sale de la cuenta de la persona y el servidor paga la
// comisión de red), guarda el pase, le da los beneficios de su entrada, crea la clave de acceso y manda el
// correo con el enlace personal. Nombres y correos quedan en la base; a la cadena va solo la cuenta.
//
// Con la cuenta propia (Pollar), la persona trae la prueba de que su cuenta es suya (SEP-53) y la inscripción va
// en dos pasos, porque el servidor no tiene su llave: registerForEvent liga la cuenta, la deja lista en la red
// (que exista y, para la entrada paga, que acepte el USDC de prueba y tenga saldo), simula register o buy y
// devuelve la autorización sin firmar; el navegador la firma con Pollar y completeRegistration la manda, con la
// comisión pagada por el servidor. El final (el pase activo, los beneficios, la clave y el correo) es el mismo.
//
// De quién es una credencial. El correo del formulario lo escribe cualquiera, así que solo no alcanza para nada que ya
// sea de alguien. Dos cosas prueban que una credencial es de quien la pide: que Pollar confirme el correo de su cuenta
// (pollar-persona.ts), o que la credencial esté a nombre de la cuenta con la que firmó. Con una de las dos se le
// muestra su enlace; sin ninguna se le dice que ya existe, y nada más. Y una credencial que reservó una importación
// (una oradora, el jurado) la activa solo quien tiene ese correo confirmado. Con Pollar prendido, además, no se inscribe
// a una cuenta que Pollar no conoce (una llave armada afuera firma igual de bien y pondría el correo de cualquiera), y
// sin el correo confirmado no se muestra el nombre que Rumbo ya tenía guardado para ese correo.
// Lo que queda: si alguien saca primero una credencial con un correo ajeno sin confirmarlo (con RUMBO_GUEST_SIGNUP=1),
// cuando llega la dueña las dos tienen la misma. El README lo dice, y por eso esa variable viene apagada.
import type { Lang } from "../../i18n/types.ts";
import { isEmailShaped } from "../../lib/correo.ts";
import { isPublicKind } from "../../lib/credential-kinds.ts";
import { getAccountProvider, guestSignupEnabled, pollarEnabled } from "../accounts.ts";
import { AUTH_REQUEST_TTL_MS, checkSignedAuthEntry, newOpaqueId, verifyWalletProof, type WalletProof } from "../cuenta-propia.ts";
import { baseUrl } from "../env.ts";
import { linkResendAttempts, registrationAttempts } from "../limites.ts";
import { describeForLog } from "../log.ts";
import { sendGuarded } from "../mailer.ts";
import { pollarPerson } from "../pollar-persona.ts";
import { emailKey, getRepo, normalizeEmail, type EventRecord, type Pass, type Person, type Repo, type TicketType } from "../repo.ts";
import { ensureTicketTypeContract } from "../kit/publicar.ts";
import { NETWORK_PASSPHRASE, UsdcUnavailable, chargesOtherAsset, getTestAsset, isContractError, prepareChannels, rumboPass, walletChain, type SubmitHooks } from "../stellar.ts";
import { solanaEnabled } from "../solana/index.ts";
import { getOrCreateAccessKey } from "./acceso.ts";
import { EventFull, IssueChanged, findStartedPass, issuePass, noSeatsLeft } from "./emitir.ts";
import { buildPassEmail } from "./correo.ts";
import { listOnlyEventAt } from "./por-lista.ts";
import { checkTurnstile, type TurnstileFailure } from "../turnstile.ts";

export interface RegistrationFields {
  name: string;
  email: string;
}

export type FieldError = "obligatorio" | "corto" | "largo" | "invalido";
export interface FieldErrors {
  name?: FieldError;
  email?: FieldError;
}

export const NAME_MAX = 80;

export function validateFields(fields: RegistrationFields): FieldErrors {
  const errors: FieldErrors = {};
  const name = fields.name.trim();
  const email = fields.email.trim();
  if (!name) errors.name = "obligatorio";
  else if (name.length < 2) errors.name = "corto";
  else if (name.length > NAME_MAX) errors.name = "largo";
  if (!email) errors.email = "obligatorio";
  else if (!isEmailShaped(email)) errors.email = "invalido";
  return errors;
}

export function hasErrors(errors: FieldErrors): boolean {
  return errors.name !== undefined || errors.email !== undefined;
}

export interface RegistrationInput extends RegistrationFields {
  slug: string;
  ticketTypeId: string;
  lang: Lang;
  /** De dónde se pidió (http://localhost:3000): en desarrollo el enlace del correo sale de ahí. */
  origin?: string | null;
  /** Quién pide, para el freno de pedidos (clientKey de limites.ts, con la IP que pone la plataforma). */
  clientKey?: string | null;
  /** La casilla opcional: acepta que la comunidad que organiza le escriba. Sin marcar, no. */
  contactConsent?: boolean;
  /** Una restricción de dieta (vegetariana, alergias), opcional: se la muestra el escáner al servir la comida. */
  diet?: string | null;
  /** La prueba de que la cuenta propia (Pollar) es de quien se inscribe. Con ella, la inscripción va en dos pasos. */
  wallet?: WalletProof | null;
  /**
   * La persona se inscribe sola (el formulario, la API). Con Pollar prendido tiene que traer su cuenta propia, salvo
   * para la entrada gratis con RUMBO_GUEST_SIGNUP=1.
   * Quien inscribe a otras (un equipo) no: esas personas siguen con la cuenta de prueba.
   */
  selfService?: boolean;
}

export const DIET_MAX = 120;

/** La dieta como se guarda: sin espacios de más y no más larga que el tope. Vacía es null. */
export function cleanDiet(raw: string | null | undefined): string | null {
  const clean = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, DIET_MAX).trim();
  return clean || null;
}

export type FailureReason =
  | "sold_out"
  | "not_paid"
  /** No se consiguió el USDC de prueba para pagar la entrada: nadie lo vende, el precio está fuera de lugar o la red no contesta. */
  | "no_usdc"
  /** El contrato de la entrada cobra con otro USDC que el de este Rumbo (el evento se publicó antes de cambiarlo). */
  | "other_asset"
  | "network"
  | "misconfigured"
  | "too_many"
  /** Con Pollar prendido, quien se inscribe sola entra con su cuenta; o la persona ya tiene la suya y se inscribe ella. */
  | "wallet_required"
  /** La prueba de la cuenta no vale: el desafío venció, ya se usó o es de otra cuenta, o la firma no es de esa cuenta. */
  | "wallet_invalid"
  /** Esa cuenta ya está ligada a otra persona (otro correo). */
  | "wallet_taken"
  /** Ese correo ya está ligado a otra cuenta. */
  | "wallet_mismatch"
  /** Ese correo ya es de alguien en Rumbo, con otro nombre, y quien pide no lo confirmó. */
  | "email_unconfirmed"
  /** La autorización firmada no es la que se dio a firmar, o la firma no vale. */
  | "signature_invalid"
  /** El pedido de firma venció o ya se usó: hay que empezar de nuevo. */
  | "signature_expired"
  /** La credencial que ya le reservó una importación es de una entrada paga, y eligió la gratis: tiene que elegir la suya. */
  | "ticket_mismatch"
  | TurnstileFailure
  /** El evento entra solo por lista (por-lista.ts): la inscripción la lleva quien organiza y acá nadie se inscribe por su cuenta. */
  | "list_only";

/** Lo que el navegador tiene que firmar con la cuenta propia (client.signAuthEntry), y con qué id devolverlo. */
export interface SignatureRequest {
  requestId: string;
  /** La autorización sin firmar, en XDR base64. */
  authEntry: string;
  validUntilLedger: number;
  fn: "register" | "buy";
}

export type RegistrationResult =
  | {
      kind: "created";
      pass: Pass;
      person: Person;
      event: EventRecord;
      ticketType: TicketType;
      accessKey: string;
      url: string;
      paid: boolean;
      txHash: string | null;
      chainNumber: number | null;
    }
  /**
   * Ya había una credencial. `owner` dice si quien pide probó que es suya; con eso, y si no se la dio de baja, viene
   * `accessKey` para mostrársela. Sin eso no se le da nada: pudo escribir el correo de otra persona.
   */
  | { kind: "existing"; pass: Pass; person: Person; event: EventRecord; ticketType: TicketType; owner: boolean; accessKey: string | null }
  /** Falta que la persona firme en su dispositivo: el navegador firma `request` y llama a completeRegistration. */
  | { kind: "needs_signature"; pass: Pass; person: Person; event: EventRecord; ticketType: TicketType; request: SignatureRequest }
  /** La entrada paga necesita que la cuenta acepte el USDC de prueba: el navegador lo pide (setTrustline) y vuelve a empezar. */
  | { kind: "needs_trustline"; pass: Pass; asset: { code: string; issuer: string } }
  | { kind: "failed"; reason: FailureReason; detail: string };

/** Sin cuenta propia (la puerta, un equipo): la inscripción sale, ya estaba o no salió, nunca espera una firma. */
export type DirectRegistrationResult = Extract<RegistrationResult, { kind: "created" | "existing" | "failed" }>;

/** El evento o la entrada no existen (o la entrada es de otro evento). */
export class RegistrationNotFound extends Error {
  readonly what: "event" | "ticket";
  constructor(what: "event" | "ticket") {
    super(what === "event" ? "No existe ese evento" : "No existe esa entrada");
    this.name = "RegistrationNotFound";
    this.what = what;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const failed = (reason: FailureReason, detail: string): Extract<RegistrationResult, { kind: "failed" }> => ({ kind: "failed", reason, detail });

function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);
}

/**
 * El enlace personal. Con la app en producción manda NEXT_PUBLIC_BASE_URL; en desarrollo, el puerto desde
 * el que se pidió, para que el correo abra en el mismo servidor.
 */
export function passUrl(passId: string, accessKey: string, lang: Lang, origin?: string | null): string {
  const base = origin && isLocalOrigin(origin) ? origin : baseUrl();
  return `${base.replace(/\/+$/, "")}/p/${passId}?k=${encodeURIComponent(accessKey)}&lang=${lang}`;
}

async function findOrCreatePass(repo: Repo, event: EventRecord, person: Person, ticketType: TicketType): Promise<Pass> {
  const found = await repo.findPass(event.id, person.id);
  if (found) return found;
  try {
    return await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticketType.id, status: "pending" });
  } catch (error) {
    // Dos pedidos a la vez con el mismo correo: el segundo toma el pase que creó el primero.
    const again = await repo.findPass(event.id, person.id);
    if (again) return again;
    throw error;
  }
}

async function sendPassEmail(args: { event: EventRecord; person: Person; pass: Pass; ticketType: TicketType; lang: Lang; origin?: string | null }): Promise<string> {
  const url = passUrl(args.pass.id, await getOrCreateAccessKey(args.pass.id), args.lang, args.origin);
  try {
    await sendGuarded(buildPassEmail({ event: args.event, person: args.person, ticketType: args.ticketType, url, lang: args.lang }), args.event.id, args.pass.id, args.lang);
  } catch (error) {
    // Sin correo la inscripción vale igual: el enlace se muestra en pantalla. En el registro del servidor
    // va el id de la persona, nunca su correo (ni el que pueda traer el error del proveedor).
    console.warn(`[inscripcion] No se pudo mandar el correo de la persona ${args.person.id} (pase ${args.pass.id}): ${describeForLog(error)}`);
  }
  return url;
}

/** Lo que la inscripción con la cuenta propia le pide a la red. */
export interface OwnAccountChain {
  ensureAccount(address: string): Promise<boolean>;
  hasTestTrustline(address: string): Promise<boolean>;
  topUpTestUsdc(address: string, minimum: number): Promise<void>;
  prepare: (typeof rumboPass)["prepare"];
  submitSigned: (typeof rumboPass)["submitSigned"];
  status: (typeof rumboPass)["status"];
}

declare global {
  // Las capturas levantan Next adentro del script, y el bundle no comparte módulos con él: lo reemplazan acá,
  // como __rumboAccounts y __rumboKitChain. Las pruebas cambian walletChain y rumboPass directamente.
  var __rumboOwnAccountChain: OwnAccountChain | undefined;
}

/** La red de la cuenta propia: walletChain y rumboPass, leídos en cada llamada. */
function ownChain(): OwnAccountChain {
  return (
    globalThis.__rumboOwnAccountChain ?? {
      ensureAccount: (address) => walletChain.ensureAccount(address),
      hasTestTrustline: (address) => walletChain.hasTestTrustline(address),
      topUpTestUsdc: (address, minimum) => walletChain.topUpTestUsdc(address, minimum),
      prepare: (contractId, fn, account) => rumboPass.prepare(contractId, fn, account),
      submitSigned: (contractId, fn, account, entry, hooks) => rumboPass.submitSigned(contractId, fn, account, entry, hooks),
      status: (contractId, who) => rumboPass.status(contractId, who),
    }
  );
}

/** Lo que dijo el contrato (o la red) al inscribir, como motivo de la inscripción que no salió. AlreadyHasPass se trata aparte. */
function chainFailure(error: unknown): RegistrationResult {
  if (error instanceof UsdcUnavailable) return failed("no_usdc", `${error.message} (${error.reason})`);
  if (error instanceof EventFull || isContractError(error, "SoldOut")) return failed("sold_out", describe(error));
  if (isContractError(error, "NotPaid")) return failed("not_paid", describe(error));
  if (isContractError(error, "NotFree") || isContractError(error, "NotConfigured")) return failed("misconfigured", describe(error));
  return failed("network", describe(error));
}

/**
 * Quien ya tiene su credencial recibe el enlace de nuevo por correo. La pantalla se la muestra solo a quien probó que
 * es suya (`owner`), y no a quien escriba el correo de otra persona; una dada de baja no se le muestra a nadie. El
 * enlace se reenvía una vez cada diez minutos por correo y evento, para que nadie use el formulario para llenarle el
 * correo a otra persona.
 */
async function resendExisting(
  repo: Repo,
  args: { event: EventRecord; person: Person; pass: Pass; ticketType: TicketType; lang: Lang; origin?: string | null },
  owner: boolean,
): Promise<RegistrationResult> {
  const ticketType = (await repo.getTicketType(args.pass.ticketTypeId)) ?? args.ticketType;
  const resend = linkResendAttempts();
  const resendKey = `${args.event.id}:${args.person.id}`;
  if (!args.pass.revokedAt && (await resend.blockedFor(resendKey)) === 0) {
    await resend.note(resendKey);
    await sendPassEmail({ ...args, ticketType });
  }
  const accessKey = owner && !args.pass.revokedAt ? await getOrCreateAccessKey(args.pass.id) : null;
  return { kind: "existing", pass: args.pass, person: args.person, event: args.event, ticketType, owner, accessKey };
}

/**
 * Una credencial que reservó una importación y todavía no se activó, pedida por alguien que no confirmó ese correo: se
 * contesta que ya existe y no se toca nada. Ni se activa, ni se liga la cuenta, ni se crea su clave.
 */
async function reserved(repo: Repo, args: { event: EventRecord; person: Person; pass: Pass; ticketType: TicketType }): Promise<RegistrationResult> {
  const ticketType = (await repo.getTicketType(args.pass.ticketTypeId)) ?? args.ticketType;
  return { kind: "existing", pass: args.pass, person: args.person, event: args.event, ticketType, owner: false, accessKey: null };
}

/** El final de toda inscripción que salió: el pase activo con su cuenta y sus canjes, la clave y el correo. */
async function finishRegistration(
  repo: Repo,
  args: { event: EventRecord; person: Person; pass: Pass; ticketType: TicketType; account: string; contactConsent: boolean; lang: Lang; origin?: string | null },
  contractId: string,
  send: ((hooks: SubmitHooks) => Promise<{ hash: string; number: number }>) | null,
): Promise<RegistrationResult> {
  const { account, contactConsent } = args;
  let pass: Pass;
  let concurrent = false;
  try {
    pass = await issuePass(repo, args.pass, {
      account, contract: contractId, contactConsent, send,
      status: (who) => ownChain().status(contractId, who),
    });
  } catch (error) {
    if (!(error instanceof IssueChanged) || args.pass.status !== "pending") return chainFailure(error);
    // Dos pedidos empezaron con el mismo pase pendiente. Si el primero lo activó mientras
    // el segundo esperaba el turno, comparten el resultado, sin otra emisión ni otro correo.
    const view = await repo.getPassView(args.pass.id);
    const current = view?.pass;
    if (!current || current.status !== "active" || current.revokedAt || current.account !== account ||
        current.eventId !== args.event.id || current.personId !== args.person.id || current.ticketTypeId !== args.ticketType.id ||
        current.importRunId !== args.pass.importRunId || view.contractId !== contractId) return chainFailure(error);
    pass = current;
    concurrent = true;
  }
  const accessKey = await getOrCreateAccessKey(pass.id);
  const url = concurrent
    ? passUrl(pass.id, accessKey, args.lang, args.origin)
    : await sendPassEmail({ event: args.event, person: args.person, pass, ticketType: args.ticketType, lang: args.lang, origin: args.origin });
  const paid = args.ticketType.priceUsdc > 0;
  return { kind: "created", pass, person: args.person, event: args.event, ticketType: args.ticketType, accessKey, url, paid, txHash: pass.txHash, chainNumber: pass.chainNumber };
}

/**
 * Liga la cuenta propia a la persona, o dice por qué no: una cuenta es de una sola persona y una persona tiene una
 * sola cuenta propia (el contrato da un pase por cuenta, y dos personas con la misma cuenta se pisarían). Con el correo
 * confirmado, una liga que choca se mueve: la de antes pudo nacer de un correo escrito a mano, y dejarla trabaría para
 * siempre a la dueña del correo.
 */
async function linkOwnAccount(repo: Repo, person: Person, account: string, confirmed: boolean): Promise<RegistrationResult | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (confirmed) {
      if ((await repo.getWalletLink(person.id))?.publicKey === account) return null;
      if (await repo.moveWalletLink({ personId: person.id, provider: "pollar", publicKey: account })) return null;
      continue;
    }
    const ofAccount = await repo.getWalletLinkByAccount(account);
    if (ofAccount && ofAccount.personId !== person.id) {
      if (await repo.reclaimErasedWallet(ofAccount, person.id)) return null;
      return failed("wallet_taken", `la cuenta ${account} ya es de otra persona`);
    }
    const ofPerson = await repo.getWalletLink(person.id);
    if (ofPerson) return ofPerson.publicKey === account ? null : failed("wallet_mismatch", `la persona ${person.id} ya tiene otra cuenta propia`);
    // Otro pedido pudo ligar algo entre la lectura y la escritura: se mira de nuevo.
    if (await repo.linkWallet({ personId: person.id, provider: "pollar", publicKey: account })) return null;
  }
  return failed("wallet_taken", `no se pudo ligar la cuenta ${account}`);
}

export function registerForEvent(input: RegistrationInput & { wallet?: null }): Promise<DirectRegistrationResult>;
export function registerForEvent(input: RegistrationInput): Promise<RegistrationResult>;
export async function registerForEvent(input: RegistrationInput): Promise<RegistrationResult> {
  const repo = getRepo();
  const event = await repo.getEventBySlug(input.slug);
  // Un borrador todavía no recibe inscripciones.
  if (!event || !event.published) throw new RegistrationNotFound("event");
  let ticketType = await repo.getTicketType(input.ticketTypeId);
  // Las credenciales de oradores, jurado, voluntarios y demás se entregan por invitación: no se piden desde la página.
  if (!ticketType || ticketType.eventId !== event.id || !isPublicKind(ticketType.credentialKind)) throw new RegistrationNotFound("ticket");
  // En un servidor nuevo, los canales se crean mientras friendbot crea la cuenta de la persona.
  prepareChannels();
  // El de la entrada, o el del evento. Si el evento abrió antes de que esta entrada tuviera el suyo, se crea ahora.
  let contractId = await ensureTicketTypeContract(repo, event, ticketType);
  let paid = ticketType.priceUsdc > 0;
  const name = input.name.trim();

  // El freno: cada inscripción nueva crea una cuenta, la fondea y manda una transacción que paga el
  // servidor, y con correos inventados se llenaría el cupo. Cuenta todos los pedidos de quien pide, con
  // correo nuevo o conocido (así el freno tampoco dice cuál es cuál).
  const attempts = registrationAttempts();
  const requester = input.clientKey ?? "local";
  if ((await attempts.blockedFor(requester)) > 0) return failed("too_many", "demasiados pedidos seguidos");
  await attempts.note(requester);

  // La cuenta propia, primero: la prueba gasta su desafío salga bien o mal, y sin ella no se toca nada más.
  let own: string | null = null;
  // En Solana no hay cuenta propia que firme: se corta antes de gastar el desafío y de ligar la cuenta a un correo,
  // que después dejaría a esa persona sin poder inscribirse (el wallet_required de más abajo).
  if (input.wallet && solanaEnabled()) return failed("wallet_invalid", "en Solana no hay cuenta propia");
  if (input.wallet) {
    const proof = await verifyWalletProof(repo, input.wallet);
    if (!proof.ok) return failed("wallet_invalid", `la prueba de la cuenta no vale (${proof.why})`);
    own = proof.publicKey;
  } else if (input.selfService && pollarEnabled() && (paid || !guestSignupEnabled())) {
    return failed("wallet_required", "con Pollar prendido, quien se inscribe entra con su cuenta");
  }

  // El correo que vale: el que Pollar confirma para esa cuenta o, si no lo confirma, el que escribió la persona.
  const identity = own ? await pollarPerson(own) : null;
  if (own && identity?.kind === "unknown") return failed("wallet_invalid", `Pollar no conoce la cuenta ${own}`);
  const confirmed = identity?.kind === "confirmed";
  const email = confirmed ? identity.email : normalizeEmail(input.email);
  const selected = ticketType;

  /** Lo que se contesta si ese pase ya es de alguien, o null si es una inscripción que se puede seguir. */
  const alreadyTaken = async (person: Person, pass: Pass): Promise<RegistrationResult | null> => {
    if (pass.status === "pending") {
      return pass.importRunId && input.selfService && !confirmed ? reserved(repo, { event, person, pass, ticketType: selected }) : null;
    }
    const sameEmail = confirmed && emailKey(person.email) === emailKey(email);
    if (sameEmail) await repo.setPersonName(person.id, name);
    const owner = sameEmail || (own !== null && pass.account === own);
    const current = sameEmail ? ((await repo.getPersonById(person.id)) ?? person) : person;
    return resendExisting(repo, { event, person: current, pass, ticketType: selected, lang: input.lang, origin: input.origin }, owner);
  };

  // La cuenta ya tiene su credencial en este evento, aunque la haya sacado con otro correo: es esa, y no otra más.
  const ofAccount = own ? await repo.findPassByAccount(event.id, own) : null;
  const accountHolder = ofAccount && ofAccount.status !== "pending" ? await repo.getPersonById(ofAccount.personId) : null;
  if (ofAccount && accountHolder) {
    const taken = await alreadyTaken(accountHolder, ofAccount);
    if (taken) return taken;
  }

  const known = await repo.getPersonByEmail(email);
  const existingPass = known ? await findStartedPass(repo, event.id, known.id, ticketType.id) : null;
  if (known && existingPass) {
    const taken = await alreadyTaken(known, existingPass);
    if (taken) return taken;
  }

  // Corte barato antes de crear cuentas o pedir una firma. Una importación puede ser del equipo;
  // en la emisión se controla de nuevo, con el tipo definitivo y el evento bloqueado.
  if (!existingPass?.issuing && !existingPass?.importRunId && await noSeatsLeft(repo, event)) return failed("sold_out", "No quedan lugares en el evento");

  if (own && !confirmed) {
    // Antes de tocar a la persona: una cuenta de otra persona no cambia ni su nombre.
    const linked = await repo.getWalletLinkByAccount(own);
    if (linked && linked.personId !== known?.id) {
      if (!(await repo.isErasedPerson(linked.personId))) return failed("wallet_taken", `la cuenta ${own} ya es de otra persona`);
      if (known && await repo.getWalletLink(known.id)) return failed("wallet_mismatch", `la persona ${known.id} ya tiene otra cuenta propia`);
    }
  }

  // La credencial lleva el nombre guardado de la persona: a quien escribió un correo ajeno le mostraría de quién es.
  // Si lo único que tiene es esta inscripción a medias, el nombre lo puso quien la empezó y se puede corregir.
  if (input.selfService && pollarEnabled() && !confirmed && known && known.name !== name) {
    const passes = await repo.listPassesOf({ personId: known.id, account: "" });
    if (!existingPass || existingPass.importRunId || passes.length > 1) return failed("email_unconfirmed", `la persona ${known.id} ya está con otro nombre`);
    await repo.setPersonName(known.id, name);
  }

  let person = await repo.upsertPerson({ name, email });
  if (confirmed && person.name !== name) {
    await repo.setPersonName(person.id, name);
    person = (await repo.getPersonById(person.id)) ?? person;
  }
  if (own) {
    const problem = await linkOwnAccount(repo, person, own, confirmed);
    if (problem) return problem;
  }
  let pass = existingPass;
  if (!pass) {
    pass = await findOrCreatePass(repo, event, person, ticketType);
    // Entre la lectura de arriba y esta pudo aparecer: otro pedido con el mismo correo, o una importación.
    const taken = await alreadyTaken(person, pass);
    if (taken) return taken;
  }
  if (pass.ticketTypeId !== ticketType.id) {
    // Quedó una inscripción empezada con otra entrada (la red falló a mitad de camino): sigue con la de ahora.
    pass = await repo.updatePass(pass.id, { ticketTypeId: ticketType.id });
    if (pass.issuing && !pass.importRunId) return failed("ticket_mismatch", "la credencial ya se está emitiendo con otra entrada");
    if (pass.ticketTypeId !== ticketType.id) {
      // La credencial vino de una importación (una oradora, un jurado) y conserva su entrada: la inscripción sigue
      // con esa, su contrato y su precio, no con la que eligió en la página. Si la suya es paga y eligió la gratis,
      // se le dice: no se la inscribe gratis en un contrato que no es el de su credencial.
      const own = await repo.getTicketType(pass.ticketTypeId);
      if (!own) return failed("misconfigured", `la entrada ${pass.ticketTypeId} de la credencial ${pass.id} no existe`);
      if (own.priceUsdc > 0 && !paid) return failed("ticket_mismatch", `la credencial ${pass.id} es de la entrada paga ${own.id}`);
      ticketType = own;
      // Una credencial del equipo cuyo tipo todavía no tenía contrato (el evento acaba de abrir): se crea ahora.
      try {
        contractId = await ensureTicketTypeContract(repo, event, own);
      } catch (error) {
        return failed("network", describe(error));
      }
      paid = own.priceUsdc > 0;
    }
  }
  if (paid) {
    // Antes de crear una cuenta o de comprar USDC. Si la red no contesta no se decide nada: sigue, y lo dice la compra.
    const other = await chargesOtherAsset(contractId).catch(() => false);
    if (other) return failed("other_asset", `el contrato ${contractId} no cobra con el USDC de este Rumbo (${getTestAsset().contract})`);
  }
  const diet = cleanDiet(input.diet);
  if (diet && pass.diet !== diet) pass = await repo.updatePass(pass.id, { diet });
  const contactConsent = input.contactConsent === true;
  const common = { event, person, ticketType, contactConsent, lang: input.lang, origin: input.origin };

  if (own) {
    // La casilla viaja en el pase pendiente hasta que la persona firma (completeRegistration la toma de ahí).
    if (pass.contactConsent !== contactConsent) pass = await repo.updatePass(pass.id, { contactConsent });
    return startOwnAccountRegistration(repo, { ...common, pass, contractId, account: own });
  }

  // La persona ya tiene su cuenta propia: el servidor no puede firmar por ella, y otra cuenta le daría otro pase.
  if (await repo.getWalletLink(person.id)) return failed("wallet_required", `la persona ${person.id} tiene cuenta propia: se inscribe ella`);

  const accounts = getAccountProvider(repo);
  try {
    const account = await accounts.getOrCreateForPerson(person.id, paid ? ticketType.priceUsdc : 0);
    const signer = await accounts.authSigner(person.id);
    return finishRegistration(repo, { ...common, pass, account }, contractId, (hooks) =>
      paid ? rumboPass.buy(contractId, account, signer, hooks) : rumboPass.register(contractId, account, signer, hooks));
  } catch (error) {
    return chainFailure(error);
  }
}

/**
 * El paso 1 con la cuenta propia: que la cuenta exista (Pollar la crea al entrar; si todavía no, la crea la
 * patrocinadora), que para la entrada paga acepte el USDC de prueba y tenga saldo, y lo que el contrato le va a
 * pedir firmar. Si el contrato dice que esa cuenta ya tiene su pase, se termina acá, sin firma.
 */
async function startOwnAccountRegistration(
  repo: Repo,
  args: { event: EventRecord; person: Person; pass: Pass; ticketType: TicketType; contractId: string; account: string; contactConsent: boolean; lang: Lang; origin?: string | null },
): Promise<RegistrationResult> {
  const paid = args.ticketType.priceUsdc > 0;
  const fn = paid ? "buy" : "register";
  try {
    const chain = ownChain();
    if (args.pass.issuing) {
      // Lo que mandó otro intento puede haber entrado. Si es seguro que no, el lugar se soltó y hace falta otra firma.
      const recovered = await finishRegistration(repo, args, args.contractId, null);
      if (recovered.kind === "created" || (await repo.getPass(args.pass.id))?.issuing) return recovered;
    }
    await chain.ensureAccount(args.account);
    if (paid) {
      if (!(await chain.hasTestTrustline(args.account))) {
        const test = getTestAsset();
        return { kind: "needs_trustline", pass: args.pass, asset: { code: test.code, issuer: test.issuer } };
      }
      await chain.topUpTestUsdc(args.account, args.ticketType.priceUsdc);
    }
    const prepared = await chain.prepare(args.contractId, fn, args.account);
    const request = await repo.createWalletAuthRequest({
      id: newOpaqueId(),
      passId: args.pass.id,
      publicKey: args.account,
      contractId: args.contractId,
      fn,
      entryXdr: prepared.entryXdr,
      validUntilLedger: prepared.validUntilLedger,
      expiresAt: new Date(Date.now() + AUTH_REQUEST_TTL_MS).toISOString(),
    });
    return {
      kind: "needs_signature",
      pass: args.pass,
      person: args.person,
      event: args.event,
      ticketType: args.ticketType,
      request: { requestId: request.id, authEntry: request.entryXdr, validUntilLedger: request.validUntilLedger, fn },
    };
  } catch (error) {
    if (!isContractError(error, "AlreadyHasPass")) return chainFailure(error);
    return finishRegistration(repo, args, args.contractId, null);
  }
}

export interface CompletionInput {
  /** El id que devolvió registerForEvent en `request.requestId`. */
  requestId: string;
  /** La autorización firmada por la cuenta propia, en XDR base64 (lo que devuelve client.signAuthEntry). */
  signedAuthEntry: string;
  lang: Lang;
  origin?: string | null;
  /** El evento de la ruta: un pedido de firma de otro evento no vale acá (y se gasta igual). */
  slug?: string;
}

/**
 * El paso 2 con la cuenta propia: el navegador devuelve la autorización firmada. Se usa una sola vez; se revisa
 * que sea la que se dio a firmar, de esa cuenta y con una firma que valga, y la patrocinadora arma la transacción,
 * paga la comisión y la manda. Si algo falla, se empieza de nuevo por registerForEvent (con otro desafío).
 */
export async function completeRegistration(input: CompletionInput): Promise<RegistrationResult> {
  const repo = getRepo();
  const request = await repo.useWalletAuthRequest(input.requestId);
  if (!request) return failed("signature_expired", "el pedido de firma venció o ya se usó");
  const check = checkSignedAuthEntry(input.signedAuthEntry, request, NETWORK_PASSPHRASE);
  if (!check.ok) return failed("signature_invalid", `la autorización firmada no vale (${check.problem})`);

  const view = await repo.getPassView(request.passId);
  if (!view) return failed("misconfigured", `no existe el pase ${request.passId}`);
  const { event, person, ticketType } = view;
  if (input.slug !== undefined && input.slug !== event.slug) return failed("signature_expired", "el pedido de firma es de otro evento");
  // La firma ya probó que la cuenta es de quien manda esto. Mientras firmaba pudo cambiar todo lo demás.
  const account = request.publicKey;
  const emailConfirmed = async () => {
    const identity = await pollarPerson(account);
    return identity.kind === "confirmed" && emailKey(identity.email) === emailKey(person.email);
  };
  if (view.pass.status !== "pending") {
    const owner = view.pass.account === account || (await emailConfirmed());
    return resendExisting(repo, { event, person, pass: view.pass, ticketType, lang: input.lang, origin: input.origin }, owner);
  }
  // Una importación reservó ese correo para alguien (una oradora): la activa solo quien lo tiene confirmado.
  if (view.pass.importRunId && !(await emailConfirmed())) return reserved(repo, { event, person, pass: view.pass, ticketType });
  // La dueña del correo entró con su cuenta y la liga se movió a la suya: este pedido era de la cuenta de antes.
  if ((await repo.getWalletLink(person.id))?.publicKey !== account) return failed("signature_expired", "la persona ya no tiene ligada esa cuenta");

  const common = { event, person, pass: view.pass, ticketType, account: request.publicKey, contactConsent: view.pass.contactConsent, lang: input.lang, origin: input.origin };
  if (request.contractId !== view.contractId) return failed("signature_expired", "la entrada cambió mientras se firmaba");
  return finishRegistration(repo, common, request.contractId, (hooks) => ownChain().submitSigned(request.contractId, request.fn, request.publicKey, check.entry, hooks));
}

// ---------- Las puertas públicas ----------

const listOnly = (slug: string): Extract<RegistrationResult, { kind: "failed" }> => failed("list_only", `el evento ${slug} entra solo por lista`);

/**
 * La inscripción que pide la persona por su cuenta: el formulario, el formulario con la cuenta propia y la API. Es
 * registerForEvent con un freno antes: en un evento que entra solo por lista contesta "list_only" sin tocar nada (ni
 * la persona, ni el cupo, ni el freno de pedidos). Lo que pide quien organiza (agregar en la puerta, importar la
 * lista) no pasa por acá.
 */
export async function publicRegistration(input: RegistrationInput & { turnstileToken?: unknown }): Promise<RegistrationResult> {
  const closed = await listOnlyEventAt(getRepo(), input.slug);
  if (closed) return listOnly(closed.slug);
  const rejection = await checkTurnstile(input);
  if (rejection) return failed(rejection.reason, rejection.detail);
  return registerForEvent(input);
}

/**
 * El paso 2 de la inscripción con la cuenta propia, pedido por la persona: completeRegistration con el mismo freno.
 * Un pedido de firma que quedó de antes de que el evento pasara a entrar solo por lista ya no emite la credencial.
 * El evento de la ruta va siempre: completeRegistration no acepta un pedido de firma de otro evento.
 */
export async function publicCompletion(input: CompletionInput & { slug: string }): Promise<RegistrationResult> {
  const closed = await listOnlyEventAt(getRepo(), input.slug);
  if (closed) return listOnly(closed.slug);
  return completeRegistration(input);
}
