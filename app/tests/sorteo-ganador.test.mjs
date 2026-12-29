// "Anotar ganador" en el panel (POST /api/admin/<evento>/sorteo): quien organiza pasa el código de la
// credencial que salió en el sorteo y el enlace al comprobante. Tiene que estar en la lista congelada de la pantalla
// en vivo; el premio queda con origen "raffle", la credencial lo muestra, la mesa lo entrega una sola vez y el
// informe lleva el enlace. Sin red: el contrato se reemplaza por uno de mentira.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { entornoDePrueba, mananaALas9, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
delete process.env.RUMBO_CHAIN;

const { getRepo } = await import("../src/server/repo.ts");
const stellar = await import("../src/server/stellar.ts");
const { ensureStationCodes, getOrCreateOrganizerKey, getPanelState } = await import("../src/server/panel.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { POST: cambiarLista } = await import("../src/app/api/vivo/[slug]/sorteo/route.ts");
const { freezeRaffleList, thawRaffleList, getFrozenRaffleList } = await import("../src/server/vivo.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { buildEventReportData } = await import("../src/server/informe.ts");
const { POST: anotarGanador } = await import("../src/app/api/admin/[slug]/sorteo/route.ts");
const { POST: abrir } = await import("../src/app/api/scan/open/route.ts");
const { POST: anotar } = await import("../src/app/api/scan/anotar/route.ts");

// El contrato de mentira: lugar para 64 canjes y ninguna lectura de la red.
stellar.rumboPass.info = async () => ({ organizer: "G", treasury: "G", gate: "G", asset: "A", price: 0n, fee_bps: 0, capacity: 0, benefits: 64 });
stellar.rumboPass.status = async () => {
  throw new Error("sin red");
};

const repo = getRepo();
const PRUEBA = "https://sorteo.example/comprobante/123";

async function evento({ premio = true, stock = 1 } = {}) {
  const event = await repo.createEvent({ slug: `sorteo-${randomBytes(4).toString("hex")}`, name: "Evento con sorteo", startsAt: mananaALas9(), place: "Santa Cruz", organizerName: "La comunidad", contractId: "CPRUEBA" });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, contractId: "CPRUEBA" });
  const lunch = await repo.createBenefit({ eventId: event.id, name: "Almuerzo", kind: "lunch", station: "Mesa del almuerzo", templateKey: "lunch" });
  await repo.linkBenefit(ticket.id, lunch.id, 0);
  const prize = premio ? await repo.createBenefit({ eventId: event.id, name: "Auriculares", kind: "prize", station: "Mesa de premios", templateKey: "prize", stock }) : null;
  return { event, ticket, lunch, prize };
}

async function entro(d, name) {
  const { pass } = await paseDePrueba(repo, d, { name });
  return repo.updatePass(pass.id, { status: "checked_in" });
}

const ruta = (d) => ({ params: Promise.resolve({ slug: d.event.slug }) });
async function ganador(d, body, { clave = true, headers = {} } = {}) {
  const k = clave ? `?k=${await getOrCreateOrganizerKey(d.event.id)}` : "";
  const res = await anotarGanador(await pedido(`http://localhost/api/admin/${d.event.slug}/sorteo${k}`, { body, headers }), ruta(d));
  return { status: res.status, cuerpo: await res.json() };
}

test("el ganador anotado recibe el premio del sorteo: su credencial lo muestra, la mesa lo entrega una vez y el informe lleva el comprobante", async () => {
  const d = await evento();
  const ana = await entro(d, "Ana Gana");
  const bea = await entro(d, "Bea Participa");
  const lista = await freezeRaffleList(d.event);

  const antes = await loadCredentialUnchecked(ana.id);
  assert.equal(antes.benefits.find((b) => b.id === d.prize.id).state, "sorteo", "antes de anotarla, está en el sorteo");

  // El código como se lee en voz alta: en minúsculas y con espacios.
  const r = await ganador(d, { code: ` ${ana.id.toLowerCase()} `, proofUrl: PRUEBA });
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo));
  assert.deepEqual(
    r.cuerpo.state.raffle.winners.map((w) => [w.passId, w.name, w.proofUrl, w.redeemed]),
    [[ana.id, "Ana Gana", PRUEBA, false]],
  );

  const otorgado = (await repo.listPassBenefits(ana.id)).find((b) => b.id === d.prize.id);
  assert.equal(otorgado.source, "raffle");
  assert.notEqual(otorgado.chainIndex, null, "tiene su lugar en el contrato, para canjearlo como cualquier canje");
  assert.ok(!(await repo.listPassBenefits(bea.id)).some((b) => b.id === d.prize.id), "a nadie más");

  const vista = await loadCredentialUnchecked(ana.id);
  const premio = vista.benefits.find((b) => b.id === d.prize.id);
  assert.deepEqual([premio.state, premio.inDraw], ["ganado", false], "ya no dice 'En el sorteo'");
  assert.equal((await loadCredentialUnchecked(bea.id)).benefits.find((b) => b.id === d.prize.id).state, "sorteo", "quien no ganó sigue igual");

  // La mesa de premios: un canje entra, el segundo es doble.
  const mesa = (await ensureStationCodes(d.event, repo)).find((c) => c.kind === "benefit" && c.benefitId === d.prize.id).code;
  const abierta = await abrir(await pedido("http://localhost/api/scan/open", { body: { code: mesa, scannerId: "celu-premios" }, ip: "200.1.1.9" }));
  assert.equal(abierta.status, 200);
  const token = (await abierta.json()).session.token;
  const canje = async (clientId) => {
    const item = { clientId, action: "redeem", passId: ana.id, benefitId: d.prize.id, scannedAt: new Date().toISOString(), scannerId: "celu-premios", qr: await qrImpreso(d.event.id, ana.id) };
    const res = await anotar(await pedido("http://localhost/api/scan/anotar", { body: { token, item }, ip: "200.1.1.9" }));
    assert.equal(res.status, 200);
    return (await res.json()).status;
  };
  assert.equal(await canje("premio-1"), "noted");
  assert.equal(await canje("premio-2"), "already");
  assert.deepEqual((await loadCredentialUnchecked(ana.id)).benefits.find((b) => b.id === d.prize.id).state, "entregado");

  const informe = await buildEventReportData(d.event, repo);
  assert.deepEqual(informe.raffle, { proofUrl: PRUEBA, sha256: lista.sha256 });
});

test("guarda la lista comprobada bajo el candado, aunque cambie durante la consulta al contrato", async () => {
  const { recordRaffleWinner } = await import("../src/server/sorteo.ts");
  const d = await evento();
  const ana = await entro(d, "Ana");
  await freezeRaffleList(d.event);
  let lista;
  const result = await recordRaffleWinner(repo, d.event, { code: ana.id, proofUrl: PRUEBA }, async () => {
    await entro(d, "Bea");
    lista = await freezeRaffleList(d.event);
    return 64;
  });
  assert.equal(result.ok, true);
  const row = await getDb().one("SELECT * FROM raffle_winners WHERE pass_id = ?", [ana.id]);
  assert.deepEqual([row.list_sha256, row.list_frozen_at, row.list_total], [lista.sha256, lista.frozenAt, 2]);
});

for (const legado of [false, true]) {
  test(`con ganador ${legado ? "anterior a la migración" : "nuevo"} no se descongela ni se reemplaza la lista`, async () => {
    const d = await evento();
    const ana = await entro(d, "Ana");
    const lista = await freezeRaffleList(d.event);
    if (legado) {
      await getDb().run("INSERT INTO raffle_winners (benefit_id, pass_id, event_id, proof_url, created_at) VALUES (?, ?, ?, ?, ?)", [d.prize.id, ana.id, d.event.id, PRUEBA, new Date().toISOString()]);
    } else {
      assert.equal((await ganador(d, { code: ana.id, proofUrl: PRUEBA })).status, 200);
    }
    await entro(d, "Bea");
    const url = `http://localhost/api/vivo/${d.event.slug}/sorteo?k=${await getOrCreateOrganizerKey(d.event.id)}`;
    for (const action of ["thaw", "freeze"]) {
      const res = await cambiarLista(await pedido(url, { body: { action } }), ruta(d));
      assert.equal(res.status, 409);
      assert.deepEqual(await res.json(), { error: "winner_recorded" });
      assert.deepEqual(await getFrozenRaffleList(d.event), lista);
    }
    const informe = await buildEventReportData(d.event, repo);
    assert.deepEqual(informe.raffle, legado ? { proofUrl: PRUEBA } : { proofUrl: PRUEBA, sha256: lista.sha256 });
  });
}

test("rechaza un código fuera de la lista congelada, un enlace que no es https, un evento sin premio del sorteo y un ganador de más", async () => {
  const d = await evento({ stock: 1 });
  const ana = await entro(d, "Ana Gana");
  const bea = await entro(d, "Bea Participa");

  assert.deepEqual(await ganador(d, { code: ana.id, proofUrl: PRUEBA }), { status: 409, cuerpo: { error: "not_frozen" } }, "sin lista congelada no hay contra qué comprobar");
  await freezeRaffleList(d.event);
  const tarde = await entro(d, "Llega Tarde");

  assert.deepEqual(await ganador(d, { code: tarde.id, proofUrl: PRUEBA }), { status: 400, cuerpo: { error: "not_in_list" } }, "entró después de congelar");
  assert.deepEqual(await ganador(d, { code: "ZZZZZZZZ", proofUrl: PRUEBA }), { status: 400, cuerpo: { error: "not_in_list" } });
  for (const proofUrl of ["http://sorteo.example/comprobante", "javascript:alert(1)", "sorteo.example", "", `https://sorteo.example/${"x".repeat(600)}`]) {
    assert.deepEqual(await ganador(d, { code: ana.id, proofUrl }), { status: 400, cuerpo: { error: "proof" } }, proofUrl);
  }
  assert.equal((await ganador(d, { code: ana.id })).status, 400, "sin enlace");
  assert.equal((await ganador(d, { proofUrl: PRUEBA })).status, 400, "sin código");
  assert.equal((await repo.listPassBenefits(ana.id)).some((b) => b.id === d.prize.id), false, "nada de lo rechazado dio el premio");

  assert.equal((await ganador(d, { code: ana.id, proofUrl: PRUEBA })).status, 200);
  assert.deepEqual(await ganador(d, { code: ana.id, proofUrl: PRUEBA }), { status: 409, cuerpo: { error: "already" } });
  assert.deepEqual(await ganador(d, { code: bea.id, proofUrl: PRUEBA }), { status: 409, cuerpo: { error: "sold_out" } }, "un solo premio, ya tiene ganador");
  assert.equal((await repo.listPassBenefits(bea.id)).some((b) => b.id === d.prize.id), false);

  // Con dos unidades, entra un segundo ganador.
  const dos = await evento({ stock: 2 });
  const [x, y, z] = [await entro(dos, "Uno"), await entro(dos, "Dos"), await entro(dos, "Tres")];
  await freezeRaffleList(dos.event);
  assert.equal((await ganador(dos, { code: x.id, proofUrl: PRUEBA })).status, 200);
  assert.equal((await ganador(dos, { code: y.id, proofUrl: PRUEBA })).status, 200);
  assert.deepEqual(await ganador(dos, { code: z.id, proofUrl: PRUEBA }), { status: 409, cuerpo: { error: "sold_out" } });

  const sinPremio = await evento({ premio: false });
  const eva = await entro(sinPremio, "Eva");
  await freezeRaffleList(sinPremio.event);
  assert.deepEqual(await ganador(sinPremio, { code: eva.id, proofUrl: PRUEBA }), { status: 409, cuerpo: { error: "no_prize" } });
  assert.equal((await getPanelState(sinPremio.event, repo)).raffle, null, "el panel no ofrece anotar ganador");
});

test("pide el acceso del panel (401) y solo desde la propia app (403)", async () => {
  const d = await evento();
  const ana = await entro(d, "Ana Gana");
  await freezeRaffleList(d.event);
  assert.deepEqual(await ganador(d, { code: ana.id, proofUrl: PRUEBA }, { clave: false }), { status: 401, cuerpo: { error: "unauthorized" } });
  const ajeno = await ganador(d, { code: ana.id, proofUrl: PRUEBA }, { headers: { origin: "https://otro-sitio.example", "sec-fetch-site": "cross-site" } });
  assert.equal(ajeno.status, 403);
  assert.equal((await repo.listPassBenefits(ana.id)).some((b) => b.id === d.prize.id), false, "ninguno de los dos dio el premio");
});

test("anotar al ganador no promete el premio a los demás de su tipo (página pública y API)", async () => {
  const { GET } = await import("../src/app/api/evento/[slug]/route.ts");
  const d = await evento();
  const ana = await entro(d, "Ana Gana");
  await freezeRaffleList(d.event);
  assert.equal((await ganador(d, { code: ana.id, proofUrl: PRUEBA })).status, 200);
  const res = await GET(await pedido(`http://localhost/api/evento/${d.event.slug}`, { method: "GET" }), ruta(d));
  const tipo = (await res.json()).tickets.find((t) => t.id === d.ticket.id);
  assert.ok(!tipo.benefits.some((b) => b.id === d.prize.id), "la entrada no trae el premio del sorteo");
  const bea = await entro(d, "Bea Después");
  assert.ok(!(await repo.listPassBenefits(bea.id)).some((b) => b.id === d.prize.id));
});

test("después de anotar al ganador, la página del evento sigue diciendo que el premio se sortea", async () => {
  const { eventIncludes, prizesToEarn, ticketIncludes } = await import("../src/server/evento/incluye.ts");
  const d = await evento();
  const ana = await entro(d, "Ana Gana");
  await freezeRaffleList(d.event);
  const pagina = async () => {
    const catalog = await repo.listBenefits(d.event.id);
    const tickets = [d.ticket];
    const porEntrada = new Map([[d.ticket.id, ticketIncludes(await repo.listTicketTypeBenefits(d.ticket.id))]]);
    return { incluye: eventIncludes(catalog, tickets, porEntrada, await prizesToEarn(catalog)).map(({ benefit, detail }) => [benefit.id, detail?.kind ?? null]), entrada: porEntrada.get(d.ticket.id).map((b) => b.id) };
  };
  const antes = await pagina();
  assert.deepEqual(antes.incluye, [[d.lunch.id, null], [d.prize.id, "sorteo"]]);
  assert.deepEqual(antes.entrada, [d.lunch.id]);
  assert.equal((await ganador(d, { code: ana.id, proofUrl: PRUEBA })).status, 200);
  assert.deepEqual(await pagina(), antes, "lo que incluye cada entrada no cambia al anotar al ganador");
  assert.equal((await loadCredentialUnchecked(ana.id)).benefits.find((b) => b.id === d.prize.id).state, "ganado", "la credencial del ganador sí lo muestra");
});

for (const cambio of ["reemplaza", "descongela"]) {
  test(`si se ${cambio} la lista durante la consulta al contrato, no se reserva lugar ni se entrega el premio`, async (t) => {
    const { recordRaffleWinner } = await import("../src/server/sorteo.ts");
    const d = await evento();
    const ticket = await repo.createTicketType({ eventId: d.event.id, name: "Oradores", priceUsdc: 0, contractId: "CPRUEBA", credentialKind: "speaker" });
    const speaker = await entro({ ...d, ticket }, "Oradora");
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    assert.deepEqual((await freezeRaffleList(d.event, "all")).participants, [speaker.id]);
    const input = { code: speaker.id, proofUrl: PRUEBA };
    const result = await recordRaffleWinner(repo, d.event, input, async () => {
      // Incluso si la lista nueva se congela en el mismo milisegundo.
      if (cambio === "reemplaza") assert.deepEqual((await freezeRaffleList(d.event)).participants, []);
      else await thawRaffleList(d.event);
      return 64;
    });
    assert.deepEqual(result, { ok: false, error: cambio === "reemplaza" ? "not_in_list" : "not_frozen" });
    assert.deepEqual((await getPanelState(d.event, repo)).raffle.winners, []);
    assert.deepEqual(await repo.listPassBenefits(speaker.id), []);
    assert.deepEqual(await repo.listTicketTypeBenefits(ticket.id), []);
    t.mock.timers.tick(1000);
    await freezeRaffleList(d.event, "all");
    assert.equal((await recordRaffleWinner(repo, d.event, input)).ok, true, "la única unidad sigue disponible");
  });
}

test("dos reclamos simultáneos por la última unidad dejan un solo ganador, sin reparto por equipo", async () => {
  const { recordRaffleWinner } = await import("../src/server/sorteo.ts");
  const { grantPrizeToTeam } = await import("../src/server/evento/equipo.ts");
  const d = await evento({ stock: null });
  const participantes = [await entro(d, "Uno"), await entro(d, "Dos")];
  await freezeRaffleList(d.event);
  const resultados = await Promise.all(participantes.map(({ id }) => recordRaffleWinner(repo, d.event, { code: id, proofUrl: PRUEBA })));
  assert.equal(resultados.filter((r) => r.ok).length, 1);
  assert.ok(["busy", "sold_out"].includes(resultados.find((r) => !r.ok).error));
  const { raffle } = await getPanelState(d.event, repo);
  assert.equal(raffle.winners.length, 1);
  const otro = participantes.find((p) => p.id !== raffle.winners[0].passId);
  const { team } = await repo.createTeam(d.event.id, "Equipo");
  await repo.setPassTeam(otro.id, team.id);
  assert.deepEqual(await grantPrizeToTeam(repo, d.event, team.id, d.prize.id), { ok: false, error: "not_prize" });
  assert.ok(!(await repo.listPassBenefits(otro.id)).some((b) => b.id === d.prize.id));
});

test("si se interrumpe la anotación, no queda un premio sin comprobante y se puede reintentar", async (t) => {
  const { recordRaffleWinner } = await import("../src/server/sorteo.ts");
  const { SqlRepo } = await import("../src/server/repo.ts");
  const d = await evento();
  const ana = await entro(d, "Ana");
  await freezeRaffleList(d.event);
  const anotar = () => recordRaffleWinner(repo, d.event, { code: ana.id, proofUrl: PRUEBA });
  const grant = SqlRepo.prototype.grantBenefit;
  t.mock.method(SqlRepo.prototype, "grantBenefit", async function (...args) {
    await grant.apply(this, args);
    throw new Error("interrumpido");
  }, { times: 1 });
  await assert.rejects(anotar, /interrumpido/);
  assert.ok(!(await repo.listPassBenefits(ana.id)).some((b) => b.id === d.prize.id));
  assert.equal((await anotar()).ok, true);
});

test("rechaza un enlace al comprobante con usuario y clave", async () => {
  const d = await evento();
  const ana = await entro(d, "Ana Gana");
  await freezeRaffleList(d.event);
  for (const proofUrl of ["https://usuario:clave@example.org/comprobante", "https://usuario@example.org/comprobante", "https://:clave@example.org/x"]) {
    assert.deepEqual(await ganador(d, { code: ana.id, proofUrl }), { status: 400, cuerpo: { error: "proof" } }, proofUrl);
  }
  assert.equal((await repo.listPassBenefits(ana.id)).some((b) => b.id === d.prize.id), false);
});
