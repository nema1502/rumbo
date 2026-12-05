// La recuperación de pendientes (scripts/sincronizar-pendientes.mjs) con la app sobre Solana (RUMBO_CHAIN=solana),
// sin red: una capa de Solana de mentira en memoria (globalThis.__rumboSolanaPass), como en solana-cableado. El
// script no recibe cadena: usa la de siempre (networkChain → rumboPass), que en Solana es la capa.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { entornoDePrueba, mananaALas9, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const antes = { chain: process.env.RUMBO_CHAIN, publica: process.env.NEXT_PUBLIC_RUMBO_CHAIN };
process.env.RUMBO_CHAIN = "solana";
process.env.NEXT_PUBLIC_RUMBO_CHAIN = "solana";
const restaurar = (nombre, valor) => (valor === undefined ? delete process.env[nombre] : (process.env[nombre] = valor));
after(() => {
  restaurar("RUMBO_CHAIN", antes.chain);
  restaurar("NEXT_PUBLIC_RUMBO_CHAIN", antes.publica);
});

const { ContractError, transactionOutcome } = await import("../src/server/stellar.ts");
const { isSolanaSignature } = await import("../src/server/solana/index.ts");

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
const conLargo = (bytes, min) => {
  for (;;) {
    const s = base58(randomBytes(bytes));
    if (s.length >= min) return s;
  }
};
const direccion = () => conLargo(32, 43);
const firma = () => conLargo(64, 87);

/** Lo mínimo de la capa: registros, entradas y canjes una sola vez, con los mismos ContractError que el contrato. */
function capaDeMentira() {
  const tipos = new Map();
  const firmas = new Map();
  const llamadas = [];
  let activa = false;
  const tipo = (addr) => {
    const t = tipos.get(addr);
    if (!t) throw new ContractError(`El registro ${addr} no existe`, 15);
    return t;
  };
  const mandar = async (hooks, aplicar) => {
    assert.equal(activa, false, "los envíos son secuenciales");
    activa = true;
    try {
      await Promise.resolve();
      const sig = firma();
      await hooks?.onSubmitted?.(sig);
      aplicar();
      firmas.set(sig, "success");
      return { hash: sig, ledger: 1, returnValue: undefined };
    } finally {
      activa = false;
    }
  };
  return {
    tipos,
    llamadas,
    desplegar(benefits = 64) {
      const addr = direccion();
      tipos.set(addr, { benefits, pases: new Map() });
      return addr;
    },
    inscribir(addr, account) {
      tipo(addr).pases.set(account, { checkedIn: false, redeemed: [] });
    },
    async checkIn(addr, attendee, hooks) {
      llamadas.push(["checkIn", addr, attendee]);
      const pase = tipo(addr).pases.get(attendee);
      if (!pase) throw new ContractError("Sin credencial", 1);
      if (pase.checkedIn) throw new ContractError("Ya entró", 4);
      return mandar(hooks, () => (pase.checkedIn = true));
    },
    async redeem(addr, attendee, benefit, hooks) {
      llamadas.push(["redeem", addr, attendee, benefit]);
      const t = tipo(addr);
      const pase = t.pases.get(attendee);
      if (!pase) throw new ContractError("Sin credencial", 1);
      if (benefit < 0 || benefit >= t.benefits) throw new ContractError("No hay ese canje", 7);
      if (!pase.checkedIn) throw new ContractError("No entró", 5);
      if (pase.redeemed.includes(benefit)) throw new ContractError("Ya canjeado", 6);
      return mandar(hooks, () => pase.redeemed.push(benefit));
    },
    async outcome(sig) {
      return firmas.get(sig) ?? "missing";
    },
  };
}

const capa = capaDeMentira();
globalThis.__rumboSolanaPass = capa;

const { getRepo } = await import("../src/server/repo.ts");
const { main } = await import("../scripts/sincronizar-pendientes.mjs");
const repo = getRepo();
let n = 0;

/** Un evento cuyo tipo de credencial es un registro de la capa, con un canje en el lugar 0. */
async function eventoEnSolana() {
  const addr = capa.desplegar();
  const slug = `reenviar-solana-${++n}`;
  const event = await repo.createEvent({ slug, name: "Evento en Solana", startsAt: mananaALas9(), place: "Santa Cruz", organizerName: "La comunidad", contractId: addr });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, contractId: addr });
  const lunch = await repo.createBenefit({ eventId: event.id, name: "Almuerzo", kind: "lunch", station: "Mesa del almuerzo" });
  await repo.linkBenefit(ticket.id, lunch.id, 0);
  return { event, ticket, lunch, addr };
}
async function inscripto(datos) {
  const { pass } = await paseDePrueba(repo, datos, { account: direccion() });
  capa.inscribir(datos.addr, pass.account);
  return pass;
}
async function guardar(datos, action, suffix, pass) {
  const input = { eventId: datos.event.id, passId: pass.id, clientId: `${datos.event.slug}-${suffix}`, scannerId: "puesto-original", via: "printed", scannedAt: new Date().toISOString() };
  return action === "checkin" ? repo.recordCheckIn(input) : repo.recordRedemption({ ...input, benefitId: datos.lunch.id });
}
/** Corre la CLI con la base de la prueba y SIN cadena inyectada: la de siempre, que en Solana es la capa. */
async function ejecutar(args) {
  const stdout = [], stderr = [];
  let abiertas = 0, cerradas = 0;
  const code = await main(args, {
    open: async () => { abiertas++; return { repo, close: async () => { cerradas++; } }; },
    stdout: (s) => stdout.push(s), stderr: (s) => stderr.push(s),
  });
  return { code, stdout, stderr, abiertas, cerradas };
}
const filas = async (event) => [...await repo.listCheckIns(event.id), ...await repo.listRedemptions(event.id)];

test("Solana: dos pendientes quedan sincronizados en la capa y el canje sin entrada queda en la lista sin forzarse", async () => {
  const datos = await eventoEnSolana(), otro = await eventoEnSolana();
  const ana = await inscripto(datos), beto = await inscripto(datos), ajeno = await inscripto(otro);
  // El canje se guardó antes que la entrada: la recuperación manda igual primero la entrada.
  const canje = await guardar(datos, "redeem", "canje", ana);
  const entrada = await guardar(datos, "checkin", "entrada", ana);
  const sinEntrada = await guardar(datos, "redeem", "sin-entrada", beto);
  await guardar(otro, "checkin", "otro", ajeno);
  const previas = await filas(datos.event), ajenas = await filas(otro.event);

  const r = await ejecutar(["--evento", datos.event.slug]);
  assert.equal(r.code, 1);
  assert.deepEqual(r.stderr, []);
  assert.equal(r.abiertas, 1);
  assert.equal(r.cerradas, 1);
  assert.equal(r.stdout.length, 1);
  const reporte = JSON.parse(r.stdout[0]);
  assert.equal(reporte.eventId, datos.event.id);
  assert.equal(reporte.event, datos.event.slug);
  const [rEntrada, rCanje, rSin] = reporte.results;
  assert.equal(reporte.results.length, 3);
  assert.deepEqual({ ...rEntrada, txHash: null }, { id: entrada.id, clientId: entrada.clientId, action: "checkin", status: "synced", txHash: null, error: null });
  assert.deepEqual({ ...rCanje, txHash: null }, { id: canje.id, clientId: canje.clientId, action: "redeem", status: "synced", txHash: null, error: null });
  assert.deepEqual(rSin, { id: sinEntrada.id, clientId: sinEntrada.clientId, action: "redeem", status: "retry", txHash: null, error: "NotCheckedIn" });
  for (const hash of [rEntrada.txHash, rCanje.txHash]) {
    assert.ok(isSolanaSignature(hash), hash);
    assert.equal(await transactionOutcome(hash), "success");
  }
  assert.equal(JSON.stringify(reporte).includes(ana.account) || JSON.stringify(reporte).includes("example.com"), false, "sin cuentas ni correos en la salida");

  // De a una, con la entrada antes que los canjes, y solo de este evento.
  assert.deepEqual(capa.llamadas, [["checkIn", datos.addr, ana.account], ["redeem", datos.addr, ana.account, 0], ["redeem", datos.addr, beto.account, 0]]);
  const t = capa.tipos.get(datos.addr);
  assert.deepEqual(t.pases.get(ana.account), { checkedIn: true, redeemed: [0] });
  assert.deepEqual(t.pases.get(beto.account), { checkedIn: false, redeemed: [] }, "no se inventa la entrada");
  assert.deepEqual(capa.tipos.get(otro.addr).pases.get(ajeno.account), { checkedIn: false, redeemed: [] });

  // La base: mismas filas con su clientId, hora, puesto y vía; dos sincronizadas con su firma, la otra no.
  const despues = await filas(datos.event);
  assert.equal(despues.length, 3);
  for (const row of despues) {
    const original = previas.find((p) => p.id === row.id);
    for (const key of ["clientId", "passId", "scannedAt", "receivedAt", "via", "scannerId"]) assert.equal(row[key], original[key], key);
    assert.equal(row.duplicate, false);
  }
  const porId = new Map(despues.map((row) => [row.id, row]));
  assert.equal(porId.get(entrada.id).synced, true);
  assert.equal(porId.get(entrada.id).txHash, rEntrada.txHash);
  assert.equal(porId.get(canje.id).synced, true);
  assert.equal(porId.get(canje.id).txHash, rCanje.txHash);
  assert.equal(porId.get(sinEntrada.id).synced, false);
  assert.equal(porId.get(sinEntrada.id).txHash, null);
  assert.equal((await repo.getPass(ana.id)).status, "checked_in");
  assert.equal((await repo.getPass(beto.id)).status, "active");
  assert.deepEqual(await repo.listCheckInsForPass(beto.id), []);
  assert.deepEqual(await filas(otro.event), ajenas);

  // Repetir: lo sincronizado no se vuelve a mandar; el canje sin entrada sigue en la lista, sin forzarse.
  const segunda = await ejecutar(["--evento", datos.event.slug]);
  assert.deepEqual(segunda, { code: 1, stdout: [JSON.stringify({ eventId: datos.event.id, event: datos.event.slug, results: [rSin] })], stderr: [], abiertas: 1, cerradas: 1 });
  assert.deepEqual(capa.llamadas.slice(3), [["redeem", datos.addr, beto.account, 0]]);
  assert.deepEqual(t.pases.get(beto.account), { checkedIn: false, redeemed: [] });
  assert.deepEqual(await repo.listCheckInsForPass(beto.id), []);
  assert.equal((await filas(datos.event)).filter((row) => row.synced).length, 2);
});

test("Solana: una firma anterior que ya entró se reconoce sin mandar otra", async () => {
  const datos = await eventoEnSolana();
  const ana = await inscripto(datos);
  const row = await guardar(datos, "checkin", "ambigua", ana);
  // Un intento anterior mandó la entrada y no llegó a anotar que terminó.
  const previa = await capa.checkIn(datos.addr, ana.account, { onSubmitted: (sig) => repo.markCheckIn(row.id, { txHash: sig, txSentAt: new Date().toISOString() }) });
  const llamadas = capa.llamadas.length;
  const r = await ejecutar(["--evento", datos.event.slug]);
  assert.deepEqual(r, { code: 0, stdout: [JSON.stringify({ eventId: datos.event.id, event: datos.event.slug, results: [{ id: row.id, clientId: row.clientId, action: "checkin", status: "synced", txHash: previa.hash, error: null }] })], stderr: [], abiertas: 1, cerradas: 1 });
  assert.equal(capa.llamadas.length, llamadas, "no manda otra entrada");
  const [despues] = await filas(datos.event);
  assert.equal(despues.synced, true);
  assert.equal(despues.duplicate, false);
  assert.equal(despues.txHash, previa.hash);
});
