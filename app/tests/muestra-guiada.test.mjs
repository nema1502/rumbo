// El evento de muestra que se prueba de los dos lados, sin red: qué paso toca, la credencial que se presta al escáner del mismo
// navegador, y los códigos a la vista. Y lo que manda sobre todo eso: en un evento que no es el de muestra no cambia nada, ni una
// respuesta ni una consulta a la base.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { buildSnapshot } = await import("../src/server/escaner.ts");
const { ensureStationCodes, resolveStationCode } = await import("../src/server/panel.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { reportPath, shareReport } = await import("../src/server/informe/compartido.ts");
const { SCRIPTED_POOL_ID, PUBLISHED_POOL } = await import("../src/server/pozo.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { saveBallot } = await import("../src/server/voto/tabla.ts");
const { publicBallot } = await import("../src/server/voto/lectura.ts");
const { rumboVote } = await import("../src/server/voto/contrato.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { sampleEvent, sampleGuide, samplePath, withOneSample } = await import("../src/server/presencia/muestra.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { GET: verPase } = await import("../src/app/api/pase/[passId]/route.ts");
const { guideSteps, guideTable, isGuideOver, nextStation, stationMove } = await import("../src/lib/guia-muestra.ts");
const { createBallot } = await import("../src/server/voto/votacion.ts");
const { isLent, lastPass, lendPass, lentPayload, passHref, takeBackPass } = await import("../src/lib/credencial-prestada.ts");
const { CHARACTERS, sampleEmail, sampleName } = await import("../src/lib/nombres-muestra.ts");
const { verifyQrPayloadInBrowser } = await import("../src/lib/qr-verify.ts");
const { isEmailShaped } = await import("../src/lib/correo.ts");

const repo = getRepo();
const contrato = () => StrKey.encodeContract(randomBytes(32));
const cuenta = () => Keypair.random().publicKey();

/** Un evento con la puerta de dos firmas. `auto`: el de muestra. */
async function conPuerta({ auto, pozo = true }) {
  const d = await eventoDePrueba(repo);
  const [pase, poolContract] = [contrato(), contrato()];
  await repo.updateTicketType(d.ticket.id, { contractId: pase });
  await T.chooseGate(d.event.id, { autoAuthorize: auto });
  await T.setGateContract(d.event.id, { contractId: contrato(), poolContract, closesAt: new Date(Date.now() + 86_400_000).toISOString() });
  await T.addGatePass(d.event.id, pase);
  const auspicia = Keypair.random();
  await T.saveEventPool({ eventId: d.event.id, sponsor: auspicia.publicKey(), secret: auspicia.secret(), perPerson: 10_000_000n, maxPeople: 3, advance: 0n });
  if (pozo) await T.markEventPool(d.event.id, { station: 1, poolId: 7 });
  const codes = await ensureStationCodes(d.event, repo);
  return { ...d, codes, poolPath: `/pozo/${poolContract}/7`, persona: async (name) => repo.getPassView((await paseDePrueba(repo, d, { name, account: cuenta() })).pass.id) };
}
const foto = async (d, kind) => buildSnapshot(repo, await resolveStationCode((await ensureStationCodes(d.event, repo)).find((c) => c.kind === kind).code, repo));
async function contar(d, view) {
  const clientId = randomBytes(6).toString("hex");
  await T.savePresence(d.event.id, { clientId, passId: view.pass.id, scannerKey: "k", reading: {} });
  await T.markPresence(clientId, { status: "counted", code: 0, txHash: null });
  await new Promise((r) => setTimeout(r, 5));
}
const pedirPase = async (passId, extra) => (await verPase(await pedido(`http://localhost/api/pase/${passId}?k=${await getOrCreateAccessKey(passId)}&fuente=base${extra}`, { method: "GET" }), { params: Promise.resolve({ passId }) })).json();

// ---------- Fuera del evento de muestra ----------

test("en un evento que no es el de muestra nada trae códigos ni guía, aunque se la pidan", async () => {
  const sinPuerta = await eventoDePrueba(repo);
  await ensureStationCodes(sinPuerta.event, repo);
  const eventos = [await conPuerta({ auto: false }), { ...sinPuerta, persona: async () => repo.getPassView((await paseDePrueba(repo, sinPuerta, { account: cuenta() })).pass.id) }];
  for (const d of eventos) {
    const view = await d.persona("Ana");
    assert.equal(await sampleEvent(d.event), null);
    assert.equal(await sampleGuide(view), null);
    for (const kind of ["gate", "benefit"]) {
      const s = await foto(d, kind);
      assert.ok(!("sampleStations" in s) && !("sample" in (s.gate ?? {})));
      const codigos = (await ensureStationCodes(d.event, repo)).map((c) => c.code);
      assert.ok(codigos.every((code) => !JSON.stringify(s).includes(code)));
    }
    const [normal, conGuia] = [await pedirPase(view.pass.id, ""), await pedirPase(view.pass.id, "&guia=1")];
    assert.deepEqual(Object.keys(conGuia), Object.keys(normal));
    assert.ok(!("guide" in normal));
  }
});

test("saber que un evento no es el de muestra cuesta una sola consulta", async () => {
  const db = getDb();
  for (const d of [await eventoDePrueba(repo), await conPuerta({ auto: false })]) {
    let consultas = 0;
    const originales = { one: db.one, all: db.all };
    // Con Postgres, one pide por all: se le pasa la base sin contar, para no contar dos veces la misma.
    const deVerdad = Object.assign(Object.create(db), originales);
    for (const k of Object.keys(originales)) db[k] = (...args) => (consultas++, originales[k].apply(deVerdad, args));
    try {
      await sampleEvent(d.event);
    } finally {
      Object.assign(db, originales);
    }
    assert.equal(consultas, 1);
  }
});

test("en la lista va un solo evento de muestra, el del idioma de quien mira; los de verdad quedan como están", async () => {
  const muestra = async (lang) => ({ ...(await conPuerta({ auto: true })).event, name: makeT(lang)("muestra.evento.titulo"), published: true });
  const [es, en] = [await muestra("es"), await muestra("en")];
  const deVerdad = (await conPuerta({ auto: false })).event;
  const deSiembra = { ...deVerdad, id: "ev_siembra", slug: "hackaton-comunidad" };
  const lista = async (lang, eventos) => (await withOneSample(makeT(lang), eventos)).map(({ id }) => id);
  const todos = [es, deVerdad, deSiembra, en];
  assert.deepEqual(await lista("es", todos), [es.id, deVerdad.id]);
  assert.deepEqual(await lista("en", todos), [deVerdad.id, en.id]);
  assert.deepEqual(await lista("en", [es, deVerdad]), [es.id, deVerdad.id], "si no hay uno en su idioma, el que haya");
  // El de pnpm seed se prueba con la inscripción de siempre: sale solo donde no hay uno guiado, o si el que había ya terminó.
  const terminado = { ...es, startsAt: "2026-01-01T12:00:00Z", endsAt: "2026-01-01T20:00:00Z" };
  assert.deepEqual(await lista("es", [terminado, deSiembra]), [deSiembra.id]);
});

test("quien todavía no tiene ningún evento va derecho al de muestra que esté abierto", async () => {
  assert.match(await samplePath(makeT("es")), /^\/e\/.+/);
});

test("se elige un personaje solo si hay una entrada que se saca de un toque; sin entradas, la página lo dice", () => {
  const pagina = readFileSync(new URL("../src/app/e/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(pagina, /const oneTap = sample \? offers\.filter\(needsNoForm\) : \[\];/);
  assert.match(pagina, /\{oneTap\.length > 0 \? \(\s+<SampleScene/);
  assert.match(pagina, /listOnly \? "evento\.porLista" : "evento\.sinEntradas"/);
});

test("la credencial se presta al navegador solo desde la guía, y la guía sale solo si el servidor la mandó", () => {
  const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), "utf8");
  assert.match(leer("app/p/[passId]/page.tsx"), /view\.live\.gate \? await sampleGuide\(view\) : null/);
  assert.match(leer("app/p/[passId]/page.tsx"), /<Credencial .*\{\.\.\.\(guide \? \{ guide \} : \{\}\)\}/);
  for (const ruta of ["components/evento/Credencial.tsx", "components/evento/CredencialAlDia.tsx", "components/evento/QrRotante.tsx", "components/evento/CredencialGuardar.tsx", "components/pass/PassScene.tsx"]) assert.doesNotMatch(leer(ruta), /lendPass|credencial-prestada/);
  // La presta un solo lugar, y ahí no pasa nada si el servidor no mandó la guía.
  const guia = leer("components/pass/useSampleTour.ts");
  assert.equal(guia.match(/if \(!isSample\) return;/g).length, 3, "ni la presta, ni la devuelve, ni mira de dónde viene la pestaña");
  assert.match(guia, /\(isSample && .+ \? leavePass\(/, "ni anota que salió");
  assert.match(leer("components/pass/PassScene.tsx"), /useLendPass\(tour !== null, \{[^}]*character: own\?\.code/, "y con el personaje que lleva puesto ahora");
  assert.match(guia, /if \(!guide\) return null;/);
});

// ---------- El evento de muestra ----------

test("el de muestra trae los códigos de todos sus puestos, en su página y en cada escáner", async () => {
  const d = await conPuerta({ auto: true });
  const de = (kind) => d.codes.find((c) => c.kind === kind).code;
  const puestos = [{ code: de("gate"), benefitId: null, name: "" }, { code: de("benefit"), benefitId: d.lunch.id, name: "Almuerzo" }];
  const { stations, sponsor } = await sampleEvent(d.event);
  assert.deepEqual([stations, sponsor.path], [puestos, d.poolPath]);
  for (const kind of ["gate", "benefit"]) assert.deepEqual((await foto(d, kind)).sampleStations, puestos);
  const sinAbrir = await conPuerta({ auto: true, pozo: false });
  assert.equal((await sampleEvent(sinAbrir.event)).sponsor, null, "sin el auspicio abierto la guía anda igual");
  assert.equal((await sampleEvent({ ...d.event, endsAt: new Date(Date.now() - 48 * 3_600_000).toISOString() })), null, "terminado, ya no");
});

test("la guía dice qué número de persona contada es cada una, y por qué una no contó", async () => {
  const d = await conPuerta({ auto: true });
  const [ana, beto, caro, dani] = [await d.persona("Ana"), await d.persona("Beto"), await d.persona("Caro"), await d.persona("Dani")];
  const auspicio = async (view) => (await sampleGuide(await repo.getPassView(view.pass.id))).sponsor;
  assert.deepEqual(await auspicio(ana), { path: d.poolPath, perPerson: 1, place: null, closed: null });
  await contar(d, ana);
  await contar(d, beto);
  assert.deepEqual([(await auspicio(ana)).place, (await auspicio(beto)).place], [1, 2]);
  await contar(d, beto);
  await repo.updatePass(caro.pass.id, { status: "checked_in", checkedInAt: new Date(Date.now() - 10 * 60_000).toISOString() });
  assert.deepEqual([(await auspicio(beto)).place, (await auspicio(caro)).closed], [2, "missed"], "leída dos veces es una sola");
  await contar(d, dani);
  assert.deepEqual([(await auspicio(dani)).place, (await auspicio(caro)).closed], [3, "full"]);
});

test("la votación y el informe aparecen cuando existen, y llegan con guia=1", async () => {
  const d = await conPuerta({ auto: true });
  const ana = await d.persona("Ana");
  const antes = (await pedirPase(ana.pass.id, "&guia=1")).guide;
  assert.deepEqual([antes.ballot, antes.report], [null, null]);
  assert.ok(!("guide" in (await pedirPase(ana.pass.id, ""))), "sin pedirla, la respuesta es la de siempre");
  const ballot = await saveBallot({ eventId: d.event.id, contractId: contrato(), question: "¿Cuál?", options: ["Quinua", "Tarpuy"], minEnrolled: 3, deployTx: null });
  const token = await shareReport(d.event.id);
  const { guide } = await pedirPase(ana.pass.id, "&guia=1");
  assert.deepEqual([guide.ballot, guide.report], [ballot.id, reportPath(token)]);
});

// ---------- Los pasos ----------

const PUESTOS = [{ code: "P", benefitId: null, name: "" }, { code: "M", benefitId: "polera", name: "Polera" }, { code: "A", benefitId: "almuerzo", name: "Almuerzo" }];
const GUIA = { stations: PUESTOS, sponsor: { path: "/pozo/C/1", perPerson: 1, place: null, closed: null }, ballot: "v1", report: "/informe/x" };
const NADA = { checkedIn: false, benefits: [{ id: "polera", redeemed: false }], voted: false, reportSeen: false };
const pasos = (guia, hecho) => guideSteps({ ...GUIA, ...guia }, { ...NADA, ...hecho }).map((s) => `${s.id} ${s.status}`);

test("los pasos se tildan con lo que pasa, y el auspicio no frena a los demás", () => {
  assert.deepEqual(pasos(), ["door now", "table later", "sponsor later", "vote later", "report later"]);
  assert.deepEqual(pasos({}, { checkedIn: true }), ["door done", "table now", "sponsor counting", "vote later", "report open"]);
  const polera = [{ id: "polera", redeemed: true }];
  assert.deepEqual(pasos({}, { checkedIn: true, benefits: polera }), ["door done", "table done", "sponsor counting", "vote now", "report open"], "el informe no espera a que vote");
  const pago = { sponsor: { ...GUIA.sponsor, place: 9 } };
  assert.deepEqual(pasos(pago, { checkedIn: true, benefits: polera, reportSeen: true }), ["door done", "table done", "sponsor done", "vote now", "report done"]);
  const todo = { checkedIn: true, benefits: polera, voted: true, reportSeen: true };
  assert.equal(isGuideOver(guideSteps({ ...GUIA, ...pago }, todo)), true);
  assert.equal(isGuideOver(guideSteps(GUIA, todo)), false, "falta que pague");
  assert.equal(isGuideOver(guideSteps({ ...GUIA, sponsor: { ...GUIA.sponsor, closed: "missed" } }, todo)), true, "y si no va a contar, no se espera");
});

test("sin auspicio abierto, sin votación o sin informe, la guía sigue sin ese paso", () => {
  assert.deepEqual(pasos({ sponsor: null, ballot: null, report: null }), ["door now", "table later"]);
  assert.deepEqual(guideSteps(GUIA, NADA).map((s) => s.href), ["/scan#P", "/scan#M", "/pozo/C/1", "#voto-v1", "/informe/x"]);
  // De qué credencial sale lo dice solo el enlace al escáner, que lo borra de la dirección: el informe es para compartir.
  assert.deepEqual(guideSteps(GUIA, NADA, { passId: "ABCDEFGH", accessKey: "a-_/b" }).map((s) => s.href), ["/scan#P&de=ABCDEFGH&k=a-_%2Fb", "/scan#M&de=ABCDEFGH&k=a-_%2Fb", "/pozo/C/1", "#voto-v1", "/informe/x"]);
  assert.equal(guideTable(PUESTOS, [{ id: "almuerzo", redeemed: false }]).code, "A", "la mesa de lo que trae su entrada");
  assert.equal(guideTable(PUESTOS, []), null);
});

test("en el escáner se lee dos veces y se pasa al puesto que sigue, y donde no corresponde se vuelve a la guía", () => {
  assert.deepEqual([stationMove(null, true), stationMove("ok", true), stationMove("already", true), stationMove("already", false)], ["read", "again", "next", "back"]);
  assert.deepEqual([stationMove("no", true), stationMove("no", false)], ["refused", "refused"]);
  assert.deepEqual([null, "polera", "almuerzo"].map((id) => nextStation(PUESTOS, id).code), ["M", "A", "P"]);
  assert.deepEqual([null, "polera", "almuerzo"].map((id) => nextStation(PUESTOS, id, ["polera"]).code), ["M", "P", "P"], "con la inscripción gratis no se ofrece la mesa del almuerzo");
  assert.equal(nextStation(PUESTOS.slice(0, 1), null), null, "con un solo puesto no hay a dónde ir");
  assert.equal(nextStation(PUESTOS, null, []), null, "ni con una entrada que no trae nada");
});

// ---------- La credencial prestada ----------

test("la credencial prestada es la de ese evento, vale mientras está abierta, y arma el mismo QR que lee la cámara", async () => {
  const d = await conPuerta({ auto: true });
  const { pass } = await d.persona("Ana");
  const { live } = await loadCredentialUnchecked(pass.id, { chain: false });
  const guardado = new Map();
  const store = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => void guardado.set(k, v), removeItem: (k) => void guardado.delete(k) };
  const ultima = () => lastPass(store, d.event.id);
  assert.equal(ultima(), null);
  lendPass(store, { eventId: d.event.id, passId: pass.id, name: "Ana", accessKey: "cl/ave", benefits: [d.lunch.id], grant: live });
  assert.equal(lastPass(store, "otro-evento"), null);
  const ahora = Date.now();
  const leida = await verifyQrPayloadInBrowser(await lentPayload(ultima(), 1, ahora), await getEventPublicKey(d.event.id), ahora, (await foto(d, "gate")).gate);
  assert.deepEqual([leida.ok, leida.passId, leida.via], [true, pass.id, "live"]);
  takeBackPass(store, "OTRA");
  assert.ok(isLent(ultima()), "cerrar otra credencial no se lleva esta");
  takeBackPass(store, pass.id);
  assert.equal(isLent(ultima()), false, "cerrada, ya no se puede leer");
  assert.ok(!JSON.stringify([...guardado]).includes(live.seed), "y no queda con qué armar su QR");
  assert.deepEqual([ultima().name, passHref(ultima())], ["Ana", `/p/${pass.id}?k=cl%2Fave`], "pero sí cómo volver a ella");
  guardado.set([...guardado.keys()][0], "{roto");
  assert.equal(ultima(), null);
});

test("los nombres que se proponen son todos distintos, y su correo no es de nadie", () => {
  const nombres = Array.from({ length: 100 }, (_, n) => sampleName(n));
  for (const lista of [nombres, CHARACTERS]) assert.equal(new Set(lista).size, lista.length);
  assert.equal(sampleEmail("Lía Cóndor", 35), "lia-condor-z@example.com");
  for (const nombre of [...nombres, ...CHARACTERS]) assert.ok(isEmailShaped(sampleEmail(nombre)));
});

// ---------- La votación abierta y el pozo de la corrida ----------

test("la votación que abre un guion con otra cuenta queda a nombre de la que la va a cerrar", async () => {
  const d = await conPuerta({ auto: true });
  const nacidas = [];
  rumboVote.deploy = async (spec) => (nacidas.push(spec), { contractId: contrato(), hash: "a".repeat(64) });
  const [event, admin] = [await repo.updateEvent(d.event.id, { published: true }), cuenta()];
  const abrir = (...extra) => createBallot(repo, event, { question: "¿Cuál?", options: ["Quinua", "Tarpuy"], minEnrolled: 3 }, 3, ...extra);
  assert.deepEqual([(await abrir()).ok, (await abrir(admin)).ok], [true, true]);
  assert.deepEqual(nacidas.map((s) => s.admin), [undefined, admin]);
});

test("con la votación abierta se dice cuántos votaron y no cuántos lleva cada opción; al cerrar, todo", async () => {
  const d = await eventoDePrueba(repo);
  const ballot = await saveBallot({ eventId: d.event.id, contractId: contrato(), question: "¿Cuál?", options: ["Quinua", "Tarpuy"], minEnrolled: 3, deployTx: null });
  const red = { enrolled: 3, votes: 2, closed: false, tally: [2, 0], pollId: "1", root: "1" };
  rumboVote.info = async () => ({ ...red });
  const visto = async () => {
    globalThis.__rumboVoteCopies = undefined;
    const { voted, options } = await publicBallot(repo, ballot);
    return [voted, options.map((o) => o.votes)];
  };
  assert.deepEqual(await visto(), [2, [null, null]]);
  Object.assign(red, { votes: 0, tally: [0, 0] });
  assert.deepEqual(await visto(), [0, [0, 0]], "sin votos no hay nada que callar");
  Object.assign(red, { votes: 2, tally: [2, 0], closed: true });
  assert.deepEqual(await visto(), [2, [2, 0]]);
});

test("el pozo que se avisa que lo hizo un programa es el de la corrida guardada", () => {
  const { pool, sample } = JSON.parse(readFileSync(new URL("../../contracts/deploy/presence.testnet.json", import.meta.url), "utf8"));
  assert.deepEqual([pool.contract, String(sample.poolId)], [PUBLISHED_POOL, SCRIPTED_POOL_ID]);
});
