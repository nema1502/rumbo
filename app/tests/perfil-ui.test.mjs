// El perfil público en la pantalla: su página muestra solo lo que la persona marcó, con el personaje que armó y sus insignias como medallas; y
// donde lo arma se entiende de un vistazo, empieza apagado, avisa lo que se va a ver y pregunta antes de borrar.
import assert from "node:assert/strict";
import { register } from "node:module";
import { afterEach, test } from "node:test";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { createElement } from "react";
import { componente, nodes } from "./lib/componente.mjs";
import { aLaVista, dibujar, palabras } from "./lib/dibujar.mjs";
import { styleSheet } from "./lib/hoja-de-estilos.mjs";

register("./lib/alias.mjs", import.meta.url);
const { makeT } = await import("../src/i18n/index.ts");
const { PublicAlbum } = await import("../src/components/perfil/PublicAlbum.tsx");
const { Editor } = await import("../src/components/perfil/Editor.tsx");
const lang = "es", t = makeT(lang);
const MOST_WORDS = 20;

/** Una pantalla entera, sin el menú ni lo que está plegado. La marca, arriba, es un nombre: no cuenta. */
const page = (component, props, lang) => {
  const routed = createElement(AppRouterContext, { value: { refresh() {} } }, createElement(component, props));
  return dibujar(SearchParamsContext, { value: new URLSearchParams(), children: routed }, lang).replace(/<details.*?<\/details>/gs, "");
};
/** Lo que se ve sin deslizar: la escena, sin la hoja que asoma. */
const firstScreen = (html) => html.split('<div class="scene-more')[0];
const wordsOf = (html) => palabras(html) - 1;

const profile = {
  name: "Sol", bio: "Me gustan las islas", community: "Club del Sol", organizerId: "dato-privado",
  badges: [
    { name: "Uno", badgeHref: "/insignia/uno", proofHref: "https://example.org/uno", passId: "dato-privado" },
    { name: "Dos", proofHref: "https://example.org/dos" },
    { name: "Tres" },
    { name: "Cuatro", badgeHref: "/insignia/cuatro" },
  ],
  events: [
    { name: "Ayer", href: "/e/ayer", timezone: "UTC", startsAt: "2026-01-01T09:00Z", endsAt: "2026-01-01T11:00Z", entered: 17 },
    { name: "Mañana", href: "/e/manana", timezone: "UTC", startsAt: "2026-01-03T09:00Z", endsAt: "2026-01-03T11:00Z", entered: 0 },
  ],
};
const publicPage = (more = {}, lang = "es") => page(PublicAlbum, { profile: { ...profile, ...more }, href: "/perfil/opaco", t: makeT(lang), lang, now: Date.parse("2026-01-02T00:00Z") }, lang);

// ---------- La página ----------

for (const lang of ["es", "en"]) test(`la página muestra solo lo elegido: cada insignia con prueba es una medalla que lleva a ella, y la que falta, su lugar vacío (${lang})`, () => {
  const t = makeT(lang);
  const html = publicPage({}, lang);
  assert.doesNotMatch(html, /dato-privado|example.org\/uno|perfil\./);
  assert.equal(html.match(/class="perfil-coin" data-lit/g).length, 3);
  assert.equal(html.match(/class="perfil-coin"/g).length, 4);
  assert.equal(html.match(/class="island-view island-small"/g).length, 2, "una isla por evento");
  for (const value of [profile.name, profile.bio, profile.community, 'href="/insignia/uno"', 'href="https://example.org/dos"', t("perfil.pendiente")]) assert.ok(html.includes(value), value);
  const order = ["Uno", "Dos", "Tres", t("perfil.insignias"), "Cuatro", t("perfil.proximos"), "Mañana", t("perfil.pasados"), "Ayer", t("perfil.entradas", { n: 17 })];
  let position = -1;
  for (const item of order) {
    position = html.indexOf(`>${item}`, position + 1);
    assert.notEqual(position, -1, item);
  }
  assert.ok(!html.includes(t("perfil.entradas", { n: 0 })), "antes de que empiece, un cero no cuenta nada");
  assert.ok(wordsOf(firstScreen(html)) <= MOST_WORDS, aLaVista(firstScreen(html)).join(" | "));
});

test("la persona de la página es la que armó, con su acabado; sin personaje, la de su nombre; y sin nada para mostrar la página está igual", () => {
  const [named, chosen] = [publicPage(), publicPage({ character: "26440c1322" })];
  assert.notEqual(named, chosen);
  assert.match(named, /class="perfil hero-light" data-finish="black"/);
  assert.match(chosen, /class="perfil hero-light" data-finish="chrome"/);
  const empty = publicPage({ badges: [], events: [], bio: "", community: "" });
  assert.ok(empty.includes('class="hero"') && !empty.includes("perfil-medals") && !empty.includes("scene-more"));
});

test("donde se arma se ve como va a quedar: la misma persona, con el mismo acabado y la misma luz", () => {
  const stage = (html) => [/<div class="perfil hero-light"[^>]*>/, /<svg class="hero".*?<\/svg>/s].map((part) => part.exec(html)[0]);
  for (const character of [undefined, "26440c1322", "20530a0001"]) {
    const live = page(Editor, { account: "x", initial: { ...editor, enabled: true, href: "/perfil/opaco", character } });
    assert.deepEqual(stage(live), stage(publicPage({ character })), character);
  }
  // Escribir otro nombre no la cambia: sigue siendo la de sus credenciales
  const drawn = (name) => stage(page(Editor, { account: "x", initial: { ...editor, name } }))[1];
  assert.equal(drawn("Otro"), drawn("Sol"));
  assert.equal(drawn(""), drawn("Sol"));
});

/** La página, y la imagen que sale al pegar su enlace, con lo que conteste la base. */
const served = (file, readPublic) =>
  componente(`app/perfil/[id]/${file}.tsx`, {
    "next/navigation": { notFound() { throw Error("404"); } },
    "next/og": { ImageResponse: class { constructor(picture, options) { Object.assign(this, { picture, options }); } } },
    "@/server/repo.ts": { getRepo: () => ({}) },
    "@/server/perfil/service.ts": { readPublic },
    "@/i18n/server.ts": { getT: () => t, getLang: () => lang },
    "@/components/perfil/PublicAlbum.tsx": { PublicAlbum: "Album", PROFILE_HOUR: 18.5, profileLook: () => LOOK },
    "@/components/perfil/share-picture.tsx": { sharePicture: ({ profile }) => profile.name },
    "@/components/world/cover/ShareLogo.tsx": { ShareLogo: "ShareLogo" },
    "@/components/world/cover/share-image.tsx": { SHARE_SIZE: { width: 1200, height: 630 } },
    "@/lib/og/fonts.ts": { ogFonts: async () => [] },
  });
const params = Promise.resolve({ id: "opaco" });
const LOOK = { theme: "orbit", accent: "orange", emblem: "code", logoUrl: null };

test("apagado o sin lectura pública se responde igual que si no existiera, y la vista previa de su enlace no dice nada de nadie", async () => {
  for (const readPublic of [async () => null, async () => { throw Error("privado"); }]) {
    const page = served("page", readPublic);
    await assert.rejects(page.render("default", { params }), /404/);
    assert.deepEqual(await page.exports.generateMetadata({ params }), { robots: { index: false, follow: false }, referrer: "no-referrer" });
    await assert.rejects(served("opengraph-image", readPublic).render("default", { params }), /404/);
  }
});

test("pegado en un chat, el enlace lleva su nombre y su figura; no se indexa, y la imagen no queda guardada en el camino", async () => {
  const metadata = await served("page", async () => profile).exports.generateMetadata({ params });
  assert.deepEqual([metadata.title, metadata.openGraph.title, metadata.description, metadata.robots.index], ["Sol", "Sol", "Club del Sol. Me gustan las islas", false]);
  const bare = await served("page", async () => ({ ...profile, community: "", bio: "" })).exports.generateMetadata({ params });
  assert.equal(bare.description, undefined, "sin nada escrito, la frase de siempre");
  const { picture, options } = await served("opengraph-image", async () => profile).render("default", { params });
  assert.deepEqual([picture, options.headers], ["Sol", { "Cache-Control": "no-store" }]);
});

test("la imagen de su enlace dibuja a la misma persona que su página, con cada color ya escrito: ahí no hay hoja de estilos", async () => {
  const { LIGHTS, sharePicture } = await import("../src/components/perfil/share-picture.tsx");
  const { styleOf } = styleSheet("components/pass/wardrobe/hero-stage.css");
  const clean = (style) => Object.fromEntries(Object.entries(style).filter(([name]) => name.startsWith("--") && !["--tile", "--plate"].includes(name)));
  for (const [finish, character] of [["black", "2644010300"], ["color", "2321185021"], ["chrome", "2264106932"]]) {
    const css = { ...clean(styleOf([".hero-light", `.hero-light[data-finish="${finish}"]`], {})), ...clean(styleOf([".hero-stage .hero", `.hero-light[data-finish="${finish}"] .hero-stage .hero`], {})) };
    assert.deepEqual(LIGHTS[finish], css, `${finish}: hero-stage.css cambió, y la imagen no`);
    const html = dibujar(() => sharePicture({ profile: { name: "Ana Lucía Roca", community: "Stellar Bolivia", character }, look: LOOK, hour: 18.5, logo: null }), {});
    assert.doesNotMatch(html, /var\(|undefined|class=|fill="none" stroke="none"/, finish);
    assert.ok(html.includes("Stellar Bolivia") && ["Ana", "Roca"].every((word) => html.includes(word)));
    // La cara y la ropa, trazo por trazo, son las de su página
    const face = /<svg class="hero".*?<\/svg>/s.exec(publicPage({ name: "Ana Lucía Roca", character }))[0].match(/ d="[^"]+"/g);
    assert.ok(face.length > 60 && face.every((path) => html.includes(path)), finish);
  }
});

// ---------- Donde se arma ----------

const editor = {
  name: "Sol", holder: "Sol", bio: "", community: "", enabled: false, href: null, activation: "new", passIds: [], eventIds: [],
  passes: [{ id: "p", name: "Uno" }], events: [{ id: "e", name: "Dos" }],
};

for (const lang of ["es", "en"]) test(`la primera pantalla entra en veinte palabras, y nada viene prendido (${lang})`, () => {
  const t = makeT(lang);
  const draw = (initial) => firstScreen(page(Editor, { account: "x", initial }, lang));
  const fresh = draw(editor);
  assert.ok(wordsOf(fresh) <= MOST_WORDS, `${wordsOf(fresh)}: ${aLaVista(fresh).join(" | ")}`);
  assert.ok(!fresh.includes('checked=""') && !fresh.includes(t("perfil.apagado")) && !fresh.includes(t("perfil.cuenta")));
  const live = draw({ ...editor, enabled: true, href: "/perfil/opaco", passIds: ["p"] });
  assert.ok(wordsOf(live) <= MOST_WORDS, `${wordsOf(live)}: ${aLaVista(live).join(" | ")}`);
  assert.ok(live.includes(t("perfil.cuenta")), "con una insignia marcada avisa lo que se va a ver");
  // Quien no tiene nada no lee que no tiene nada
  const bare = draw({ ...editor, passes: [], events: [] });
  assert.ok(!bare.includes("<fieldset") && wordsOf(bare) <= wordsOf(fresh));
});

test("el nombre se lee entero mientras se lo escribe: la letra se achica con él, y sigue siendo grande si es corto", async () => {
  const { emWidth } = await import("../src/lib/em-width.ts");
  const { styleOf, pixels } = styleSheet("components/perfil/perfil.css");
  const letter = (name, screen) => {
    const wide = /<label class="perfil-name" style="--wide:([\d.]+)"/.exec(page(Editor, { account: "x", initial: { ...editor, name } }))[1];
    const vars = { ...styleOf([".perfil-name"], screen), "--gap": "20px", "--wide": wide };
    return pixels(styleOf([".perfil-name input"], screen)["font-size"], vars, screen, 0);
  };
  for (const width of [320, 360, 390, 430]) {
    const screen = { width, height: 844 };
    assert.ok(letter("Beto Mejía", screen) >= 0.095 * width || letter("Beto Mejía", screen) >= 36, "uno corto va grande");
    for (const name of ["", "María Fernanda Rojas", "Sebastián Omar Paz Montaño", "Carlos Alberto Suárez", "José Luis Alejandro Gutiérrez Vaca"]) {
      const size = letter(name, screen);
      // Los 16 son para que un iPhone no acerque la pantalla al escribir
      assert.ok(size >= 16 && size * emWidth(name) * 1.07 <= width - 56, `${width}, ${name}: ${size}`);
    }
  }
});

test("la etiqueta que dice que se la puede vestir entra en un celular angosto, también en inglés", () => {
  const { styleOf, pixels } = styleSheet("components/perfil/perfil.css");
  for (const width of [320, 360, 390]) {
    const screen = { width, height: 640 };
    const button = pixels(styleOf([".perfil-dress"], screen).width, {}, screen, width);
    const left = width / 2 - button / 2 + pixels(styleOf([".perfil-dress > span:first-child"], screen).left, {}, screen, button);
    // "Make it yours" mide 122
    assert.ok(left + 122 <= width - 8, `${width}: termina en ${left + 122}`);
  }
});

const asked = [];
const real = globalThis.window;
afterEach(() => {
  asked.length = 0;
  globalThis.window = real;
});
/** `says`: lo que contesta la persona cuando se le pregunta. */
function editar(initial, says = true) {
  globalThis.window = { confirm: (question) => (asked.push(question), says) };
  const vista = componente("components/perfil/Editor.tsx", {
    "@/i18n/client.tsx": { useT: () => t },
    "@/components/scene/Scene.tsx": { Scene: ({ action, children }) => ({ type: "Scene", props: { children: [children, action] } }), SceneMore: "SceneMore" },
    "@/components/scene/Why.tsx": { Why: "Why" },
    "@/components/scene/camera.ts": { isStill: () => true },
    "@/components/pass/useActionFocus.ts": { useActionFocus() {} },
    "@/components/pass/wardrobe/OwnCharacter.tsx": { OwnCharacter: "OwnCharacter", useOwnCharacter: () => null },
    "@/components/pass/wardrobe/HeroStage.tsx": { HeroStage: "HeroStage", heroLight: () => ({}) },
    "./ShareProfile.tsx": { ShareProfile: "ShareProfile" },
    "./ProfileMedal.tsx": { ProfileMedal: "ProfileMedal" },
  });
  return () => [...new Set(nodes(vista.render("Editor", { initial, account: "cuenta-sintetica" })))];
}
const says = (ver, key) => ver().some(({ props }) => props?.children === t(key));
const press = (ver, key) => ver().find(({ type, props }) => type === "button" && props.children === t(key)).props.onClick();

test("publicar envía solo lo marcado, para esta cuenta; un cambio borra el éxito anterior", async (ctx) => {
  const fetch = ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, href: "/perfil/opaco" }));
  const ver = editar(editor);
  assert.equal(says(ver, "perfil.apagar"), false);
  // Primero la insignia; el permiso, y el evento que organiza, en la hoja
  const checks = () => ver().filter(({ props }) => props?.type === "checkbox");
  const consent = () => checks().find(({ props }) => props.role === "switch");
  const [badge, event] = [0, 1].map((i) => () => checks().filter(({ props }) => props.role !== "switch")[i]);
  assert.equal(checks().length, 3);
  assert.ok(checks().every(({ props }) => !props.checked));
  const name = () => ver().find(({ type, props }) => type === "input" && props.maxLength === 60);
  assert.equal(name().props.value, "Sol", "el suyo ya viene escrito");
  badge().props.onChange({ target: { checked: true } });
  const form = () => ver().find(({ type }) => type === "form").props;
  const isAsked = () => ver().find(({ props }) => props?.className === "perfil-consent").props["data-asked"] === true;
  assert.equal(consent().props.required, true);
  assert.ok(form().noValidate, "lo que falta lo muestra la escena, y no el aviso del navegador");
  assert.equal(isAsked(), false);
  await form().onSubmit({ preventDefault() {} });
  assert.deepEqual([fetch.mock.callCount(), isAsked()], [0, true]);
  consent().props.onChange({ target: { checked: true } });
  assert.equal(isAsked(), false);
  await form().onSubmit({ preventDefault() {} });
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.equal(url, "/api/cuenta/perfil");
  assert.equal(init.method, "PUT");
  assert.equal(init.headers.get("x-rumbo-profile"), "new");
  assert.ok(says(ver, "perfil.apagar"));
  assert.deepEqual(ver().filter(({ type }) => type === "ShareProfile").map(({ props }) => props), [{ href: "/perfil/opaco", isMain: true }], "recién publicado, lo que sigue es compartirlo");
  assert.equal(new Headers(init.headers).get("x-rumbo-account"), "cuenta-sintetica");
  assert.deepEqual(JSON.parse(init.body), { name: "Sol", bio: "", community: "", passIds: ["p"], eventIds: [] });
  assert.ok(says(ver, "perfil.guardado"));
  assert.ok(!says(ver, "perfil.actualizar") && !says(ver, "perfil.publicar"), "sin nada que publicar, no hay botón de publicar");
  event().props.onChange({ target: { checked: true } });
  assert.ok(!says(ver, "perfil.guardado") && says(ver, "perfil.actualizar"));
  assert.notEqual(ver().find(({ type }) => type === "ShareProfile").props.isMain, true);
  event().props.onChange({ target: { checked: false } });
  assert.ok(!says(ver, "perfil.actualizar"), "volvió a quedar como está publicado");
  // Con el nombre vacío no se le pregunta nada al servidor
  name().props.onChange({ target: { value: "  " } });
  await form().onSubmit({ preventDefault() {} });
  assert.ok(says(ver, "perfil.invalido"));
  assert.equal(fetch.mock.callCount(), 1);
});

test("un perfil ya publicado se abre con el botón para compartirlo, y marcar y desmarcar una insignia no es un cambio", () => {
  const passes = [{ id: "a", name: "Uno" }, { id: "b", name: "Dos" }];
  const ver = editar({ ...editor, passes, passIds: ["a", "b"], enabled: true, href: "/perfil/otro" });
  const isSharing = () => ver().some(({ type, props }) => type === "ShareProfile" && props.isMain);
  const badge = () => ver().find(({ props }) => props?.type === "checkbox" && props.role !== "switch");
  assert.ok(isSharing());
  badge().props.onChange({ target: { checked: false } });
  assert.ok(!isSharing() && says(ver, "perfil.actualizar"));
  badge().props.onChange({ target: { checked: true } });
  assert.ok(isSharing());
});

test("antes de apagar pregunta: si dice que no, no se borra nada", async (ctx) => {
  const fetch = ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, href: null }));
  const live = { ...editor, enabled: true, href: "/perfil/otro" };
  const no = editar(live, false);
  await press(no, "perfil.apagar");
  assert.deepEqual([asked, fetch.mock.callCount()], [[t("perfil.confirmar")], 0]);
  assert.ok(no().some(({ props }) => props?.value === "Sol"));
  const yes = editar(live, true);
  await press(yes, "perfil.apagar");
  assert.equal(fetch.mock.calls[0].arguments[1].method, "DELETE");
  assert.ok(says(yes, "perfil.apagado") && !says(yes, "perfil.apagar"));
});

test("una falla al armar las opciones no deja a la cuenta sin editor de baja", async () => {
  const page = componente("app/cuenta/perfil/page.tsx", {
    "next/navigation": { redirect() { throw Error("redirect"); } },
    "@/server/repo.ts": { getRepo: () => ({}) },
    "@/server/organizador.ts": { organizerFromCookies: async () => ({ id: "cuenta-sintetica" }) },
    "@/server/perfil/service.ts": { readEditor: async () => { throw Error("sin datos"); } },
    "@/i18n/server.ts": { getT: () => t },
    "@/components/perfil/Editor.tsx": { Editor: "Editor" },
  });
  const result = await page.render("default");
  assert.equal(result.type, "Editor");
  assert.deepEqual(result.props, { initial: null, account: "cuenta-sintetica" });
});

test("un rechazo no borra el texto ni confirma la publicación", async (ctx) => {
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: false }, { status: 403 }));
  const ver = editar({ ...editor, enabled: true, href: "/perfil/otro" });
  await ver().find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
  assert.ok(says(ver, "perfil.error"));
  assert.ok(!says(ver, "perfil.guardado"));
  assert.ok(ver().some(({ props }) => props?.value === "Sol"));
});

test("aun sin poder leer el editor, la cuenta puede apagar sin enviar datos", async (ctx) => {
  const fetch = ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, href: null }));
  const ver = editar(null);
  assert.ok(!ver().some(({ type }) => type === "form"));
  await press(ver, "perfil.apagar");
  const [, init] = fetch.mock.calls[0].arguments;
  assert.equal(init.method, "DELETE");
  assert.equal(init.body, undefined);
  assert.equal(new Headers(init.headers).get("x-rumbo-account"), "cuenta-sintetica");
  assert.ok(says(ver, "perfil.apagado"));
});
