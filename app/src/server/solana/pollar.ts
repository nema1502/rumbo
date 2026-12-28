// Entrar con Pollar en la edición de Solana: la persona entra con Google o con su correo, Pollar le da una cuenta de
// Solana que custodia (sin frase semilla), y la credencial queda a nombre de ESA cuenta, no de una llave que guarda
// el servidor. Inscribir la firma el servidor (getSolanaPass().register): la persona no necesita saldo ni firmar.
//
// Cómo sabe el servidor que la cuenta es de quien la trae: Pollar no firma mensajes con la cuenta de Solana que
// custodia, así que el servidor le pregunta a Pollar (la API de servidor, con la clave secreta de la app) de qué
// persona es esa cuenta, y toma el correo de ahí, no del navegador. El enlace personal va a ese correo. Mostrarlo
// en pantalla es lo mismo que hace el formulario de siempre con una inscripción nueva.
//
// Solo se prende con RUMBO_CHAIN=solana, NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY y POLLAR_SECRET_KEY. Sin eso, nada de
// esto aparece. Por ahora, solo la entrada gratis: la paga sigue por el formulario de siempre.
import type { Lang } from "../../i18n/types.ts";
import { isPublicKind } from "../../lib/credential-kinds.ts";
import { serialized } from "../compartido.ts";
import { getEnv } from "../env.ts";
import { linkResendAttempts, registrationAttempts } from "../limites.ts";
import { describeForLog } from "../log.ts";
import { sendGuarded } from "../mailer.ts";
import { getRepo, normalizeEmail, type EventRecord, type Pass, type Person, type TicketType } from "../repo.ts";
import { ensureTicketTypeContract } from "../kit/publicar.ts";
import { isContractError } from "../stellar.ts";
import { EventFull, findStartedPass, issuePass, noSeatsLeft } from "../evento/emitir.ts";
import { getOrCreateAccessKey } from "../evento/acceso.ts";
import { buildPassEmail } from "../evento/correo.ts";
import { RegistrationNotFound, cleanDiet, hasErrors, passUrl, validateFields } from "../evento/inscripcion.ts";
import { listOnlyEventAt } from "../evento/por-lista.ts";
import { getSolanaPass, isSolanaAddress, solanaEnabled } from "./index.ts";

export const POLLAR_SERVER_URL = "https://server.api.pollar.xyz";

/** Si la edición de Solana ofrece entrar con Pollar: la cadena en Solana y las dos claves de la app de Pollar. */
export function solanaPollarEnabled(): boolean {
  return solanaEnabled() && Boolean(getEnv("NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY")) && Boolean(getEnv("POLLAR_SECRET_KEY"));
}

/** La clave publicable para el navegador, solo si se ofrece entrar con Pollar en Solana. */
export function solanaPollarKey(): string | null {
  return solanaPollarEnabled() ? (getEnv("NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY") ?? null) : null;
}

/** La persona de Pollar dueña de una cuenta de Solana: su correo y su nombre, como los tiene Pollar. */
export interface PollarSolanaOwner {
  userId: string;
  email: string;
  name: string;
}

declare global {
  // Las pruebas ponen acá quién es dueño de cada cuenta, sin hablar con Pollar.
  // eslint-disable-next-line no-var
  var __rumboPollarSolanaOwner: ((address: string) => Promise<PollarSolanaOwner | null>) | undefined;
}

interface PollarUserRow {
  id?: string;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  wallets?: Array<{ network?: string; public_key?: string }>;
}

/**
 * De quién es esa cuenta de Solana entre las personas de la app de Pollar (GET /v3/users?q=<cuenta>), o null si no
 * es de nadie. Solo vale una cuenta que Pollar tiene como de Solana de esa persona.
 */
export async function findPollarSolanaOwner(address: string): Promise<PollarSolanaOwner | null> {
  if (globalThis.__rumboPollarSolanaOwner) return globalThis.__rumboPollarSolanaOwner(address);
  const secret = getEnv("POLLAR_SECRET_KEY");
  if (!secret) throw new Error("Falta POLLAR_SECRET_KEY");
  const base = getEnv("POLLAR_SERVER_URL", POLLAR_SERVER_URL).replace(/\/+$/, "");
  const res = await fetch(`${base}/v3/users?q=${encodeURIComponent(address)}&limit=10`, {
    headers: { "x-pollar-api-key": secret },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Pollar contestó ${res.status} al buscar la cuenta`);
  const body = (await res.json()) as { content?: { items?: PollarUserRow[] } };
  for (const row of body.content?.items ?? []) {
    const owns = (row.wallets ?? []).some((w) => w.network === "SOLANA" && w.public_key === address);
    if (!owns || !row.id || !row.email) continue;
    const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
    return { userId: row.id, email: row.email, name };
  }
  return null;
}

export interface PollarSolanaInput {
  slug: string;
  ticketTypeId: string;
  /** La cuenta de Solana que Pollar le dio a la persona (base58). */
  address: string;
  /** El nombre que escribió. Si viene vacío, el que tiene Pollar. */
  name: string;
  lang: Lang;
  origin?: string | null;
  clientKey?: string | null;
  contactConsent?: boolean;
  diet?: string | null;
}

export type PollarSolanaFailure =
  | "disabled"
  | "list_only"
  | "paid_unsupported"
  | "too_many"
  | "invalid_address"
  | "not_pollar_account"
  | "invalid_fields"
  | "sold_out"
  | "ticket_mismatch"
  | "network";

export type PollarSolanaResult =
  | { kind: "created"; pass: Pass; person: Person; event: EventRecord; ticketType: TicketType; url: string; txHash: string | null; chainNumber: number | null }
  | { kind: "existing"; email: string }
  | { kind: "failed"; reason: PollarSolanaFailure; detail: string };

const failed = (reason: PollarSolanaFailure, detail: string): Extract<PollarSolanaResult, { kind: "failed" }> => ({ kind: "failed", reason, detail });

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function sendPassEmail(args: { event: EventRecord; person: Person; pass: Pass; ticketType: TicketType; lang: Lang; origin?: string | null }): Promise<string> {
  const url = passUrl(args.pass.id, await getOrCreateAccessKey(args.pass.id), args.lang, args.origin);
  try {
    await sendGuarded(buildPassEmail({ event: args.event, person: args.person, ticketType: args.ticketType, url, lang: args.lang }), args.event.id, args.pass.id, args.lang);
  } catch (error) {
    console.warn(`[pollar-solana] No se pudo mandar el correo de la persona ${args.person.id} (pase ${args.pass.id}): ${describeForLog(error)}`);
  }
  return url;
}

/** Inscribe a la persona con su cuenta de Solana de Pollar. Lanza RegistrationNotFound si el evento o la entrada no existen. */
export async function registerWithPollarSolana(input: PollarSolanaInput): Promise<PollarSolanaResult> {
  if (!solanaPollarEnabled()) return failed("disabled", "entrar con Pollar en Solana no está prendido");
  const repo = getRepo();
  // Un evento que entra solo por lista no acepta inscripción directa, tampoco por acá.
  const closed = await listOnlyEventAt(repo, input.slug);
  if (closed) return failed("list_only", `el evento ${closed.slug} entra solo por lista`);
  const event = await repo.getEventBySlug(input.slug);
  if (!event || !event.published) throw new RegistrationNotFound("event");
  let ticketType = await repo.getTicketType(input.ticketTypeId);
  if (!ticketType || ticketType.eventId !== event.id || !isPublicKind(ticketType.credentialKind)) throw new RegistrationNotFound("ticket");
  if (ticketType.priceUsdc > 0) return failed("paid_unsupported", "la entrada paga todavía no se cobra con Pollar en Solana");

  if (!isSolanaAddress(ticketType.contractId ?? event.contractId)) return failed("disabled", "la entrada no es de Solana");

  const attempts = registrationAttempts();
  const requester = input.clientKey ?? "local";
  if ((await attempts.blockedFor(requester)) > 0) return failed("too_many", "demasiados pedidos seguidos");
  await attempts.note(requester);

  const address = input.address.trim();
  if (!isSolanaAddress(address)) return failed("invalid_address", "la cuenta no es una dirección de Solana");
  let owner: PollarSolanaOwner | null;
  try {
    owner = await findPollarSolanaOwner(address);
  } catch (error) {
    return failed("network", describe(error));
  }
  if (!owner) return failed("not_pollar_account", `la cuenta ${address} no es de nadie en la app de Pollar`);

  const email = normalizeEmail(owner.email);
  const name = (input.name.trim() || owner.name || email.split("@")[0] || "").slice(0, 80).trim();
  if (hasErrors(validateFields({ name, email }))) return failed("invalid_fields", "falta el nombre o el correo de Pollar no sirve");

  const known = await repo.getPersonByEmail(email);
  const existingPass = known ? await findStartedPass(repo, event.id, known.id, ticketType.id) : null;
  if (known && existingPass && existingPass.status !== "pending") {
    // Ya tenía su credencial: el enlace va de nuevo a su correo, una vez cada diez minutos, y la pantalla no lo muestra.
    const resend = linkResendAttempts();
    const key = `${event.id}:${known.id}`;
    if ((await resend.blockedFor(key)) === 0) {
      await resend.note(key);
      const own = (await repo.getTicketType(existingPass.ticketTypeId)) ?? ticketType;
      await sendPassEmail({ event, person: known, pass: existingPass, ticketType: own, lang: input.lang, origin: input.origin });
    }
    return { kind: "existing", email };
  }

  if (!existingPass?.issuing && !existingPass?.importRunId && await noSeatsLeft(repo, event)) return failed("sold_out", "No quedan lugares en el evento");
  const person = await repo.upsertPerson({ name, email });
  let pass = existingPass ?? (await repo.findPass(event.id, person.id));
  if (!pass) {
    try {
      pass = await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticketType.id, status: "pending" });
    } catch (error) {
      pass = await repo.findPass(event.id, person.id);
      if (!pass) throw error;
    }
  }
  if (pass.ticketTypeId !== ticketType.id) {
    pass = await repo.updatePass(pass.id, { ticketTypeId: ticketType.id });
    if (pass.issuing && !pass.importRunId) return failed("ticket_mismatch", "la credencial ya se está emitiendo con otra entrada");
    if (pass.ticketTypeId !== ticketType.id) {
      // Una credencial importada conserva su entrada: si es paga, no se la inscribe gratis.
      const own = await repo.getTicketType(pass.ticketTypeId);
      const contract = own?.contractId ?? event.contractId;
      if (!own || own.priceUsdc > 0 || (contract && !isSolanaAddress(contract))) return failed("ticket_mismatch", `la credencial ${pass.id} es de otra entrada`);
      ticketType = own;
    }
  }
  const diet = cleanDiet(input.diet);
  if (diet && pass.diet !== diet) pass = await repo.updatePass(pass.id, { diet });

  let typeAddress: string;
  try {
    typeAddress = await ensureTicketTypeContract(repo, event, ticketType);
  } catch (error) {
    return failed("network", describe(error));
  }

  // Una entrada importada puede haber necesitado desplegar su contrato al inscribirse.
  if (!isSolanaAddress(typeAddress)) return failed("disabled", "la entrada no es de Solana");
  const solana = await getSolanaPass();
  try {
    pass = await issuePass(repo, pass, {
      account: address, contract: typeAddress, contactConsent: input.contactConsent === true,
      // El número se lee antes de mandar: el mismo turno por tipo que la inscripción del formulario (rumboPass.register).
      send: (hooks) => serialized(`solana-type:${typeAddress}`, () => solana.register(typeAddress, address, hooks)),
      status: (who) => solana.status(typeAddress, who),
    });
  } catch (error) {
    if (error instanceof EventFull || isContractError(error, "SoldOut")) return failed("sold_out", describe(error));
    return failed("network", describe(error));
  }
  const { txHash, chainNumber } = pass;
  const url = await sendPassEmail({ event, person, pass, ticketType, lang: input.lang, origin: input.origin });
  return { kind: "created", pass, person, event, ticketType, url, txHash, chainNumber };
}
