// La insignia de haber estado, en la pantalla: se pide sola y solo con la clave, la ventana y la página dicen lo justo en los dos idiomas,
// y la medalla de cada persona es la de su evento, su hora y su número.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { register } from "node:module";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { createElement } from "react";
import { componente, nodes } from "./lib/componente.mjs";
import { aLaVista, dibujar, palabras } from "./lib/dibujar.mjs";

register("./lib/alias.mjs", import.meta.url);
const { insignia } = await import("../src/i18n/insignia.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { medalFace } = await import("../src/components/badge/face.ts");
const { addressIn, ends } = await import("../src/components/badge/wallet-address.ts");
const { BadgeScene } = await import("../src/components/badge/BadgeScene.tsx");
const { InWallet } = await import("../src/components/badge/InWallet.tsx");
const { engrave, legendOf } = await import("../src/components/badge/legend.ts");
const { deepSkyAt } = await import("../src/components/badge/sky.ts");
const { eventOnCard } = await import("../src/components/pass/glow/layout.ts");
const { momentsOf } = await import("../src/components/pass/glow/moments.ts");
const { BadgeDialog } = await import("../src/components/badge/BadgeDialog.tsx");

const MOST_WORDS = 20;
const LOOK = { theme: "orbit", accent: "orange", emblem: "code", logoUrl: null };
const CONTRACT = "CBQHNAXSI55GX2GN6D67GK7BHVPSLJUGZQEU7WJ5LKR5PNUCGLIMAO4K";
const WALLET = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const BADGE = { contract: CONTRACT, number: 12, path: `/insignia/${CONTRACT}/12`, checkUrl: "https://example.com", wallet: null, canMove: true };
const face = medalFace({ look: LOOK, places: ["fountain"], at: "2026-12-27T22:08:00Z", timezone: "America/La_Paz", number: 16, engraved: ["Noche de demos"] });

// ---------- Pedirla ----------

const fetched = globalThis.fetch;
afterEach(() => (globalThis.fetch = fetched));

/** `useBadge` con el reloj en la mano. `answers`: lo que contesta el servidor, en orden. */
function asking(answers) {
  const asked = [];
  globalThis.fetch = async (url, { body }) => {
    asked.push({ url, ...JSON.parse(body) });
    const [status, answer] = answers.shift() ?? [503, {}];
    return Response.json(answer, { status });
  };
  const hook = componente("components/badge/useBadge.ts", { "./ask.ts": componente("components/badge/ask.ts").exports });
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  return {
    asked,
    async render(options) {
      const props = { passId: "ABC", accessKey: "k", isWanted: true, isShown: true, ...options };
      hook.render("useBadge", props);
      await settle();
      return hook.render("useBadge", props);
    },
    async later() {
      const due = hook.timers.filter((timer) => timer.active);
      for (const timer of due) (timer.active = false), timer.fn();
      await settle();
      return due.map(({ ms }) => ms);
    },
  };
}

test("sin clave no se pide nada, y antes de entrar tampoco", async () => {
  const { asked, render } = asking([[200, { state: "ready", badge: BADGE }]]);
  assert.deepEqual([(await render({ accessKey: "" })).badge, (await render({ accessKey: "" })).isComing], [null, false]);
  assert.equal((await render({ isWanted: false })).isComing, false);
  assert.equal(asked.length, 0);
});

test("se pide sola, espera a que la red anote la entrada, y con la insignia deja de pedir", async () => {
  const { asked, render, later } = asking([[200, { state: "waiting" }], [503, { error: "network" }], [200, { state: "ready", badge: BADGE }]]);
  assert.equal((await render()).isComing, true);
  assert.deepEqual(await later(), [3000]);
  assert.deepEqual(await later(), [5000]);
  const { badge, isComing } = await render();
  assert.deepEqual([badge, isComing], [BADGE, false]);
  assert.deepEqual(asked, Array(3).fill({ url: "/api/pase/ABC/insignia", k: "k" }));
  assert.deepEqual(await later(), []);
});

for (const status of [403, 404, 409]) {
  test(`con ${status} no hay insignia, y no se insiste`, async () => {
    const { asked, render, later } = asking([[status, { error: "x" }]]);
    await render();
    assert.deepEqual([(await render()).isComing, (await later()).length, asked.length], [false, 0, 1]);
  });
}

test("al borrarla deja de aparecer y no se vuelve a pedir al abrir la credencial", async () => {
  const { render, asked } = asking([[200, { state: "ready", badge: BADGE }]]);
  (await render()).keep(null);
  await render({ isShown: false });
  const { badge, isComing } = await render();
  assert.deepEqual([badge, isComing, asked.length], [null, false, 1]);
});

test("un 404 sigue siendo definitivo al volver a mostrar la credencial", async () => {
  const { render, asked } = asking([[404, {}]]);
  await render({ isShown: false });
  await render();
  await render();
  assert.equal(asked.length, 1);
});

// ---------- Lo que se dice ----------

test("cada texto está en los dos idiomas, sin punto medio y sin jerga", () => {
  assert.deepEqual(Object.keys(insignia.es), Object.keys(insignia.en));
  const texts = [...Object.values(insignia.es), ...Object.values(insignia.en)];
  for (const text of texts) assert.doesNotMatch(text, /·|\b(nft|mint|token|soulbound|claim)/i);
  assert.ok(texts.every((text) => text.trim() !== ""));
});

for (const lang of ["es", "en"]) {
  const draw = (badge) => dibujar(BadgeDialog, { passId: "ABC", accessKey: "k", event: "Muestra", when: "27 dic, 18:08", face, badge, from: null, onChange() {}, onClose() {} }, lang);
  test(`la ventana entra en veinte palabras, antes y después de llevársela (${lang})`, () => {
    const inHand = draw(BADGE);
    // El revés está dibujado y tapado: sus palabras se cuentan con las de adelante, y entran igual
    assert.ok(palabras(inHand) <= MOST_WORDS, aLaVista(inHand).join(" | "));
    assert.equal(inHand.match(/POAP/g).length, 1);
    assert.ok(/<header.*Muestra.*18:08.*<\/header>/.test(inHand), "dice dónde y cuándo");
    assert.ok(aLaVista(inHand).includes(insignia[lang]["insignia.lista.red"]), "la red de prueba se lee antes de llevársela");
    const inWallet = draw({ ...BADGE, wallet: WALLET, canMove: false });
    assert.ok(palabras(inWallet) <= MOST_WORDS, aLaVista(inWallet).join(" | "));
    assert.match(inWallet, /GBRP…OX2H/);
  });

  test(`solo se ofrece borrar con permiso del servidor (${lang})`, () => {
    const label = lang === "es" ? "Borrar insignia" : "Delete badge";
    const allowed = draw({ ...BADGE, canBurn: true });
    assert.ok(allowed.includes(`aria-label="${label}"`));
    assert.ok(palabras(allowed) <= MOST_WORDS);
    for (const badge of [BADGE, { ...BADGE, canBurn: false }, { ...BADGE, wallet: WALLET, canBurn: true }]) assert.ok(!draw(badge).includes(label));
  });

  test(`antes de borrar avisa, permite cancelar y espera confirmación del servidor (${lang})`, async () => {
    const t = makeT(lang);
    const ui = componente("components/badge/BurnActions.tsx", { "@/i18n/client.tsx": { useT: () => t } });
    const calls = [], changes = [];
    globalThis.fetch = async (url, { method, body }) => {
      calls.push({ url, method, body: JSON.parse(body) });
      return calls.length === 1 ? Response.json({ ok: true }, { status: 503 }) : Response.json({ ok: true });
    };
    const drawActions = () => nodes(ui.render("BurnActions", { passId: "A/B", accessKey: "k", onBusy() {}, onCancel: () => changes.push("cancel"), onChange: (badge) => changes.push(badge) }));
    const buttons = () => drawActions().filter(({ type }) => type === "button").map(({ props }) => props);
    const [cancel, confirm] = buttons();
    assert.equal(cancel.className, "boton boton-primario");
    assert.equal(confirm.className, "boton boton-secundario");
    const warning = drawActions().find(({ props }) => props.id && props.id === confirm["aria-describedby"]).props.children;
    assert.match(warning, lang === "es" ? /no se puede deshacer.*no borra que fuiste/i : /can’t be undone.*attendance/i);
    cancel.onClick();
    assert.deepEqual(changes, ["cancel"]);
    assert.equal(calls.length, 0);
    const pending = buttons()[1].onClick();
    assert.ok(buttons().every(({ disabled }) => disabled));
    await pending;
    assert.deepEqual(calls, [{ url: "/api/pase/A%2FB/insignia/borrar", method: "POST", body: { k: "k", confirm: true } }]);
    assert.deepEqual(changes, ["cancel"]);
    const error = drawActions().find(({ props }) => props.role === "alert")?.props.children;
    assert.ok(error);
    const words = [t("insignia.borrar.abrir"), warning, cancel.children, confirm.children, error].join(" ").split(/\s+/);
    assert.ok(words.length <= MOST_WORDS, words.join(" "));
    await buttons()[1].onClick();
    assert.deepEqual(changes, ["cancel", null]);
  });

  test(`sin poder llevársela, el botón no está (${lang})`, () => {
    const [can, cannot] = [draw(BADGE), draw({ ...BADGE, canMove: false })].map((window) => window.includes(insignia[lang]["insignia.ventana.llevar"]));
    assert.deepEqual([can, cannot], [true, false]);
  });

  test(`la página entra en veinte palabras, y sin evento que nombrar no lo nombra ni lo enlaza (${lang})`, () => {
    const scene = (event, isSample) => createElement(BadgeScene, { t: makeT(lang), isSample, face: event ? face : { ...face, number: null, legend: null }, event, day: event && "27 de diciembre de 2026", time: event && "18:08", checkUrl: "https://example.com" });
    // El menú de arriba está cerrado, y la marca es un nombre
    const page = (event, isSample) => dibujar(SearchParamsContext, { value: new URLSearchParams(), children: scene(event, isSample) }, lang).replace(/<details.*?<\/details>/gs, "");
    const known = page({ name: "Noche de demos", path: "/e/noche" });
    assert.ok(palabras(known) - 1 <= MOST_WORDS, `${palabras(known)}: ${aLaVista(known).join(" | ")}`);
    assert.match(known, /Noche de demos/);
    const sample = page({ name: "Hackatón de muestra", path: "/e/muestra" }, true);
    assert.ok(palabras(sample) - 1 <= MOST_WORDS, `${palabras(sample)}: ${aLaVista(sample).join(" | ")}`);
    const says = (html, key) => aLaVista(html).includes(insignia[lang][key]);
    assert.deepEqual([known, sample].map((html) => ["insignia.pagina.puerta", "insignia.pagina.muestra"].map((key) => says(html, key))), [[true, false], [false, true]], "en la muestra dice que la puerta la abre cualquiera");
    const secret = page(null);
    assert.ok(!secret.includes("/e/"));
    assert.doesNotMatch(secret, /2026|18:08/, "tampoco dice cuándo");
    assert.ok(!aLaVista(secret).includes(insignia[lang]["insignia.pagina.llegada"]));
    assert.ok(aLaVista(secret).includes(insignia[lang]["insignia.pagina.sinEvento"]));
  });
}

// ---------- La medalla y la billetera ----------

test("la medalla lleva la luz de la hora del evento y no la del servidor", () => {
  assert.deepEqual([face.back, face.isNight, face.number, face.legend], [deepSkyAt(18.1), false, 16, "Noche de demos"]);
  assert.equal(medalFace({ look: LOOK, places: [], at: "2026-12-27T22:08:00Z", timezone: "Europe/Madrid", number: 1 }).isNight, true);
  assert.equal(medalFace({ look: LOOK, places: [], at: null, timezone: undefined, number: null }).back, deepSkyAt(8));
});

test("a toda hora el oro se despega del cielo de atrás, y la letra crema se lee", () => {
  const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  for (let hour = 0; hour < 24; hour++) {
    const sky = deepSkyAt(hour);
    assert.ok(contrast("#f5c451", sky[2]) >= 3.5, `${hour}: ${contrast("#f5c451", sky[2])}`);
    for (const tone of sky) assert.ok(contrast("#fff7ec", tone) >= 5.5, `${hour} ${tone}`);
  }
});

test("el nombre del evento va grabado entero y sin tocar la aguja; si no entra, o no hay con qué escribirlo, va el día", () => {
  const { from, to, cuts } = engrave("Hackatón de muestra");
  assert.ok(from >= -90 && to <= 24);
  assert.equal(cuts.length, 18, "diecisiete letras y un acento");
  assert.equal(legendOf("Taller de contratos inteligentes para principiantes", "28 dic 2026"), "28 dic 2026");
  assert.equal(legendOf("東京の夜", null), null);
});

test("un nombre largo entra en la credencial sin bajar hasta el número", () => {
  for (const name of ["Demo", "Hackatón de muestra", "Smart contracts workshop for beginners", "Taller de contratos inteligentes para principiantes", "Encuentro nacional de comunidades de desarrollo de software de Santa Cruz"]) {
    const { lines, size } = eventOnCard(name);
    assert.equal(lines.join(" "), name);
    assert.ok(size >= 9 && 19 + lines.length * size * 1.06 <= 82, `${name}: ${lines.length} de ${size}`);
  }
});

test("en el video el sello ya está al empezar, cae cuando el número ya pegó y queda en su lugar", () => {
  const moments = [...momentsOf([1, 1, 1, 1, 1], true, true)];
  assert.deepEqual([moments[0].seal, moments.at(-1).seal, moments.at(-1).flash], [1, 1, 0]);
  const falls = moments.findIndex(({ seal }) => seal > 1);
  assert.ok(falls > moments.findLastIndex(({ stamp }) => stamp > 1.2));
  assert.ok(Math.abs(moments.at(-1).size - 1) < 0.004);
  assert.ok([...momentsOf([1, 1, 1, 1, 1], false)].every(({ flash, size }) => flash === 0 && size === 1), "sin insignia no hay golpe");
});

for (const lang of ["es", "en"]) {
  test(`los pasos para verla aparecen al pedirlos, y entran en veinte palabras (${lang})`, () => {
    const closed = dibujar(InWallet, { badge: { ...BADGE, wallet: WALLET }, wallet: WALLET, medal: null, label: "", from: null }, lang);
    assert.ok(aLaVista(closed).includes(insignia[lang]["insignia.lista.ver"]));
    assert.ok(!closed.includes("Collectibles"));
    // Abiertos, con el título y el enlace que la ventana deja a la vista
    const said = (...keys) => keys.map((key) => insignia[lang][`insignia.${key}`]);
    const open = [...said("lista.titulo", "lista.app", "lista.antes", "lista.yaCopiado", "lista.numero", "ventana.comprobar"), "Testnet Collectibles Add Collectible"];
    assert.ok(open.join(" ").split(" ").length <= MOST_WORDS, open.join(" | "));
  });
}

test("una dirección pegada con espacios o renglones sirve, y dos juntas o una cortada no", () => {
  assert.equal(addressIn(` ${WALLET}\n`), WALLET);
  assert.equal(addressIn(CONTRACT), CONTRACT);
  assert.equal(addressIn(`${WALLET} ${CONTRACT}`), null);
  assert.equal(addressIn(WALLET.slice(1)), null);
  // Una llave secreta no es una dirección: no sale de este celular
  assert.equal(addressIn(`S${WALLET.slice(1)}`), null);
  assert.deepEqual(ends(WALLET), ["GBRP", "OX2H"]);
});
