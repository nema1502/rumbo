// La página de un evento que ya pasó: no invita a inscribirse, y si queda algo que cualquiera puede mirar, su botón lleva ahí.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { lookBack } = await import("../src/server/evento/despues.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { evento: textos } = await import("../src/i18n/evento.ts");

const repo = getRepo();
const MINUTE = 60_000;
const contrato = () => StrKey.encodeContract(randomBytes(32));

/** El evento tal como lo lee la página, y el momento en que termina. */
async function conFinal() {
  const { event } = await eventoDePrueba(repo);
  const ends = Date.parse(event.startsAt) + 60 * MINUTE;
  return { event: { ...event, endsAt: new Date(ends).toISOString() }, ends };
}

test("el de muestra, cuando termina, lleva a su día otra vez; mientras pasa, a inscribirse", async () => {
  const { event, ends } = await conFinal();
  await T.chooseGate(event.id, { autoAuthorize: true });
  assert.equal(await lookBack(event, ends - MINUTE), null);
  assert.deepEqual(await lookBack(event, ends), { href: `/vivo/${event.slug}?dia=1`, label: "evento.pasado.ver" });
});

test("el de cualquiera, cuando termina, no enlaza su pared: es de quien organiza", async () => {
  const { event, ends } = await conFinal();
  assert.equal(await lookBack(event, ends + MINUTE), null);
  await T.chooseGate(event.id);
  assert.equal(await lookBack(event, ends + MINUTE), null);
});

test("el que se repitió con nombres inventados lleva a la gente por la que se pagó", async () => {
  const { event, ends } = await conFinal();
  const replay = { ...event, name: "Replay with invented names: a Saturday workshop" };
  assert.equal(await lookBack(replay, ends + MINUTE), null, "sin auspicio no hay a dónde ir");
  const pool = contrato();
  await T.chooseGate(event.id);
  await T.setGateContract(event.id, { contractId: contrato(), poolContract: pool, closesAt: event.endsAt });
  await T.saveEventPool({ eventId: event.id, sponsor: Keypair.random().publicKey(), perPerson: 10_000_000n, maxPeople: 49, advance: 0n, secret: Keypair.random().secret() });
  await T.markEventPool(event.id, { station: 1, poolId: 7 });
  assert.deepEqual(await lookBack(replay, ends + MINUTE), { href: `/pozo/${pool}/7`, label: "evento.repetido.ver" });
});

test("la página no ofrece entradas de un evento que ya pasó, y lo dice en los dos idiomas", () => {
  const page = readFileSync(new URL("../src/app/e/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /listOnly \|\| over \? \[\] : readOffers\(event, tickets\)/);
  for (const lang of ["es", "en"]) for (const key of ["evento.termino", "evento.pasado.ver", "evento.repetido.ver"]) assert.ok(textos[lang][key], `${lang} ${key}`);
});
