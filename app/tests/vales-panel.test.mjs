// "Dar un premio" sale solo en la fila de quien puede recibir uno, y lo que se ofrece siempre se puede dar: se dibuja el panel de verdad y,
// por cada persona y cada cosa del evento, se compara lo que ofrece con lo que contesta el servidor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { dibujar } from "./lib/dibujar.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { makeT } = await import("../src/i18n/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { addBenefit } = await import("../src/server/kit/canjes.ts");
const { createEventFromTemplate, TEMPLATES } = await import("../src/server/kit/plantillas.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { getPanelState } = await import("../src/server/panel.ts");
const { createStand, setRouteGoal } = await import("../src/server/stands.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { claimVoucher, issueVoucher } = await import("../src/server/vales.ts");
const { PanelCliente } = await import("../src/components/panel/PanelCliente.tsx");
const repo = getRepo();
rumboPass.info = async () => ({ capacity: 500, benefits: 64 });
const enDiezDias = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

const panel = async (event) => dibujar(PanelCliente, { slug: event.slug, initial: await getPanelState(event, repo) });

/** Cuántos quedan de un canje, como lo dice su tarjeta. */
async function queda(event, canje) {
  const tarjeta = (await panel(event)).split('<li class="panel-franja">').find((li) => li.startsWith(`<span class="panel-franja-nombre">${canje}</span>`));
  return /<span class="chip [^"]*">([^<]+)<\/span>/.exec(tarjeta)[1];
}

/** Los premios que ofrece el panel en la fila de cada credencial, leídos de lo que dibuja. */
async function ofrece(event) {
  return new Map((await panel(event)).split('<li class="pase-fila">').slice(1).map((fila) => {
    const [, id] = /<small class="apagado">([^<]+)<\/small>/.exec(fila);
    const [vale = ""] = /<details class="pase-vale">.*?<\/details>/.exec(fila) ?? [];
    return [id, [...vale.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(([, nombre]) => nombre)];
  }));
}

/** Prueba darle cada cosa del evento a cada persona. Lo que sale es, ni más ni menos, lo que se ofrecía. */
async function comprobar(event) {
  event = await repo.getEventById(event.id);
  const filas = await ofrece(event);
  assert.equal(filas.size, (await repo.listPasses(event.id)).length);
  const benefits = await repo.listBenefits(event.id);
  for (const [passId, ofrecidos] of filas) {
    const salen = [];
    for (const { id, name } of benefits) if (await issueVoucher(event.id, passId, id)) salen.push(name);
    assert.deepEqual(ofrecidos.toSorted(), salen.sort(), passId);
  }
  return [...filas.values()].flat();
}

const premio = (event, name, stock, ...types) => addBenefit(repo, event, { name, stock, ticketTypeIds: types.map(({ id }) => id), prize: true });

for (const template of Object.keys(TEMPLATES)) {
  test(`un evento recién publicado no ofrece dar nada; con un premio sumado, solo a quien le toca (${template})`, async () => {
    const draft = await createEventFromTemplate(repo, { template, lang: "es", name: `Feria ${template}`, startsAtLocal: `${enDiezDias}T09:00`, place: "Santa Cruz", organizerName: "La comunidad" });
    let contratos = 0;
    const publicado = await publishEvent(repo, draft, { deploy: async () => `C${template}${++contratos}`.toUpperCase(), allow: async () => ({ ok: true }) });
    assert.equal(publicado.ok, true, JSON.stringify(publicado));
    const event = await repo.getEventById(draft.id);
    const types = await repo.listTicketTypes(event.id);
    for (const ticket of types) await paseDePrueba(repo, { event, ticket });
    assert.deepEqual(await comprobar(event), []);
    const { benefit } = await premio(event, "Libro", 1, types[0]);
    assert.deepEqual(await comprobar(event), ["Libro"]);
    const [persona] = (await repo.listPasses(event.id)).filter(({ ticketTypeId }) => ticketTypeId === types[0].id);
    assert.equal(await claimVoucher(await issueVoucher(event.id, persona.id, benefit.id)), "Libro");
    assert.deepEqual(await comprobar(event), [], "ya se dio el único que había");
  });
}

test("la tarjeta de un premio cuenta los que faltan dar, y no los que faltan retirar: dice lo mismo que las filas", async () => {
  const d = await eventoDePrueba(repo);
  const [ana, beto] = [(await paseDePrueba(repo, d)).pass.id, (await paseDePrueba(repo, d)).pass.id];
  await paseDePrueba(repo, d);
  const { benefit } = await premio(d.event, "Libro", 1, d.ticket);
  const dar = async (id) => assert.equal(await claimVoucher(await issueVoucher(d.event.id, id, benefit.id)), "Libro");
  const ve = async () => [await queda(d.event, "Libro"), [...new Set([...(await ofrece(d.event)).values()].flat())]];
  assert.deepEqual(await ve(), ["Para dar: 1 de 1", ["Libro"]]);
  await dar(ana);
  assert.deepEqual(await ve(), ["Todos dados", []], "lo tiene Ana, aunque todavía no lo retiró");
  await repo.revokePass(d.event.id, ana);
  assert.deepEqual(await ve(), ["Para dar: 1 de 1", ["Libro"]], "se dio de baja sin retirarlo");
  await dar(beto);
  await repo.recordRedemption({ eventId: d.event.id, passId: beto, benefitId: benefit.id });
  await repo.revokePass(d.event.id, beto);
  assert.deepEqual(await ve(), ["Todos dados", []], "ese ya se entregó");
});

for (const lang of ["es", "en"]) {
  const t = makeT(lang);
  /** Una tarjeta del panel, para tocarla. */
  function tarjeta(nombre, props) {
    const vista = componente("components/panel/PanelCliente.tsx", { "@/i18n/client.tsx": { useT: () => t, useLang: () => lang } });
    const de = (tipo) => nodes(vista.render(nombre, { slug: "feria", onGuardado() {}, onVencida() {}, ...props })).filter(({ type }) => type === tipo).map((nodo) => nodo.props);
    return { de, tocar: (texto) => de("button").find(({ children }) => children === texto).onClick(), dice: (tipo) => de(tipo).map(({ children }) => children) };
  }

  test(`al sumar un premio se nombra a los equipos solo si hay alguno (${lang})`, () => {
    for (const [conEquipos, clave] of [[false, "kit.panel.sumarPremioAyuda"], [true, "kit.panel.sumarPremioEquipos"]]) {
      const { de, tocar, dice } = tarjeta("SumarCanje", { tipos: [], conEquipos });
      tocar(t("kit.panel.sumarCanje"));
      de("input").find(({ type }) => type === "checkbox").onChange({ target: { checked: true } });
      assert.ok(dice("p").includes(t(clave)));
      assert.equal(t(clave).includes(lang === "es" ? "Equipos" : "Teams"), conEquipos, "así se llama la tarjeta de los equipos");
    }
  });

  test(`si no alcanza para todo el equipo, lo dice en vez de invitar a probar de nuevo (${lang})`, async (prueba) => {
    const state = { dynamics: [], raffle: null, benefits: [{ id: "L", name: "Libro", kind: "prize" }], teams: [{ id: "E", name: "Ganadoras", code: "ABC", members: [], byDynamic: {}, dynamicsWon: 0, prizes: [] }] };
    const { tocar, dice } = tarjeta("EquiposPanel", { state });
    globalThis.window = { confirm: () => true };
    prueba.after(() => delete globalThis.window);
    for (const [status, clave] of [[409, "panel.equipos.noAlcanza"], [500, "panel.equipos.error"]]) {
      globalThis.fetch = async () => Response.json({ error: "x" }, { status });
      tocar(t("panel.equipos.darPremio"));
      for (let i = 0; i < 20 && !dice("span").includes(t(clave)); i++) await new Promise(setImmediate);
      assert.ok(dice("span").includes(t(clave)), clave);
    }
  });
}

test("no se ofrece a quien no lo puede recibir, ni en un evento que no está en marcha", async () => {
  const d = await eventoDePrueba(repo);
  const { event, ticket } = d;
  const jurado = await repo.createTicketType({ eventId: event.id, name: "Jurado", contractId: "CJURADO", credentialKind: "judge" });
  const persona = async (tipo = ticket) => (await paseDePrueba(repo, { event, ticket: tipo })).pass.id;
  const [ana, beto, caro, dani, eva] = [await persona(), await persona(), await persona(), await persona(), await persona(jurado)];
  await premio(event, "Libro", 2, ticket, jurado);
  await premio(event, "Gorra", null, jurado);
  await repo.createBenefit({ eventId: event.id, name: "Una bici", kind: "prize", templateKey: "prize" });
  await createStand(event, { name: "Acme" });
  await setRouteGoal(event, { target: 1 });
  await repo.revokePass(event.id, beto);
  await repo.updatePass(caro, { status: "pending" });
  const libro = (await repo.listBenefits(event.id)).find(({ name }) => name === "Libro");
  await repo.grantBenefit(dani, libro.id, "manual");
  await comprobar(event);
  assert.deepEqual(Object.fromEntries(await ofrece(event)), { [ana]: ["Libro"], [beto]: [], [caro]: [], [dani]: [], [eva]: ["Libro", "Gorra"] });
  for (const cambio of [{ published: false }, { published: true, endsAt: new Date(0).toISOString() }]) {
    await repo.updateEvent(event.id, cambio);
    assert.deepEqual(await comprobar(event), []);
  }
});
