// La app con una red de mentira, para ver y probar el auspicio con el celular sin esperar a la de Stellar y sin gastar nada: el juego de
// /auspiciar y un evento de verdad con su enlace, su puerta y su gente. Todo vive en memoria y en una carpeta temporal que se borra al
// salir. La red de mentira comprueba las firmas, los montos y los números como los contratos (tests/lib/red-de-auspicio.mjs).
//
//   node scripts/auspiciar-local.mjs [--port 3260] [--ledger 2500] [--lang en]
//
//   --ledger   cuánto tarda en entrar cada transacción, en milisegundos. La de verdad anda por los cinco segundos
//
// Con la app prendida, estas direcciones mueven la red de mentira (son de este guion, la app no las tiene):
//   /__arrive             alguien llega a la puerta del evento de verdad y la leen con las dos firmas
//   /__fail?step=deposit  ese paso falla la próxima vez: createAccount, money, station, setKey, deposit, recordMany, recordAnyway, cancel
//   /__cut?step=deposit   lo mismo, pero entra y se pierde la respuesta
//   /__ledger?ms=5000     cambia cuánto tarda cada transacción
//
// Los enlaces son de esta corrida y no abren nada en ningún otro lado. El del panel lleva su clave: queda en un archivo y no se imprime.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";

const { values: args } = parseArgs({ options: { port: { type: "string", default: "3260" }, ledger: { type: "string", default: "2500" }, lang: { type: "string", default: "en" } } });
const port = Number(args.port);
const base = `http://localhost:${port}`;
process.chdir(APP_DIR);
register("../tests/lib/alias.mjs", import.meta.url);
const folder = mkdtempSync(join(tmpdir(), "rumbo-auspiciar-"));
// Nada de .env.local ni de la red: Next no pisa lo que ya está en el entorno, también si está vacío.
for (const name of Object.keys(process.env)) if (/^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(name)) process.env[name] = "";
const nowhere = "http://127.0.0.1:9";
Object.assign(process.env, {
  RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: folder, RUMBO_MAILER: "dev", RUMBO_PRESENCE: "1", NEXT_PUBLIC_BASE_URL: base, NEXT_TELEMETRY_DISABLED: "1",
  STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: Keypair.random().secret(), STELLAR_CHANNELS: "1", STELLAR_SPARE_ACCOUNTS: "0",
  STELLAR_RPC_URL: nowhere, STELLAR_HORIZON_URL: nowhere, STELLAR_FRIENDBOT_URL: nowhere,
});
for (const name of ["STELLAR_GATE_SECRET", "STELLAR_ISSUER_SECRET", "RUMBO_ACCOUNTS", "RUMBO_CHAIN", "RUMBO_DEPLOY_JSON", "RUMBO_LIST_ONLY_EVENTS"]) process.env[name] = "";

const { contratoNuevo, redDeAuspicio } = await import("../tests/lib/red-de-auspicio.mjs");
const { ContractError, getTestAsset, walletChain } = await import("../src/server/stellar.ts");
const { GATE_WASM, POOL_WASM } = await import("../src/server/pozo.ts");
const { red, chain } = redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset: getTestAsset() });
globalThis.__rumboPresenceChain = chain;
globalThis.__rumboProvisioner = { deploy: async () => contratoNuevo(), allow: async () => ({ ok: false, reason: "not_configured", detail: null }) };
walletChain.hasTestTrustline = async () => true;

const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate, getTemplate, suggestedStart } = await import("../src/server/kit/plantillas.ts");
const { defaultDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { ensurePractice } = await import("../src/server/presencia/celular/armar-practica.ts");
const { inviteSponsor } = await import("../src/server/presencia/celular/invitacion.ts");
const { countPeople, noteReading } = await import("../src/server/presencia/contar.ts");
const { sponsorshipState } = await import("../src/server/presencia/pozo-evento.ts");
const { certifyPhone, liveGate, registerScanner, scanGate } = await import("../src/server/presencia/puerta.ts");
const { sampleName } = await import("../src/lib/nombres-muestra.ts");
const { deviceLetters, proveReading } = await import("../src/lib/presencia-lectura.ts");
const { bytesToBase64url } = await import("../src/lib/qr-codec.ts");
const { buildSignedPayload } = await import("../src/lib/qr-live.ts");
const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const { phoneKey } = await import("./lib/door-phones.mjs");
const repo = getRepo();

// ---------- El evento de práctica, y uno de verdad con su enlace ----------

await ensurePractice();
const draft = await createEventFromTemplate(repo, { template: "meetup", lang: args.lang, name: args.lang === "es" ? "Noche de demos" : "Demo night", startsAtLocal: suggestedStart(), place: "Santa Cruz de la Sierra", organizerName: args.lang === "es" ? "La comunidad" : "The community", organizerAccount: Keypair.random().publicKey() });
await saveDraft(repo, draft, { ...defaultDraft(getTemplate("meetup"), args.lang), slots: {}, sponsorPays: true }, args.lang);
await publishEvent(repo, draft);
const event = await repo.getEventById(draft.id);
await inviteSponsor(event, { perPerson: "1", maxPeople: 20, advance: "0" });
const { invite } = await sponsorshipState(event.id, { chain: false });
const [ticket] = await repo.listTicketTypes(event.id);

const door = phoneKey();
const doorKey = bytesToBase64url(door.publicKey);
let arrived = 0;
/** Alguien llega a la puerta y su celular firma: es lo que hace que ese celular de la puerta pida contar. */
async function someoneArrives() {
  await registerScanner(event.id, doorKey, "door-phone", "local");
  const name = sampleName(arrived++);
  const person = await repo.upsertPerson({ name, email: `visit-${arrived}@example.com` });
  const pass = await repo.updatePass((await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticket.id, status: "pending" })).id, { account: Keypair.random().publicKey(), status: "active" });
  const view = await repo.getPassView(pass.id);
  const gate = await liveGate(view);
  if (gate?.station == null) return `${name} came in. Nobody counts yet: the sponsor has not put the money in`;
  const phone = phoneKey();
  const { certificate } = await certifyPhone(view, bytesToBase64url(phone.publicKey));
  const known = await scanGate(event.id, null);
  const { signed } = await verifyQrSignature(await buildSignedPayload(pass.id, gate, gate.station, phone, certificate, Date.now()), await getEventPublicKey(event.id), known);
  const scannedAt = new Date().toISOString();
  const proof = await proveReading({ networkPassphrase: known.networkPassphrase, gate: known.contract }, signed, scannedAt, door);
  await noteReading(event.id, { clientId: crypto.randomUUID(), passId: pass.id, scannedAt, scannerId: "door-phone", proof }, signed);
  await countPeople(event.id);
  return `${name} was read by the phone with the letters ${deviceLetters(doorKey)}`;
}

/** Lo que se puede pedir desde afuera para llevar una pantalla a donde hace falta. */
const CONTROLS = {
  "/__arrive": someoneArrives,
  "/__fail": (query) => ((red.falla[query.get("step")] = new Error("fetch failed")), "it fails the next time"),
  "/__cut": (query) => (red.corta.add(query.get("step")), "it goes in, and the answer is lost"),
  "/__ledger": (query) => ((red.tarda = Number(query.get("ms"))), `${red.tarda} ms each`),
};

// ---------- La app, en este mismo proceso ----------

const { default: next } = await import("next");
const app = next({ dev: true, dir: APP_DIR, hostname: "localhost", port });
await app.prepare();
const answer = app.getRequestHandler();
const server = createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, base);
  if (!Object.hasOwn(CONTROLS, pathname)) return answer(request, response);
  try {
    response.end(`${await CONTROLS[pathname](searchParams)}\n`);
  } catch (error) {
    response.writeHead(500).end(`${error.message}\n`);
  }
});
await new Promise((resolve) => server.listen(port, resolve));
// Recién ahora la red tarda lo suyo: armar los eventos no tiene por qué esperar.
red.tarda = Number(args.ledger);

const linksFile = join(folder, "links.json");
const links = {
  game: `${base}/auspiciar?lang=${args.lang}`,
  sponsor: `${base}${invite.path}?lang=${args.lang}`,
  panel: `${base}/admin/${event.slug}?k=${await getOrCreateOrganizerKey(event.id)}&lang=${args.lang}`,
  doorLetters: deviceLetters(doorKey),
};
writeFileSync(linksFile, JSON.stringify(links, null, 2));

console.log(`
The app with a made-up network, at ${base}. Each transaction takes ${args.ledger} ms.
  The game             ${links.game}
  The sponsor's link   ${links.sponsor}
  The organizer's panel is in ${linksFile}
Open ${base}/__arrive for someone to arrive at that event's door: its phone shows ${links.doorLetters}. Ctrl+C stops it.`);

const leave = () => {
  server.close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, leave);
