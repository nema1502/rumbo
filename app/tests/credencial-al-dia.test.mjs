// La credencial abierta se pone al día sola (issue #72): mientras está a la vista pide GET /api/pase/<pase>?k=
// cada minuto y al volver a la pestaña, con fuente=base, y actualiza el estado y los chips de los canjes. Esa
// consulta repetida lee solo la base: con cien credenciales abiertas no son cien pedidos a la red por minuto.
// La primera carga sigue igual (confirma con la cadena lo que la base todavía no tiene). Sin red.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const stellar = await import("../src/server/stellar.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { GET } = await import("../src/app/api/pase/[passId]/route.ts");

const repo = getRepo();

/** Una cadena de mentira que cuenta cada lectura y falla: la consulta repetida no tiene que tocarla. */
function cadenaQueCuenta() {
  const original = { status: stellar.rumboPass.status, info: stellar.rumboPass.info };
  const cuenta = { status: 0, info: 0 };
  stellar.rumboPass.status = async () => {
    cuenta.status++;
    throw new Error("la consulta repetida no lee la cadena");
  };
  stellar.rumboPass.info = async () => {
    cuenta.info++;
    throw new Error("la consulta repetida no lee la cadena");
  };
  return { cuenta, restaurar: () => Object.assign(stellar.rumboPass, original) };
}

async function pedir(passId, k, extra = "&fuente=base") {
  const res = await GET(await pedido(`http://localhost/api/pase/${passId}?k=${k}${extra}`, { method: "GET" }), { params: Promise.resolve({ passId }) });
  return { status: res.status, cache: res.headers.get("cache-control"), body: res.status === 200 ? await res.json() : null };
}

test("la consulta repetida lee solo la base y trae la entrada y el canje apenas quedan registrados", async () => {
  const d = await eventoDePrueba(repo, { slug: `al-dia-${Date.now().toString(36)}` });
  const ana = await paseDePrueba(repo, d, { name: "Ana Al Día" });
  const k = await getOrCreateAccessKey(ana.pass.id);
  const cadena = cadenaQueCuenta();
  try {
    const antes = await pedir(ana.pass.id, k);
    assert.equal(antes.status, 200);
    assert.equal(antes.cache, "no-store");
    assert.equal(antes.body.checkedIn, false);
    assert.equal(antes.body.benefits.find((b) => b.id === d.lunch.id).redeemed, false);

    // Pasa por la puerta.
    await repo.recordCheckIn({ clientId: `puerta-${ana.pass.id}`, eventId: d.event.id, passId: ana.pass.id, scannerId: "puerta" });
    const entro = await pedir(ana.pass.id, k);
    assert.equal(entro.body.checkedIn, true);
    assert.equal(entro.body.benefits.find((b) => b.id === d.lunch.id).state, "pendiente");

    // Canjea el almuerzo.
    await repo.recordRedemption({ clientId: `mesa-${ana.pass.id}`, eventId: d.event.id, passId: ana.pass.id, benefitId: d.lunch.id, scannerId: "mesa" });
    const comio = await pedir(ana.pass.id, k);
    const almuerzo = comio.body.benefits.find((b) => b.id === d.lunch.id);
    assert.equal(almuerzo.redeemed, true);
    assert.equal(almuerzo.state, "canjeado");

    assert.deepEqual(cadena.cuenta, { status: 0, info: 0 }, "ni status() ni info(): solo la base");
    assert.equal(comio.body.chainChecked, false);

    // Con la clave equivocada, 404 como siempre, y tampoco se pregunta a la cadena.
    assert.equal((await pedir(ana.pass.id, "x".repeat(22))).status, 404);
    assert.deepEqual(cadena.cuenta, { status: 0, info: 0 });
  } finally {
    cadena.restaurar();
  }
});

test("la entrada y cada canje enlazan solo su registro confirmado, en la consulta y en la copia sin señal", async () => {
  const { shownPass } = await import("../src/server/evento/credencial.ts");
  const { copiaActual } = await import("../src/lib/credencial-local.ts");
  const d = await eventoDePrueba(repo);
  const eventId = d.event.id;
  const shirt = await repo.createBenefit({ eventId, name: "Polera", kind: "merch" });
  await repo.linkBenefit(d.ticket.id, shirt.id, 1);
  const { pass } = await paseDePrueba(repo, d);
  const k = await getOrCreateAccessKey(pass.id);
  const input = { eventId, passId: pass.id };
  const entry = await repo.recordCheckIn(input);
  const lunch = await repo.recordRedemption({ ...input, benefitId: d.lunch.id });
  const merch = await repo.recordRedemption({ ...input, benefitId: shirt.id });
  const links = (view) => [view.arrival.txUrl, ...[d.lunch.id, shirt.id].map((id) => view.benefits.find((b) => b.id === id).txUrl)];
  const hashes = ["a", "b", "c"].map((c) => c.repeat(64));
  const urls = hashes.map((hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`);
  await repo.markCheckIn(entry.id, { synced: false, txHash: hashes[0] });
  const pending = (await pedir(pass.id, k)).body;
  assert.deepEqual(links(pending), [undefined, undefined, undefined]);
  await repo.markCheckIn(entry.id, { synced: true, txHash: hashes[0] });
  await repo.markRedemption(lunch.id, { synced: true, txHash: hashes[1] });
  assert.deepEqual(links((await pedir(pass.id, k)).body), [urls[0], urls[1], undefined]);
  await repo.markRedemption(merch.id, { synced: true, txHash: hashes[2] });
  const fresh = (await pedir(pass.id, k)).body;
  assert.deepEqual(links(fresh), urls);
  assert.deepEqual(links(shownPass(await loadCredentialUnchecked(pass.id, { chain: false }))), urls);
  assert.deepEqual(links(copiaActual({ view: pending }, fresh).view), urls);
});

test("la credencial ofrece el registro en ambos idiomas", async () => {
  const { translate } = await import("../src/i18n/index.ts");
  assert.equal(translate("es", "evento.credencial.registro"), "Ver el registro");
  assert.equal(translate("en", "evento.credencial.registro"), "View record");
});

test("la primera carga sigue confirmando con la cadena lo que la base todavía no tiene", async () => {
  const d = await eventoDePrueba(repo, { slug: `al-dia-cadena-${Date.now().toString(36)}` });
  const beto = await paseDePrueba(repo, d, { name: "Beto Cadena" });
  const k = await getOrCreateAccessKey(beto.pass.id);
  const original = stellar.rumboPass.status;
  let lecturas = 0;
  stellar.rumboPass.status = async () => (lecturas++, { has_pass: true, number: 1, checked_in: true, redeemed: [0] });
  try {
    const completa = await pedir(beto.pass.id, k, "");
    assert.ok(lecturas > 0, "sin fuente=base, la ruta confirma con la cadena");
    assert.equal(completa.body.checkedIn, true);
    assert.equal(completa.body.chainChecked, true);
    const pagina = await loadCredentialUnchecked(beto.pass.id);
    assert.equal(pagina.checkedIn, true, "la página también");
    const antes = lecturas;
    const repetida = await pedir(beto.pass.id, k);
    assert.equal(lecturas, antes, "la repetida no");
    assert.equal(repetida.body.checkedIn, false, "la base todavía no lo tiene");
  } finally {
    stellar.rumboPass.status = original;
  }
});

test("lo que trae la consulta repetida no deshace lo que la pantalla ya mostró como hecho", async () => {
  const { mergeCredentialStatus } = await import("../src/components/credencial/al-dia.ts");
  const mostrado = {
    checkedIn: true,
    benefits: [
      { id: "a", name: "Almuerzo", kind: "lunch", state: "canjeado", redeemed: true, inDraw: false },
      { id: "b", name: "Polera", kind: "merch", state: "paraRetirar", redeemed: false, inDraw: false },
      { id: "p", name: "Premio", kind: "prize", state: "sorteo", redeemed: false, inDraw: true },
    ],
  };
  const base = {
    checkedIn: false,
    benefits: [
      { id: "a", name: "Almuerzo", kind: "lunch", state: "pendiente", redeemed: false, inDraw: false },
      { id: "b", name: "Polera", kind: "merch", state: "canjeado", redeemed: true, inDraw: false },
      { id: "p", name: "Premio", kind: "prize", state: "ganado", redeemed: false, inDraw: false },
    ],
  };
  const junto = mergeCredentialStatus(mostrado, base);
  assert.equal(junto.checkedIn, true, "lo que confirmó la cadena al abrir queda");
  assert.deepEqual(
    junto.benefits.map((b) => [b.id, b.state, b.redeemed]),
    [
      ["a", "canjeado", true],
      ["b", "canjeado", true],
      ["p", "ganado", false],
    ],
  );
});

test("la credencial pide cada minuto y al volver a la pestaña, solo a la base, y sin avisos si no hay señal", () => {
  const fuente = readFileSync(join(APP_DIR, "src", "components", "evento", "CredencialAlDia.tsx"), "utf8");
  assert.match(fuente, /^"use client";/);
  assert.match(fuente, /60_000/);
  assert.match(fuente, /visibilitychange/);
  assert.match(fuente, /document\.hidden/);
  assert.match(fuente, /fuente=base/);
  assert.doesNotMatch(fuente, /Aviso/, "sin señal queda lo último, sin avisos");
  const credencial = readFileSync(join(APP_DIR, "src", "components", "evento", "Credencial.tsx"), "utf8");
  assert.match(credencial, /CredencialAlDia/);
  const pagina = readFileSync(join(APP_DIR, "src", "app", "p", "[passId]", "page.tsx"), "utf8");
  assert.match(pagina, /<Credencial view=.*accessKey=\{key\}/);
});
