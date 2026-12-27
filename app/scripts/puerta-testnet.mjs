// La puerta de dos firmas y el pozo que paga por persona, de punta a punta y con la app levantada:
//
//   node scripts/puerta-testnet.mjs        (o pnpm door)
//
// Publica un evento con la opción, abre el pozo, se inscriben tres personas y el celular de la puerta las lee sin red: a
// dos con las dos firmas y a una con la credencial impresa. Vuelve la señal y entran las tres, pero cuentan dos, y recién
// cuando quien organiza autoriza ese celular. Después prueba lo que no tiene que pasar, y compara tres veces la misma
// cuenta: lo que muestra la app, lo que dice el contrato y los saldos. Lo que muestra la app se pide por HTTP y lo demás
// se le pregunta a la red sin pasar por ella. Los celulares son llaves de este guion, con el mismo código de los de verdad.
//
// Con pnpm demo corriendo usa esa app. Si no, levanta una con cuentas nuevas y una base temporal, y la baja al terminar:
// no lee .env.local ni toca data/. Tarda unos tres minutos. Sale con error si algo no dio lo esperado. La salida va en
// inglés, como la de pnpm verify.
import { spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_DIR, demoBase, loadEnv, readEnvFile } from "./lib/env.mjs";
import { nextFreePort, nodeProblem, requireDependencies, requireTestnet, stopTree } from "./lib/requirements.mjs";

const problem = nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}
process.chdir(APP_DIR);
const next = requireDependencies();
// presence-network.mjs repite los pedidos que tardan: sirve para la red, no para la app, que se tomaría un reintento como otro pedido.
const http = globalThis.fetch;
const { Asset, Keypair, scValToNative } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
const { UNIT, usdc, explorer, sleep } = net;

const POOL = { perPerson: "1", maxPeople: 5, advance: "1" };
const startedAt = Date.now();
const title = (text) => console.log(`\n${text}`);
const say = (text) => console.log(`  [${String(Math.round((Date.now() - startedAt) / 1000)).padStart(3)} s] ${text}`);
const note = (text) => console.log(`          ${text}`);

function expect(what, got, wanted) {
  if (String(got) !== String(wanted)) throw new Error(`${what}: expected ${wanted} and got ${got}`);
}

/** Pregunta hasta que `ready` diga que sí: contar y cobrar pasan después de contestar. */
async function until(what, ask, ready, seconds = 120) {
  for (const limit = Date.now() + seconds * 1000; ; await sleep(2000)) {
    const value = await ask();
    if (ready(value)) return value;
    if (Date.now() > limit) throw new Error(`${what} did not happen in ${seconds} seconds. The last answer: ${JSON.stringify(value)}`);
  }
}

// ---------- La app ----------

let server = null;
let folder = null;
let log = null;

/** La app de pnpm demo de este clon, o null. */
async function runningDemo() {
  const base = demoBase();
  try {
    return base && (await http(`${base}/eventos`, { signal: AbortSignal.timeout(60_000) })).ok ? base : null;
  } catch {
    return null;
  }
}

/** Una app para esta corrida. Next lee .env.local, y lo que ya está en el entorno le gana, también si está vacío. */
async function ownApp() {
  folder = mkdtempSync(join(tmpdir(), "rumbo-puerta-"));
  const rumbo = Keypair.random();
  const organizer = Keypair.random();
  await Promise.all([rumbo, organizer].map((k) => net.fund(k.publicKey())));
  const { wasmHash, asset } = JSON.parse(readFileSync("../contracts/rumbo-pass/deploy/testnet.json", "utf8"));
  await net.acceptAsset(organizer, new Asset(asset.code, asset.issuer));
  const account = rumbo.publicKey();
  const deployFile = join(folder, "despliegue.json");
  writeFileSync(deployFile, JSON.stringify({ wasmHash, asset, accounts: { organizer: organizer.publicKey(), treasury: account, gate: account, sponsor: account }, events: {} }));
  const port = await nextFreePort(4419);
  const base = `http://localhost:${port}`;
  for (const name of [...Object.keys(process.env).filter((n) => /^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(n)), ...Object.keys(readEnvFile())]) process.env[name] = "";
  Object.assign(process.env, { RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: folder, RUMBO_DEPLOY_JSON: deployFile, RUMBO_MAILER: "dev", RUMBO_PRESENCE: "1", STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: rumbo.secret(), NEXT_PUBLIC_BASE_URL: base });
  say("Three new accounts are enough: Rumbo's server, the organizer and, later, the sponsor. Starting the app with them");
  log = join(folder, "app.log");
  const out = openSync(log, "w");
  server = spawn(process.execPath, [next, "dev", "-p", String(port)], { stdio: ["ignore", out, out], windowsHide: true });
  closeSync(out);
  await until("the app", () => server.exitCode ?? http(`${base}/eventos`, { signal: AbortSignal.timeout(60_000) }).then((r) => r.ok, () => false), (answer) => {
    if (typeof answer === "number") throw new Error(`the app stopped while starting (code ${answer})`);
    return answer;
  }, 180);
  return base;
}

async function main() {
  console.log("Rumbo: a sponsor pays for each person two phones signed for, through the app. Stellar testnet, test money.");
  await requireTestnet();
  title("1. The app");
  const demo = await runningDemo();
  if (demo) loadEnv();
  // La opción se elige acá, con el código del servidor: la app que ya está corriendo no necesita la variable.
  process.env.RUMBO_PRESENCE = "1";
  const base = demo ?? (await ownApp());
  say(demo ? `Using the one pnpm demo is running, at ${base}` : `It answers at ${base}`);

  const { getRepo } = await import("../src/server/repo.ts");
  const { getDb, closeDb } = await import("../src/server/base/index.ts");
  close = closeDb;
  const { createEventFromTemplate, getTemplate, suggestedStart } = await import("../src/server/kit/plantillas.ts");
  const { defaultDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
  const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
  const { readDeployInfo } = await import("../src/server/stellar.ts");
  const { nuevaEntrada } = await import("../src/lib/cola.ts");
  const { decideVerdict } = await import("../src/lib/escaner-api.ts");
  const { claimsAnotherPass, scannerKeyField, sponsorNote, waitingLetters, withProof } = await import("../src/lib/escaner-presencia.ts");
  const { gateCertificateMessage } = await import("../src/lib/presencia-mensajes.ts");
  const { currentPayload } = await import("../src/lib/qr-celular.ts");
  const { base32Encode, bytesToBase64url } = await import("../src/lib/qr-codec.ts");
  const { importEventKey, verifyQrPayloadInBrowser, verifyQrSignature } = await import("../src/lib/qr-verify.ts");

  const code = { gate: net.loadContract("gate"), pool: net.loadContract("pool"), pass: net.loadContract("pass") };

  async function ask(path, body) {
    const res = await http(`${base}${path}`, {
      ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(180_000),
    });
    return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text() };
  }
  async function good(what, path, body) {
    const { status, data } = await ask(path, body);
    if (status >= 300) throw new Error(`${what}: the app answered ${status} ${typeof data === "string" ? "" : JSON.stringify(data)}`);
    return data;
  }

  // ---------- 2. Publicar ----------

  title("2. The organizer publishes an event that a sponsor can pay for, person by person");
  const repo = getRepo();
  const { accounts, asset } = readDeployInfo();
  const { sequence: since } = await net.server.getLatestLedger();
  const event = await createEventFromTemplate(repo, { template: "meetup", lang: "en", name: "A meetup with a sponsor", startsAtLocal: suggestedStart(), place: "Santa Cruz de la Sierra", organizerName: "The community", organizerAccount: accounts.organizer });
  // Solo la credencial de quien asiste: cada tipo es otro contrato.
  await saveDraft(repo, event, { ...defaultDraft(getTemplate("meetup"), "en"), slots: {}, sponsorPays: true }, "en");
  const panel = `/api/admin/${event.slug}`;
  const key = `k=${await getOrCreateOrganizerKey(event.id)}`;
  await until("publishing", () => good("publishing", `${panel}/publicar?${key}`, {}), (step) => step.published && step.done === step.total);
  const [ticket] = await repo.listTicketTypes(event.id);
  const door = (await ensureStationCodes(event, repo)).find((s) => s.kind === "gate").code;
  const opened = await good("opening the door", "/api/scan/open", { code: door, scannerId: "door-phone" });
  const gate = opened.gate.contract;
  say("The event has its own gate, and its passes were born obeying it");
  note(explorer("contract", gate));
  note(explorer("contract", ticket.contractId));
  expect("the gate that the passes obey", (await net.read(code.pass, ticket.contractId, "info", {})).gate, gate);
  expect("the station before there is a pool", opened.gate.station, null);

  // ---------- 3. El pozo ----------

  title("3. The organizer opens the sponsor's pool from the panel");
  const balance = (who) => net.balanceOf(asset.contract, who);
  const before = await balance(accounts.organizer);
  const sponsorship = async () => (await good("the panel", `${panel}/auspicio?${key}`)).state;
  const { state: open } = await good("opening the pool", `${panel}/auspicio?${key}`, { action: "open", ...POOL });
  const [, , poolContract, poolId] = open.path.split("/");
  const pool = async () => net.read(code.pool, poolContract, "pool", { id: Number(poolId) });
  const { sponsor, station } = await pool();
  // En la app de pnpm demo ese contrato puede tener otros pozos. Y quien auspicia compró algo más de lo que depositó.
  const others = (await balance(poolContract)) - 4n * UNIT;
  const spare = await balance(sponsor);
  say("The sponsor is a test account that the server keeps. It deposits 5 USDC: 1 per person, up to 5 people, 1 in advance");
  note(`${base}${open.path}`);
  expect("who runs the station that counts", (await net.read(code.gate, gate, "station", { id: station })).admin, sponsor);

  /** Lo mismo contado de tres maneras: la app, el contrato y los saldos. */
  async function compare(people, paid) {
    const app = (await sponsorship()).numbers;
    const [counter, chain, organizerHas, poolHas, sponsorHas] = await Promise.all([net.read(code.gate, gate, "station", { id: station }), pool(), balance(accounts.organizer), balance(poolContract), balance(sponsor)]);
    expect("people counted, in the app", app.people, people);
    expect("people counted, in the contract", counter.count, people);
    expect("USDC paid, in the app", app.released, paid);
    expect("USDC paid, in the contract", usdc(chain.released), paid);
    expect("what the organizer received", usdc(organizerHas - before), paid);
    expect("what the pool still holds", usdc(poolHas - others), 5 - paid);
    expect("what the sponsor did not deposit", usdc(sponsorHas), usdc(spare));
    say(`The app, the contract and the balances agree: ${people} ${people === 1 ? "person" : "people"} counted, ${paid} USDC with the organizer, ${5 - paid} in the pool`);
  }
  await compare(0, 1);

  // ---------- 4. La gente ----------

  title("4. Three people register, and the phones get ready while there is a connection");
  const people = {};
  for (const name of ["Ana", "Beto", "Caro"]) {
    const { url, passId } = await good(`${name} registers`, `/api/evento/${event.slug}/inscripcion`, { ticketTypeId: ticket.id, name, email: `${name.toLowerCase()}@example.com`, lang: "en" });
    const k = new URL(url).searchParams.get("k");
    people[name] = { name, passId, k, ...(await good(`${name}'s pass`, `/api/pase/${passId}?k=${encodeURIComponent(k)}&fuente=base`)) };
    say(`${name} registers`);
  }
  const { Ana: ana, Beto: beto, Caro: caro } = people;
  const newPhone = () => {
    const keypair = Keypair.random();
    return { publicKey: new Uint8Array(keypair.rawPublicKey()), sign: async (message) => new Uint8Array(keypair.sign(Buffer.from(message))) };
  };
  const certify = (person, phone) => ask(`/api/pase/${person.passId}/llave`, { k: person.k, publicKey: bytesToBase64url(phone.publicKey) });
  for (const person of [ana, beto]) {
    const phone = newPhone();
    const { status, data } = await certify(person, phone);
    expect(`certifying ${person.name}'s phone`, status, 200);
    person.phone = { key: phone, certificate: data.certificate };
  }
  say("Ana and Beto open their passes. Each phone makes its own key, and the event certifies it once. Caro has hers printed");

  const reader = newPhone();
  const scan = (items = [], device = reader) => good("syncing the door", "/api/scan/sync", { token: opened.session.token, items, ...scannerKeyField(device) });
  let { snapshot } = await scan();
  const letters = waitingLetters(snapshot.gate, reader);
  expect("the phone at the door", snapshot.gate.key, "waiting");
  say(`The phone at the door opens its station. It says that it waits for approval, with these letters: ${letters}`);

  // ---------- 5. Sin red ----------

  title("5. At the door, without a connection");
  const eventKey = importEventKey(opened.publicKey);
  /** Lo que ya leyó, como lo recuerda su cola. */
  const queue = [];
  /** Lo que hace el celular de la puerta con un QR: mirar la firma, decidir y anotar la lectura con la suya. */
  async function read(qr, device = reader) {
    const at = Date.now();
    let verification = await verifyQrPayloadInBrowser(qr, eventKey, at, snapshot.gate);
    if (claimsAnotherPass(verification, snapshot, queue)) verification = { ok: false, reason: "bad_signature" };
    const verdict = decideVerdict(verification, snapshot.station, verification.ok ? snapshot.passes.find((p) => p.id === verification.passId) : undefined, undefined);
    if (verdict.kind !== "ok") return { verdict };
    const plain = nuevaEntrada({ eventId: event.id, stationId: snapshot.station.id, code: door, action: "checkin", passId: verdict.passId, benefitId: null, scannerId: "door-phone", qr, at });
    const item = await withProof(plain, snapshot.gate, verification.signed, device);
    queue.push(item);
    return { verdict, item, note: sponsorNote(snapshot.gate, verification.signed, item) };
  }
  const shows = (person, at = Date.now()) => currentPayload(person.live, person.live.gate, person.phone, at);
  const online = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("this step has to work without a connection");
  };
  const items = [];
  for (const [person, qr, wanted] of [[ana, () => shows(ana), "cuentaAlAutorizar"], [beto, () => shows(beto), "cuentaAlAutorizar"], [caro, async () => caro.qr, "noCuentaPersona"]]) {
    const done = await read(await qr());
    expect(`the screen for ${person.name}`, `${done.verdict.kind} ${done.note}`, `ok ${wanted}`);
    items.push(done.item);
    say(`${person.name}: green. ${wanted === "cuentaAlAutorizar" ? "Two signatures, so the screen says that it will count once this phone is authorized" : "The printed pass has no phone to sign. She gets in, and the screen says that it does not count"}`);
  }
  globalThis.fetch = online;

  // ---------- 6. Vuelve la señal ----------

  title("6. The signal comes back. Everyone is in, and nobody counts yet");
  const { results } = await scan(items);
  for (const [i, person] of [ana, beto, caro].entries()) {
    expect(`the entry of ${person.name}`, results[i].status, "synced");
    say(`${person.name} is checked in on the network, with the server's signature alone`);
    note(explorer("tx", results[i].txHash));
  }
  expect("check-ins on the pass contract", (await net.read(code.pass, ticket.contractId, "info", {})).checked_in, 3);
  const waiting = await until("the readings", sponsorship, (state) => state.waiting === 2, 30);
  expect("the letters on the panel", waiting.scanners.map((s) => `${s.letters} ${s.status}`).join(), `${letters} waiting`);
  say(`The panel shows the phone with the same letters, ${letters}, and two readings waiting for it`);
  await compare(0, 1);

  const scannerKey = waiting.scanners[0].key;
  for (const [who, access] of [["Nobody", ""], ["Someone with a wrong key", "?k=not-the-key"]]) {
    expect("authorizing without the panel", (await ask(`${panel}/auspicio${access}`, { action: "authorize", key: scannerKey })).status, 401);
    say(`REFUSED  ${who} tries to authorize that phone: 401`);
  }

  // ---------- 7. Autorizar ----------

  title("7. The organizer compares the letters and authorizes the phone");
  await good("authorizing the phone", `${panel}/auspicio?${key}`, { action: "authorize", key: scannerKey });
  // Uno por persona, y el anticipo es a cuenta: con dos personas, lo pagado son 2.
  await until("the payment", sponsorship, (state) => state.numbers?.released === 2);
  say("The two readings that were waiting count, and the pool pays. The advance was 1 USDC, so now it pays 1 more");
  await compare(2, 2);
  const page = await good("the public page", `${open.path}?lang=en`);
  if (!page.includes("2 of 5")) throw new Error("the public page of the pool does not say 2 of 5");
  say("The public page of the pool says 2 of 5 too");
  ({ snapshot } = await scan());
  expect("the phone at the door", snapshot.gate.key, "active");

  // ---------- 8. Trampas ----------

  title("8. Attempts to cheat, through the app");
  const attempts = [
    ["Beto's code with Caro's pass number in front, to get in as her", async () => {
      const qr = [caro.passId, ...(await shows(beto)).split(".").slice(1)].join(".");
      expect("the scanner", (await read(qr)).verdict.kind, "no");
      const { results: [result] } = await scan([{ ...items[1], clientId: crypto.randomUUID(), passId: caro.passId, qr }]);
      expect("the server", result.status, "rejected");
      return "the scanner says no by itself, and so does the server";
    }],
    ["Beto's code with an invented pass number in front, with a list from before he registered", async () => {
      const qr = ["AAAAAAAA", ...(await shows(beto)).split(".").slice(1)].join(".");
      expect("the scanner", (await read(qr)).verdict.kind, "no");
      // Sin Beto en la lista, lo único que lo delata es que este mismo celular ya leyó su cuenta.
      const list = snapshot;
      snapshot = { ...list, passes: list.passes.filter((p) => p.id !== beto.passId) };
      expect("the scanner with the old list", (await read(qr)).verdict.kind, "no");
      snapshot = list;
      return "the scanner says no by itself: that account belongs to another pass, or it already read it";
    }],
    ["A phone certified with the key of another event", async () => {
      const phone = newPhone();
      const scope = { networkPassphrase: net.PASSPHRASE, gate };
      const { account, pass } = caro.live.gate;
      const signature = Keypair.random().sign(Buffer.from(gateCertificateMessage(scope, account, pass, phone.publicKey)));
      const qr = await shows({ ...caro, phone: { key: phone, certificate: base32Encode(new Uint8Array([...phone.publicKey, ...signature])) } });
      expect("the scanner", (await read(qr)).verdict.kind, "no");
      const { results: [result] } = await scan([{ ...items[2], clientId: crypto.randomUUID(), qr }]);
      expect("the server", result.status, "rejected");
      return "the scanner says no by itself, and so does the server";
    }],
    ["Caro, who did not count, is sent with a signature her phone made ten minutes ago", async () => {
      const phone = newPhone();
      caro.phone = { key: phone, certificate: (await certify(caro, phone)).data.certificate };
      const qr = await shows(caro, Date.now() - 600_000);
      const { verdict } = await read(qr);
      expect("the scanner", `${verdict.kind} ${verdict.reason}`, "no expired");
      // Un escáner alterado la manda igual, como leída ahora.
      const { signed } = await verifyQrSignature(qr, eventKey, snapshot.gate);
      const item = await withProof({ ...items[2], clientId: crypto.randomUUID(), scannedAt: new Date().toISOString(), qr }, snapshot.gate, signed, reader);
      await scan([item]);
      const answer = await until("the contract's answer", () => getDb().one("SELECT status, code FROM presences WHERE client_id = ?", [item.clientId]), (row) => row && row.status !== "waiting", 60);
      expect("the contract", `${answer.status} ${answer.code}`, "invalid 106");
      return "the scanner says that it expired. Sent anyway, the contract answers WindowMismatch (106)";
    }],
    ["Ana's reading is sent again, to be paid twice", async () => {
      expect("the scanner", (await read(await shows(ana))).verdict.kind, "already");
      const item = { ...items[0], clientId: crypto.randomUUID() };
      const { results: [result] } = await scan([item]);
      expect("the server", result.status, "duplicate");
      const answer = await until("the contract's answer", () => getDb().one("SELECT status, code FROM presences WHERE client_id = ?", [item.clientId]), (row) => row && row.status !== "waiting", 60);
      expect("the contract", answer.code, 101);
      return "the scanner says that she is already in. Sent anyway, the contract answers AlreadySeen (101)";
    }],
    ["Ana's pass on more and more phones", async () => {
      const answers = [];
      for (let phone = 2; phone <= 6; phone++) answers.push(await certify(ana, newPhone()));
      expect("the phones", answers.map((a) => a.data.error ?? a.status).join(), "200,200,200,200,too_many");
      return "five phones, and the sixth gets no certificate";
    }],
  ];
  for (const [text, attempt] of attempts) {
    const why = await attempt();
    say(`REFUSED  ${text}`);
    note(why);
  }
  await compare(2, 2);

  // ---------- Lo que quedó en la red ----------

  title("What the network recorded");
  const { events } = await net.server.getEvents({ startLedger: since, filters: [{ type: "contract", contractIds: [gate, poolContract] }], limit: 100 });
  const names = { pool_opened: "The deposit, and the advance", key_set: "The phone is authorized", presence: "Two people counted, one transaction", released: "The pool pays" };
  const seen = new Set();
  for (const { topic, txHash } of events) {
    const name = names[scValToNative(topic[0])];
    if (!name || seen.has(txHash)) continue;
    seen.add(txHash);
    say(name);
    note(explorer("tx", txHash));
  }
  note(`The pool: ${explorer("contract", poolContract)}  (pool ${poolId})`);
  return attempts.length + 2;
}

let close = async () => undefined;
function stop() {
  stopTree(server);
  try {
    if (folder) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    // En Windows la base puede quedar tomada un momento más: es una carpeta temporal sin nada de nadie.
  }
}
process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

let failed = false;
try {
  const refused = await main();
  console.log(`\nALL AS EXPECTED in ${Math.round((Date.now() - startedAt) / 1000)} s: three people in, two counted, 2 USDC paid, and ${refused} attempts refused.`);
} catch (error) {
  failed = true;
  const cause = net.connectionProblem()?.message;
  console.error(cause ? `\nThe Stellar testnet is not answering: ${cause}\nCheck the connection and https://status.stellar.org, and run it again.` : `\nIt did not work. ${error?.message ?? error}`);
  if (log) console.error(`The end of the app's log:\n${readFileSync(log, "utf8").trimEnd().split(/\r?\n/).slice(-15).map((line) => `  ${line.replace(/([?&]k=)[^&\s]+/g, "$1...")}`).join("\n")}`);
}
await close().catch(() => undefined);
stop();
process.exit(failed ? 1 : 0);
