import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/dibujar.mjs"; // Le enseña a Node a leer una página
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { createStand, recordVisit } = await import("../src/server/stands.ts");
const { POST: panel } = await import("../src/app/api/admin/[slug]/vales/route.ts");
const { POST: stand } = await import("../src/app/api/stand/[codigo]/vales/route.ts");
const { POST: claim } = await import("../src/app/api/vales/route.ts");
const { default: pagina } = await import("../src/app/vale/page.tsx");

test("la página del vale lee la isla del evento que dice el enlace, y de uno sin publicar no cuenta nada", async (t) => {
  const repo = getRepo();
  const { event } = await eventoDePrueba(repo);
  const abrir = async (e) => (await pagina({ searchParams: Promise.resolve({ e }) })).props.event;
  const { name, look, places } = await abrir(event.slug);
  assert.deepEqual([name, look.accent, places], [event.name, "orange", ["food"]]);
  const lee = t.mock.method(repo, "getEventBySlug", async () => { throw new Error("la base no contesta"); });
  assert.equal(await abrir(event.slug), undefined, "abre igual");
  lee.mock.restore();
  await repo.updateEvent(event.id, { published: false });
  for (const e of [event.slug, "no-existe", undefined, [event.slug, "otro"]]) assert.equal(await abrir(e), undefined);
});

for (const atStand of [false, true]) {
  test(`vale del ${atStand ? "stand" : "panel"}: requiere permiso y suma el canje una vez, sin retirarlo`, async () => {
    const repo = getRepo();
    const data = await eventoDePrueba(repo, { beneficio: false });
    const { event, ticket } = data;
    const { pass } = await paseDePrueba(repo, data);
    const prize = await repo.createBenefit({ eventId: event.id, name: "Libro", kind: "prize", stock: 1 });
    await repo.linkBenefit(ticket.id, prize.id, 0);
    const booth = await createStand(event, { name: "Libros", benefitId: prize.id });
    await recordVisit({ standId: booth.id, passId: pass.id });
    const codigo = (await ensureStationCodes(event, repo)).find(c => c.standId === booth.id).code;
    const key = await getOrCreateOrganizerKey(event.id);
    const body = atStand ? { passId: pass.id } : { passId: pass.id, benefitId: prize.id };
    const issue = async (valid, payload = body) => atStand
      ? stand(await pedido("http://localhost/api/stand/x/vales", { body: payload }), { params: Promise.resolve({ codigo: valid ? codigo : "000000000" }) })
      : panel(await pedido(`http://localhost/api/admin/${event.slug}/vales${valid ? "?k=" + key : ""}`, { body: payload }), { params: Promise.resolve({ slug: event.slug }) });
    assert.equal((await issue(false)).status, 401);
    assert.equal((await issue(true, { ...body, standId: "otro", benefitId: "otro" })).status, 400);
    const res = await issue(true);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const { token } = await res.json();
    assert.ok(token);
    const use = async value => claim(await pedido("http://localhost/api/vales", { body: { token: value } }));
    assert.equal((await use(token + "x")).ok, false);
    assert.deepEqual(await repo.listPassBenefits(pass.id), []);
    const foreign = await pedido("http://localhost/api/vales", { body: { token }, headers: { origin: "https://otro.example" } });
    assert.equal((await claim(foreign)).status, 400);
    const used = await use(token);
    assert.equal(used.status, 200);
    assert.deepEqual(await used.json(), { ok: true, benefit: "Libro" });
    assert.equal((await use(token)).status, 409);
    assert.deepEqual((await repo.listPassBenefits(pass.id)).map(b => [b.id, b.chainIndex, b.source]), [[prize.id, 0, "manual"]]);
    assert.deepEqual(await repo.listRedemptionsForPass(pass.id), []);
  });
}
