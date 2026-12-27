// Lo que comparten las pruebas de la app (node --test, sin red): cada archivo corre desde app/, con su
// propia carpeta de datos vacía (la base y los correos) y ninguna llave de la red de prueba.
// Se llama antes de importar nada de src/server, porque la base y el correo se abren una vez por proceso.
//
// El motor de la base lo elige RUMBO_TEST_ENGINE:
//   sqlite    (pnpm test) el archivo SQLite de siempre.
//   pglite    (pnpm test:pg) Postgres en WASM, en memoria y dentro del proceso: el dialecto y las migraciones de Supabase.
//   postgres  (pnpm test:pg) el driver de producción (postgres, con prepare: false) por la red, contra un Postgres
//             local en WASM que levanta tests/lib/postgres-local.mjs antes de cada archivo.
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const APP_DIR = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

// Las rutas de la API importan con el alias "@/": se resuelve a src/, como en Next.
register("./alias.mjs", import.meta.url);

/** Un pedido como los que recibe una ruta de la API, desde una IP dada (la que pone la plataforma). */
export async function pedido(url, { method = "POST", body, ip, headers = {} } = {}) {
  const { NextRequest } = await import("next/server");
  const h = new Headers({ "content-type": "application/json", ...headers });
  if (ip) h.set("x-real-ip", ip);
  return new NextRequest(url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** Lo que una prueba captura de la consola mientras corre fn. */
export async function capturarConsola(fn) {
  const lineas = [];
  const originales = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const k of Object.keys(originales)) console[k] = (...args) => lineas.push(args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack}` : String(a))).join(" "));
  try {
    return { resultado: await fn(), lineas };
  } finally {
    Object.assign(console, originales);
  }
}

/** El motor de la base de esta corrida. */
export const MOTOR = process.env.RUMBO_TEST_ENGINE ?? "sqlite";

export function entornoDePrueba() {
  process.chdir(APP_DIR);
  const datos = mkdtempSync(join(tmpdir(), "rumbo-prueba-"));
  process.env.RUMBO_DATA_DIR = datos;
  if (!["sqlite", "pglite", "postgres"].includes(MOTOR)) throw new Error(`RUMBO_TEST_ENGINE=${MOTOR}: tiene que ser sqlite, pglite o postgres`);
  process.env.RUMBO_REPO = MOTOR;
  if (MOTOR !== "sqlite") process.env.RUMBO_DATA_KEY = randomBytes(32).toString("base64");
  if (MOTOR === "pglite") process.env.RUMBO_PGLITE_DIR = "memory";
  if (MOTOR === "postgres" && !process.env.DATABASE_URL) {
    throw new Error("Con RUMBO_TEST_ENGINE=postgres hace falta el servidor local: node --import ./tests/lib/postgres-local.mjs (ver package.json, test:pg)");
  }
  process.env.RUMBO_MAILER = "dev";
  process.env.STELLAR_NETWORK = "testnet";
  // Que ninguna prueba hable con la red por accidente: sin llaves, cualquier operación falla enseguida.
  for (const name of ["STELLAR_SPONSOR_SECRET", "STELLAR_GATE_SECRET", "STELLAR_ISSUER_SECRET"]) delete process.env[name];
  // Los canales se fondean solos con friendbot: los prende solo la prueba que trae una red de mentira para ellos.
  process.env.STELLAR_CHANNELS = "1";
  // Y las cuentas de repuesto se crean solas: lo mismo.
  process.env.STELLAR_SPARE_ACCOUNTS = "0";
  process.on("exit", () => {
    try {
      rmSync(datos, { recursive: true, force: true });
    } catch {
      /* la base puede seguir abierta en Windows: queda en la carpeta temporal */
    }
  });
  return datos;
}

export function mananaALas9() {
  const bolivia = new Date(Date.now() - 4 * 60 * 60 * 1000 + 24 * 60 * 60 * 1000);
  return `${bolivia.toISOString().slice(0, 10)}T09:00:00-04:00`;
}

// Dos eventos creados en el mismo milisegundo tenían el mismo nombre en la dirección: el número los separa.
let eventos = 0;

/** Un evento con una entrada (gratis o paga), su contrato de mentira y, si se pide, un beneficio canjeable. */
export async function eventoDePrueba(repo, { slug = `prueba-${Date.now().toString(36)}-${++eventos}`, precio = 0, beneficio = true } = {}) {
  const event = await repo.createEvent({ slug, name: "Evento de prueba", startsAt: mananaALas9(), place: "Santa Cruz", organizerName: "La comunidad", contractId: "CPRUEBA" });
  const ticket = await repo.createTicketType({ eventId: event.id, name: precio ? "Con almuerzo" : "Inscripción", priceUsdc: precio, contractId: "CPRUEBA" });
  let lunch = null;
  if (beneficio) {
    lunch = await repo.createBenefit({ eventId: event.id, name: "Almuerzo", kind: "lunch", station: "Mesa del almuerzo" });
    await repo.linkBenefit(ticket.id, lunch.id, 0);
  }
  return { event, ticket, lunch };
}

/**
 * El QR de la credencial impresa de un pase, como lo lee un escáner: cada lectura viaja con su QR y el servidor
 * vuelve a comprobar la firma antes de registrarla. Firma con las llaves del evento (que las pruebas sí tienen).
 */
export async function qrImpreso(eventId, passId) {
  const { buildPrintedPayload } = await import("../../src/server/qr.ts");
  const { getEventQrKeys } = await import("../../src/server/qr-keys.ts");
  return buildPrintedPayload(passId, await getEventQrKeys(eventId));
}

/** Una persona con su pase activo (como si el contrato ya la hubiera inscripto) y los beneficios de su entrada. */
export async function paseDePrueba(repo, { event, ticket }, { name = "Ana Prueba", email, account } = {}) {
  const person = await repo.upsertPerson({ name, email: email ?? `${Math.random().toString(36).slice(2)}@example.com` });
  let pass = await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticket.id, status: "pending" });
  pass = await repo.updatePass(pass.id, { account: account ?? `G${Math.random().toString(36).slice(2).toUpperCase().padEnd(55, "A")}`, status: "active" });
  await repo.grantTicketBenefits(pass.id);
  return { person, pass };
}
