import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
await import("next/dist/server/node-environment-baseline.js");
const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
const { registerAction, walletRegisterAction } = await import("../src/app/e/[slug]/inscripcion/actions.ts");
const { comun } = await import("../src/i18n/comun.ts");
const { turnstileSiteKey } = await import("../src/server/turnstile.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { POST } = await import("../src/app/api/evento/[slug]/inscripcion/route.ts");
const { POST: pollar } = await import("../src/app/api/evento/[slug]/inscripcion/pollar/route.ts");
const { registerTeam } = await import("../src/server/kit/equipos.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const repo = getRepo();
const { event, ticket } = await eventoDePrueba(repo);
const params = Promise.resolve({ slug: event.slug });
let cuentas = 0;
globalThis.__rumboAccounts = {
  kind: "dev",
  getOrCreateForPerson: async () => `G${String(++cuentas).padStart(55, "A")}`,
  authSigner: async () => ({ address: "GFIRMA", signAuthEntry: async (entry) => entry }),
};
globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "1" }) };
rumboPass.register = async () => ({ hash: `h-${cuentas}`, ledger: 1, returnValue: cuentas, number: cuentas });
rumboPass.status = async () => ({ has_pass: true, number: 1, checked_in: false, redeemed: [] });

let consultas;
beforeEach(() => {
  process.env.TURNSTILE_SITE_KEY = "publica";
  process.env.TURNSTILE_SECRET_KEY = "privada";
  consultas = [];
  globalThis.fetch = async (url, options) => {
    consultas.push({ url, ...options });
    const token = options.body.get("response");
    if (token === "sin-red") throw new TypeError("sin red");
    if (token === "timeout") throw new DOMException("timeout", "TimeoutError");
    if (token === "caida") return new Response(null, { status: 503 });
    return Response.json({ success: token === "buena" });
  };
});

async function inscribir(nombre, turnstileToken, ruta = POST) {
  const body = { ticketTypeId: ticket.id, name: nombre, email: `${nombre}@example.com`, address: "cuenta", turnstileToken };
  return ruta(await pedido("http://localhost/", { body }), { params });
}

test("sin una de las dos claves no se exige ni se consulta Turnstile", async () => {
  assert.equal(turnstileSiteKey(), "publica");
  delete process.env.TURNSTILE_SITE_KEY;
  assert.equal(turnstileSiteKey(), null);
  assert.equal((await inscribir("SinSitio")).status, 201);
  process.env.TURNSTILE_SITE_KEY = "publica";
  delete process.env.TURNSTILE_SECRET_KEY;
  assert.equal(turnstileSiteKey(), null);
  assert.equal((await inscribir("SinSecreto")).status, 201);
  assert.equal(consultas.length, 0);
});

test("la API rechaza una respuesta ausente, mal formada o inválida antes de crear la persona o su cuenta", async () => {
  const antes = cuentas;
  for (const token of [undefined, " ", {}, "a".repeat(2049), "mala"]) {
    const res = await inscribir("Rechazo", token);
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: "turnstile" });
  }
  assert.equal(consultas.length, 1);
  assert.equal(cuentas, antes);
  assert.equal(await repo.getPersonByEmail("rechazo@example.com"), null);
});

test("el formulario y la cuenta propia mandan la prueba y muestran el aviso traducido", async () => {
  const form = new FormData();
  const email = "persona@example.com";
  const name = "Persona";
  const { slug } = event;
  const ticketTypeId = ticket.id;
  for (const [k, v] of Object.entries({ evento: slug, entrada: ticketTypeId, nombre: name, correo: email, turnstileToken: "mala" })) form.set(k, v);
  await workAsyncStorage.run({ forceStatic: true, route: "/prueba" }, async () => {
    const guest = await registerAction({}, form);
    const wallet = await walletRegisterAction({ slug, ticketTypeId, name, email, wallet: {}, turnstileToken: "otra" });
    assert.equal(guest.error, comun.es["turnstile.error"]);
    assert.equal(wallet.error, guest.error);
  });
  assert.deepEqual(consultas.map(({ body }) => body.get("response")), ["mala", "otra"]);
  assert.equal(await repo.getPersonByEmail(email), null);
});

test("Siteverify recibe solo la respuesta y la clave secreta; una respuesta válida inscribe", async () => {
  assert.equal((await inscribir("Valida", "buena")).status, 201);
  assert.equal(consultas.length, 1);
  const [consulta] = consultas;
  assert.equal(consulta.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.equal(consulta.method, "POST");
  assert.deepEqual(Object.fromEntries(consulta.body), { secret: "privada", response: "buena" });
  assert.ok(consulta.signal instanceof AbortSignal);
});

test("si no contesta Siteverify se puede seguir", async () => {
  for (const token of ["sin-red", "timeout", "caida"]) assert.equal((await inscribir(token, token)).status, 201);
  assert.equal(consultas.length, 3);
});

test("una sola comprobación por equipo, antes de guardar nada", async () => {
  const base = await createEventFromTemplate(repo, { template: "hackaton", lang: "es", name: "Equipos", startsAtLocal: "2026-12-05T09:00", place: "Santa Cruz", organizerName: "GDG" });
  await publishEvent(repo, base, { deploy: async () => "CEQUIPO" });
  const input = { slug: base.slug, teamName: "Sol", lang: "es", members: [1, 2].map((n) => ({ name: `Persona ${n}`, email: `equipo${n}@example.com` })) };
  assert.deepEqual(await registerTeam(input), { ok: false, reason: "turnstile" });
  assert.deepEqual(await repo.listTeams(base.id), []);
  assert.equal((await registerTeam({ ...input, turnstileToken: "buena" })).registered, 2);
  assert.equal(consultas.length, 1);
});

test("la ruta de Solana comprueba la respuesta antes de consultar la cuenta", async () => {
  process.env.RUMBO_CHAIN = process.env.NEXT_PUBLIC_RUMBO_CHAIN = "solana";
  process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_falsa";
  process.env.POLLAR_SECRET_KEY = "sk_falsa";
  const res = await inscribir("Solana", "mala", pollar);
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: "turnstile" });
  assert.equal(consultas.length, 1);
});
