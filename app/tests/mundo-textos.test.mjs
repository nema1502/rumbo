// Que no vuelva el texto: la isla ya muestra casi todo, así que al armar se dice solo lo que hay que elegir, y la pared se lee de
// un vistazo. Se dibuja cada pantalla de verdad, en los dos idiomas, y se cuentan las palabras que quedan a la vista.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";
import { pageText } from "../scripts/lib/page-text.mjs";

entornoDePrueba();
const { aLaVista, dibujar, palabras } = await import("./lib/dibujar.mjs");
const { LANGS, dictionaries, makeT } = await import("../src/i18n/index.ts");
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
const { LiveIsland } = await import("../src/components/world/live/LiveIsland.tsx");
const { Publicando } = await import("../src/components/kit/Publicando.tsx");
const { TEMPLATE_WORLDS, defaultLook } = await import("../src/world/templates.ts");
const { DEFAULT_OPTIONS } = await import("../src/world/places.ts");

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

// ---------- Publicar ----------

function publicar(lang, avance, autoStart = true) {
  const world = { template: "meetup", look: defaultLook("meetup"), places: TEMPLATE_WORLDS.meetup.places, options: DEFAULT_OPTIONS };
  const event = { name: "Meetup La Paz", city: "La Paz", capacity: 60, hour: 19, world, credentials: ["Asistente", "Orador"] };
  return dibujar(Publicando, { slug: "meetup-la-paz", initial: { done: 0, total: 2, publicDone: 0, publicTotal: 1, published: false, ...avance }, autoStart, event }, lang);
}

test("publicar es una escena con un solo gesto: se pide, se abre la puerta y se comparte", () => {
  for (const lang of LANGS) {
    const t = makeT(lang);
    // Un enlace de otro sitio no publica nada: sin haber tocado "Publicar" al armar, la pantalla lo pregunta.
    const pregunta = publicar(lang, {}, false);
    assert.ok(pregunta.includes(t("kit.publicando.confirmarTitulo")) && pregunta.includes(`>${t("kit.publicando.publicar")}</button>`));
    const abriendo = publicar(lang, {});
    assert.ok(abriendo.includes(t("kit.publicando.titulo")));
    assert.doesNotMatch(abriendo, /<button type="button" class="publish-go"/, "mientras abre no hay nada para tocar");
    const abierta = publicar(lang, { published: true, done: 1, publicDone: 1 });
    assert.ok(abierta.includes(t("kit.publicando.listo")) && abierta.includes("/e/meetup-la-paz"));
    assert.equal(abierta.match(/data-state="lista"/g)?.length, 1, "una luz por credencial lista");
    for (const html of [pregunta, abriendo, abierta]) assert.ok(palabras(sinCarteles(html)) <= POR_PANTALLA, `${lang}: ${aLaVista(sinCarteles(html)).join(" | ")}`);
  }
});

/** Un cartel sin número no se ve: lo guarda la hoja de estilos. */
const sinCarteles = (html) => html.replace(/<li(?=[^>]*data-place)(?![^>]*data-counted)[^>]*>.*?<\/li>/gs, "");

// ---------- La pared ----------

/** Un evento con todo: es lo más que puede llegar a decir una pared. */
const LLENO = {
  registered: 200, entered: 150, handed: { food: 112, coffee: 96, shirts: 130 }, stamps: 210,
  sponsor: { perPerson: 1, deposited: 200, paid: 143, returned: 57, counted: 143, closed: false },
  vote: { id: "v1", question: "¿Cuál es el mejor proyecto?", status: "open", voted: 85, results: null },
  raffle: { eligible: 150, frozen: true, winner: null }, ended: false,
};
const CERRADA = { ...LLENO.vote, status: "closed", results: [{ label: "Agua clara", votes: 50 }, { label: "Sin filas", votes: 35 }] };

function pared(lang, world, { template = "hackaton", idle = null, isFinished = world.ended, midnight = null } = {}) {
  const event = { slug: "x", name: "Hackatón Santa Cruz", startsAt: HOY, endsAt: null, timezone: "America/La_Paz", place: "Santa Cruz", venue: null };
  const enVivo = dictionaries[lang]["mundo.vivo.enVivo"];
  const scene = { kind: "live", isFinished, now: { world, served: [] }, clock: Date.parse(HOY), time: "14:17", intro: "", idle, status: world.ended ? null : enVivo, notice: null, controls: null, midnight };
  const island = { template, look: defaultLook(template), places: TEMPLATE_WORLDS[template].places, options: DEFAULT_OPTIONS };
  return loQueSeVe(dibujar(LiveIsland, { event, capacity: 200, island, scene, isWall: true, invite: null, onSettled: nada }, lang), isFinished);
}

/** Lo que guardan las hojas de estilo: un cartel sin número, el nombre del de la fuente y, al terminar, los nombres de todos. */
function loQueSeVe(html, isOver) {
  const sinRepetir = sinCarteles(html).replace(/<li[^>]*data-place="(\w+)"[^>]*>.*?<\/li>/gs, (cartel, lugar) => {
    if (isOver && ["fountain", "raffle"].includes(lugar)) return "";
    return isOver || lugar === "fountain" ? cartel.replace(/<span class="world-sign-name">[^<]*<\/span>/, "") : cartel;
  });
  // Las fichas cerradas del celular tienen un botón con su número, que en la pared no está.
  return sinRepetir.replace(/<button type="button" class="live-fold".*?<\/button>/gs, "");
}

test("la pared, quieta, entra en veinte palabras con todos los lugares andando, y el número grande está una sola vez", () => {
  const momentos = { "suben los votos": LLENO, "se abrió la votación": { ...LLENO, vote: { ...LLENO.vote, voted: 0 } }, "se cerró": { ...LLENO, vote: CERRADA }, terminó: { ...LLENO, vote: CERRADA, raffle: { ...LLENO.raffle, winner: 17 }, ended: true } };
  for (const lang of LANGS) {
    for (const [momento, world] of Object.entries(momentos)) {
      const html = pared(lang, world);
      const textos = aLaVista(html);
      assert.ok(palabras(html) <= POR_PANTALLA, `${lang}, ${momento}, ${palabras(html)}: ${textos.join(" | ")}`);
      // Los de la lista del sorteo son las mismas personas que entraron: ese se dice cuando se cierra.
      const veces = textos.filter((texto) => texto === "150").length;
      assert.ok(veces <= (world.raffle.frozen ? 2 : 1), `${lang}, ${momento}: ${veces} veces`);
    }
  }
});

test("al terminar se dice cuánta gente vino, cuánto pagó el auspicio y quién ganó, y nada de lo que no hubo", () => {
  const final = { ...LLENO, vote: CERRADA, raffle: { ...LLENO.raffle, winner: 17 }, ended: true };
  const dice = aLaVista(pared("es", final)).join(" ");
  for (const texto of ["150", "vinieron", "$143", "Agua clara", "17"]) assert.ok(pared("es", final).includes(texto), texto);
  assert.match(dice, /pagó el auspicio.*ganó.*ganó el sorteo/);
  const solo = pared("es", { ...final, sponsor: null, vote: null, raffle: null });
  assert.doesNotMatch(solo, /auspicio|sorteo|ganó/);
  // El día repetido de un evento que sigue andando también cierra con su foto, sin decir que terminó.
  const sigue = aLaVista(pared("es", { ...LLENO, vote: CERRADA }, { isFinished: true })).join(" ");
  assert.match(sigue, /150 adentro.*pagó el auspicio/);
  assert.doesNotMatch(sigue, /vinieron|terminó/);
});

test("antes de que se anote alguien, la pared no dice «0 adentro de 0»", () => {
  const sinNadie = { ...LLENO, registered: 0, entered: 0, handed: { food: 0, coffee: 0, shirts: 0 }, stamps: 0, sponsor: null, vote: null, raffle: null };
  const grande = (html) => pageText(/<p class="live-total">(.*?)<\/p>/s.exec(html)[1]);
  assert.equal(grande(pared("es", sinNadie)), "0 adentro");
  assert.equal(grande(pared("en", { ...sinNadie, ended: true })), "0 came");
  assert.equal(grande(pared("es", LLENO)), "150 adentro de 200");
});

test("el resultado de una votación lleva un código para comprobarlo desde el celular", () => {
  assert.match(pared("es", { ...LLENO, vote: CERRADA }), /href="\/votacion\/v1"/);
  assert.doesNotMatch(pared("es", LLENO), /href="\/votacion/, "mientras se vota no hay nada que comprobar");
});
