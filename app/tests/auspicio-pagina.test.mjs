// La página del enlace que recibe quien auspicia (/auspiciar/<enlace>), como la arma el servidor: qué lleva, qué no, y qué pasa con un
// enlace que se cortó. Todo lo que se le pasa al navegador lo puede leer cualquiera que tenga el enlace.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { navegador } from "./lib/navegador-falso.mjs";
import { entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";
import "./lib/dibujar.mjs";
import { contratoNuevo, redDeAuspicio } from "./lib/red-de-auspicio.mjs";

entornoDePrueba();
process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError, getTestAsset, walletChain } = await import("../src/server/stellar.ts");
const { GATE_WASM, POOL_WASM } = await import("../src/server/pozo.ts");
const { gateClosesAt } = await import("../src/server/presencia/contrato.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { cancelInvite, inviteSponsor } = await import("../src/server/presencia/celular/invitacion.ts");
const { sponsorshipState } = await import("../src/server/presencia/pozo-evento.ts");
const { default: SponsorPage, generateMetadata } = await import("../src/app/auspiciar/[token]/page.tsx");
const { default: InviteNotFound } = await import("../src/app/auspiciar/[token]/not-found.tsx");

const repo = getRepo();
walletChain.hasTestTrustline = async () => true;
globalThis.__rumboPresenceChain = redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset: getTestAsset() }).chain;

/** Un evento publicado con su puerta y el enlace para quien auspicia. */
async function invitado(cambios = {}) {
  const d = await eventoDePrueba(repo);
  const event = await repo.updateEvent(d.event.id, { organizerAccount: Keypair.random().publicKey(), published: true, ...cambios });
  await T.chooseGate(event.id);
  await T.setGateContract(event.id, { contractId: contratoNuevo(), poolContract: contratoNuevo(), closesAt: new Date(gateClosesAt(event) * 1000).toISOString() });
  assert.deepEqual(await inviteSponsor(event, { perPerson: "1.5", maxPeople: 20, advance: "0" }), { ok: true });
  return { event, token: (await sponsorshipState(event.id, { chain: false })).invite.path.split("/").pop() };
}
const abrir = (token, lang = "es") => navegador({ lang }).pide(() => SponsorPage({ params: Promise.resolve({ token }) }));

test("la página lleva el trato y el evento, y nada de quien organiza ni de sus cuentas", async () => {
  const { event, token } = await invitado();
  const { props } = await abrir(token);
  assert.deepEqual([props.token, props.path, props.eventId], [token, `/auspiciar/${token}`, event.id]);
  assert.deepEqual([props.deal.perPerson, props.deal.maxPeople, props.first.phase, props.first.deposit, props.first.isMine], ["1.5", 20, "invited", 30, false]);
  assert.deepEqual([props.event.name, props.event.path, props.event.organizer], [event.name, `/e/${event.slug}`, event.organizerName]);
  assert.equal(props.isle.props.next, "fountain", "la fuente espera su plata");
  const { isle, ...pasa } = props;
  const todo = JSON.stringify(pasa);
  for (const secreto of [event.organizerAccount, event.organizerKey, process.env.STELLAR_SPONSOR_SECRET]) if (secreto) assert.ok(!todo.includes(secreto));
});

test("cada quien la lee en su idioma, no se indexa, y en el chat donde la mandaron se ve de qué es", async () => {
  const { event, token } = await invitado();
  assert.notEqual((await abrir(token, "en")).props.event.closes, (await abrir(token, "es")).props.event.closes);
  const vista = await navegador().pide(() => generateMetadata({ params: Promise.resolve({ token }) }));
  assert.deepEqual([vista.robots, vista.title], [{ index: false, follow: false }, `Tu auspicio, ${event.name}`]);
  assert.equal(vista.openGraph.description, "Pagás 1,5 USDC de prueba por cada persona que entre, hasta 20. Lo que sobra te vuelve.");
  assert.deepEqual(await navegador().pide(() => generateMetadata({ params: Promise.resolve({ token: "A".repeat(22) }) })), { title: "Tu auspicio" }, "de uno que no vale no dice nada");
});

test("un enlace cortado, o inventado, contesta 404 y dice a quién pedirle otro", async () => {
  const { event, token } = await invitado();
  assert.deepEqual(await cancelInvite(event.id), { ok: true });
  for (const nada of [token, "A".repeat(22), "../../etc"]) await assert.rejects(abrir(nada), (error) => /NEXT_HTTP_ERROR_FALLBACK;404/.test(error.digest));
  const { props } = await navegador().pide(() => InviteNotFound());
  assert.deepEqual([props.title, props.line], ["Este enlace ya no vale", "Pedile otro a quien organiza."]);
});
