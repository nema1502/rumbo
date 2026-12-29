// Quién es la persona detrás de una cuenta de Stellar que custodia Pollar: su correo y su nombre, como los tiene
// Pollar, pedidos desde el servidor con la clave secreta de la app. El navegador también los sabe, pero lo que manda
// un navegador lo puede escribir cualquiera: con lo que contesta Pollar se decide de quién es una credencial.
//
// Quien llama ya probó que la cuenta es suya (cuenta-propia.ts). Acá solo se averigua qué correo le corresponde:
//   confirmed    esa cuenta tiene un correo, y con ese correo se entró: con Google, o con el código que le llegó;
//   no_email     la cuenta existe y no trae un correo que alguien haya probado (entró con otro proveedor);
//   unknown      Pollar contestó y esa cuenta no es de nadie: es una llave que se armó afuera, no una que da Pollar;
//   unavailable  Pollar no contestó, o este servidor no tiene la clave.
// Solo `confirmed` da derechos. Con las otras, el correo vale lo mismo que uno escrito a mano, y con `unknown` no se
// inscribe a nadie (evento/inscripcion.ts).
import { isEmailShaped } from "../lib/correo.ts";
import { isAccountKey } from "./cuenta-propia.ts";
import { getEnv } from "./env.ts";
import { describeForLog } from "./log.ts";
import { POLLAR_SERVER_URL } from "./pollar-politica.ts";
import { normalizeEmail } from "./repo.ts";

export type PollarPerson =
  | { kind: "confirmed"; email: string; name: string; solanaAddress: string | null }
  | { kind: "no_email" }
  | { kind: "unknown" }
  | { kind: "unavailable" };

const UNAVAILABLE: PollarPerson = { kind: "unavailable" };
const UNKNOWN: PollarPerson = { kind: "unknown" };
const NO_EMAIL: PollarPerson = { kind: "no_email" };

/**
 * Cómo se entró, cuando eso prueba el correo: Google lo da verificado, y con el correo hay que escribir el código que
 * llega ahí. Pollar no dice si un correo está verificado, así que con cualquier otro proveedor en la lista no vale.
 */
const PROVES_EMAIL: ReadonlySet<string> = new Set(["GOOGLE", "EMAIL"]);

const TIMEOUT_MS = 5000;
/**
 * Cuánto se recuerda cada respuesta, para no preguntarle a Pollar en cada página. Lo que no confirma a nadie se recuerda
 * poco: alcanza para que una sesión que recarga sin parar no gaste las consultas de todos, y quien arregla su cuenta, o
 * vuelve cuando Pollar vuelve, no espera.
 */
export const REMEMBER_MS: Record<PollarPerson["kind"], number> = { confirmed: 10 * 60_000, no_email: 30_000, unknown: 30_000, unavailable: 5000 };
const MAX_REMEMBERED = 5000;

const remembered = new Map<string, { person: PollarPerson; until: number }>();
/** Las consultas en curso: varias páginas de la misma cuenta a la vez comparten una sola. */
const asking = new Map<string, Promise<PollarPerson>>();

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
  // Una cuenta recién creada puede figurar como la principal antes que en la lista: Pollar la conoce, y se vuelve a mirar.
  if (rows.length === 0) return content.items.some((row) => isObject(row) && row.wallet_public_key === publicKey) ? UNAVAILABLE : UNKNOWN;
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

async function askPollar(publicKey: string, secret: string): Promise<PollarPerson> {
  try {
    const base = getEnv("POLLAR_SERVER_URL", POLLAR_SERVER_URL).replace(/\/+$/, "");
    const res = await fetch(`${base}/v3/users?q=${encodeURIComponent(publicKey)}&limit=10`, {
      headers: { "x-pollar-api-key": secret },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return readPollarPerson(await res.json(), publicKey);
    console.warn(`[pollar] No se pudo saber de quién es una cuenta: HTTP ${res.status}`);
  } catch (error) {
    console.warn(`[pollar] No se pudo saber de quién es una cuenta: ${describeForLog(error)}`);
  }
  return UNAVAILABLE;
}

function remember(publicKey: string, person: PollarPerson): void {
  // Sin lugar se olvida la más vieja, no todas: si no, quien pregunta por muchas cuentas borraría las confirmadas.
  if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
  remembered.delete(publicKey);
  remembered.set(publicKey, { person, until: Date.now() + REMEMBER_MS[person.kind] });
}

/** Si este servidor le puede preguntar a Pollar. Sin la clave, "unavailable" no es una falla que se pasa: acá ningún correo está probado. */
export const canAskPollar = (): boolean => Boolean(globalThis.__rumboPollarPerson ?? getEnv("POLLAR_SECRET_KEY"));

/** Quién es la persona de esa cuenta. Nunca lanza: si algo falla es "unavailable", que no da ningún derecho. */
export async function pollarPerson(publicKey: string): Promise<PollarPerson> {
  if (globalThis.__rumboPollarPerson) return globalThis.__rumboPollarPerson(publicKey);
  const secret = getEnv("POLLAR_SECRET_KEY");
  if (!secret || !isAccountKey(publicKey)) return UNAVAILABLE;
  const known = remembered.get(publicKey);
  if (known && known.until > Date.now()) return known.person;

  let answer = asking.get(publicKey);
  if (!answer) {
    answer = askPollar(publicKey, secret).then((person) => {
      remember(publicKey, person);
      return person;
    });
    asking.set(publicKey, answer);
    void answer.finally(() => asking.delete(publicKey));
  }
  return answer;
}
