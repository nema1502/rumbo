// Que no vuelva el texto: la isla ya muestra casi todo, y cada pantalla de armar dice solo lo que hay que elegir. Se dibuja
// cada una de verdad, en los dos idiomas y con los seis tipos de evento, y se cuentan las palabras que quedan a la vista.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { aLaVista, dibujar, palabras } = await import("./lib/dibujar.mjs");
const { LANGS, makeT } = await import("../src/i18n/index.ts");
const { TEMPLATE_IDS } = await import("../src/lib/plantillas.ts");
const { proposePlan } = await import("../src/world/plan.ts");
const { PLACE_IDS } = await import("../src/world/types.ts");
const { ActionBar } = await import("../src/components/world/build/ActionBar.tsx");
const { ChooseEvent } = await import("../src/components/world/build/ChooseEvent.tsx");
const { Compass } = await import("../src/components/world/build/Compass.tsx");
const { EventHead } = await import("../src/components/world/build/EventHead.tsx");
const { PassPreview } = await import("../src/components/world/build/PassPreview.tsx");
const { OpenCard } = await import("../src/components/world/build/cards/OpenCard.tsx");
const { citiesFor } = await import("../src/components/world/build/cities.ts");
const { sampleQr } = await import("../src/components/world/build/sample-qr.ts");
const { openBuild } = await import("../src/components/world/build/state.ts");

/** Lo que se lee de un vistazo: veinte por pantalla. De una ficha, lo que hay que leer antes de tocar una respuesta, doce. */
const POR_PANTALLA = 20;
const ANTES_DE_ELEGIR = 12;

const HOY = "2026-12-27T22:00:00Z";
const nada = () => {};
const proponer = (id, lang) => proposePlan(id, { t: makeT(lang), city: "La Paz", organizer: "", today: new Date(HOY) });
/** Con todos los lugares puestos: así cada ficha tiene lo suyo. */
const conTodo = (id, lang) => ({ ...proponer(id, lang), places: PLACE_IDS.filter((place) => place !== "gate") });
const SETTINGS = { today: HOY, cities: citiesFor(null), qr: sampleQr(), without: [], fixed: [], lastsMs: 3 * 3600_000, signInHref: null, takesKey: false };

test("ninguna ficha pasa de veinte palabras, ni de doce antes de elegir, en ningún tipo de evento", () => {
  const largas = [];
  for (const lang of LANGS) {
    for (const id of TEMPLATE_IDS) {
      for (const card of [...PLACE_IDS, "people", "when", "where", "look", "more"]) {
        const state = { ...openBuild(conTodo(id, lang)), card };
        const html = dibujar(OpenCard, { state, settings: SETTINGS, dispatch: nada, onSave: nada }, lang);
        assert.match(html, /build-card/, `${id} ${card}`);
        const sinRespuestas = html.replace(/<label class="build-chip".*?<\/label>/gs, "");
        if (palabras(html) > POR_PANTALLA || palabras(sinRespuestas) > ANTES_DE_ELEGIR) largas.push(`${lang} ${id} ${card}: ${aLaVista(html).join(" | ")}`);
      }
    }
  }
  assert.deepEqual(largas, []);
});

test("elegir y armar entran en veinte palabras, sin contar la bandeja de lugares", () => {
  for (const lang of LANGS) {
    const elegir = dibujar(ChooseEvent, { title: null, kept: {}, without: [], onChoose: nada }, lang);
    assert.ok(palabras(elegir) <= POR_PANTALLA, `${lang}: ${aLaVista(elegir).join(" | ")}`);
    for (const id of TEMPLATE_IDS) {
      const plan = proponer(id, lang);
      const alrededor = [
        dibujar(EventHead, { plan, card: null, back: null, isNameAsked: false, dispatch: nada }, lang),
        ...PLACE_IDS.filter((place) => place !== "gate").map((suggestion) => dibujar(Compass, { plan, suggestion, onAdd: nada }, lang)),
        dibujar(ActionBar, { isMoreOpen: false, isSaving: false, onMore: nada, onPublish: nada, children: null }, lang),
      ].map(palabras);
      const [cabeza, ...resto] = alrededor;
      const boton = resto.pop();
      assert.ok(cabeza + Math.max(...resto) + boton <= POR_PANTALLA - 2, `${lang} ${id}`);
    }
  }
});

test("la credencial de muestra se mira y no se lee: lo que trae va en dibujos, y se escucha entero", () => {
  for (const lang of LANGS) {
    for (const id of TEMPLATE_IDS) {
      const html = dibujar(PassPreview, { plan: proponer(id, lang), qr: SETTINGS.qr }, lang);
      assert.ok(palabras(html) <= 3, `${lang} ${id}: ${aLaVista(html).join(" | ")}`);
      const trae = html.match(/<li/g)?.length ?? 0;
      assert.equal(html.match(/<span class="oculto-visual">[^<]+<\/span><\/li>/g)?.length ?? 0, trae, `${lang} ${id}`);
    }
  }
});
