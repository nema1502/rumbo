// La app entera sobre Solana (RUMBO_CHAIN=solana), sin red: una capa de Solana de mentira en memoria
// (globalThis.__rumboSolanaPass) que respeta "una sola vez" como el System Program (una cuenta no se crea dos
// veces) y tira los mismos ContractError que el contrato de Stellar. Ninguna variable STELLAR_* ni Pollar: el
// recorrido es el de la app, por el servidor, con las cuentas de prueba de verdad (DevAccountProvider).
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { entornoDePrueba, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const antes = { chain: process.env.RUMBO_CHAIN, publica: process.env.NEXT_PUBLIC_RUMBO_CHAIN, cluster: process.env.SOLANA_CLUSTER, cuentas: process.env.RUMBO_ACCOUNTS, pollar: process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY };
process.env.RUMBO_CHAIN = "solana";
process.env.NEXT_PUBLIC_RUMBO_CHAIN = "solana";
delete process.env.SOLANA_CLUSTER;
// Aunque estén las variables de Pollar, en Solana las cuentas son las de prueba.
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_de_mentira";
const restaurar = (nombre, valor) => (valor === undefined ? delete process.env[nombre] : (process.env[nombre] = valor));
after(() => {
  restaurar("RUMBO_CHAIN", antes.chain);
  restaurar("NEXT_PUBLIC_RUMBO_CHAIN", antes.publica);
  restaurar("SOLANA_CLUSTER", antes.cluster);
  restaurar("RUMBO_ACCOUNTS", antes.cuentas);
  restaurar("NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY", antes.pollar);
});

const { ContractError, rumboPass, walletChain, transactionOutcome, withSponsorLock } = await import("../src/server/stellar.ts");
const { isSolanaAddress, isSolanaSignature } = await import("../src/server/solana/index.ts");

// ---------- La capa de Solana de mentira ----------

const ALFABETO = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex") || "0"}`);
  let out = "";
  while (n > 0n) {
    out = ALFABETO[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}
const direccion = () => {
  for (;;) {
    const d = base58(randomBytes(32));
    if (d.length >= 43) return d;
  }
};
const firma = () => {
  for (;;) {
    const f = base58(randomBytes(64));
    if (f.length >= 87) return f;
  }
};

function capaDeMentira() {
  const tipos = new Map();
  const firmas = new Map();
  const llamadas = [];
  const mandar = async (hooks) => {
    const sig = firma();
    await hooks?.onSubmitted?.(sig);
    firmas.set(sig, "success");
    return { hash: sig, ledger: 1, returnValue: undefined };
  };
  const tipo = (addr) => {
    const t = tipos.get(addr);
    if (!t) throw new ContractError(`El registro ${addr} no existe`, 15);
    return t;
  };
  return {
    tipos,
    llamadas,
    async deploy(spec) {
      llamadas.push(["deploy", spec]);
      const addr = direccion();
      tipos.set(addr, { spec, pases: new Map(), entraron: [] });
      return addr;
    },
    async register(addr, attendee) {
      llamadas.push(["register", addr, attendee]);
      const t = tipo(addr);
      if (t.spec.price > 0) throw new ContractError("Es paga", 9);
      if (t.pases.has(attendee)) throw new ContractError("Ya tiene credencial", 2);
      if (t.spec.capacity > 0 && t.pases.size >= t.spec.capacity) throw new ContractError("Sin lugar", 3);
      const number = t.pases.size + 1;
      t.pases.set(attendee, { number, checkedIn: false, redeemed: [] });
      return { ...(await mandar()), returnValue: number, number };
    },
    async buy(addr, buyer, seed) {
      llamadas.push(["buy", addr, buyer, seed]);
      const t = tipo(addr);
      if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new Error("la compra la firma quien compra con su semilla de 32 bytes");
      if (t.spec.price === 0) throw new ContractError("Es gratis", 10);
      if (t.pases.has(buyer)) throw new ContractError("Ya tiene credencial", 2);
      const number = t.pases.size + 1;
      t.pases.set(buyer, { number, checkedIn: false, redeemed: [] });
      return { ...(await mandar()), returnValue: number, number };
    },
    async checkIn(addr, attendee, hooks) {
      llamadas.push(["checkIn", addr, attendee]);
      const t = tipo(addr);
      const pase = t.pases.get(attendee);
      if (!pase) throw new ContractError("Sin credencial", 1);
      if (pase.checkedIn) throw new ContractError("Ya entró", 4);
      pase.checkedIn = true;
      t.entraron.push(attendee);
      return { ...(await mandar(hooks)), returnValue: t.entraron.length, arrival: t.entraron.length };
    },
    async redeem(addr, attendee, benefit, hooks) {
      llamadas.push(["redeem", addr, attendee, benefit]);
      const t = tipo(addr);
      const pase = t.pases.get(attendee);
      if (!pase) throw new ContractError("Sin credencial", 1);
      if (benefit < 0 || benefit >= t.spec.benefits) throw new ContractError("No hay ese canje", 7);
      if (!pase.checkedIn) throw new ContractError("No entró", 5);
      if (pase.redeemed.includes(benefit)) throw new ContractError("Ya canjeado", 6);
      pase.redeemed.push(benefit);
      return mandar(hooks);
    },
    async status(addr, who) {
      const pase = tipo(addr).pases.get(who);
      return pase ? { has_pass: true, number: pase.number, checked_in: pase.checkedIn, redeemed: [...pase.redeemed] } : { has_pass: false, number: 0, checked_in: false, redeemed: [] };
    },
    async attendees(addr) {
      return [...tipo(addr).entraron];
    },
    async info(addr) {
      const t = tipo(addr);
      return {
        organizer: t.spec.organizer ?? "TESORERIA",
        treasury: "TESORERIA",
        gate: "PUERTA",
        asset: "USDC",
        price: BigInt(Math.round(t.spec.price * 1e6)),
        fee_bps: t.spec.feeBps,
        capacity: t.spec.capacity,
        benefits: t.spec.benefits,
        issued: t.pases.size,
        checked_in: t.entraron.length,
      };
    },
    async outcome(sig) {
      return firmas.get(sig) ?? "missing";
    },
  };
}

const capa = capaDeMentira();
globalThis.__rumboSolanaPass = capa;
const correos = [];
globalThis.__rumboMailer = { kind: "dev", send: async (mail) => (correos.push(mail), { id: String(correos.length) }) };

const { getRepo } = await import("../src/server/repo.ts");
const { getAccountProvider, pollarEnabled } = await import("../src/server/accounts.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { publishEvent, CONTRACT_BENEFIT_SLOTS, networkProvisioner } = await import("../src/server/kit/publicar.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const imp = await import("../src/server/kit/importar.ts");
const { addAtDoor } = await import("../src/server/puerta.ts");
const { ensureStationCodes, getPanelState, refreshFromChain, resolveStationCode } = await import("../src/server/panel.ts");
const { processScanItems, stationOf } = await import("../src/server/escaner.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { certificateCode, verifyAttendance } = await import("../src/server/verificacion.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { explorerUrl, reportNetwork } = await import("../src/server/explorador.ts");
const { dictionaries, translate } = await import("../src/i18n/index.ts");
const { solanaText } = await import("../src/lib/cadena.ts");

const repo = getRepo();
let n = 0;
const ahora = () => new Date().toISOString();

async function eventoPublicado() {
  const borrador = await createEventFromTemplate(repo, { template: "meetup", lang: "es", name: `Meetup en Solana ${++n}`, startsAtLocal: "2026-12-05T19:00", place: "Santa Cruz", organizerName: "La comunidad" });
  // Sin desplegador de mentira: publica networkProvisioner, que en Solana crea los registros en la capa.
  const resultado = await publishEvent(repo, borrador);
  assert.equal(resultado.ok, true, JSON.stringify(resultado));
  const event = await repo.getEventById(borrador.id);
  assert.equal(event.published, true);
  return event;
}

test("en Solana las cuentas son las de prueba aunque estén las variables de Pollar, y la cadena no pide nada de Stellar", async () => {
  assert.equal(pollarEnabled(), false);
  assert.equal(getAccountProvider(repo).kind, "dev");
  assert.equal(await walletChain.ensureAccount("G-no-importa"), false);
  assert.equal(await walletChain.hasTestTrustline("G-no-importa"), true);
  await walletChain.topUpTestUsdc("G-no-importa", 10);
  assert.equal(await withSponsorLock(async () => 42), 42);
  await assert.rejects(rumboPass.prepare("2".repeat(44), "register", "G"), /Solana/);
  await assert.rejects(rumboPass.submitSigned("2".repeat(44), "buy", "G", null), /Solana/);
  for (const name of Object.keys(process.env)) assert.ok(!/^STELLAR_.*SECRET$/.test(name), name);
});

test("el recorrido entero: plantilla, publicar, inscripción gratis, compra, importar, puerta, entrada, canje, doble canje, credencial, panel, informe y certificado", async () => {
  const event = await eventoPublicado();
  const tipos = await repo.listTicketTypes(event.id);
  assert.ok(tipos.length > 1);
  for (const t of tipos) assert.ok(isSolanaAddress(t.contractId), `${t.name}: ${t.contractId}`);
  // Los mismos datos que hoy recibe el contrato: precio, cupo, 64 canjes, la comisión y quien organiza (en Solana, la tesorería).
  const despliegues = capa.llamadas.filter(([q]) => q === "deploy").slice(-tipos.length).map(([, spec]) => spec);
  for (const spec of despliegues) {
    assert.equal(spec.benefits, CONTRACT_BENEFIT_SLOTS);
    assert.equal(spec.feeBps, 250);
    assert.equal(spec.organizer, null);
    assert.equal(spec.capacity, event.capacity ?? 0);
  }
  assert.deepEqual(await networkProvisioner.allow("x", "y"), { ok: false, reason: "not_configured", detail: null });

  // Inscripción gratis: la firma el servidor, la persona no necesita saldo.
  const gratis = tipos.find((t) => t.priceUsdc === 0 && t.credentialKind === "attendee");
  const ana = await registerForEvent({ slug: event.slug, ticketTypeId: gratis.id, name: "Ana Solana", email: `ana.${n}@example.com`, lang: "es", clientKey: `ana-${n}`, selfService: true });
  assert.equal(ana.kind, "created", JSON.stringify(ana));
  assert.ok(isSolanaSignature(ana.txHash), ana.txHash);
  assert.equal(ana.chainNumber, 1);
  const anaPass = await repo.getPass(ana.pass.id);
  assert.equal(anaPass.status, "active");

  // La misma persona otra vez: no se inscribe dos veces.
  const otraVez = await registerForEvent({ slug: event.slug, ticketTypeId: gratis.id, name: "Ana Solana", email: `ana.${n}@example.com`, lang: "es", clientKey: `ana2-${n}` });
  assert.equal(otraVez.kind, "existing");

  // Una entrada paga: firma quien compra con la semilla de su cuenta de prueba.
  const paga = await repo.createTicketType({ eventId: event.id, name: "Con cena", priceUsdc: 10, credentialKind: "attendee" });
  const beto = await registerForEvent({ slug: event.slug, ticketTypeId: paga.id, name: "Beto Compra", email: `beto.${n}@example.com`, lang: "es", clientKey: `beto-${n}` });
  assert.equal(beto.kind, "created", JSON.stringify(beto));
  assert.ok(isSolanaAddress((await repo.getTicketType(paga.id)).contractId));
  const compra = capa.llamadas.find(([q, , quien]) => q === "buy" && quien === beto.pass.account);
  assert.ok(compra, "la compra pasó por buy");
  assert.equal(compra[3].length, 32);
  assert.equal(capa.tipos.get((await repo.getTicketType(paga.id)).contractId).spec.price, 10);

  // Importar una lista de dos.
  const lista = imp.parseGuests(`name,email,approval_status\nCarla Lista,carla.${n}@example.com,approved\nDiego Lista,diego.${n}@example.com,approved\n`);
  const preparado = await imp.prepareImport(repo, event, lista, { statuses: ["approved"], mapping: {}, defaultTypeId: gratis.id });
  assert.equal(preparado.summary.created, 2);
  const tanda = await imp.activateBatch(repo, event, preparado.run.id, 5, imp.defaultImportDeps("es", "http://localhost:3000", repo));
  assert.equal(tanda.activated, 2, JSON.stringify(tanda));

  // Agregar en la puerta.
  const puerta = await addAtDoor(repo, event, { name: "Eva Puerta", email: `eva.${n}@example.com`, lang: "es", clientKey: `eva-${n}` });
  assert.equal(puerta.kind, "added", JSON.stringify(puerta));

  // Entrada por el escáner: processScanItems con la red de verdad (networkChain), que en Solana es la capa.
  const codigos = await ensureStationCodes(event, repo);
  const accesoPuerta = await resolveStationCode(codigos.find((c) => c.kind === "gate").code, repo);
  const entrada = { clientId: `entrada-${n}`, action: "checkin", passId: ana.pass.id, scannedAt: ahora(), scannerId: "puerta", qr: await qrImpreso(event.id, ana.pass.id) };
  const [entro] = await processScanItems(repo, event, stationOf(accesoPuerta), [entrada]);
  assert.equal(entro.status, "synced", JSON.stringify(entro));
  assert.ok(isSolanaSignature(entro.txHash));
  assert.equal(await transactionOutcome(entro.txHash), "success");

  // Una segunda entrada, desde otro escáner: queda como doble.
  const [otraEntrada] = await processScanItems(repo, event, stationOf(accesoPuerta), [{ ...entrada, clientId: `entrada-b-${n}`, scannedAt: ahora() }]);
  assert.equal(otraEntrada.status, "duplicate", JSON.stringify(otraEntrada));

  // Un canje y un doble canje.
  const [beneficio] = await repo.listTicketTypeBenefits(gratis.id);
  assert.ok(beneficio, "el asistente del meetup trae algún canje");
  const mesa = codigos.find((c) => c.benefitId === beneficio.id);
  const accesoMesa = await resolveStationCode(mesa.code, repo);
  const canje = { clientId: `canje-${n}`, action: "redeem", passId: ana.pass.id, benefitId: beneficio.id, scannedAt: ahora(), scannerId: "mesa", qr: await qrImpreso(event.id, ana.pass.id) };
  const [canjeo] = await processScanItems(repo, event, stationOf(accesoMesa), [canje]);
  assert.equal(canjeo.status, "synced", JSON.stringify(canjeo));
  assert.ok(isSolanaSignature(canjeo.txHash));
  const [doble] = await processScanItems(repo, event, stationOf(accesoMesa), [{ ...canje, clientId: `canje-b-${n}`, scannedAt: ahora() }]);
  assert.equal(doble.status, "duplicate", JSON.stringify(doble));
  // La capa misma tampoco deja canjear dos veces: el mismo error que el contrato.
  await assert.rejects(rumboPass.redeem(gratis.contractId, anaPass.account, beneficio.chainIndex), (e) => e instanceof ContractError && e.is("AlreadyRedeemed"));
  await assert.rejects(rumboPass.checkIn(gratis.contractId, anaPass.account), (e) => e instanceof ContractError && e.is("AlreadyCheckedIn"));

  // La credencial lee su estado en Solana.
  const credencial = await loadCredentialUnchecked(ana.pass.id);
  assert.equal(credencial.chainChecked, true);
  assert.equal(credencial.checkedIn, true);
  assert.equal(credencial.number, 1);

  // El panel: "Verificar el registro del evento" contra la capa, sin errores ni diferencias.
  const resumen = await refreshFromChain(event, repo);
  assert.deepEqual(resumen.errors, []);
  assert.deepEqual(resumen.mismatches, []);
  const delGratis = resumen.contracts.find((c) => c.contractId === gratis.contractId);
  assert.equal(delGratis.checkedIn, 1);
  assert.ok(delGratis.issued >= 4, JSON.stringify(delGratis));
  const estado = await getPanelState(event, repo);
  assert.ok(estado.passes.some((p) => p.id === ana.pass.id && p.status === "checked_in"));

  // El informe y el certificado enlazan al explorador de Solana.
  const informe = await buildEventReportData(event, repo);
  assert.equal(informe.network, "solana");
  assert.ok(informe.contracts.every((c) => isSolanaAddress(c.id)));
  assert.ok(informe.checkInTxs.sample.every((s) => isSolanaSignature(s.hash)));
  const { buildInformeTex } = await import("../scripts/lib/informe-pdf.mjs");
  for (const lang of ["es", "en"]) {
    const tex = String(buildInformeTex(informe, lang));
    assert.match(tex, /explorer\.solana\.com/, lang);
    assert.ok(!/stellar\.expert|Stellar/.test(tex), `${lang}: el informe nombra a Stellar`);
  }
  const clave = certificateCode(ana.pass.id, (await getEventQrKeys(event.id)).credentialRoot);
  const constancia = await verifyAttendance(ana.pass.id, clave, repo);
  assert.equal(constancia.found, true);
  assert.equal(constancia.network, "solana");
  assert.equal(constancia.txUrl, `https://explorer.solana.com/tx/${entro.txHash}?cluster=devnet`);
});

test("los enlaces: todo identificador con forma de Solana va al explorador de Solana; uno de Stellar sigue en stellar.expert", () => {
  assert.equal(reportNetwork(), "solana");
  const addr = direccion();
  assert.equal(explorerUrl("solana", "contract", addr), `https://explorer.solana.com/address/${addr}?cluster=devnet`);
  const sig = firma();
  // Aunque el informe diga otra red, una firma de Solana va a Solana.
  assert.equal(explorerUrl("testnet", "tx", sig), `https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  const hashDeStellar = "ab".repeat(32);
  const anterior = process.env.RUMBO_CHAIN;
  try {
    delete process.env.RUMBO_CHAIN;
    assert.equal(reportNetwork(), "testnet");
    assert.equal(explorerUrl(reportNetwork(), "tx", hashDeStellar), `https://stellar.expert/explorer/testnet/tx/${hashDeStellar}`);
    assert.equal(explorerUrl(reportNetwork(), "tx", sig), `https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  } finally {
    process.env.RUMBO_CHAIN = anterior;
  }
});

test("lo visible dice Solana y no Stellar, y el nombre de un evento no se toca", () => {
  for (const lang of ["es", "en"]) {
    // Todas las claves de la interfaz, en los dos idiomas.
    for (const key of Object.keys(dictionaries[lang])) {
      const texto = translate(lang, key);
      assert.ok(!/stellar|soroban|\bXLM\b/i.test(texto), `${lang} ${key}: ${texto}`);
    }
    assert.match(translate(lang, "verificacion.comoTexto"), /Solana Explorer/);
    const insignia = translate(lang, "evento.insignia.texto", { evento: "Stellar Meetup", hashtag: "#x" });
    assert.match(insignia, /Solana/);
    assert.match(insignia, /Stellar Meetup/, "el nombre del evento queda como lo escribieron");
  }
  assert.equal(solanaText("Abrilo en stellar.expert: Soroban cobra en XLM en Stellar"), "Abrilo en Solana Explorer: Solana cobra en SOL en Solana");
});

for (const entrada of ["inscripción", "lista"]) {
  test(`la ${entrada} de Solana no usa cuentas Stellar aunque el servidor ofrezca Pollar`, async (t) => {
    const event = await eventoPublicado();
    const tipo = (await repo.listTicketTypes(event.id)).find((p) => p.priceUsdc === 0 && p.credentialKind === "attendee");
    const email = `mixta.${n}@example.com`;
    process.env.RUMBO_CHAIN = "stellar";
    t.after(() => { process.env.RUMBO_CHAIN = "solana"; });
    t.mock.method(globalThis, "fetch", async () => { throw new Error("sin red"); });
    assert.equal(pollarEnabled(), true);
    if (entrada === "inscripción") {
      const result = await registerForEvent({ slug: event.slug, ticketTypeId: tipo.id, name: "Prueba", email, lang: "es", selfService: true });
      assert.equal(result.kind, "created", JSON.stringify(result));
      assert.ok(isSolanaSignature(result.txHash));
    } else {
      const lista = imp.parseGuests(`name,email,approval_status\nPrueba,${email},approved\n`);
      const prepared = await imp.prepareImport(repo, event, lista, { statuses: ["approved"], mapping: {}, defaultTypeId: tipo.id });
      const result = await imp.activateBatch(repo, event, prepared.run.id, 5, imp.defaultImportDeps("es", "http://localhost:3000", repo));
      assert.equal(result.activated, 1, JSON.stringify(result));
      assert.equal(result.failed, 0);
    }
    assert.equal((await repo.listPasses(event.id)).length, 1);
    assert.equal(globalThis.fetch.mock.callCount(), 0);
  });
}

test("la inscripción mixta conserva el nombre si el correo no está confirmado", async (t) => {
  const event = await eventoPublicado();
  const tipo = (await repo.listTicketTypes(event.id)).find((p) => p.priceUsdc === 0 && p.credentialKind === "attendee");
  process.env.RUMBO_CHAIN = "stellar";
  t.after(() => { process.env.RUMBO_CHAIN = "solana"; });
  const email = "resguardo@example.com";
  const person = await repo.upsertPerson({ email, name: "Original" });
  const result = await registerForEvent({ slug: event.slug, ticketTypeId: tipo.id, name: "Otro", email, lang: "es", selfService: true });
  assert.deepEqual(result, { kind: "failed", reason: "email_unconfirmed", detail: `la persona ${person.id} ya está con otro nombre` });
  assert.deepEqual(await repo.getPersonById(person.id), person);
  assert.deepEqual(await repo.listPasses(event.id), []);
  assert.equal(await repo.getDevAccount(person.id), null);
});

test("un evento mixto con pases Solana se verifica sin puerta de Stellar", async t => {
  const event = await eventoPublicado();
  process.env.RUMBO_CHAIN = "stellar";
  t.after(() => { process.env.RUMBO_CHAIN = "solana"; });
  const result = await refreshFromChain(event, repo);
  assert.deepEqual(result.errors, []);
  assert.ok(result.contracts.length > 0);
  for (const contract of result.contracts) {
    assert.equal(contract.error, null);
    assert.deepEqual(contract.benefits, []);
  }
});
