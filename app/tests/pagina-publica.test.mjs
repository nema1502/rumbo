// La página pública con los números de cada evento (site/numeros.html): suma varios eventos, entran solo los
// que su comunidad aceptó mostrar, y no lleva lo que quien organiza carga a mano ni lo de quien auspicia.
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { buildPublicPageData, isPublicOptIn } = await import("../src/server/informe/publico.ts");
const { applyOrganizerInput } = await import("../scripts/lib/informe-pdf.mjs");

const hash = (n) => n.toString(16).padStart(2, "0").repeat(32);
let k = 0;

/** Un evento con `gente` pases inscriptos en la cadena; `entran` de ellos pasan la puerta y `canjean` almuerzan. */
async function evento(repo, slug, { gente, entran, canjean }) {
  const datos = await eventoDePrueba(repo, { slug });
  for (let i = 0; i < gente; i++) {
    const { pass } = await paseDePrueba(repo, datos, { name: `Persona Secreta ${i}`, email: `secreta${slug}${i}@example.com` });
    await repo.updatePass(pass.id, { txHash: hash(++k) });
    if (i < entran) {
      const c = await repo.recordCheckIn({ clientId: `pp:${pass.id}`, eventId: datos.event.id, passId: pass.id, scannerId: "puerta", scannedAt: "2026-11-22T09:12:00-04:00" });
      await repo.markCheckIn(c.id, { synced: true, txHash: hash(++k) });
      await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: "2026-11-22T09:12:00-04:00" });
    }
    if (i < canjean) {
      const r = await repo.recordRedemption({ clientId: `pr:${pass.id}`, eventId: datos.event.id, passId: pass.id, benefitId: datos.lunch.id, scannerId: "mesa", scannedAt: "2026-11-22T12:30:00-04:00" });
      await repo.markRedemption(r.id, { synced: true, txHash: hash(++k) });
    }
  }
  return buildEventReportData(datos.event, repo);
}

/** Lo que quien organiza carga a mano y lo de quien auspicia, como lo deja `informe.mjs --json`. */
function conLoDeAMano(data) {
  return applyOrganizerInput(data, {
    foodSpendUsd: 321,
    stellarMinutes: 47,
    sponsor: "Auspiciante Escondido",
    sponsorBenefit: "Café Escondido",
    sponsorContacts: 9,
    raffleProof: "https://sorteo.example.com/comprobante-escondido",
  });
}

test("el informe trae una muestra de las transacciones de las credenciales y de los canjes", async () => {
  const data = await evento(getRepo(), "pp-muestra", { gente: 3, entran: 2, canjean: 1 });
  assert.equal(data.issueTxs.recorded, 3);
  assert.equal(data.issueTxs.sample.length, 3);
  assert.equal(data.redemptionTxs.recorded, 1);
  assert.equal(data.redemptionTxs.sample.length, 1);
  assert.match(data.redemptionTxs.sample[0].hash, /^[0-9a-f]{64}$/);
});

test("suma varios eventos y deja afuera los que su comunidad no aceptó", async () => {
  const repo = getRepo();
  const uno = conLoDeAMano(await evento(repo, "pp-uno", { gente: 3, entran: 2, canjean: 2 }));
  const dos = await evento(repo, "pp-dos", { gente: 2, entran: 1, canjean: 0 });
  const dijoQueNo = await evento(repo, "pp-no", { gente: 5, entran: 5, canjean: 5 });
  const sinRespuesta = await evento(repo, "pp-sin", { gente: 4, entran: 4, canjean: 4 });

  const optIns = [
    { slug: "pp-uno", optIn: true, photo: "assets/numeros/pp-uno.jpg", alt: { es: "La puerta", en: "The door" } },
    { slug: "pp-dos", optIn: true, video: "https://example.com/pp-dos.mp4" },
    { slug: "pp-no", optIn: false, photo: "assets/numeros/pp-no.jpg" },
  ];
  const page = buildPublicPageData([uno, dos, dijoQueNo, sinRespuesta], optIns, { generatedAt: "2026-12-01T10:00:00-04:00" });

  assert.equal(page.version, 1);
  assert.equal(page.generatedAt, "2026-12-01T10:00:00-04:00");
  assert.deepEqual(page.events.map((e) => e.slug).sort(), ["pp-dos", "pp-uno"]);
  assert.deepEqual(page.totals, { events: 2, issued: 5, checkedIn: 3, redeemed: 2 });

  const e1 = page.events.find((e) => e.slug === "pp-uno");
  assert.equal(e1.issued.count, 3);
  assert.equal(e1.checkedIn.count, 2);
  assert.equal(e1.redeemed.count, 2);
  for (const n of [e1.issued, e1.checkedIn, e1.redeemed]) {
    assert.ok(n.txs.length > 0 && n.txs.length <= 3, "cada número con algunas de sus transacciones");
    for (const tx of n.txs) assert.match(tx.url, /^https:\/\/stellar\.expert\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);
  }
  assert.deepEqual(e1.contracts, [{ id: "CPRUEBA", url: "https://stellar.expert/explorer/testnet/contract/CPRUEBA" }]);
  assert.deepEqual(e1.media, { kind: "photo", src: "assets/numeros/pp-uno.jpg", poster: null, alt: { es: "La puerta", en: "The door" } });
  assert.equal(page.events.find((e) => e.slug === "pp-dos").media.kind, "video");

  // Lo de quien organiza a mano, lo de quien auspicia y las personas no llegan a la página.
  const json = JSON.stringify(page);
  for (const ausente of ["Escondido", "comprobante", "321", "Secreta", "example.com/pp-no", "pp-no", "pp-sin"]) {
    assert.ok(!json.includes(ausente), `la página trae ${ausente}`);
  }
  for (const e of page.events) {
    for (const key of ["foodSpendUsd", "stellarMinutes", "sponsor", "raffle", "stands", "route", "benefits"]) assert.ok(!(key in e), `la página trae ${key}`);
  }
});

test("sin una respuesta explícita, el evento no entra", () => {
  assert.equal(isPublicOptIn({ slug: "x", optIn: true }), true);
  for (const no of [undefined, null, {}, { slug: "x" }, { slug: "x", optIn: "true" }, { slug: "x", optIn: 1 }, { slug: "x", optIn: false }]) {
    assert.equal(isPublicOptIn(no), false, JSON.stringify(no));
  }
});

for (const respuestas of [[true, false], [false, true]]) {
  const slug = "pp-conflicto";
  const events = respuestas.map((optIn) => ({ slug, optIn, datos: "inexistente.json" }));
  const mensaje = `El evento ${slug} aparece más de una vez en la lista.`;

  test(`la página rechaza el consentimiento contradictorio (${respuestas})`, async () => {
    const data = await evento(getRepo(), `${slug}-${respuestas[0]}`, { gente: 1, entran: 0, canjean: 0 });
    const report = { ...data, event: { ...data.event, slug } };
    assert.throws(() => buildPublicPageData([report], events), { message: mensaje });
  });

  test(`el script rechaza el consentimiento contradictorio antes de leer informes y conserva la salida (${respuestas})`, () => {
    const dir = mkdtempSync(join(tmpdir(), "rumbo-consentimiento-"));
    const lista = join(dir, "eventos.json");
    const salida = join(dir, "datos.json");
    const anterior = '{"events":[]}\n';
    writeFileSync(lista, JSON.stringify({ events }));
    writeFileSync(salida, anterior);
    const result = spawnSync(process.execPath, ["scripts/pagina-publica.mjs", "--eventos", lista, "--salida", salida], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, `${mensaje}\n`);
    assert.equal(readFileSync(salida, "utf8"), anterior);
  });
}

test("no publica ejemplos ni fotos con enlaces raros", async () => {
  const data = await evento(getRepo(), "pp-raro", { gente: 1, entran: 0, canjean: 0 });
  assert.throws(() => buildPublicPageData([{ ...data, example: true }], [{ slug: "pp-raro", optIn: true }]), /ejemplo/);
  for (const malo of ["javascript:alert(1)", "//otro.example.com/x.jpg", "http://example.com/x.jpg", "../fuera.jpg"]) {
    assert.throws(() => buildPublicPageData([data], [{ slug: "pp-raro", optIn: true, photo: malo }]), /foto|video/, malo);
  }
});

test("el script arma el JSON de la página desde los JSON del informe", async () => {
  const repo = getRepo();
  const dir = mkdtempSync(join(tmpdir(), "rumbo-pagina-"));
  const a = conLoDeAMano(await evento(repo, "pp-script-a", { gente: 2, entran: 2, canjean: 1 }));
  const b = await evento(repo, "pp-script-b", { gente: 3, entran: 0, canjean: 0 });
  writeFileSync(join(dir, "a.json"), JSON.stringify(a));
  writeFileSync(join(dir, "b.json"), JSON.stringify(b));
  writeFileSync(
    join(dir, "eventos.json"),
    JSON.stringify({ events: [{ slug: "pp-script-a", optIn: true, datos: "a.json" }, { slug: "pp-script-b", datos: "b.json" }] }),
  );
  const salida = join(dir, "datos.json");
  await promisify(execFile)(process.execPath, ["scripts/pagina-publica.mjs", "--eventos", join(dir, "eventos.json"), "--salida", salida]);
  const page = JSON.parse(readFileSync(salida, "utf8"));
  assert.deepEqual(page.events.map((e) => e.slug), ["pp-script-a"]);
  assert.deepEqual(page.totals, { events: 1, issued: 2, checkedIn: 2, redeemed: 1 });
  assert.ok(!JSON.stringify(page).includes("Escondido"));
});
