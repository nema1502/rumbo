import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateOrganizerKey, getPanelState } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const { buildSnapshot, processScanItems, noteScanItem } = await import("../src/server/escaner.ts");
const { searchDoor, addAtDoor } = await import("../src/server/puerta.ts");
const { decideVerdict } = await import("../src/lib/escaner-api.ts");
const { createStand } = await import("../src/server/stands.ts");
const repo = getRepo();

test("solo el panel da de baja un pase emitido propio, sin borrar la entrada ni cambiar la fecha al repetir", async () => {
  const { POST } = await import("../src/app/api/admin/[slug]/baja/route.ts");
  const data = await eventoDePrueba(repo, { slug: "baja-panel", precio: 10 });
  const { id, slug } = data.event;
  const key = await getOrCreateOrganizerKey(id);
  const baja = async (passId, headers = { cookie: `${panelCookieName(slug)}=${encodeURIComponent(key)}` }) => {
    const request = await pedido(`http://localhost/api/admin/${slug}/baja`, { body: { passId }, headers });
    return (await POST(request, { params: Promise.resolve({ slug }) })).status;
  };
  const { pass } = await paseDePrueba(repo, data);
  const before = await repo.updatePass(pass.id, { status: "checked_in", txHash: "pago" });
  const other = await paseDePrueba(repo, await eventoDePrueba(repo, { slug: "baja-ajeno" }));
  const pending = await repo.createPass({ eventId: id, personId: other.person.id, ticketTypeId: data.ticket.id, status: "pending" });
  assert.equal(await baja(pass.id, {}), 401);
  assert.equal(await baja(other.pass.id), 404);
  assert.equal(await baja(pending.id), 404);
  assert.equal((await repo.getPass(pass.id)).revokedAt, null);
  assert.equal(await baja(pass.id), 200);
  const { revokedAt } = await repo.getPass(pass.id);
  assert.ok(Date.parse(revokedAt));
  assert.equal(await baja(pass.id), 200);
  assert.deepEqual(await repo.getPass(pass.id), { ...before, revokedAt });
  const panel = await getPanelState(data.event, repo);
  assert.equal(panel.passes.find((p) => p.id === pass.id).revokedAt, revokedAt);
});

test("la baja corta fotos, puerta y lecturas nuevas, no los reintentos ya anotados", async () => {
  const data = await eventoDePrueba(repo, { slug: "baja-lecturas" });
  const { event, lunch } = data;
  const { person, pass } = await paseDePrueba(repo, data);
  const stand = await createStand(event, { name: "Nube" }, repo);
  const gate = { kind: "gate" };
  const table = { kind: "benefit", id: lunch.id };
  const booth = { kind: "stand", id: stand.id };
  const common = { passId: pass.id, scannerId: "celular", scannedAt: new Date().toISOString(), qr: await qrImpreso(event.id, pass.id) };
  const entry = { ...common, action: "checkin", clientId: "entrada" };
  const claim = { ...common, action: "redeem", benefitId: lunch.id, clientId: "canje" };
  const visit = { ...common, action: "visit", clientId: "visita" };
  const calls = [];
  const chain = { checkIn: async () => { calls.push("entrada"); return { hash: "tx" }; } };
  const sync = async (station, item) => (await processScanItems(repo, event, station, [item], chain))[0].status;
  const note = async (station, item) => (await noteScanItem(repo, event, station, item)).status;
  assert.equal(await note(gate, entry), "noted");
  assert.equal(await note(table, claim), "noted");
  assert.equal(await sync(booth, visit), "synced");
  await repo.revokePass(event.id, pass.id);
  for (const station of [gate, table, booth]) {
    const snapshot = await buildSnapshot(repo, { event, ...station, benefit: lunch, stand });
    assert.deepEqual(snapshot.passes, []);
    assert.ok(!JSON.stringify(snapshot).includes(pass.id));
    const verdict = decideVerdict({ ok: true, passId: pass.id }, snapshot.station, undefined, undefined);
    assert.equal(verdict.reason, "revoked");
    if (station === booth) assert.deepEqual(snapshot.stand.visits, []);
  }
  assert.deepEqual(await searchDoor(repo, event, person.name), []);
  assert.deepEqual(await searchDoor(repo, event, person.email), []);
  assert.equal((await addAtDoor(repo, event, { ...person, lang: "es" })).kind, "revoked");
  for (const [station, item] of [[gate, entry], [table, claim], [booth, visit]]) {
    const stale = { ...item, clientId: `${item.clientId}-otra` };
    if (station !== booth) {
      assert.equal(await note(station, stale), "rejected");
      assert.equal(await note(station, item), "noted");
    }
    assert.equal(await sync(station, stale), "rejected");
  }
  const { consultaDeCanje } = await import("../src/lib/escaner-anotar.ts");
  const stale = { ...claim, token: "mesa", clientId: "mesa-con-foto-vieja" };
  const reply = await consultaDeCanje().preguntar(stale, async () => ({ status: 200, data: await noteScanItem(repo, event, table, stale) }));
  assert.equal(reply.kind, "revoked", "una mesa conectada con foto vieja no debe mostrar verde");
  assert.equal(await sync(booth, visit), "synced");
  assert.deepEqual(calls, []);
  assert.equal(await sync(gate, entry), "synced");
  assert.deepEqual(calls, ["entrada"]);
  assert.ok((await repo.getPass(pass.id)).revokedAt);
  assert.equal((await repo.listCheckIns(event.id)).length, 1);
  assert.equal((await repo.listRedemptions(event.id)).length, 1);
});

test("quien entró y después fue dado de baja no participa del sorteo, ni con solo asistentes ni con todas las credenciales", async () => {
  const { freezeRaffleList } = await import("../src/server/vivo.ts");
  const data = await eventoDePrueba(repo, { slug: "baja-sorteo" });
  const [sigue, sale] = [(await paseDePrueba(repo, data)).pass, (await paseDePrueba(repo, data)).pass];
  for (const pass of [sigue, sale]) await repo.updatePass(pass.id, { status: "checked_in" });
  assert.deepEqual((await freezeRaffleList(data.event)).participants, [sigue.id, sale.id].sort());
  await repo.revokePass(data.event.id, sale.id);
  for (const alcance of ["attendees", "all"]) assert.deepEqual((await freezeRaffleList(data.event, alcance)).participants, [sigue.id], alcance);
});

const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");

test("la baja libera el lugar del equipo y corta el acceso sin borrar al resto", async () => {
  const { passTeamState, leaveTeamFor } = await import("../src/server/evento/equipo.ts");
  const data = await eventoDePrueba(repo);
  const event = await repo.updateEvent(data.event.id, { teamSignup: true });
  const { team } = await repo.createTeam(event.id, "Sol");
  const { pass } = await paseDePrueba(repo, data);
  const { pass: sigue } = await paseDePrueba(repo, data);
  for (const p of [pass, sigue]) await repo.setPassTeam(p.id, team.id);
  await repo.revokePass(event.id, pass.id);
  assert.deepEqual((await repo.listTeamPasses(team.id)).map(p => p.id), [sigue.id]);
  assert.equal(await repo.getPassTeam(pass.id), null);
  assert.deepEqual(await repo.listPassTeams(event.id), [{ passId: sigue.id, team }]);
  const baja = await repo.getPass(pass.id);
  assert.equal((await passTeamState(repo, event, baja)).allowed, false);
  assert.deepEqual(await leaveTeamFor(repo, event, baja), { ok: false, error: "not_allowed" });
  assert.equal((await passTeamState(repo, event, sigue)).team.members.length, 1);
});

test("una baja bloquea cambios de permiso y alias en stands", async () => {
  const { recordVisit, answerConsent, setDisplay, getPassRoute, getStandPanel } = await import("../src/server/stands.ts");
  const data = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, data);
  const stand = await createStand(data.event, { name: "Sol" }, repo);
  await recordVisit({ standId: stand.id, passId: pass.id, clientId: "visita-sol", scannerId: "sol", scannedAt: new Date().toISOString() }, repo);
  await repo.revokePass(data.event.id, pass.id);
  await assert.rejects(answerConsent(pass.id, stand.id, "granted"), { code: "revoked" });
  await assert.rejects(setDisplay(pass.id, { alias: "Otro" }), { code: "revoked" });
  assert.equal(await getPassRoute(pass.id), null);
  assert.equal((await getStandPanel(stand.id)).numbers.waiting, 1);
});

test("el enlace válido muestra la baja sin QR y las API del pase responden 403; una clave ajena sigue dando 404", async () => {
  const { loadCredential } = await import("../src/server/evento/credencial.ts");
  const data = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, data);
  const key = await getOrCreateAccessKey(pass.id);
  const ctx = { params: Promise.resolve({ passId: pass.id }) };
  await repo.revokePass(data.event.id, pass.id);
  assert.deepEqual(await loadCredential(pass.id, key, { chain: false }), { revoked: true, slug: data.event.slug });
  for (const path of ["", "svg/", "equipo/", "ruta/", "votacion/", "llave/"]) {
    const api = await import(`../src/app/api/pase/[passId]/${path}route.ts`);
    for (const method of ["GET", "POST"]) {
      if (!api[method]) continue;
      for (const [k, status] of [[key, 403], ["otra", 404]]) {
        const body = method === "POST" ? { k, action: path === "equipo/" ? "leave" : "display" } : undefined;
        const request = await pedido(`http://localhost/api/pase/${pass.id}/${path}?k=${k}`, { method, body });
        const res = await api[method](request, ctx);
        assert.equal(res.status, status, `${method} ${path}`);
        if (status === 403) assert.deepEqual(await res.json(), { error: "revoked" });
      }
    }
  }
});
