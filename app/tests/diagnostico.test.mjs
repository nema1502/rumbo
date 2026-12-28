import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { capturarConsola, entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { register } = await import("../src/instrumentation.ts");

test("en producción, sin una dirección pública la app arranca igual: lo avisa, y los enlaces salen con el dominio del proyecto", async (t) => {
  const { baseUrl } = await import("../src/server/env.ts");
  t.mock.property(process, "env", { NEXT_RUNTIME: "nodejs", NODE_ENV: "production", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "proyecto.example", RUMBO_REPO: "sqlite" });
  const notices = t.mock.method(console, "error", () => undefined);
  const bad = [undefined, "http://localhost:3000", "https://LOCALHOST.", "http://127.1", "http://[::1]", "http://192.168.1.1", "no", "file:///algo"];
  for (const url of bad) {
    if (url) process.env.NEXT_PUBLIC_BASE_URL = url;
    await register();
    assert.equal(baseUrl(), "https://proyecto.example", url);
  }
  assert.equal(notices.mock.callCount(), bad.length);
  assert.match(notices.mock.calls[0].arguments[0], /NEXT_PUBLIC_BASE_URL/);

  process.env.NEXT_PUBLIC_BASE_URL = "https://evento.example";
  await register();
  assert.equal(baseUrl(), "https://evento.example");
  // Afuera de producción no se avisa ni se cambia: las capturas levantan la app con una dirección local.
  process.env.NEXT_PUBLIC_BASE_URL = "http://localhost:3000";
  for (const env of ["preview", undefined]) {
    process.env.VERCEL_ENV = env;
    await register();
    assert.equal(baseUrl(), "http://localhost:3000");
  }
  assert.equal(notices.mock.callCount(), bad.length);
});

test("diagnóstico de solo lectura: dos puertas, cupo acumulado y fallas sin datos del proveedor", async (t) => {
  const { run } = await import("../scripts/diagnostico.mjs");
  const { getRepo } = await import("../src/server/repo.ts");
  const { getDb } = await import("../src/server/base/index.ts");
  const { getHorizon, getRpc, NETWORK_PASSPHRASE, rumboPass } = await import("../src/server/stellar.ts");
  const { chooseGate, setGateContract, addGatePass } = await import("../src/server/presencia/tablas.ts");
  const repo = getRepo();
  const { event } = await eventoDePrueba(repo);
  await repo.updateEvent(event.id, { capacity: 100 });
  await chooseGate(event.id);
  await setGateContract(event.id, { contractId: "CPUERTA", poolContract: "CPOZO", closesAt: event.startsAt });
  await addGatePass(event.id, "CPRUEBA");
  const other = await repo.createEvent({ ...event, slug: "segundo", capacity: 50, contractId: "COTRO" });
  await repo.createTicketType({ eventId: other.id, name: "General", contractId: "COTRO" });
  const draft = await eventoDePrueba(repo);
  await repo.updateEvent(draft.event.id, { published: false });
  const past = await eventoDePrueba(repo);
  await repo.updateEvent(past.event.id, { endsAt: "2020-01-01T00:00:00Z" });
  const sponsor = Keypair.random();
  process.env.STELLAR_SPONSOR_SECRET = sponsor.secret();
  process.env.NEXT_PUBLIC_BASE_URL = "https://evento.example";
  process.env.RUMBO_LIST_ONLY_EVENTS = '"/admin/' + event.slug.toUpperCase() + '";' + draft.event.slug;
  process.env.STELLAR_FRIENDBOT_URL = "https://friendbot.example";
  const write = t.mock.method(getDb(), "run", () => { throw Error("escritura"); });
  const network = t.mock.method(getRpc(), "getNetwork", async () => ({ passphrase: NETWORK_PASSPHRASE }));
  const health = t.mock.method(getRpc(), "getHealth", async () => ({ status: "healthy" }));
  const friend = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 400 }));
  let balance = 1303;
  t.mock.method(getHorizon(), "loadAccount", async () => ({
    balances: [{ asset_type: "native", balance: String(balance), selling_liabilities: "2" }],
    subentry_count: 0, num_sponsoring: 0, num_sponsored: 0,
  }));
  const info = t.mock.method(rumboPass, "info", async (id) => ({ gate: id === "CPRUEBA" ? "CPUERTA" : sponsor.publicKey() }));
  const execute = (lang) => capturarConsola(() => run(repo, lang));
  const ok = await execute("es");
  assert.equal(ok.resultado, 0, ok.lineas.join("\n"));
  assert.equal(info.mock.callCount(), 2);
  const [url, options] = friend.mock.calls[0].arguments;
  assert.equal(options.method, "HEAD");
  assert.equal(new URL(url).search, "");
  assert.equal(options.redirect, "error");
  balance--;
  const low = await execute("en");
  assert.equal(low.resultado, 1);
  assert.match(low.lineas.join("\n"), /NO.*balance/i);
  balance++;
  process.env.RUMBO_LIST_ONLY_EVENTS = "evento-ausente";
  const missing = await execute("en");
  assert.equal(missing.resultado, 1);
  assert.equal(missing.lineas.filter((line) => line.startsWith("NO")).length, 1);
  assert.match(missing.lineas.join("\n"), /NO.*RUMBO_LIST_ONLY_EVENTS/);
  balance--;
  process.env.RUMBO_LIST_ONLY_EVENTS = "evento-ausente;invalido!";
  process.env.NEXT_PUBLIC_BASE_URL = "http://localhost:3000";
  info.mock.mockImplementation(async () => ({ gate: "otra" }));
  const mismatch = await execute("es");
  assert.match(mismatch.lineas.join("\n"), /NO.*Firma de la puerta/);
  health.mock.mockImplementation(async () => { throw Error("PROVEEDOR " + sponsor.secret()); });
  friend.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  const bad = await execute("es");
  assert.equal(bad.resultado, 1);
  assert.equal(bad.lineas.filter((l) => l.startsWith("NO")).length, 6);
  const output = [...ok.lineas, ...low.lineas, ...missing.lineas, ...bad.lineas].join("\n");
  for (const hidden of [sponsor.secret(), sponsor.publicKey(), event.slug, "evento-ausente", "invalido!", "http", "CPUERTA", "CPRUEBA", "PROVEEDOR"]) {
    assert.equal(output.includes(hidden), false);
  }
  health.mock.mockImplementation(async () => ({ status: "healthy" }));
  network.mock.mockImplementation(async () => ({ passphrase: "otra red" }));
  process.env.STELLAR_FRIENDBOT_URL = "https://friendbot.example/?addr=no-enviar";
  const calls = friend.mock.callCount();
  const wrongNetwork = await execute("en");
  assert.match(wrongNetwork.lineas.join("\n"), /NO.*Test network/);
  assert.equal(friend.mock.callCount(), calls);
  assert.equal(write.mock.callCount(), 0);
});
