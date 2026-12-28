import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

const datos = entornoDePrueba();
const sponsor = Keypair.random();
const puerta = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = sponsor.secret();
process.env.STELLAR_GATE_SECRET = puerta.secret();
process.env.RUMBO_DEPLOY_JSON = join(datos, "deploy.json");
const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { publishEvent, networkProvisioner } = await import("../src/server/kit/publicar.ts");

function despliegue(gate) {
  const accounts = { organizer: sponsor.publicKey(), treasury: sponsor.publicKey(), gate };
  writeFileSync(process.env.RUMBO_DEPLOY_JSON, JSON.stringify({ accounts, wasmHash: "00".repeat(32) }));
}

const llamadas = [];
globalThis.__rumboRpc = {
  async getAccount(id) {
    llamadas.push(id);
    throw new Error("Hasta acá llega la red de prueba");
  },
};

test("si la puerta del despliegue no es la del servidor, publicar no llama a la red ni cambia el borrador", async () => {
  despliegue(sponsor.publicKey());
  const repo = getRepo();
  const draft = await createEventFromTemplate(repo, { template: "devfest", lang: "es", name: "Otra puerta", startsAtLocal: "2026-12-05T09:00", place: "Santa Cruz", organizerName: "GDG" });
  const tipos = await repo.listTicketTypes(draft.id);
  const resultado = await publishEvent(repo, await repo.getEventById(draft.id), networkProvisioner);
  assert.deepEqual(llamadas, []);
  assert.deepEqual(resultado, { ok: false, reason: "deploy_failed", detail: "La puerta del despliegue no coincide con la del servidor." });
  assert.equal((await repo.getEventById(draft.id)).published, false);
  assert.deepEqual(await repo.listTicketTypes(draft.id), tipos);
});

test("con la misma puerta o la puerta propia de dos firmas, el despliegue llega a la red de mentira", async () => {
  llamadas.length = 0;
  const spec = { price: 0, capacity: 10, benefits: 1, organizerAccount: null };
  despliegue(puerta.publicKey());
  await assert.rejects(networkProvisioner.deploy(spec), /Hasta acá llega/);
  despliegue(sponsor.publicKey());
  await assert.rejects(networkProvisioner.deploy({ ...spec, gate: StrKey.encodeContract(Buffer.alloc(32)) }), /Hasta acá llega/);
  assert.deepEqual(llamadas, [sponsor.publicKey(), sponsor.publicKey()]);
});
