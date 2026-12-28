// Entrar con Pollar en la edición de Solana (src/server/solana/pollar.ts y su ruta), sin red: la capa de Solana de
// mentira en globalThis.__rumboSolanaPass y quién es dueño de cada cuenta en globalThis.__rumboPollarSolanaOwner.
// La credencial queda a nombre de la cuenta de Pollar, el correo sale de Pollar y no del navegador, y un evento que
// entra solo por lista no inscribe. Sin las claves de Pollar, la ruta no existe y la página no cambia.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
const NOMBRES = ["RUMBO_CHAIN", "NEXT_PUBLIC_RUMBO_CHAIN", "NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY", "POLLAR_SECRET_KEY", "RUMBO_LIST_ONLY_EVENTS"];
const antes = Object.fromEntries(NOMBRES.map((n) => [n, process.env[n]]));
after(() => {
  for (const n of NOMBRES) antes[n] === undefined ? delete process.env[n] : (process.env[n] = antes[n]);
});
process.env.RUMBO_CHAIN = "solana";
process.env.NEXT_PUBLIC_RUMBO_CHAIN = "solana";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_de_mentira";
process.env.POLLAR_SECRET_KEY = "sk_de_mentira";
delete process.env.RUMBO_LIST_ONLY_EVENTS;

const { ContractError, SOLANA_SETTLE_MS } = await import("../src/server/stellar.ts");

const ALFABETO = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
  let out = "";
  while (n > 0n) {
    out = ALFABETO[Number(n % 58n)] + out;
    n /= 58n;
  }
  return out;
}
const direccion = () => {
  for (;;) {
    const d = base58(randomBytes(32));
    if (d.length >= 43) return d;
  }
};

const llamadas = [];
const tipos = new Map();
globalThis.__rumboSolanaPass = {
  async deploy(spec) {
    const addr = direccion();
    tipos.set(addr, { spec, pases: new Map() });
    return addr;
  },
  async register(addr, attendee) {
    llamadas.push(["register", addr, attendee]);
    const t = tipos.get(addr);
    if (t.pases.has(attendee)) throw new ContractError("Ya tiene credencial", 2);
    t.pases.set(attendee, t.pases.size + 1);
    return { hash: base58(randomBytes(64)), ledger: 1, returnValue: t.pases.size, number: t.pases.size };
  },
  async buy() {
    throw new Error("no se usa");
  },
  async status(addr, who) {
    const n = tipos.get(addr)?.pases.get(who);
    return { has_pass: Boolean(n), number: n ?? 0, checked_in: false, redeemed: [] };
  },
  async checkIn() {
    throw new Error("no se usa");
  },
  async redeem() {
    throw new Error("no se usa");
  },
  async attendees() {
    return [];
  },
  async info() {
    throw new Error("no se usa");
  },
  async outcome() {
    return "missing";
  },
};
// Las cuentas de Solana que Pollar le dio a cada persona de la app.
const duenos = new Map();
globalThis.__rumboPollarSolanaOwner = async (address) => duenos.get(address) ?? null;
const correos = [];
globalThis.__rumboMailer = { kind: "dev", send: async (mail) => (correos.push(mail.to), { id: String(correos.length) }) };

const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { registrationAttempts } = await import("../src/server/limites.ts");
const { solanaPollarEnabled, solanaPollarKey } = await import("../src/server/solana/pollar.ts");
const { POST: inscribir } = await import("../src/app/api/evento/[slug]/inscripcion/pollar/route.ts");
const { evento: textos } = await import("../src/i18n/evento.ts");

const repo = getRepo();
let n = 0;
let ip = 0;

async function eventoPublicado() {
  const borrador = await createEventFromTemplate(repo, { template: "meetup", lang: "es", name: `Meetup con Pollar ${++n}`, startsAtLocal: "2026-12-05T19:00", place: "Santa Cruz", organizerName: "La comunidad" });
  const resultado = await publishEvent(repo, borrador);
  assert.equal(resultado.ok, true, JSON.stringify(resultado));
  const event = await repo.getEventById(borrador.id);
  const gratis = (await repo.listTicketTypes(event.id)).find((tt) => tt.priceUsdc === 0 && tt.credentialKind === "attendee");
  assert.ok(gratis, "la plantilla trae una entrada gratis");
  return { event, gratis };
}

const llamar = async (slug, body) => inscribir(await pedido(`http://localhost:3000/api/evento/${slug}/inscripcion/pollar`, { body, ip: `10.9.0.${++ip}` }), { params: Promise.resolve({ slug }) });

test("prendido solo con Solana y las dos claves de Pollar", () => {
  assert.equal(solanaPollarEnabled(), true);
  assert.equal(solanaPollarKey(), "pk_de_mentira");
  process.env.RUMBO_CHAIN = "stellar";
  assert.equal(solanaPollarKey(), null);
  process.env.RUMBO_CHAIN = "solana";
  delete process.env.POLLAR_SECRET_KEY;
  assert.equal(solanaPollarEnabled(), false);
  process.env.POLLAR_SECRET_KEY = "sk_de_mentira";
});

test("la credencial queda a nombre de la cuenta de Pollar, con el correo que tiene Pollar", async () => {
  const { event, gratis } = await eventoPublicado();
  const cuenta = direccion();
  duenos.set(cuenta, { userId: "u1", email: "Ana@Example.org", name: "Ana de Pollar" });
  // El navegador no elige el correo: aunque mande otro, vale el de Pollar.
  const res = await llamar(event.slug, { ticketTypeId: gratis.id, address: cuenta, name: "Ana", email: "otra@example.org" });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.status, "created");
  assert.equal(body.number, 1);
  assert.match(body.url, /\/p\/.+\?k=/);
  assert.deepEqual(llamadas.at(-1).slice(2), [cuenta]);
  const pase = await repo.findPass(event.id, (await repo.getPersonByEmail("ana@example.org")).id);
  assert.equal(pase.account, cuenta);
  assert.equal(pase.status, "active");
  assert.equal(await repo.getPersonByEmail("otra@example.org"), null);
  assert.ok(correos.includes("ana@example.org"));

  // La segunda vez no muestra el enlace: va de nuevo al correo.
  const otra = await llamar(event.slug, { ticketTypeId: gratis.id, address: cuenta, name: "Ana" });
  assert.equal(otra.status, 200);
  assert.deepEqual(await otra.json(), { status: "existing" });
  assert.equal(llamadas.filter((l) => l[2] === cuenta).length, 1);
});

test("la ruta de Solana rechaza contratos Stellar antes de contar intentos o consultar Pollar", async (t) => {
  const owner = t.mock.method(globalThis, "__rumboPollarSolanaOwner", async () => null);
  const note = t.mock.method(registrationAttempts(), "note");
  const before = [llamadas.length, correos.length];
  const stellar = "C".repeat(56);
  for (const contractId of [stellar, null]) {
    const event = await repo.createEvent({ slug: `red-${++n}`, name: "Prueba", startsAt: "2027-01-05T19:00:00Z", place: "Prueba", organizerName: "Prueba", contractId: contractId ? direccion() : stellar });
    const ticket = await repo.createTicketType({ eventId: event.id, name: "Gratis", priceUsdc: 0, credentialKind: "attendee", contractId });
    const res = await llamar(event.slug, { ticketTypeId: ticket.id, address: direccion() });
    assert.deepEqual([res.status, await res.json()], [404, { error: "disabled" }]);
    assert.deepEqual(await repo.listPasses(event.id), []);
  }
  assert.equal(note.mock.callCount(), 0);
  assert.equal(owner.mock.callCount(), 0);
  assert.deepEqual([llamadas.length, correos.length], before);
});

test("una cuenta que no es de nadie en Pollar no se inscribe, ni una dirección que no es de Solana", async () => {
  const { event, gratis } = await eventoPublicado();
  const antes = llamadas.length;
  const ajena = await llamar(event.slug, { ticketTypeId: gratis.id, address: direccion(), name: "Nadie" });
  assert.equal(ajena.status, 403);
  assert.equal((await ajena.json()).error, "not_pollar_account");
  const mala = await llamar(event.slug, { ticketTypeId: gratis.id, address: "GABCDEF", name: "Nadie" });
  assert.equal(mala.status, 400);
  assert.equal(llamadas.length, antes);
});

test("la entrada paga no se cobra por acá todavía, y el evento que no existe es 404", async () => {
  const { event } = await eventoPublicado();
  const paga = await repo.createTicketType({ eventId: event.id, name: "Con cena", priceUsdc: 10, credentialKind: "attendee" });
  const cuenta = direccion();
  duenos.set(cuenta, { userId: "u2", email: "beto@example.org", name: "Beto" });
  const res = await llamar(event.slug, { ticketTypeId: paga.id, address: cuenta, name: "Beto" });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, "paid_unsupported");
  const nada = await llamar("no-existe", { ticketTypeId: paga.id, address: cuenta, name: "Beto" });
  assert.equal(nada.status, 404);
});

test("un evento que entra solo por lista no acepta la inscripción directa", async () => {
  const { event, gratis } = await eventoPublicado();
  const cuenta = direccion();
  duenos.set(cuenta, { userId: "u3", email: "cata@example.org", name: "Cata" });
  process.env.RUMBO_LIST_ONLY_EVENTS = event.slug;
  try {
    const res = await llamar(event.slug, { ticketTypeId: gratis.id, address: cuenta, name: "Cata" });
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, "list_only");
    assert.equal(await repo.getPersonByEmail("cata@example.org"), null);
  } finally {
    delete process.env.RUMBO_LIST_ONLY_EVENTS;
  }
});

test("sin las claves de Pollar la ruta no existe", async () => {
  delete process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY;
  try {
    const res = await llamar("cualquiera", { ticketTypeId: "x", address: direccion() });
    assert.equal(res.status, 404);
  } finally {
    process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_de_mentira";
  }
});

test("los textos nuevos están en castellano y en inglés", () => {
  const es = Object.keys(textos.es).filter((k) => k.startsWith("evento.pollarSolana."));
  const en = Object.keys(textos.en).filter((k) => k.startsWith("evento.pollarSolana."));
  assert.ok(es.length > 5);
  assert.deepEqual(es.sort(), en.sort());
  void registrationAttempts;
});

test("Solana también corta por cupo del evento antes de registrar", async () => {
  const { event, gratis } = await eventoPublicado();
  await repo.updateEvent(event.id, { capacity: 1 });
  const pedir = (email) => {
    const address = direccion();
    duenos.set(address, { userId: address, email, name: "Prueba Solana" });
    return llamar(event.slug, { ticketTypeId: gratis.id, address });
  };
  assert.equal((await pedir("uno@example.org")).status, 201);
  const antes = llamadas.length;
  const rechazo = await pedir("dos@example.org");
  assert.deepEqual([rechazo.status, (await rechazo.json()).error], [409, "sold_out"]);
  assert.equal(llamadas.length, antes);
});


test("Solana recupera una respuesta perdida sin emitir en otra cuenta", async (t) => {
  const { event, gratis } = await eventoPublicado();
  await repo.updateEvent(event.id, { capacity: 1 });
  const address = direccion();
  duenos.set(address, { userId: address, email: "timeout@example.org", name: "Prueba Solana" });
  const pedir = () => llamar(event.slug, { ticketTypeId: gratis.id, address });
  const solana = globalThis.__rumboSolanaPass;
  const enviar = solana.register;
  const mock = t.mock.method(solana, "register", async (tipo, cuenta, hooks) => {
    await hooks.onSubmitted(base58(randomBytes(64)));
    await enviar(tipo, cuenta);
    throw new Error("timeout");
  });
  assert.equal((await (await pedir()).json()).error, "network");
  t.mock.method(solana, "status", async () => ({ has_pass: false, number: 0 }), { times: 1 });
  assert.equal((await (await pedir()).json()).error, "network");
  assert.equal((await pedir()).status, 201);
  assert.equal(mock.mock.callCount(), 1);
});

test("lo que se perdió en Solana también se manda de nuevo cuando ya no puede entrar", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { event, gratis } = await eventoPublicado();
  await repo.updateEvent(event.id, { capacity: 1 });
  const address = direccion();
  duenos.set(address, { userId: address, email: "nunca-entro@example.org", name: "Prueba Solana" });
  const pedir = () => llamar(event.slug, { ticketTypeId: gratis.id, address });
  t.mock.method(globalThis.__rumboSolanaPass, "register", async (_tipo, _cuenta, hooks) => {
    await hooks.onSubmitted(base58(randomBytes(64)));
    throw new Error("se cortó");
  }, { times: 1 });
  assert.equal((await (await pedir()).json()).error, "network");
  const antes = llamadas.length;
  assert.equal((await (await pedir()).json()).error, "network");
  assert.equal(llamadas.length, antes, "todavía puede entrar: solo pregunta");
  t.mock.timers.tick(SOLANA_SETTLE_MS + 1);
  assert.equal((await pedir()).status, 201);
  assert.equal(llamadas.length, antes + 1);
});
