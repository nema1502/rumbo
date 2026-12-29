// La puerta de dos firmas y el pozo que paga por persona, de punta a punta y con la app levantada:
//
//   node scripts/puerta-testnet.mjs        (o pnpm door)
//
// Publica un evento con la opción, abre el pozo, se inscriben tres personas y el celular de la puerta las lee sin red: a
// dos con las dos firmas y a una con la credencial impresa. Vuelve la señal y entran las tres, pero cuentan dos, y recién
// cuando quien organiza autoriza ese celular. Después prueba lo que no tiene que pasar. Entonces la de la impresa abre su credencial en
// el celular: la puerta dice que ya entró, y el pozo paga también por ella. A cada paso compara tres veces la misma
// cuenta: lo que muestra la app, lo que dice el contrato y los saldos. Al final, lo mismo con quien auspicia teniendo su llave en su
// celular (lib/door-sponsor.mjs): el juego de /auspiciar, y otro evento donde los celulares de la puerta los autoriza esa persona y nadie
// más. Lo que muestra la app se pide por HTTP y lo demás se le pregunta a la red sin pasar por ella. Los celulares son llaves de este
// guion, con el mismo código de los de verdad.
//
// Con pnpm demo corriendo usa esa app. Si no, levanta una con cuentas nuevas y una base temporal, y la baja al terminar:
// no lee .env.local ni toca data/. Tarda unos cuatro minutos y medio. Sale con error si algo no dio lo esperado. La salida va en
// inglés, como la de pnpm verify.
import { appClient, appLog, ownApp, runningDemo, stopApp, until } from "./lib/app-for-run.mjs";
import { APP_DIR, loadEnv } from "./lib/env.mjs";
import { pageText } from "./lib/page-text.mjs";
import { nodeProblem, requireDependencies, requireTestnet } from "./lib/requirements.mjs";

const problem = nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}
process.chdir(APP_DIR);
const next = requireDependencies();
const { Keypair, scValToNative } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
const { doorPhone, phoneKey: newPhone, shows } = await import("./lib/door-phones.mjs");
const { sponsorsFromTheirPhones } = await import("./lib/door-sponsor.mjs");
const { UNIT, usdc, explorer } = net;

const POOL = { perPerson: "1", maxPeople: 5, advance: "1" };
const startedAt = Date.now();
const title = (text) => console.log(`\n${text}`);
const say = (text) => console.log(`  [${String(Math.round((Date.now() - startedAt) / 1000)).padStart(3)} s] ${text}`);
const note = (text) => console.log(`          ${text}`);

function expect(what, got, wanted) {
  if (String(got) !== String(wanted)) throw new Error(`${what}: expected ${wanted} and got ${got}`);
}

async function main() {
  console.log("Rumbo: a sponsor pays for each person two phones signed for, through the app. Stellar testnet, test money.");
  await requireTestnet();
  title("1. The app");
  const demo = await runningDemo();
  if (demo) loadEnv();
  // La opción se elige acá, con el código del servidor: la app que ya está corriendo no necesita la variable.
  process.env.RUMBO_PRESENCE = "1";
  const base = demo ?? (await ownApp(next, "puerta", () => say("Three new accounts are enough: Rumbo's server, the organizer and, later, the sponsor. Starting the app with them")));
  say(demo ? `Using the one pnpm demo is running, at ${base}` : `It answers at ${base}`);

  const { getRepo } = await import("../src/server/repo.ts");
  const { getDb, closeDb } = await import("../src/server/base/index.ts");
  close = closeDb;
  const { createEventFromTemplate, getTemplate, suggestedStart } = await import("../src/server/kit/plantillas.ts");
  const { defaultDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
  const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
  const { readDeployInfo } = await import("../src/server/stellar.ts");
  const { scannerKeyField, waitingLetters, withProof } = await import("../src/lib/escaner-presencia.ts");
  const { gateCertificateMessage } = await import("../src/lib/presencia-mensajes.ts");
  const { base32Encode, bytesToBase64url } = await import("../src/lib/qr-codec.ts");
  const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");

  const code = { gate: net.loadContract("gate"), pool: net.loadContract("pool"), pass: net.loadContract("pass") };

  const { ask, good } = appClient(base);

  // ---------- 2. Publicar ----------

  title("2. The organizer publishes an event that a sponsor can pay for, person by person");
  const repo = getRepo();
  const { accounts, asset } = readDeployInfo();
  const { sequence: since } = await net.server.getLatestLedger();
  /** Un evento con la puerta de dos firmas, publicado por la app, con su panel y su puerta abierta en un celular. */
  async function publish(name, scannerId) {
    const event = await createEventFromTemplate(repo, { template: "meetup", lang: "en", name, startsAtLocal: suggestedStart(), place: "Santa Cruz de la Sierra", organizerName: "The community", organizerAccount: accounts.organizer });
    // Solo la credencial de quien asiste: cada tipo es otro contrato.
    await saveDraft(repo, event, { ...defaultDraft(getTemplate("meetup"), "en"), slots: {}, sponsorPays: true }, "en");
    const panel = `/api/admin/${event.slug}`;
    const key = `k=${await getOrCreateOrganizerKey(event.id)}`;
    await until("publishing", () => good("publishing", `${panel}/publicar?${key}`, {}), (step) => step.published && step.done === step.total);
    const [ticket] = await repo.listTicketTypes(event.id);
    const door = (await ensureStationCodes(event, repo)).find((s) => s.kind === "gate").code;
    const opened = await good("opening the door", "/api/scan/open", { code: door, scannerId });
    return { event, panel, key, ticket, door, opened, gate: opened.gate.contract };
  }
  const { event, panel, key, ticket, door, opened, gate } = await publish("A meetup with a sponsor", "door-phone");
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
  /** Se inscribe por la app, y abre su credencial. */
  async function register({ event, ticket }, name) {
    const { url, passId } = await good(`${name} registers`, `/api/evento/${event.slug}/inscripcion`, { ticketTypeId: ticket.id, name, email: `${name.toLowerCase()}@example.com`, lang: "en" });
    const k = new URL(url).searchParams.get("k");
    return { name, passId, k, ...(await good(`${name}'s pass`, `/api/pase/${passId}?k=${encodeURIComponent(k)}&fuente=base`)) };
  }
  const people = {};
  for (const name of ["Ana", "Beto", "Caro"]) {
    people[name] = await register({ event, ticket }, name);
    say(`${name} registers`);
  }
  const { Ana: ana, Beto: beto, Caro: caro } = people;
  const certify = (person, phone) => ask(`/api/pase/${person.passId}/llave`, { k: person.k, publicKey: bytesToBase64url(phone.publicKey) });
  /** Su celular hace una llave, y el evento la certifica. */
  async function bringPhone(person) {
    const phone = newPhone();
    const { status, data } = await certify(person, phone);
    expect(`certifying ${person.name}'s phone`, status, 200);
    person.phone = { key: phone, certificate: data.certificate };
    return person;
  }
  for (const person of [ana, beto]) await bringPhone(person);
  say("Ana and Beto open their passes. Each phone makes its own key, and the event certifies it once. Caro has hers printed");

  const reader = newPhone();
  const scan = (items = [], device = reader) => good("syncing the door", "/api/scan/sync", { token: opened.session.token, items, ...scannerKeyField(device) });
  const atTheDoor = doorPhone(opened, { eventId: event.id, code: door, device: reader });
  const { eventKey, read } = atTheDoor;
  atTheDoor.snapshot = (await scan()).snapshot;
  const letters = waitingLetters(atTheDoor.snapshot.gate, reader);
  expect("the phone at the door", atTheDoor.snapshot.gate.key, "waiting");
  say(`The phone at the door opens its station. It says that it waits for approval, with these letters: ${letters}`);

  // ---------- 5. Sin red ----------

  title("5. At the door, without a connection");
  const online = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("this step has to work without a connection");
  };
  const items = [];
  for (const [person, qr, wanted] of [[ana, () => shows(ana), "cuentaAlAutorizar"], [beto, () => shows(beto), "cuentaAlAutorizar"], [caro, async () => caro.qr, "releer"]]) {
    const done = await read(await qr());
    expect(`the screen for ${person.name}`, `${done.verdict.kind} ${done.note}`, `ok ${wanted}`);
    items.push(done.item);
    say(`${person.name}: green. ${wanted === "cuentaAlAutorizar" ? "Two signatures, so the screen says that it will count once this phone is authorized" : "The printed pass has no phone to sign. She gets in without counting, and the screen asks for the pass on her phone"}`);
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
  if (!pageText(page).includes("2 people counted")) throw new Error("the public page of the pool does not say 2 people counted");
  say("The public page of the pool says 2 people counted too");
  atTheDoor.snapshot = (await scan()).snapshot;
  expect("the phone at the door", atTheDoor.snapshot.gate.key, "active");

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
      const list = atTheDoor.snapshot;
      atTheDoor.snapshot = { ...list, passes: list.passes.filter((p) => p.id !== beto.passId) };
      expect("the scanner with the old list", (await read(qr)).verdict.kind, "no");
      atTheDoor.snapshot = list;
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
      const { signed } = await verifyQrSignature(qr, eventKey, atTheDoor.snapshot.gate);
      const item = await withProof({ ...items[2], clientId: crypto.randomUUID(), scannedAt: new Date().toISOString(), qr }, atTheDoor.snapshot.gate, signed, reader);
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

  // ---------- 9. La de la impresa ----------

  title("9. Caro came in with a printed pass. Now she opens hers on her phone");
  const { checkedInAt } = atTheDoor.snapshot.passes.find((p) => p.id === caro.passId);
  await bringPhone(caro);
  const again = await read(await shows(caro));
  expect("the screen for Caro's phone", `${again.verdict.kind} ${again.note}`, "already cuenta");
  expect("what the phone at the door keeps", again.item.action, "presence");
  expect("reading her once more", (await read(await shows(caro))).item, undefined);
  const { results: [sent] } = await scan([again.item]);
  expect("the server", sent.status, "synced");
  say("The screen says that she is already in, and that she counts. Read once more, there is nothing else to send");
  await until("the payment", sponsorship, (state) => state.numbers?.released === 3);
  const { tx_hash: countedTx } = await getDb().one("SELECT tx_hash FROM presences WHERE client_id = ?", [again.item.clientId]);
  say("The contract checks the two signatures and counts her, and the pool pays 1 USDC more");
  note(explorer("tx", countedTx));
  expect("check-ins on the pass contract", (await net.read(code.pass, ticket.contractId, "info", {})).checked_in, 3);
  atTheDoor.snapshot = (await scan()).snapshot;
  expect("when she came in", atTheDoor.snapshot.passes.find((p) => p.id === caro.passId).checkedInAt, checkedInAt);
  await compare(3, 3);

  // ---------- Quien auspicia, con la llave en su celular ----------

  const sponsors = sponsorsFromTheirPhones({ base, ask, good, title, say, note, expect, net, code });
  await sponsors.game();
  title("11. Another event, for a sponsor of its own");
  const own = await publish("An event with its own sponsor", "own-door");
  say("Published, with its own gate");
  await sponsors.realEvent({
    panel: own.panel,
    key: own.key,
    gate: own.gate,
    organizer: accounts.organizer,
    register: async (name) => bringPhone(await register(own, name)),
    /** El celular de su puerta: lee con las dos firmas y manda lo leído. */
    async openDoor() {
      const device = newPhone();
      const sync = (items = []) => good("syncing that door", "/api/scan/sync", { token: own.opened.session.token, items, ...scannerKeyField(device) });
      const phone = doorPhone(own.opened, { eventId: own.event.id, code: own.door, device });
      phone.snapshot = (await sync()).snapshot;
      return {
        async reads(person) {
          const { verdict, item, note: tells } = await phone.read(await shows(person));
          expect(`the screen for ${person.name}`, `${verdict.kind} ${tells}`, "ok cuentaAlAutorizar");
          expect(`the entry of ${person.name}`, (await sync([item])).results[0].status, "synced");
        },
      };
    },
  });

  // ---------- Lo que quedó en la red ----------

  title("What the network recorded about the first event");
  const { events } = await net.server.getEvents({ startLedger: since, filters: [{ type: "contract", contractIds: [gate, poolContract] }], limit: 100 });
  const counted = (txHash) => events.filter((e) => e.txHash === txHash && scValToNative(e.topic[0]) === "presence").length;
  const names = {
    pool_opened: () => "The deposit, and the advance",
    key_set: () => "The phone is authorized",
    presence: (people) => (people > 1 ? `${people} people counted, one transaction` : "One more person counted: the one who came in with a printed pass"),
    released: () => "The pool pays",
  };
  const seen = new Set();
  for (const { contractId, topic, txHash } of events) {
    const name = names[scValToNative(topic[0])];
    // En el contrato de pozos están también los de los otros dos: acá, el del primero.
    const isOther = String(contractId) === poolContract && Number(scValToNative(topic[1])) !== Number(poolId);
    if (!name || isOther || seen.has(txHash)) continue;
    seen.add(txHash);
    say(name(counted(txHash)));
    note(explorer("tx", txHash));
  }
  note(`The pool: ${explorer("contract", poolContract)}  (pool ${poolId})`);
  return attempts.length + 2 + sponsors.attempts();
}

let close = async () => undefined;
process.on("SIGINT", () => {
  stopApp();
  process.exit(130);
});

let failed = false;
try {
  const refused = await main();
  console.log(`\nALL AS EXPECTED in ${Math.round((Date.now() - startedAt) / 1000)} s: every deposit, payment and refund matches the contracts, no key left a sponsor's phone, and ${refused} attempts were refused.`);
} catch (error) {
  failed = true;
  const cause = net.connectionProblem()?.message;
  console.error(cause ? `\nThe Stellar testnet is not answering: ${cause}\nCheck the connection and https://status.stellar.org, and run it again.` : `\nIt did not work. ${error?.message ?? error}`);
  if (appLog()) console.error(`The end of the app's log:\n${appLog()}`);
}
await close().catch(() => undefined);
stopApp();
process.exit(failed ? 1 : 0);
