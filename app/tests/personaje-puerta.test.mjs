import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { savePassCharacter } = await import("../src/server/personaje.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const { buildSnapshot } = await import("../src/server/escaner.ts");
const { decideVerdict } = await import("../src/lib/escaner-api.ts");
const { addAtDoor, searchDoor } = await import("../src/server/puerta.ts");
const { createStand, recordVisit } = await import("../src/server/stands.ts");
const repo = getRepo();
const code = "2644010302";

async function fixture() {
  const data = await eventoDePrueba(repo);
  const { event } = data;
  const { pass, person } = await paseDePrueba(repo, data);
  const qr = await qrImpreso(event.id, pass.id);
  assert.equal(await savePassCharacter(pass.id, await getOrCreateAccessKey(pass.id), code), true);
  const key = await getEventPublicKey(event.id);
  const access = { event, kind: "gate", publicKey: Buffer.from(key).toString("base64url") };
  return { data, event, access, pass, person, verified: await verifyQrSignature(qr, key) };
}

test("la puerta muestra el personaje elegido solo al entrar, con el mismo QR impreso", async () => {
  const { data, event, access, pass, verified } = await fixture();
  const other = await paseDePrueba(repo, data);
  const { passes, station } = await buildSnapshot(repo, access);
  const info = passes.find((p) => p.id === pass.id);
  assert.equal(info.characterCode, code);
  assert.equal("characterCode" in passes.find((p) => p.id === other.pass.id), false);
  const result = decideVerdict(verified, station, info);
  assert.equal(result.kind, "ok");
  assert.equal(result.characterCode, code);
  const again = decideVerdict(verified, station, info, { checkedInAt: event.startsAt });
  assert.equal(again.kind, "already");
  assert.equal("characterCode" in again, false);
  await repo.revokePass(event.id, pass.id);
  const fresh = await buildSnapshot(repo, access);
  assert.equal(fresh.passes.some((p) => p.id === pass.id), false);
  const denied = decideVerdict(verified, fresh.station, info);
  assert.equal(denied.reason, "revoked");
  assert.equal("characterCode" in denied, false);
  const matches = await searchDoor(repo, event, "Ana Prueba");
  assert.deepEqual(matches.map((m) => m.passId), [other.pass.id]);
  assert.equal("characterCode" in matches[0], false);
});

test("la búsqueda y el alta manual de un pase existente traen el personaje", async () => {
  const { event, person } = await fixture();
  const [match] = await searchDoor(repo, event, person.name);
  assert.equal(match.characterCode, code);
  const added = await addAtDoor(repo, event, { name: person.name, email: person.email, lang: "es" });
  assert.equal(added.kind, "existing");
  assert.deepEqual(added.match, match);
});

test("ni la mesa ni el stand que ya recibió la visita reciben el personaje", async () => {
  const { data, access, event, pass } = await fixture();
  const stand = await createStand(event, { name: "Acme" }, repo);
  await recordVisit({ standId: stand.id, passId: pass.id }, repo);
  for (const station of [{ kind: "stand", stand }, { kind: "benefit", benefit: data.lunch }]) {
    const snapshot = await buildSnapshot(repo, { ...access, ...station });
    assert.equal(snapshot.passes[0].id, pass.id);
    assert.equal("characterCode" in snapshot.passes[0], false);
    assert.equal(JSON.stringify(snapshot).includes(code), false);
  }
});
