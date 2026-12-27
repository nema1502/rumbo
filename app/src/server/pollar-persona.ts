// Quién es la persona detrás de una cuenta de Stellar que custodia Pollar: su correo y su nombre, como los tiene
// Pollar, pedidos desde el servidor con la clave secreta de la app. El navegador también los sabe, pero lo que manda
// un navegador lo puede escribir cualquiera: con lo que contesta Pollar se decide de quién es una credencial.
//
// Quien llama ya probó que la cuenta es suya (cuenta-propia.ts). Acá solo se averigua qué correo le corresponde:
//   confirmed    esa cuenta tiene un correo, y con ese correo se entró: con Google, o con el código que le llegó;
//   no_email     la cuenta existe y no trae un correo que alguien haya probado (entró con otro proveedor);
//   unavailable  Pollar no contestó, no conoce esa cuenta, o este servidor no tiene la clave.
// Solo `confirmed` da derechos. Las otras dos valen lo mismo que un correo escrito a mano.
import { isEmailShaped } from "../lib/correo.ts";
import { isAccountKey } from "./cuenta-propia.ts";
import { getEnv } from "./env.ts";
import { describeForLog } from "./log.ts";
import { POLLAR_SERVER_URL } from "./pollar-politica.ts";
import { normalizeEmail } from "./repo.ts";

export type PollarPerson =
  | { kind: "confirmed"; email: string; name: string; solanaAddress: string | null }
  | { kind: "no_email" }
  | { kind: "unavailable" };

const UNAVAILABLE: PollarPerson = { kind: "unavailable" };
const NO_EMAIL: PollarPerson = { kind: "no_email" };

/**
 * Cómo se entró, cuando eso prueba el correo: Google lo da verificado, y con el correo hay que escribir el código que
 * llega ahí. Pollar no dice si un correo está verificado, así que con cualquier otro proveedor en la lista no vale.
 */
const PROVES_EMAIL: ReadonlySet<string> = new Set(["GOOGLE", "EMAIL"]);

const TIMEOUT_MS = 5000;
/** Cuánto se recuerda un correo confirmado, para no preguntarle a Pollar en cada página. Lo demás no se recuerda. */
export const REMEMBER_MS = 10 * 60_000;
const MAX_REMEMBERED = 5000;

const remembered = new Map<string, { person: PollarPerson; until: number }>();

declare global {
  // Las pruebas y las capturas ponen acá quién es cada cuenta, sin hablar con Pollar.
  var __rumboPollarPerson: ((publicKey: string) => Promise<PollarPerson>) | undefined;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const walletsOf = (row: Record<string, unknown>) => (Array.isArray(row.wallets) ? row.wallets.filter(isObject) : []);

/**
 * Lo que dice la respuesta de GET /v3/users sobre esa cuenta. La búsqueda de Pollar es por texto y puede traer a otras
 * personas: vale solo la que tiene exactamente esa clave entre sus cuentas. Si la tuvieran dos, no se elige ninguna.
 */
export function readPollarPerson(body: unknown, publicKey: string): PollarPerson {
  const content = isObject(body) && isObject(body.content) ? body.content : null;
  if (!content || !Array.isArray(content.items)) return UNAVAILABLE;
  const rows = content.items.filter(isObject).filter((row) => walletsOf(row).some((wallet) => wallet.public_key === publicKey));
  if (rows.length !== 1) return UNAVAILABLE;
  const row = rows[0]!;

  const providers = Array.isArray(row.providers) ? row.providers : [];
  if (providers.length === 0 || !providers.every((provider) => PROVES_EMAIL.has(provider))) return NO_EMAIL;
  const email = normalizeEmail(text(row.email));
  // Un correo que cambia al normalizarlo (letras de ancho completo, caracteres invisibles) no es el que se probó.
  if (!isEmailShaped(email) || email !== text(row.email).toLowerCase()) return NO_EMAIL;
  return {
    kind: "confirmed",
    email,
    name: [text(row.first_name), text(row.last_name)].filter(Boolean).join(" "),
    solanaAddress: text(walletsOf(row).find((wallet) => wallet.network === "SOLANA")?.public_key) || null,
  };
}

/** Quién es la persona de esa cuenta. Nunca lanza: si algo falla es "unavailable", que no da ningún derecho. */
export async function pollarPerson(publicKey: string): Promise<PollarPerson> {
  if (globalThis.__rumboPollarPerson) return globalThis.__rumboPollarPerson(publicKey);
  const secret = getEnv("POLLAR_SECRET_KEY");
  if (!secret || !isAccountKey(publicKey)) return UNAVAILABLE;
  const known = remembered.get(publicKey);
  if (known && known.until > Date.now()) return known.person;

  let person = UNAVAILABLE;
  try {
    const base = getEnv("POLLAR_SERVER_URL", POLLAR_SERVER_URL).replace(/\/+$/, "");
    const res = await fetch(`${base}/v3/users?q=${encodeURIComponent(publicKey)}&limit=10`, {
      headers: { "x-pollar-api-key": secret },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) person = readPollarPerson(await res.json(), publicKey);
    else console.warn(`[pollar] No se pudo saber de quién es una cuenta: HTTP ${res.status}`);
  } catch (error) {
    console.warn(`[pollar] No se pudo saber de quién es una cuenta: ${describeForLog(error)}`);
  }
  if (person.kind === "confirmed") {
    if (remembered.size >= MAX_REMEMBERED) remembered.clear();
    remembered.set(publicKey, { person, until: Date.now() + REMEMBER_MS });
  }
  return person;
}
