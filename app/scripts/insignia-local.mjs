// La app con una red de mentira, para ver y probar la insignia de haber estado sin esperar a la de Stellar y sin gastar nada: el sello de la
// credencial encendida, su ventana, su página y sus imágenes. Todo vive en memoria y en una carpeta temporal que se borra al salir. La red
// de mentira contesta lo mismo que el contrato (tests/lib/red-de-insignia.mjs).
//
//   node scripts/insignia-local.mjs [--port 3270] [--ledger 5000]
//
//   --ledger   cuánto tarda en entrar cada transacción, en milisegundos. La de verdad anda por los cinco segundos
//
// Con la app prendida, estas direcciones mueven la red de mentira (son de este guion, la app no las tiene):
//   /__pass?event=sample&lang=es   alguien más entra, y contesta el enlace de su credencial y el de su insignia. Los eventos: sample (la
//                                  guía completa: se enciende sola), meetup (de noche), taller (a la tarde), charla (a la mañana) y secret
//                                  (del que no se dice nada en público). Con &given=1 ya tiene su insignia; con &name=, se llama así
//   /__fail?step=claim             ese paso falla la próxima vez: deploy, claim, transfer
//   /__ledger?ms=5000              cambia cuánto tarda cada transacción
//   /__down?on=1                   la red deja de contestar lo que se le pregunta. Con on=0, vuelve
//
// Los enlaces son de esta corrida y no abren nada en ningún otro lado.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";

const { values: args } = parseArgs({ options: { port: { type: "string", default: "3270" }, ledger: { type: "string", default: "5000" } } });
const port = Number(args.port);
const base = `http://localhost:${port}`;
process.chdir(APP_DIR);
register("../tests/lib/alias.mjs", import.meta.url);

const folder = mkdtempSync(join(tmpdir(), "rumbo-insignia-"));
// Nada de .env.local ni de la red: Next no pisa lo que ya está en el entorno, también si está vacío.
for (const name of Object.keys(process.env)) if (/^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(name)) process.env[name] = "";
const nowhere = "http://127.0.0.1:9";
Object.assign(process.env, {
  RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: folder, RUMBO_MAILER: "dev", NEXT_PUBLIC_BASE_URL: base, NEXT_TELEMETRY_DISABLED: "1",
  STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: Keypair.random().secret(), STELLAR_CHANNELS: "1", STELLAR_SPARE_ACCOUNTS: "0",
  STELLAR_RPC_URL: nowhere, STELLAR_HORIZON_URL: nowhere, STELLAR_FRIENDBOT_URL: nowhere, RUMBO_LIST_ONLY_EVENTS: "encuentro-privado",
});
for (const name of ["STELLAR_GATE_SECRET", "STELLAR_ISSUER_SECRET", "RUMBO_ACCOUNTS", "RUMBO_CHAIN", "RUMBO_DEPLOY_JSON", "RUMBO_PRESENCE"]) process.env[name] = "";

const { contratoNuevo, redDeAuspicio } = await import("../tests/lib/red-de-auspicio.mjs");
const { redDeInsignia } = await import("../tests/lib/red-de-insignia.mjs");
const { ContractError, getTestAsset } = await import("../src/server/stellar.ts");
const { GATE_WASM, POOL_WASM } = await import("../src/server/pozo.ts");
globalThis.__rumboPresenceChain = redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset: getTestAsset() }).chain;
globalThis.__rumboProvisioner = { deploy: async () => contratoNuevo(), allow: async () => ({ ok: false, reason: "not_configured", detail: null }) };
const { red, entra, chain } = redDeInsignia({ ContractError });
let isDown = false;
globalThis.__rumboBadgeChain = {
  ...chain,
  badge: (...asked) => {
    if (isDown) throw new Error("fetch failed");
    return chain.badge(...asked);
  },
};

const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate, getTemplate, suggestedStart } = await import("../src/server/kit/plantillas.ts");
const { defaultDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { giveBadge } = await import("../src/server/insignia/insignia.ts");
const { chooseGate } = await import("../src/server/presencia/tablas.ts");
const { sampleName } = await import("../src/lib/nombres-muestra.ts");
const repo = getRepo();

// ---------- Los eventos, cada uno con su isla y su hora ----------

/** Cuatro horas del día, en Bolivia. */
const EVENTS = {
  sample: { template: "hackaton", at: "18:08", es: "Hackatón de muestra", en: "Sample hackathon" },
  meetup: { template: "meetup", at: "20:15", es: "Noche de demos", en: "Demo night" },
  taller: { template: "taller", at: "15:20", es: "Taller de contratos inteligentes para principiantes", en: "Smart contracts workshop for beginners" },
  charla: { template: "devfest", at: "09:05", es: "DevFest de la comunidad", en: "Community DevFest" },
  secret: { template: "meetup", at: "20:15", es: "Encuentro privado", en: "Encuentro privado" },
};

async function publish(key, lang) {
  const { template, [lang]: name } = EVENTS[key];
  const draft = await createEventFromTemplate(repo, { template, lang, name, startsAtLocal: suggestedStart(), place: "Santa Cruz de la Sierra", organizerName: lang === "es" ? "La comunidad" : "The community", organizerAccount: Keypair.random().publicKey() });
  if (key === "sample") await chooseGate(draft.id, { autoAuthorize: true });
  await saveDraft(repo, draft, defaultDraft(getTemplate(template), lang), lang);
  await publishEvent(repo, draft);
  const event = await repo.getEventById(draft.id);
  await ensureStationCodes(event);
  const made = { event, people: 0 };
  for (let i = 0; i < 6; i++) await arrives(made, key);
  return made;
}

/** La puerta la leyó, y su red lo sabe. */
async function arrives(made, key, name = sampleName(made.people)) {
  const { event } = made;
  const number = ++made.people;
  const [ticket] = await repo.listTicketTypes(event.id);
  const person = await repo.upsertPerson({ name, email: `${key}-${event.id}-${number}@example.com` });
  const account = Keypair.random();
  await repo.saveDevAccount({ personId: person.id, publicKey: account.publicKey(), secretKey: account.secret(), funded: true });
  const { id } = await repo.createPass({ eventId: event.id, personId: person.id, ticketTypeId: ticket.id, status: "pending" });
  // Hoy, a la hora de ese evento, y cada quien un segundo después: así el lugar de llegada es su orden
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/La_Paz" });
  const checkedInAt = new Date(Date.parse(`${today}T${EVENTS[key].at}:00-04:00`) + number * 1000).toISOString();
  await repo.updatePass(id, { account: account.publicKey(), status: "checked_in", chainNumber: number, checkedInAt });
  // Ya retiró lo suyo: en el evento de muestra, con eso la guía está completa y la credencial se enciende sola
  for (const benefit of await repo.grantTicketBenefits(id)) await repo.recordRedemption({ eventId: event.id, passId: id, benefitId: benefit.id });
  const view = await repo.getPassView(id);
  entra(view.contractId, account.publicKey(), number);
  return view;
}

const published = new Map();
const eventOf = (key, lang) => {
  const at = key === "secret" ? key : `${key} ${lang}`;
  if (!published.has(at)) published.set(at, publish(key, lang));
  return published.get(at);
};

const CONTROLS = {
  "/__pass": async (query) => {
    const [key, lang] = [query.get("event") ?? "sample", query.get("lang") ?? "es"];
    const view = await arrives(await eventOf(key, lang), key, query.get("name") ?? undefined);
    const pass = `${base}/p/${view.pass.id}?k=${encodeURIComponent(await getOrCreateAccessKey(view.pass.id))}&lang=${lang}`;
    if (!query.has("given")) return JSON.stringify({ pass });
    const given = await giveBadge(view);
    return JSON.stringify({ pass, badge: `${base}${given.badge.path}?lang=${lang}`, image: `${base}/api${given.badge.path}/imagen` });
  },
  "/__fail": (query) => ((red.falla[query.get("step")] = new Error("fetch failed")), "it fails the next time"),
  "/__ledger": (query) => ((red.tarda = Number(query.get("ms"))), `${red.tarda} ms each`),
  "/__down": (query) => ((isDown = query.get("on") === "1"), isDown ? "the network does not answer" : "the network answers"),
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
    response.writeHead(500).end(`${error.stack}\n`);
  }
});
await new Promise((resolve) => server.listen(port, resolve));
red.tarda = Number(args.ledger);

console.log(`
The app with a made-up network, at ${base}. Each transaction takes ${args.ledger} ms.
Open ${base}/__pass?event=sample&lang=en for someone to walk in: it answers with the link to their pass. Ctrl+C stops it.`);

const leave = () => {
  server.close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit(0);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, leave);
