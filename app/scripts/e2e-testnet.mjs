// El flujo entero de Rumbo contra la red de prueba, con la app levantada, de punta a punta y por la API:
//   1. el evento de muestra (pnpm seed, sobre una base nueva) y las cuentas de prueba que esperan a quien se inscriba,
//   2. una persona se inscribe gratis y otra compra la entrada con almuerzo (10 USDC de prueba, el de Circle, comprado
//      en la red con XLM: la plata sale de su cuenta y llega a quien organiza y a Rumbo en la misma transacción),
//   3. cada una abre su credencial (la página, los datos y el SVG), y el enlace sin clave no abre,
//   4. el escáner, por su API: la puerta registra a las dos (y la segunda lectura dice "ya entró"), la mesa
//      del almuerzo canjea el de quien lo pagó, el segundo canje no pasa (ni en el escáner ni en el contrato)
//      y la inscripción gratis no lo incluye,
//   5. status(), attendees() e info() en la cadena, y el panel (contadores, dobles, contraste con la cadena,
//      el informe sin nombres y el CSV) dicen lo mismo,
//   6. la cuenta propia (Pollar): una llave local hace de la billetera de Pollar, sin cuenta en la red todavía.
//      Pide el desafío, lo firma según SEP-53, se inscribe gratis (la patrocinadora crea la cuenta), firma la
//      autorización de register en su "dispositivo" y el servidor la manda pagando la comisión; otra compra la
//      entrada con almuerzo (acepta el USDC de prueba, recibe saldo de prueba y autoriza buy), y la puerta deja
//      entrar a la primera. Un desafío, una autorización de otra llave y un pedido de firma usado no sirven.
// Deja la transcripción, con los ids de las transacciones, en demo/e2e-testnet.txt. La salida va en inglés.
//
//   pnpm verify                    (--auto) lo mismo, sin elegir nada: contra la app de este clon si está levantada
//                                  (pnpm demo o pnpm dev), y si no, la levanta y la baja. Prepara las llaves y los
//                                  contratos si faltan, y deja la transcripción en data/verify.txt, que git ignora
//   node scripts/e2e-testnet.mjs                  levanta su propio servidor (next dev) con una base nueva en data/e2e
//   node scripts/e2e-testnet.mjs --base http://127.0.0.1:3000 [--datos ./data]   usa un servidor ya levantado
//   --port 4410            el puerto del servidor propio
//   --salida demo/e2e-testnet.txt   dónde queda la transcripción (relativo a app/)
//   --slug hackaton-comunidad       el evento
//   --motor postgres       la base en Postgres en vez de SQLite: levanta un Postgres local (scripts/postgres-local.mjs,
//                          PGlite servido por la red), lo migra con pnpm db:migrate y corre el servidor, el seed y este
//                          script con RUMBO_REPO=postgres y el driver de producción. Con --base, el servidor ya levantado
//                          tiene que usar la misma DATABASE_URL.
//   --puerto-pg 4411       el puerto de ese Postgres local
//   --contratos nuevos     despliega para la corrida un contrato gratis y uno pago con el mismo WASM, las mismas cuentas y
//                          el mismo USDC de prueba que el despliegue de muestra, y apunta las entradas a esos: por si los de
//                          muestra (contracts/rumbo-pass/deploy/testnet.json, lo de siempre) se llenan, porque cada corrida
//                          gasta cupo. Solo con el servidor propio (con --base, el evento es el del servidor que ya está).
//
// Tarda entre dos y seis minutos según la red de prueba: cada inscripción, entrada y canje es una transacción.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { APP_DIR, loadEnv, readEnvFile } from "./lib/env.mjs";
import { pageText } from "./lib/page-text.mjs";
import { RequirementError, nextFreePort, portInUse, requireDependencies, requireNode, requireTestnet } from "./lib/requirements.mjs";

process.chdir(APP_DIR);

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SLUG = option("--slug", "hackaton-comunidad");
const AUTO = args.includes("--auto");
const SALIDA = join(APP_DIR, option("--salida", AUTO ? "data/verify.txt" : "demo/e2e-testnet.txt"));

/**
 * Con --auto: la dirección de la app de este clon, si está levantada, o null. pnpm demo deja la suya en data/demo.json;
 * pnpm dev usa el 3000. En ese puerto puede haber otra cosa, o la app de otro clon, que tiene otra base: es la de este
 * si las entradas que muestra son las que están en la base de acá.
 */
async function appDeEsteClon() {
  const entorno = { ...readEnvFile(), ...process.env };
  if (entorno.RUMBO_REPO && entorno.RUMBO_REPO !== "sqlite") return null;
  const archivo = join(APP_DIR, entorno.RUMBO_DATA_DIR || "./data", "rumbo.db");
  if (!existsSync(archivo)) return null;
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(archivo, { readOnly: true });
  let propias = [];
  try {
    propias = db.prepare("SELECT t.id FROM ticket_types t JOIN events e ON e.id = t.event_id WHERE e.slug = ?").all(SLUG).map((fila) => fila.id);
  } catch {
    /* una base a medio crear: no hay nada levantado sobre ella */
  } finally {
    db.close();
  }
  const candidatas = ["http://localhost:3000"];
  try {
    candidatas.unshift(JSON.parse(readFileSync(join(APP_DIR, "data", "demo.json"), "utf8")).base);
  } catch {
    /* no hay ninguna demo corriendo */
  }
  for (const base of new Set(candidatas)) {
    try {
      const res = await fetch(`${base}/api/evento/${SLUG}`, { signal: AbortSignal.timeout(60_000) });
      const { tickets } = await res.json();
      if (tickets.length > 0 && tickets.every((t) => propias.includes(t.id))) return base;
    } catch {
      /* no contesta, o no es Rumbo */
    }
  }
  return null;
}

let baseDada = option("--base", null);
let PORT = Number(option("--port", 4410));
try {
  requireNode();
  requireDependencies();
  await requireTestnet({ ...readEnvFile(), ...process.env });
  if (AUTO && !baseDada) baseDada = await appDeEsteClon();
  if (!baseDada && (await portInUse(PORT))) {
    const libre = await nextFreePort(PORT);
    if (!AUTO || args.includes("--port") || !libre) throw new RequirementError(`Port ${PORT} is already in use on this machine. Choose another one with --port${libre ? ` ${libre}` : ""}.`);
    PORT = libre;
  }
} catch (error) {
  console.error(`\n${error instanceof RequirementError ? error.message : error.stack}`);
  process.exit(1);
}
if (AUTO) {
  console.log(baseDada ? `Rumbo is already running at ${baseDada}: using it.\n` : "Rumbo is not running from this clone: starting it just for this, with a database of its own.\n");
  // Sin llaves todavía (un clon nuevo), o con otras: setup:dev hace solo lo que falta.
  if (!baseDada) {
    const setup = spawnSync(process.execPath, [join(APP_DIR, "scripts", "setup-dev.mjs"), "--from-demo"], { cwd: APP_DIR, stdio: "inherit" });
    if (setup.status !== 0) process.exit(1);
    console.log("");
  }
}

const servidorPropio = !baseDada;
const BASE = (baseDada ?? `http://127.0.0.1:${PORT}`).replace(/\/+$/, "");
const DATOS = option("--datos", servidorPropio ? "./data/e2e" : "./data");
const MOTOR = option("--motor", "sqlite");
const PUERTO_PG = Number(option("--puerto-pg", PORT + 1));
const CONTRATOS = servidorPropio ? option("--contratos", "muestra") : "muestra";
if (MOTOR !== "sqlite" && MOTOR !== "postgres") throw new Error(`--motor ${MOTOR}: it has to be sqlite or postgres`);
if (CONTRATOS !== "nuevos" && CONTRATOS !== "muestra") throw new Error(`--contratos ${CONTRATOS}: it has to be nuevos (new) or muestra (sample)`);

// La base y los correos del servidor y los de este script tienen que ser los mismos: se fija antes de cargar nada.
process.env.RUMBO_DATA_DIR = DATOS;
process.env.NEXT_PUBLIC_BASE_URL = BASE;
if (MOTOR === "postgres") process.env.RUMBO_REPO = "postgres";
loadEnv();

const { getRepo } = await import("../src/server/repo.ts");
const { getAccessKey } = await import("../src/server/evento/acceso.ts");
const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { formatStationCode } = await import("../src/lib/station-code.ts");
const { decideVerdict } = await import("../src/lib/escaner-api.ts");
const { verifyQrPayload, base64urlToBytes, bytesToBase64url, buildPrintedPayload } = await import("../src/server/qr.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { countSpares, fillSpares, refillBelow, spareTarget } = await import("../src/server/cuentas-listas.ts");
const { buildLivePayload } = await import("../src/lib/qr-live.ts");
const { WINDOW_SECONDS } = await import("../src/lib/qr-codec.ts");
const { CIRCLE_TEST_USDC, rumboPass, getBalance, getHorizon, getTestAsset, initialTestUsdc, readDeployInfo, fromStroops, accountExists, submitClassic } = await import("../src/server/stellar.ts");
const { sep53Digest } = await import("../src/server/cuenta-propia.ts");
const { rumboBadge } = await import("../src/server/insignia/contrato.ts");
const { Keypair, Networks, Operation, authorizeEntry, inspectAuthEntry, xdr } = await import("@stellar/stellar-sdk");

// ---------- La transcripción ----------

const lineas = [];
const t0 = Date.now();
const segundos = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const log = (texto = "") => {
  console.log(texto);
  lineas.push(texto);
};
const paso = (texto) => log(`\n> ${texto}  (${segundos()})`);
const fallas = [];
let comprobaciones = 0;
const check = (ok, texto) => {
  comprobaciones++;
  log(`  ${ok ? "ok   " : "FAIL "} ${texto}`);
  if (!ok) fallas.push(texto);
  return ok;
};
/** Lee algo de la red hasta que esté: el nodo que contesta puede ir atrás del que lo anotó. Si en veinte segundos no llegó, va lo último que dijo. */
const hasta = async (leer, llego) => {
  for (const tope = Date.now() + 20_000; ; await sleep(1000)) {
    const ahora = await leer();
    if (llego(ahora) || Date.now() > tope) return ahora;
  }
};
/** Las claves de acceso y la del panel no van a la transcripción. */
const sinClave = (url) => String(url).replace(/([?&]k=)[^&\s]+/g, "$1...");
/** Un código de puesto o el texto de un QR, tapados: las primeras cuatro letras y nada más (la transcripción es pública). */
const tapado = (texto) => `${String(texto ?? "").slice(0, 4)}...`;
const explorer = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
const transacciones = [];
const tx = (que, hash) => {
  transacciones.push({ que, hash });
  log(`  transaction: ${explorer(hash)}`);
};

function guardar() {
  mkdirSync(dirname(SALIDA), { recursive: true });
  writeFileSync(SALIDA, `${lineas.join("\n")}\n`, "utf8");
}

async function pedir(ruta, init = {}, ms = 180_000) {
  const res = await fetch(`${BASE}${ruta}`, { ...init, signal: AbortSignal.timeout(ms) });
  const tipo = res.headers.get("content-type") ?? "";
  const cuerpo = tipo.includes("json") ? await res.json() : await res.text();
  return { res, cuerpo, status: res.status };
}
const json = (ruta, body, extra = {}) => pedir(ruta, { method: "POST", headers: { "content-type": "application/json", ...extra.headers }, body: JSON.stringify(body) });

// ---------- El servidor ----------

let servidor = null;

async function esperarServidor(ms = 180_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < ms) {
    if (servidor && servidor.exitCode !== null) throw new Error(`the server stopped while starting (code ${servidor.exitCode}); see app/${relative(APP_DIR, logServidor).replace(/\\/g, "/")}`);
    try {
      const res = await fetch(`${BASE}/eventos`, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) return;
    } catch {
      /* todavía no levantó */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`the server did not answer at ${BASE} after ${ms / 1000} s`);
}

const logServidor = join(APP_DIR, DATOS, "servidor.log");

function levantarServidor() {
  const next = join(APP_DIR, "node_modules", "next", "dist", "bin", "next");
  const proc = spawn(process.execPath, [next, "dev", "-p", String(PORT)], {
    cwd: APP_DIR,
    env: { ...process.env, RUMBO_DATA_DIR: DATOS, NEXT_PUBLIC_BASE_URL: BASE },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  // Se escribe mientras corre: al apagarlo con taskkill /F el proceso no llega a avisar que terminó.
  writeFileSync(logServidor, "", "utf8");
  for (const stream of [proc.stdout, proc.stderr]) {
    stream.on("data", (chunk) => {
      try {
        appendFileSync(logServidor, chunk.toString(), "utf8");
      } catch {
        /* la carpeta ya no está */
      }
    });
  }
  return proc;
}

/** Cierra solo el servidor que levantó este script (y sus procesos hijos). */
function apagarServidor() {
  for (const proc of [servidor, postgres]) {
    if (!proc || proc.exitCode !== null) continue;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
    else proc.kill();
  }
}
process.on("SIGINT", () => {
  apagarServidor();
  process.exit(130);
});

// ---------- La base en Postgres (--motor postgres) ----------

let postgres = null;

/**
 * Levanta el Postgres local en su propio proceso (este script espera al seed con spawnSync, y un servidor en este
 * mismo proceso quedaría congelado mientras tanto), deja su DATABASE_URL y una RUMBO_DATA_KEY nueva (la base es
 * nueva) en el entorno que heredan el servidor y el seed, y lo migra con pnpm db:migrate, como a Supabase.
 */
async function levantarPostgres() {
  const proc = spawn(process.execPath, [join(APP_DIR, "scripts", "postgres-local.mjs"), "--datos", join(DATOS, "postgres"), "--puerto", String(PUERTO_PG)], {
    cwd: APP_DIR,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  postgres = proc;
  const url = await new Promise((resolve, reject) => {
    let salida = "";
    const plazo = setTimeout(() => reject(new Error(`the local Postgres did not start: ${salida.slice(-300)}`)), 60_000);
    for (const stream of [proc.stdout, proc.stderr]) {
      stream.on("data", (chunk) => {
        salida += chunk.toString();
        const match = /DATABASE_URL=(\S+)/.exec(salida);
        if (match) {
          clearTimeout(plazo);
          resolve(match[1]);
        }
      });
    }
    proc.on("exit", (code) => reject(new Error(`the local Postgres stopped (code ${code}): ${salida.slice(-300)}`)));
  });
  process.env.DATABASE_URL = url;
  process.env.RUMBO_DATA_KEY = randomBytes(32).toString("base64");
  const migrar = spawnSync(process.execPath, [join(APP_DIR, "scripts", "db-migrate.mjs")], { cwd: APP_DIR, env: process.env, encoding: "utf8" });
  for (const linea of `${migrar.stdout}${migrar.stderr}`.split(/\r?\n/).filter((l) => l.trim())) log(`  ${linea}`);
  check(migrar.status === 0, "pnpm db:migrate applied the Postgres migrations");
  return url;
}

// ---------- El flujo ----------

const stamp = Date.now().toString(36);
const gratis = { nombre: "Valeria Test", correo: `e2e-${stamp}-gratis@example.com` };
const almuerzo = { nombre: "Mateo Test", correo: `e2e-${stamp}-almuerzo@example.com` };

try {
  log(`Rumbo, the whole journey on the Stellar testnet. ${new Date().toISOString()}`);
  log(`Server: ${BASE} (${servidorPropio ? "started by this script" : "already running"}). Data: app/${DATOS.replace(/^\.\//, "")}.`);
  log(`Database: ${MOTOR === "postgres" ? "Postgres (RUMBO_REPO=postgres, the production driver with prepare: false)" : "SQLite (RUMBO_REPO=sqlite)"}.`);
  const deploy = readDeployInfo();
  if (deploy) {
    log(`Network: testnet. rumbo-pass contracts: free ${deploy.events.free?.contract ?? "(none)"}, paid ${deploy.events.paid?.contract ?? "(none)"}.`);
    log(`Test USDC: ${deploy.asset?.code}:${deploy.asset?.issuer} (contract ${deploy.asset?.contract}).`);
    log(
      deploy.asset?.issuer === CIRCLE_TEST_USDC.issuer
        ? "It is the USDC that Circle issues on the testnet. It is bought on the network with test XLM."
        : "It is a test USDC of this clone, because Circle's could not be bought when pnpm setup:dev ran.",
    );
  }

  if (servidorPropio) {
    paso(`A new database and a development server on port ${PORT}`);
    rmSync(join(APP_DIR, DATOS), { recursive: true, force: true });
    mkdirSync(join(APP_DIR, DATOS), { recursive: true });
    if (MOTOR === "postgres") {
      const url = await levantarPostgres();
      check(true, `the local Postgres answers at ${new URL(url).host}`);
    }
    servidor = levantarServidor();
    await esperarServidor();
    check(true, `the server answers at ${BASE}`);
  }

  // 1. El evento de muestra
  paso("The sample event (pnpm seed)");
  const seed = spawnSync(process.execPath, [join(APP_DIR, "scripts", "seed.mjs"), "--from-demo", "--lang", "en"], { cwd: APP_DIR, env: { ...process.env, RUMBO_DATA_DIR: DATOS }, encoding: "utf8" });
  for (const linea of `${seed.stdout}${seed.stderr}`.split(/\r?\n/).filter((l) => l.trim())) log(`  ${linea}`);
  check(seed.status === 0, "the seed finished well");
  const repo = getRepo();
  let event = await repo.getEventBySlug(SLUG);
  if (!event) throw new Error(`the event ${SLUG} does not exist`);

  if (CONTRATOS === "nuevos") {
    paso("Two new contracts for this run: the same WASM, the same accounts and the same test USDC as the deployment above");
    const { networkProvisioner } = await import("../src/server/kit/publicar.ts");
    const muestra = { gratis: deploy?.events.free, pago: deploy?.events.paid };
    const nuevos = {
      gratis: await networkProvisioner.deploy({ price: 0, capacity: 50, benefits: muestra.gratis?.benefits ?? 1, organizerAccount: event.organizerAccount }),
      pago: await networkProvisioner.deploy({ price: fromStroops(muestra.pago?.price ?? "100000000"), capacity: 50, benefits: muestra.pago?.benefits ?? 2, organizerAccount: event.organizerAccount }),
    };
    for (const ticket of await repo.listTicketTypes(event.id)) {
      const nuevo = ticket.contractId === muestra.gratis?.contract ? nuevos.gratis : ticket.contractId === muestra.pago?.contract ? nuevos.pago : null;
      if (nuevo) await repo.updateTicketType(ticket.id, { contractId: nuevo });
    }
    if (event.contractId === muestra.gratis?.contract) event = await repo.updateEvent(event.id, { contractId: nuevos.gratis });
    check(true, `free contract ${nuevos.gratis} and paid ${nuevos.pago}; the tickets of the event point to them`);
  }
  // El servidor las junta al publicar un evento, y este nace publicado.
  const listas = spareTarget();
  if (listas > 0) {
    paso("The test accounts that wait ready for whoever signs up, as when an event is published");
    await fillSpares(refillBelow(listas), listas);
    check((await countSpares()) > 0, `${await countSpares()} accounts are already on the testnet: nobody waits while theirs is created`);
  }
  const evento = await pedir(`/api/evento/${SLUG}`);
  check(evento.status === 200 && Array.isArray(evento.cuerpo.tickets), `GET /api/evento/${SLUG} returns the event "${evento.cuerpo.event?.name}"`);
  const entradaGratis = evento.cuerpo.tickets.find((t) => t.free);
  const entradaPaga = evento.cuerpo.tickets.find((t) => !t.free);
  check(Boolean(entradaGratis && entradaPaga), `there is a free ticket ("${entradaGratis?.name}") and a paid one ("${entradaPaga?.name}", ${entradaPaga?.priceUsdc} test USDC)`);
  const tickets = await repo.listTicketTypes(event.id);
  const contratoGratis = tickets.find((t) => t.id === entradaGratis.id)?.contractId ?? event.contractId;
  const contratoPago = tickets.find((t) => t.id === entradaPaga.id)?.contractId ?? event.contractId;
  const beneficios = await repo.listBenefits(event.id);
  const lunch = beneficios.find((b) => b.kind === "lunch");
  check(Boolean(lunch), `the catalog has the lunch ("${lunch?.name}")`);

  // 2. Las inscripciones
  const activo = getTestAsset();
  const saldo = async (cuenta) => Number((await getBalance(cuenta, activo.asset)) ?? 0);
  /** El saldo después de un pago. Horizon se entera unos segundos más tarde que la red. */
  const saldoCuando = (cuenta, llego) => hasta(() => saldo(cuenta), llego);
  const igualA = (esperado) => (ahora) => Math.abs(ahora - esperado) < 1e-6;
  // Quien organiza y Rumbo pueden cobrar otra entrada a la vez: pnpm demo todavía está armando su evento de muestra. Que esta compra
  // reparta justo lo que dice se comprueba aparte, en la transacción (reparto).
  const alMenos = (esperado) => (ahora) => ahora >= esperado - 1e-6;
  const elUsdc = activo.issuer === CIRCLE_TEST_USDC.issuer ? "Circle's test USDC" : "the test USDC of this clone";
  /** De dónde salió el USDC de una cuenta: el cambio por XLM en la red (o el envío de quien lo emite), leído de Horizon. */
  const deDonde = async (cuenta, quien) => {
    const { records } = await getHorizon().payments().forAccount(cuenta).order("desc").limit(20).call();
    const llego = records.find((r) => r.to === cuenta && r.asset_code === activo.code && r.asset_issuer === activo.issuer);
    if (!llego) return check(false, `${quien} got ${elUsdc} on the network`);
    const cambio = llego.type === "path_payment_strict_receive";
    check(true, cambio ? `${Number(llego.amount)} USDC cost ${Number(llego.source_amount)} test XLM on the testnet, paid by ${llego.from === cuenta ? "their own account" : "the sponsor account"}` : `the issuer of this clone sent ${Number(llego.amount)} test USDC`);
    tx(`${quien} ${cambio ? "gets" : "receives"} ${Number(llego.amount)} USDC${cambio ? ` for ${Number(llego.source_amount)} XLM (path payment)` : ""}`, llego.transaction_hash);
  };
  /** Lo que movió la compra, como lo ve cualquiera en el explorador: las dos partes, en el mismo activo y en la misma transacción. */
  const reparto = async (hash) => {
    // La compra se confirmó por el RPC, y Horizon puede tardar unos segundos en tenerla.
    let records = [];
    for (let i = 0; i < 10 && records.length === 0; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 1500));
      records = await getHorizon().operations().forTransaction(hash).call().then((page) => page.records, () => []);
    }
    const cambios = records.flatMap((r) => r.asset_balance_changes ?? []).filter((c) => c.type === "transfer" && c.asset_code === activo.code && c.asset_issuer === activo.issuer);
    const a = (cuenta) => Number(cambios.find((c) => c.to === cuenta)?.amount ?? 0);
    check(cambios.length === 2 && a(organizador) === precio - comision && a(tesoreria) === comision, `that transaction moves ${a(organizador)} to the organizer and ${a(tesoreria)} to Rumbo, both in ${elUsdc} (${activo.code}:${activo.issuer.slice(0, 4)}...${activo.issuer.slice(-4)})`);
  };
  const feeBps = deploy?.events.paid?.feeBps ?? 0;
  const precio = entradaPaga.priceUsdc;
  const comision = (precio * feeBps) / 10000;
  const organizador = deploy?.accounts.organizer ?? event.organizerAccount;
  const tesoreria = deploy?.accounts.treasury ?? null;
  const antes = { organizador: organizador ? await saldo(organizador) : null, tesoreria: tesoreria ? await saldo(tesoreria) : null };

  paso(`${gratis.nombre} registers for free with POST /api/evento/${SLUG}/inscripcion (it takes a test account and registers it in the contract)`);
  let inicio = Date.now();
  const r1 = await json(`/api/evento/${SLUG}/inscripcion`, { ticketTypeId: entradaGratis.id, name: gratis.nombre, email: gratis.correo, lang: "en" });
  check(r1.status === 201 && r1.cuerpo.status === "created", `the pass was created (${r1.status} ${JSON.stringify({ ...r1.cuerpo, url: sinClave(r1.cuerpo.url) })}) in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  const paseGratis = await repo.getPass(r1.cuerpo.passId);
  check(paseGratis?.status === "active" && Boolean(paseGratis.account), `pass ${paseGratis?.id} is active, with its account ${paseGratis?.account}`);
  if (paseGratis?.txHash) tx(`free registration of ${gratis.nombre} (register, pass number ${paseGratis.chainNumber})`, paseGratis.txHash);
  const claveGratis = await getAccessKey(paseGratis.id);
  // A una dirección nueva se le pide primero que la confirme. Recién ahí va el enlace.
  const suCorreo = () => readdirSync(join(APP_DIR, DATOS, "correos")).filter((f) => f.includes(gratis.correo)).sort().map((f) => readFileSync(join(APP_DIR, DATOS, "correos", f), "utf8"));
  const [pedido = ""] = suCorreo();
  const token = /\/confirmar\?lang=en#([\w-]{43})/.exec(pedido)?.[1];
  check(Boolean(token) && !pedido.includes("/p/"), `the first email to a new address only asks to confirm it, without the link. It was written to app/${DATOS.replace(/^\.\//, "")}/correos (in test mode no email goes out)`);
  // La primera visita compila la página, y mientras tanto next dev puede contestar otra cosa: se insiste, como quien recarga.
  let abierta = await pedir("/confirmar?lang=en");
  for (let i = 0; i < 5 && abierta.status !== 200; i++) {
    await sleep(2000);
    abierta = await pedir("/confirmar?lang=en");
  }
  check(abierta.status === 200 && suCorreo().length === 1, `opening that page confirms nothing by itself: mail filters open links on their own (${abierta.status}, ${suCorreo().length} email)`);
  const confirmado = await json("/api/confirmar", { token });
  check(confirmado.status === 200 && suCorreo().at(-1)?.includes(`/p/${paseGratis.id}?k=${encodeURIComponent(claveGratis)}`), "once confirmed, the email with the personal link is written");
  check((await json("/api/confirmar", { token })).status === 400, "that confirmation works only once");
  check(!/\bS[A-Z2-7]{55}\b/.test(suCorreo().join("\n")), "the emails carry no secret key");

  paso(`${almuerzo.nombre} buys the ticket with lunch: buy, with ${entradaPaga.priceUsdc} test USDC from their account`);
  inicio = Date.now();
  const r2 = await json(`/api/evento/${SLUG}/inscripcion`, { ticketTypeId: entradaPaga.id, name: almuerzo.nombre, email: almuerzo.correo, lang: "en" });
  check(r2.status === 201 && r2.cuerpo.status === "created" && r2.cuerpo.paid === true, `it was paid and the pass was created (${r2.status}) in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  const pasePago = await repo.getPass(r2.cuerpo.passId);
  check(pasePago?.status === "active" && Boolean(pasePago.account), `pass ${pasePago?.id} is active, with its account ${pasePago?.account}`);
  if (pasePago?.txHash) tx(`paid ticket of ${almuerzo.nombre} (buy, pass number ${pasePago.chainNumber})`, pasePago.txHash);
  const clavePago = await getAccessKey(pasePago.id);
  const inicial = Math.max(initialTestUsdc(), precio);
  const despues = {
    organizador: organizador ? await saldoCuando(organizador, alMenos(antes.organizador + precio - comision)) : null,
    tesoreria: tesoreria ? await saldoCuando(tesoreria, alMenos(antes.tesoreria + comision)) : null,
    comprador: await saldoCuando(pasePago.account, igualA(inicial - precio)),
  };
  if (antes.organizador !== null) {
    check(alMenos(antes.organizador + precio - comision)(despues.organizador), `the organizer received ${precio - comision} test USDC in the same transaction (from ${antes.organizador} to ${despues.organizador})`);
  }
  if (antes.tesoreria !== null) {
    check(alMenos(antes.tesoreria + comision)(despues.tesoreria), `Rumbo received its fee of ${comision} test USDC (${feeBps / 100}%) in the same transaction (from ${antes.tesoreria} to ${despues.tesoreria})`);
  }
  if (pasePago?.txHash && organizador && tesoreria) await reparto(pasePago.txHash);
  await deDonde(pasePago.account, almuerzo.nombre);
  check(Math.abs(despues.comprador - (inicial - precio)) < 1e-6, `the buyer has ${despues.comprador} test USDC left (they had ${inicial})`);
  const infoPago = await rumboPass.info(contratoPago);
  check(fromStroops(infoPago.price) === precio && infoPago.fee_bps === feeBps, `the paid contract charges ${fromStroops(infoPago.price)} test USDC with a ${infoPago.fee_bps / 100}% fee, and anyone can read that`);

  paso("The same email again: no second pass, and the link is sent again by email");
  const r3 = await json(`/api/evento/${SLUG}/inscripcion`, { ticketTypeId: entradaGratis.id, name: gratis.nombre, email: gratis.correo });
  check(r3.status === 200 && r3.cuerpo.status === "existing" && !r3.cuerpo.url, `the answer is "existing" and does not show the link (${r3.status})`);

  // 3. Las credenciales
  paso("Each person's pass: the page, the data and the SVG");
  const c1 = await pedir(`/api/pase/${paseGratis.id}?k=${encodeURIComponent(claveGratis)}`);
  check(c1.status === 200 && c1.cuerpo.person?.name === gratis.nombre && c1.cuerpo.paid === false && c1.cuerpo.checkedIn === false, `GET /api/pase/${paseGratis.id}: "${c1.cuerpo.person?.name}", pass ${c1.cuerpo.number} of ${c1.cuerpo.total}, registered`);
  check(c1.cuerpo.number === paseGratis.chainNumber && c1.cuerpo.number > 0, `the number on the pass is the one the contract gave (${paseGratis.chainNumber}): it can be checked, and it does not change`);
  const c2 = await pedir(`/api/pase/${pasePago.id}?k=${encodeURIComponent(clavePago)}`);
  check(c2.status === 200 && c2.cuerpo.paid === true && c2.cuerpo.benefits.some((b) => b.id === lunch.id && b.state === "pendiente"), `GET /api/pase/${pasePago.id}: paid ticket, with ${c2.cuerpo.benefits.length} benefits: ${c2.cuerpo.benefits.map((b) => b.name).join("; ")}. Lunch still to be redeemed`);
  // Quien se inscribió gratis muestra el QR que rota (lo arma su celular con lo que le dio la credencial); quien pagó, la credencial impresa.
  const qrGratis = () => buildLivePayload(c1.cuerpo.live, Date.now());
  const qrPago = c2.cuerpo.qr;
  log(`  QR on the phone of ${gratis.nombre} (it changes every ${WINDOW_SECONDS} s, ${(await qrGratis()).length} characters): ${tapado(await qrGratis())}`);
  log(`  fixed QR on the printed pass of ${almuerzo.nombre} (${qrPago.length} characters): ${tapado(qrPago)}`);
  check(c1.cuerpo.live?.passId === paseGratis.id && !("privateKey" in c1.cuerpo.live), "the pass hands over the key of that pass and nothing else");
  const pagina = await pedir(`/p/${paseGratis.id}?k=${encodeURIComponent(claveGratis)}`);
  check(pagina.status === 200 && pagina.cuerpo.includes(gratis.nombre) && pagina.cuerpo.includes("Descargar en SVG"), `the page /p/${paseGratis.id} shows the name and the download of the printed pass`);
  const listo = await pedir(`/e/${SLUG}/listo?pase=${pasePago.id}&k=${encodeURIComponent(clavePago)}`, { redirect: "manual" });
  check(listo.status === 307 && listo.res.headers.get("location")?.startsWith(`/p/${pasePago.id}?k=`), `an old confirmation link, /e/${SLUG}/listo, leads straight to the pass`);
  const svg = await pedir(`/api/pase/${paseGratis.id}/svg?k=${encodeURIComponent(claveGratis)}`);
  check(svg.status === 200 && svg.res.headers.get("content-type")?.startsWith("image/svg+xml") && svg.cuerpo.includes(gratis.nombre) && svg.cuerpo.includes("CREDENCIAL IMPRESA"), `the SVG to print downloads with the name and marked as printed (${Buffer.byteLength(svg.cuerpo)} bytes)`);
  check((await pedir(`/api/pase/${paseGratis.id}?k=${"A".repeat(22)}`)).status === 404, "with another key the pass is a 404");
  check((await pedir(`/p/${paseGratis.id}`)).status === 404, "without a key the page is a 404 (it does not tell whether the pass exists)");
  const desdeCasa = await json(`/api/pase/${paseGratis.id}/insignia`, { k: claveGratis });
  check(desdeCasa.status === 409 && desdeCasa.cuerpo.error === "outside", `${gratis.nombre} asks for the badge of the event from home: not yet, the door has not read them (${desdeCasa.status})`);

  // 4. El panel: la clave de organizador y los códigos de puesto
  paso("The organizer's panel: the key, the station codes and the counters before the event");
  const clavePanel = await getOrCreateOrganizerKey(event.id);
  await ensureStationCodes(event, repo);
  check((await pedir(`/api/admin/${SLUG}`)).status === 401, `GET /api/admin/${SLUG} without a key: 401`);
  const panel0 = await pedir(`/api/admin/${SLUG}?k=${clavePanel}`);
  check(panel0.status === 200 && panel0.cuerpo.counters?.issued >= 2 && (!servidorPropio || panel0.cuerpo.counters?.checkedIn === 0), `with the key: ${panel0.cuerpo.counters?.issued} passes, ${panel0.cuerpo.counters?.checkedIn} checked in, lunches ${panel0.cuerpo.counters?.lunch?.redeemed} of ${panel0.cuerpo.counters?.lunch?.granted}`);
  const puertaCode = panel0.cuerpo.stations?.find((s) => s.kind === "gate")?.code;
  const almuerzoCode = panel0.cuerpo.stations?.find((s) => s.kind === "benefit" && s.benefitId === lunch.id)?.code;
  check(Boolean(puertaCode && almuerzoCode), `station codes: door ${tapado(puertaCode)}, lunch table ${tapado(almuerzoCode)} (twelve characters each, masked here)`);

  // 5. El escáner en la puerta
  paso("The scanner at the door (POST /api/scan/open with the door code): it decides without a network and then syncs");
  check((await json("/api/scan/open", { code: "ZZZZ-ZZZZ" })).status === 401, "a code that belongs to no station: 401");
  const puerta = await json("/api/scan/open", { code: formatStationCode(puertaCode).toLowerCase(), scannerId: "e2e-puerta" });
  check(puerta.status === 200 && puerta.cuerpo.station?.kind === "gate" && puerta.cuerpo.passes.length >= 2, `the door opens (typed in lower case and with hyphens) and downloads the event's public key and ${puerta.cuerpo.passes.length} passes`);
  check(puerta.cuerpo.key === undefined && typeof puerta.cuerpo.publicKey === "string", "the scanner gets a public key, not a shared secret");
  // La ficha de sesión: desde acá el escáner sincroniza con ella y no con el código (el freno de códigos es solo de open).
  const sesionPuerta = puerta.cuerpo.session?.token;
  check(typeof sesionPuerta === "string" && sesionPuerta.length > 40, `opening the station gives a signed session token, which expires on ${puerta.cuerpo.session?.expiresAt}`);
  const clavePublica = base64urlToBytes(puerta.cuerpo.publicKey);
  const llavesDelEvento = await getEventQrKeys(event.id);
  check(clavePublica.length === 32 && bytesToBase64url(llavesDelEvento.publicKey) === puerta.cuerpo.publicKey, "it is the public key of the event (32 bytes)");
  const textoPuerta = JSON.stringify(puerta.cuerpo);
  check(
    !textoPuerta.includes(bytesToBase64url(llavesDelEvento.privateKey)) && !textoPuerta.includes(bytesToBase64url(llavesDelEvento.credentialRoot)),
    "nothing the scanner downloads can be used to forge passes: neither the private key of the event nor the root of the passes",
  );
  const verifica = (qr, ahora = Date.now()) => verifyQrPayload(qr, clavePublica, ahora);
  const paseEn = (snapshot, id) => snapshot.passes.find((p) => p.id === id);
  const vivo = await verifica(await qrGratis());
  const impreso = await verifica(qrPago);
  check(vivo.ok && vivo.via === "live" && impreso.ok && impreso.via === "printed", "both passes carry a valid signature: the one on the phone (it rotates) and the printed one (fixed)");
  const alterado = (await qrGratis()).replace(/.$/, (c) => (c === "A" ? "B" : "A"));
  check(!(await verifica(alterado)).ok && decideVerdict(await verifica(alterado), puerta.cuerpo.station, undefined, undefined).kind === "no", "a pass with one character changed is refused");
  const captura = await verifica(await qrGratis(), Date.now() + 3 * WINDOW_SECONDS * 1000);
  check(!captura.ok && captura.reason === "expired", `an old screenshot (${3 * WINDOW_SECONDS} s old) is refused: the QR has expired`);
  const anterior = await verifica(await qrGratis(), Date.now() + WINDOW_SECONDS * 1000);
  check(anterior.ok, "but the previous window is accepted (the clock of the phone can be a little behind)");
  const v1 = decideVerdict(vivo, puerta.cuerpo.station, paseEn(puerta.cuerpo, paseGratis.id), undefined);
  const v2 = decideVerdict(impreso, puerta.cuerpo.station, paseEn(puerta.cuerpo, pasePago.id), undefined);
  check(v1.kind === "ok" && v1.action === "checkin" && v1.name === gratis.nombre && v1.via === undefined, `${gratis.nombre}: green, comes in`);
  check(v2.kind === "ok" && v2.action === "checkin" && v2.name === almuerzo.nombre && v2.via === "printed", `${almuerzo.nombre}: green, comes in, and the verdict says that it is the printed pass`);
  const ahora = () => new Date().toISOString();
  const local = { checkedInAt: ahora(), redeemed: {} };
  const v1b = decideVerdict(await verifica(await qrGratis()), puerta.cuerpo.station, paseEn(puerta.cuerpo, paseGratis.id), local);
  check(v1b.kind === "already" && v1b.action === "checkin", `${gratis.nombre} again, before syncing: yellow, already in (the local queue knows)`);

  inicio = Date.now();
  // Cada lectura viaja con el QR que se leyó: el servidor vuelve a comprobar la firma antes de registrarla.
  const items = [
    { clientId: `e2e-${stamp}-entrada-1`, action: "checkin", passId: paseGratis.id, benefitId: null, scannedAt: ahora(), scannerId: "e2e-puerta", qr: await qrGratis() },
    { clientId: `e2e-${stamp}-entrada-2`, action: "checkin", passId: pasePago.id, benefitId: null, scannedAt: ahora(), scannerId: "e2e-puerta", qr: qrPago },
  ];
  const sync1 = await json("/api/scan/sync", { token: sesionPuerta, items });
  const resultados1 = sync1.cuerpo.results ?? [];
  check(sync1.status === 200 && resultados1.length === 2 && resultados1.every((r) => r.status === "synced" && r.txHash), `the queue synced with the session token: both check-ins reached the contract in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  for (const r of resultados1) {
    const item = items.find((i) => i.clientId === r.clientId);
    if (r.txHash) tx(`check-in of ${item?.passId === paseGratis.id ? gratis.nombre : almuerzo.nombre} (check_in, signed by the door, paid by the server)`, r.txHash);
  }
  check(Boolean(paseEn(sync1.cuerpo.snapshot, paseGratis.id)?.checkedInAt), "the fresh snapshot of the event already says that they are in");
  const repetir = await json("/api/scan/sync", { token: sesionPuerta, items: [{ ...items[0], clientId: `e2e-${stamp}-entrada-1-otro-puesto` }] });
  check(repetir.cuerpo.results?.[0]?.status === "duplicate", `the same check-in from another station that did not know: the contract refuses it (${repetir.cuerpo.results?.[0]?.error}) and it is kept as a double to review`);
  const mismo = await json("/api/scan/sync", { code: puertaCode, items: [items[0]] });
  check(mismo.cuerpo.results?.[0]?.status === "synced" && mismo.cuerpo.results?.[0]?.txHash === resultados1[0].txHash, "retrying the same record (same clientId, this time with the station code) duplicates nothing");
  const fuera = await json("/api/scan/sync", { token: sesionPuerta, items: [{ clientId: `e2e-${stamp}-fuera`, action: "redeem", passId: pasePago.id, benefitId: lunch.id, scannedAt: ahora(), scannerId: "e2e-puerta", qr: qrPago }] });
  check(fuera.cuerpo.results?.[0]?.status === "rejected", "a redemption sent with the session of the door is refused: each station does its own job");
  const sinQr = await json("/api/scan/sync", { token: sesionPuerta, items: [{ clientId: `e2e-${stamp}-sin-qr`, action: "checkin", passId: pasePago.id, benefitId: null, scannedAt: ahora(), scannerId: "e2e-puerta" }] });
  check(sinQr.cuerpo.results?.[0]?.status === "rejected", "a check-in without the QR that was read is refused: a station code alone cannot check in someone who never came");

  // 6. La mesa del almuerzo
  paso("The lunch table: each lunch is redeemed only once");
  const mesa = await json("/api/scan/open", { code: almuerzoCode, scannerId: "e2e-mesa" });
  check(mesa.status === 200 && mesa.cuerpo.station?.kind === "benefit" && mesa.cuerpo.station.id === lunch.id, `the table opens as its own station, "${mesa.cuerpo.station?.name}"`);
  const sesionMesa = mesa.cuerpo.session?.token;
  const enLaMesa = paseEn(mesa.cuerpo, paseGratis.id);
  check(enLaMesa?.benefits.length === 0 && (enLaMesa.diet ?? null) === null && !JSON.stringify(mesa.cuerpo.passes).includes("prize"), "the table only downloads what it needs from each pass: its own benefit, without the diet of those who do not eat there or the other benefits");
  const v3 = decideVerdict(await verifica(await qrGratis()), mesa.cuerpo.station, paseEn(mesa.cuerpo, paseGratis.id), undefined);
  check(v3.kind === "no" && v3.reason === "not_included", `${gratis.nombre} (free registration): refused, the ticket does not include lunch`);
  const v4 = decideVerdict(await verifica(qrPago), mesa.cuerpo.station, paseEn(mesa.cuerpo, pasePago.id), undefined);
  check(v4.kind === "ok" && v4.action === "redeem", `${almuerzo.nombre}: green, gets the lunch`);
  inicio = Date.now();
  const canje = { clientId: `e2e-${stamp}-almuerzo-1`, action: "redeem", passId: pasePago.id, benefitId: lunch.id, scannedAt: ahora(), scannerId: "e2e-mesa", qr: qrPago };
  const sync2 = await json("/api/scan/sync", { token: sesionMesa, items: [canje] });
  const canjeado = sync2.cuerpo.results?.[0];
  check(sync2.status === 200 && canjeado?.status === "synced" && canjeado.txHash, `the redemption reached the contract in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  if (canjeado?.txHash) tx(`lunch of ${almuerzo.nombre} (redeem, signed by the door)`, canjeado.txHash);
  const v5 = decideVerdict(await verifica(qrPago), sync2.cuerpo.snapshot.station, paseEn(sync2.cuerpo.snapshot, pasePago.id), undefined);
  check(v5.kind === "already" && v5.action === "redeem", `${almuerzo.nombre} again: yellow, already redeemed (the scanner decides by itself, without sending anything)`);
  const segundo = await json("/api/scan/sync", { token: sesionMesa, items: [{ ...canje, clientId: `e2e-${stamp}-almuerzo-2` }] });
  check(segundo.cuerpo.results?.[0]?.status === "duplicate", `and if another station sends it anyway, the contract refuses it (${segundo.cuerpo.results?.[0]?.error})`);
  const sinAlmuerzo = await json("/api/scan/sync", { token: sesionMesa, items: [{ ...canje, clientId: `e2e-${stamp}-almuerzo-gratis`, passId: paseGratis.id, qr: await qrGratis() }] });
  check(sinAlmuerzo.cuerpo.results?.[0]?.status === "rejected", "a redemption for someone who does not have that benefit is refused by the server");

  // 7. La cadena
  paso("The chain: status(), attendees() and info() of each contract");
  const s1 = await hasta(() => rumboPass.status(contratoGratis, paseGratis.account), (s) => s.checked_in);
  const s2 = await hasta(() => rumboPass.status(contratoPago, pasePago.account), (s) => s.redeemed.length > 0);
  check(s1.has_pass && s1.number === paseGratis.chainNumber && s1.checked_in && s1.redeemed.length === 0, `${gratis.nombre}: pass ${s1.number}, checked in, nothing redeemed (${JSON.stringify(s1)})`);
  check(s2.has_pass && s2.number === pasePago.chainNumber && s2.checked_in && s2.redeemed.length === 1, `${almuerzo.nombre}: pass ${s2.number}, checked in, lunch redeemed (${JSON.stringify(s2)})`);
  const quienesEntraron = (contrato, cuenta) => hasta(() => rumboPass.attendees(contrato), (lista) => lista.includes(cuenta));
  const [a1, a2] = await Promise.all([quienesEntraron(contratoGratis, paseGratis.account), quienesEntraron(contratoPago, pasePago.account)]);
  check(a1.includes(paseGratis.account) && a2.includes(pasePago.account), `attendees() of each contract includes who came in (${a1.length} and ${a2.length} accounts in all, counting other runs)`);
  const infoGratis = await rumboPass.info(contratoGratis);
  log(`  info(): the free contract has issued ${infoGratis.issued} passes and has ${infoGratis.checked_in} check-ins; the paid one has issued ${infoPago.issued} (this run included)`);

  // 7b. La insignia de haber estado
  paso(`The badge of having been there: the contract asks the door, and gives it to ${gratis.nombre}`);
  inicio = Date.now();
  const insignia = await hasta(() => json(`/api/pase/${paseGratis.id}/insignia`, { k: claveGratis }), ({ cuerpo }) => cuerpo.state === "ready");
  const suya = insignia.cuerpo.badge;
  check(insignia.status === 200 && suya?.number === paseGratis.chainNumber && suya.canMove, `badge ${suya?.number}, the number of the pass, in ${((Date.now() - inicio) / 1000).toFixed(0)} s (contract ${suya?.contract})`);
  if (/\/tx\/[0-9a-f]{64}$/.test(suya?.checkUrl ?? "")) tx(`badge of ${gratis.nombre} (claim, signed by nobody)`, suya.checkUrl.split("/").at(-1));
  const enLaRed = await hasta(() => rumboBadge.badge(suya.contract, suya.number), (b) => b !== null);
  check(enLaRed?.attendee === paseGratis.account && enLaRed.owner === paseGratis.account, "the network says that it belongs to the account that came in");
  const otraMas = await json(`/api/pase/${paseGratis.id}/insignia`, { k: claveGratis });
  check(JSON.stringify(otraMas.cuerpo.badge) === JSON.stringify(suya), "asking again gives the same one, without another transaction");
  const ficha = await pedir(`/api/insignia/${suya.contract}/${suya.number}`);
  check(ficha.status === 200 && ficha.cuerpo.image && !JSON.stringify(ficha.cuerpo).includes(gratis.nombre), `the card that a wallet reads is there, and it does not say the name: "${ficha.cuerpo.name}"`);
  const dibujo = await fetch(`${BASE}/api/insignia/${suya.contract}/${suya.number}/imagen`, { signal: AbortSignal.timeout(60_000) });
  check(dibujo.status === 200 && dibujo.headers.get("content-type") === "image/png", "and so is its picture");
  const billetera = Keypair.random().publicKey();
  const llevada = await json(`/api/pase/${paseGratis.id}/insignia/billetera`, { k: claveGratis, wallet: billetera });
  check(llevada.status === 200 && llevada.cuerpo.badge?.wallet === billetera, `they take it to a wallet of their own (${billetera.slice(0, 4)}...${billetera.slice(-4)})`);
  check((await hasta(() => rumboBadge.badge(suya.contract, suya.number), (b) => b?.owner === billetera))?.owner === billetera, "and the network says so");
  const otraBilletera = await json(`/api/pase/${paseGratis.id}/insignia/billetera`, { k: claveGratis, wallet: Keypair.random().publicKey() });
  check(otraBilletera.status === 409 && otraBilletera.cuerpo.error === "moved", `it moves only once (${otraBilletera.status} ${otraBilletera.cuerpo.error})`);

  // 8. El panel después del evento
  paso("The panel afterwards: the counters, the doubles and the comparison with the chain");
  const panel1 = await pedir(`/api/admin/${SLUG}?k=${clavePanel}`);
  const c = panel1.cuerpo.counters;
  const mio = (id) => panel1.cuerpo.passes.find((p) => p.id === id);
  check(mio(paseGratis.id)?.status === "checked_in" && mio(pasePago.id)?.status === "checked_in", "both passes are listed as checked in");
  check(mio(pasePago.id)?.benefits.some((b) => b.benefitId === lunch.id && b.redeemed), `the lunch of ${almuerzo.nombre} is listed as redeemed`);
  check(panel1.cuerpo.duplicates.length >= 2, `doubles to review: ${panel1.cuerpo.duplicates.length} (the repeated check-in and the repeated redemption)`);
  log(`  counters: ${c.issued} passes (${c.pending} waiting for payment), ${c.checkedIn} checked in, lunches ${c.lunch.redeemed} of ${c.lunch.granted}, prizes ${c.prizes.redeemed} of ${c.prizes.granted}; waiting to sync ${panel1.cuerpo.pendingSync}`);
  if (servidorPropio) {
    check(c.issued === 2 && c.checkedIn === 2 && c.lunch.granted === 1 && c.lunch.redeemed === 1 && panel1.cuerpo.pendingSync === 0, "with the new database: 2 passes, 2 checked in, 1 lunch of 1, nothing waiting to sync");
  }

  inicio = Date.now();
  const cadena = await json(`/api/admin/${SLUG}/cadena?k=${clavePanel}`, {});
  const sync = cadena.cuerpo.sync;
  check(cadena.status === 200 && sync, `POST /api/admin/${SLUG}/cadena compared ${sync?.passesChecked} passes in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  if (sync) {
    for (const ct of sync.contracts) log(`  ${ct.label}: ${ct.issued} passes and ${ct.checkedIn} check-ins on the chain, ${ct.knownAttendees} from this database${ct.error ? ` (error: ${ct.error})` : ""}`);
    const misDiferencias = sync.mismatches.filter((m) => m.passId === paseGratis.id || m.passId === pasePago.id);
    check(misDiferencias.length === 0 && sync.checkInsAdded === 0 && sync.redemptionsAdded === 0, `the chain had nothing that the database did not know (check-ins added: ${sync.checkInsAdded}; redemptions added: ${sync.redemptionsAdded}; differences in these passes: ${misDiferencias.length})`);
    const conocidos = sync.contracts.reduce((n, ct) => n + ct.knownAttendees, 0);
    const d = cadena.cuerpo.state.counters;
    if (servidorPropio) {
      check(sync.mismatches.length === 0 && sync.pendingSync === 0 && conocidos === d.checkedIn, `the numbers match: ${d.checkedIn} checked in according to the panel and ${conocidos} according to the chain, with no differences and nothing pending`);
    } else {
      log(`  panel: ${d.checkedIn} checked in; chain: ${conocidos} accounts of this event checked in; differences ${sync.mismatches.length}, waiting to sync ${sync.pendingSync}`);
    }
    check(d.issued === c.issued && d.checkedIn === c.checkedIn && d.lunch.redeemed === c.lunch.redeemed, "the counters did not change with the comparison: the database already said the same as the chain");
  }

  paso("The report for the sponsor and the CSV for the organizer");
  const entrar = await fetch(`${BASE}/api/admin/${SLUG}/entrar?k=${clavePanel}&next=informe`, { redirect: "manual" });
  const cookie = entrar.headers.get("set-cookie")?.split(";")[0] ?? "";
  check(entrar.status === 303 && cookie.startsWith(`rumbo.panel.${SLUG}=`), "entering with the key leaves the cookie of the panel and goes on to the report");
  const informe = await pedir(`/admin/${SLUG}/informe?lang=en`, { headers: { cookie } });
  const renglon = `${lunch.name} ${c.lunch.redeemed} of ${c.lunch.granted}`;
  check(informe.status === 200 && pageText(informe.cuerpo).includes(renglon), `the report says "${renglon}"`);
  // Los textos de la app viajan en cada página, con su correo de ejemplo: se buscan los datos de estas personas, no cualquier correo.
  const datos = [gratis, almuerzo].flatMap((persona) => [persona.nombre, persona.correo]);
  check(datos.every((dato) => !informe.cuerpo.includes(dato)), "the report has no names and no emails");
  const csv = await pedir(`/api/admin/${SLUG}/csv`, { headers: { cookie: `${cookie}; rumbo.lang=en` } });
  check(csv.status === 200 && csv.cuerpo.includes(gratis.correo) && csv.cuerpo.includes(almuerzo.correo) && csv.cuerpo.includes("Checked in"), `the CSV for the organizer does have the ${csv.cuerpo.trim().split(/\r?\n/).length - 1} people, with their email and status`);

  // 9. La cuenta propia: una llave local hace de la billetera de Pollar (lo que en el navegador firma Pollar)
  const propia = { nombre: "Lucía Test", correo: `e2e-${stamp}-propia@example.com`, llave: Keypair.random() };
  const propiaPaga = { nombre: "Tomás Test", correo: `e2e-${stamp}-propia-paga@example.com`, llave: Keypair.random() };
  /** El desafío del servidor, firmado según SEP-53 por la llave: lo que hace client.stellar.sep53.signMessage. */
  const probarCuenta = async (llave) => {
    const d = await json("/api/cuenta/desafio", { publicKey: llave.publicKey(), lang: "en" });
    const firma = d.cuerpo.message ? Buffer.from(llave.sign(sep53Digest(d.cuerpo.message))).toString("base64") : "";
    return { status: d.status, wallet: { provider: "pollar", publicKey: llave.publicKey(), challengeId: d.cuerpo.challengeId, signature: firma } };
  };
  /** La autorización firmada por la llave: lo que hace client.signAuthEntry(entry, { validUntilLedger }). */
  const autorizar = async (cuerpo, llave) => (await authorizeEntry(xdr.SorobanAuthorizationEntry.fromXdr(cuerpo.authEntry, "base64"), llave, cuerpo.validUntilLedger, Networks.TESTNET)).toXdr("base64");
  const inscribirPropia = (persona, entrada, wallet) => json(`/api/evento/${SLUG}/inscripcion`, { ticketTypeId: entrada.id, name: persona.nombre, email: persona.correo, lang: "en", wallet });
  const firmar = (requestId, signedAuthEntry) => json(`/api/evento/${SLUG}/inscripcion/firma`, { requestId, signedAuthEntry, lang: "en" });

  paso(`${propia.nombre} registers for free with their own account: a local key plays the part of the Pollar wallet, and the account does not exist on the network yet`);
  check(!(await accountExists(propia.llave.publicKey())), `the account ${propia.llave.publicKey()} does not exist on the network`);
  const prueba1 = await probarCuenta(propia.llave);
  check(prueba1.status === 201 && Boolean(prueba1.wallet.challengeId), "POST /api/cuenta/desafio gives a single-use challenge, and the key signs it as SEP-53 says");
  inicio = Date.now();
  const w1 = await inscribirPropia(propia, entradaGratis, prueba1.wallet);
  check(w1.status === 202 && w1.cuerpo.status === "needs_signature" && w1.cuerpo.fn === "register", `the registration returns the authorization of register, to be signed on the device (${w1.status}, in ${((Date.now() - inicio) / 1000).toFixed(0)} s)`);
  check(await hasta(() => accountExists(propia.llave.publicKey()), Boolean), "the sponsor account created it on the network, because the wallet had not done it yet");
  const tipoCredencial = w1.cuerpo.authEntry ? inspectAuthEntry(xdr.SorobanAuthorizationEntry.fromXdr(w1.cuerpo.authEntry, "base64")).credentialType : null;
  check(tipoCredencial === "address", `what is given to sign uses the credentials from before CAP-71 (${tipoCredencial}), which every wallet understands`);
  check(!JSON.stringify(w1.cuerpo).includes("@example.com") && !JSON.stringify(w1.cuerpo).includes(propia.nombre), "what is given to sign has neither the name nor the email");
  const otraVez = await inscribirPropia(propia, entradaGratis, prueba1.wallet);
  check(otraVez.status === 401 && otraVez.cuerpo.error === "wallet_invalid", `the same challenge a second time does not work (${otraVez.status} ${otraVez.cuerpo.error})`);
  const ajena = await firmar(w1.cuerpo.requestId, await autorizar(w1.cuerpo, Keypair.random()));
  check(ajena.status === 400 && ajena.cuerpo.error === "signature_invalid", `an authorization signed by another key is not sent (${ajena.status} ${ajena.cuerpo.error})`);
  const usada = await firmar(w1.cuerpo.requestId, await autorizar(w1.cuerpo, propia.llave));
  check(usada.status === 410 && usada.cuerpo.error === "signature_expired", `and that signing request is over: it has to start again (${usada.status} ${usada.cuerpo.error})`);
  const w1b = await inscribirPropia(propia, entradaGratis, (await probarCuenta(propia.llave)).wallet);
  check(w1b.status === 202 && w1b.cuerpo.status === "needs_signature", "again, with another challenge: another authorization to sign");
  inicio = Date.now();
  const f1 = await firmar(w1b.cuerpo.requestId, await autorizar(w1b.cuerpo, propia.llave));
  check(f1.status === 201 && f1.cuerpo.status === "created", `with the signature of their key, the pass was created (${f1.status}) in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  const pasePropio = f1.cuerpo.passId ? await repo.getPass(f1.cuerpo.passId) : null;
  check(pasePropio?.status === "active" && pasePropio.account === propia.llave.publicKey(), `pass ${pasePropio?.id} is active in their own account ${pasePropio?.account}`);
  if (pasePropio?.txHash) tx(`free registration of ${propia.nombre} with their own account (register, authorized by their key, paid by the server, pass number ${pasePropio.chainNumber})`, pasePropio.txHash);
  const ligada = pasePropio ? await repo.getWalletLink(pasePropio.personId) : null;
  check(ligada?.provider === "pollar" && ligada.publicKey === propia.llave.publicKey(), "the person is linked to that account, with pollar as the provider");
  check(pasePropio !== null && (await repo.getDevAccount(pasePropio.personId)) === null, "the server stored no key of this person");
  const enCadena = await hasta(() => rumboPass.status(contratoGratis, propia.llave.publicKey()), (s) => s.has_pass);
  check(enCadena.has_pass && enCadena.number === pasePropio?.chainNumber, `status() of their own account: pass ${enCadena.number}`);
  const firmaRepetida = await firmar(w1b.cuerpo.requestId, await autorizar(w1b.cuerpo, propia.llave));
  check(firmaRepetida.status === 410, "sending the same authorization again does nothing");

  paso(`${propiaPaga.nombre} buys the ticket with lunch from their own account: accepts the test USDC, receives a test balance and authorizes buy`);
  const w2 = await inscribirPropia(propiaPaga, entradaPaga, (await probarCuenta(propiaPaga.llave)).wallet);
  check(w2.status === 202 && w2.cuerpo.status === "needs_trustline" && w2.cuerpo.asset?.issuer === activo.issuer, `first the account has to accept the test USDC (${w2.cuerpo.status} ${w2.cuerpo.asset?.code})`);
  // Lo que en el navegador hace client.setTrustline: la cuenta firma su línea de confianza; acá la comisión la paga la patrocinadora.
  const linea = await submitClassic([Operation.changeTrust({ asset: activo.asset, source: propiaPaga.llave.publicKey() })], [propiaPaga.llave]);
  tx(`${propiaPaga.nombre} accepts the test USDC (changeTrust, signed by their key)`, linea.hash);
  const antesPropia = { organizador: organizador ? await saldo(organizador) : null, tesoreria: tesoreria ? await saldo(tesoreria) : null };
  inicio = Date.now();
  const w3 = await inscribirPropia(propiaPaga, entradaPaga, (await probarCuenta(propiaPaga.llave)).wallet);
  check(w3.status === 202 && w3.cuerpo.status === "needs_signature" && w3.cuerpo.fn === "buy", `with the trustline, the authorization of buy to sign (${w3.cuerpo.status}, in ${((Date.now() - inicio) / 1000).toFixed(0)} s)`);
  // El de Circle lo compra la patrocinadora, que le manda lo justo; uno propio lo manda su emisor, como a cualquiera.
  const recibido = await saldoCuando(propiaPaga.llave.publicKey(), (ahora) => ahora >= precio);
  check(recibido >= precio, `the account received ${recibido} test USDC to pay with`);
  await deDonde(propiaPaga.llave.publicKey(), propiaPaga.nombre);
  inicio = Date.now();
  const f2 = await firmar(w3.cuerpo.requestId, await autorizar(w3.cuerpo, propiaPaga.llave));
  check(f2.status === 201 && f2.cuerpo.paid === true, `it was paid and the pass was created (${f2.status}) in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  const pasePropioPago = f2.cuerpo.passId ? await repo.getPass(f2.cuerpo.passId) : null;
  check(pasePropioPago?.status === "active" && pasePropioPago.account === propiaPaga.llave.publicKey(), `pass ${pasePropioPago?.id} is active in their own account`);
  if (pasePropioPago?.txHash) tx(`paid ticket of ${propiaPaga.nombre} with their own account (buy, authorized by their key, pass number ${pasePropioPago.chainNumber})`, pasePropioPago.txHash);
  const despuesPropia = {
    organizador: organizador ? await saldoCuando(organizador, alMenos(antesPropia.organizador + precio - comision)) : null,
    tesoreria: tesoreria ? await saldoCuando(tesoreria, alMenos(antesPropia.tesoreria + comision)) : null,
    comprador: await saldoCuando(propiaPaga.llave.publicKey(), igualA(recibido - precio)),
  };
  if (antesPropia.organizador !== null) check(alMenos(antesPropia.organizador + precio - comision)(despuesPropia.organizador), `the organizer received ${precio - comision} test USDC in the same transaction`);
  if (antesPropia.tesoreria !== null) check(alMenos(antesPropia.tesoreria + comision)(despuesPropia.tesoreria), `Rumbo received its fee of ${comision} test USDC`);
  if (pasePropioPago?.txHash && organizador && tesoreria) await reparto(pasePropioPago.txHash);
  check(Math.abs(despuesPropia.comprador - (recibido - precio)) < 1e-6, `${propiaPaga.nombre} has ${despuesPropia.comprador} test USDC left`);

  paso(`The door lets ${propia.nombre} in: check_in is signed by the door, as with any pass`);
  inicio = Date.now();
  const entradaPropia = { clientId: `e2e-${stamp}-entrada-propia`, action: "checkin", passId: pasePropio?.id, benefitId: null, scannedAt: new Date().toISOString(), scannerId: "e2e-puerta", qr: pasePropio ? buildPrintedPayload(pasePropio.id, llavesDelEvento) : "" };
  const sync3 = await json("/api/scan/sync", { token: sesionPuerta, items: [entradaPropia] });
  const entro = sync3.cuerpo.results?.[0];
  check(sync3.status === 200 && entro?.status === "synced" && entro.txHash, `the check-in reached the contract in ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
  if (entro?.txHash) tx(`check-in of ${propia.nombre} (check_in, signed by the door)`, entro.txHash);
  check((await hasta(() => rumboPass.status(contratoGratis, propia.llave.publicKey()), (s) => s.checked_in)).checked_in, "status() says that their own account is checked in");
} catch (error) {
  // "fetch failed" solo no dice nada: la causa trae el código de red (ECONNREFUSED si la app se cerró en el medio).
  const causa = error?.cause?.code ? ` (${error.cause.code}${error.message === "fetch failed" ? `: is the app still running at ${BASE}?` : ""})` : "";
  fallas.push(`the run was cut short: ${error instanceof Error ? error.message : String(error)}${causa}`);
  log(`\nThe run was cut short: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
} finally {
  apagarServidor();
}

log(`\n${fallas.length === 0 ? "ALL GOOD" : `${fallas.length} FAILED`}: ${comprobaciones - fallas.length} of ${comprobaciones} checks in ${segundos()}, with ${transacciones.length} transactions on the testnet.`);
for (const f of fallas) log(`  - ${f}`);
if (transacciones.length) {
  log(`\nThe transactions of this run on the Stellar testnet (${transacciones.length}):`);
  for (const { que, hash } of transacciones) log(`  ${que}\n    ${explorer(hash)}`);
}
guardar();
console.log(`\nTranscript saved in app/${relative(APP_DIR, SALIDA).replace(/\\/g, "/")}`);
process.exit(fallas.length === 0 ? 0 : 1);
