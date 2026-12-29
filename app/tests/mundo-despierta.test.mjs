// Lo que se ve al abrir una isla antes de que lleguen los archivos, o si no llegan nunca (WakingStage.tsx). Lo dibuja el servidor: acá se
// mira ese HTML, sin navegador, que es lo que tiene quien se quedó sin JavaScript a mitad de camino.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { aLaVista, dibujar, palabras } = await import("./lib/dibujar.mjs");
const { LANGS, makeT } = await import("../src/i18n/index.ts");
const { TEMPLATES, TEMPLATE_IDS } = await import("../src/lib/plantillas.ts");
const { NewEvent } = await import("../src/components/world/build/NewEvent.tsx");
const { EditEvent } = await import("../src/components/world/build/EditEvent.tsx");
const { proposePlan } = await import("../src/world/plan.ts");
const css = readFileSync(new URL("../src/components/world/build/build.css", import.meta.url), "utf8").replaceAll("\r\n", "\n");

const SETTINGS = { today: "2026-12-29T12:00:00Z", cities: ["Santa Cruz"], qr: { size: 1, path: "" }, without: [], hasAccounts: true, takesKey: false };
const links = (html) => [...html.matchAll(/<a href="([^"]*)"/g)].map(([, href]) => href.replaceAll("&amp;", "&"));

test("sin que llegue ningún archivo se ve qué se está por armar, su isla y dos salidas que son enlaces comunes", () => {
  for (const lang of LANGS) {
    for (const template of TEMPLATE_IDS) {
      const html = dibujar(NewEvent, { template, organizer: "", settings: SETTINGS, create() {} }, lang);
      const name = makeT(lang)(TEMPLATES[template].nameKey);
      assert.match(html, /<h1>[^<]{5,}<\/h1>/, `${lang} ${template}: no dice qué es`);
      assert.ok(html.includes(`<p data-dato="true">${name.replaceAll("'", "&#x27;")}</p>`), `${lang}: ${name}`);
      assert.match(html, /class="flat "[\s\S]*class="flat-standing"/, "la isla, con su puerta");
      // Probar otra vez, y el formulario de ese mismo tipo de evento
      assert.deepEqual(links(html), [`/admin/nuevo?plantilla=${template}`, `/admin/nuevo?plantilla=${template}&detalle=1`]);
      assert.doesNotMatch(html, /<button|<input|<textarea|aria-busy/, "nada que todavía no conteste");
      assert.ok(palabras(html) <= 20, `${lang}: ${aLaVista(html).join(" | ")}`);
      assert.match(html, new RegExp(`<noscript><meta http-equiv="refresh" content="0;url=/admin/nuevo\\?plantilla=${template}&amp;detalle=1"`));
    }
  }
});

test("un borrador también: dice cómo se llama y lleva a lo suyo", () => {
  const plan = proposePlan("meetup", { t: makeT("es"), city: "Tarija", organizer: "", today: new Date(SETTINGS.today) });
  const html = dibujar(EditEvent, { eventId: "e", version: "1", plan, isPast: false, greeting: null, error: null, settings: SETTINGS, href: "/admin/feria/armar", formHref: "/admin/feria/armar?detalle=1", listHref: null, keep() {} });
  assert.ok(html.includes(plan.name));
  assert.deepEqual(links(html), ["/admin/feria/armar", "/admin/feria/armar?detalle=1"]);
});

test("las salidas asoman solas si la espera se hace larga, sin ningún guion, y con el teclado están desde el principio", () => {
  const [, seconds] = /\.waking nav:not\(:focus-within\) \{ animation: waking-shows [\d.]+s ([\d.]+)s backwards; \}/.exec(css);
  assert.ok(Number(seconds) >= 3 && Number(seconds) <= 5, `${seconds} s: antes parecería que algo anda mal, y después ya se fue`);
  assert.match(css, /@keyframes waking-shows \{ from \{ opacity: 0; pointer-events: none; \} \}/, "lo que no se ve no se toca, y al terminar queda a la vista");
});

test("al llegar el editor, un dedo que ya bajaba hacia las salidas no publica: la bandeja no recibe toques hasta que terminó de subir", () => {
  const [, rise] = /\.build-bottom \{ animation: build-rise ([\d.]+)s/.exec(css);
  // Con !important, que si no con menos movimiento la espera se anula, y ahí las salidas están a la vista desde el principio
  const [, cover] = /\.build-bottom::after \{ content: ""; position: absolute; inset: 0; z-index: 1; visibility: hidden; animation: build-cover 1ms backwards; animation-delay: ([\d.]+)s !important; \}/.exec(css);
  assert.match(css, /@keyframes build-cover \{ from \{ visibility: visible; \} \}/);
  assert.ok(Number(cover) > Number(rise) + 0.2 && Number(cover) <= 1, `${cover} s: con menos, el dedo llega igual; con más, la bandeja parece trabada`);
});

// ---------- La página se rompió (app/error.tsx) ----------

const settle = () => new Promise((done) => setImmediate(done));
const missing = Object.assign(new Error("Loading chunk 4912 failed."), { name: "ChunkLoadError" });

/** La página rota por ese error, y su botón. */
async function broken(error, reset) {
  const { componente, nodes } = await import("./lib/componente.mjs");
  const { render } = componente("app/error.tsx", { "@/components/lost/LostScene.tsx": { LostScene: ({ action }) => action }, "@/components/ui.tsx": { Boton: "Boton" }, "@/i18n/client.tsx": { useT: () => (key) => key } });
  return () => nodes(render("default", { error, reset })).find((node) => node.type === "Boton").props;
}

test("si lo que falló es un archivo que no llegó, «Probar de nuevo» recarga solo si el servidor contesta; si no, vuelve a lo que estaba abierto", async (t) => {
  const [done, asked] = [[], []];
  let answer;
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", (url, { method, cache }) => (asked.push([url, method, cache]), answer()));
  globalThis.location = { href: "https://rumbo.test/p/AAAAAAAA?k=clave", reload: () => done.push("recarga") };
  t.after(() => delete globalThis.location);
  /** Toca el botón. Dice qué pasó, y si mientras tanto el botón esperaba. */
  const tap = async (error) => {
    done.length = 0;
    const button = await broken(error, () => done.push("vuelve"));
    button().onClick();
    const isWaiting = button().disabled;
    await settle();
    return [...done, isWaiting];
  };

  answer = async () => ({ ok: true });
  for (const error of [missing, new TypeError("Failed to fetch dynamically imported module: /_next/x.js")]) assert.deepEqual(await tap(error), ["recarga", true]);
  assert.deepEqual(asked[0], ["https://rumbo.test/p/AAAAAAAA?k=clave", "HEAD", "no-store"], "pregunta por esta misma página, y no vale una copia");
  // Sin señal, o con el servidor caído, recargar dejaba la página del navegador, y sin el QR
  for (const down of [() => Promise.reject(new TypeError("Failed to fetch")), async () => ({ ok: false })]) {
    answer = down;
    assert.deepEqual(await tap(missing), ["vuelve", true]);
  }
  asked.length = 0;
  assert.deepEqual(await tap(new Error("otra cosa")), ["vuelve", false]);
  assert.equal(asked.length, 0, "lo que no es un archivo que falta se vuelve a dibujar, sin preguntarle a nadie");
});

test("con un wifi conectado que no tiene salida, «Probar de nuevo» no espera para siempre", async (t) => {
  // El reloj es el de un navegador que no trae AbortSignal.timeout (lib/time-limit.ts): ese se puede adelantar
  const own = AbortSignal.timeout;
  delete AbortSignal.timeout;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", (_, { signal }) => new Promise((_, fail) => signal.addEventListener("abort", () => fail(signal.reason))));
  const done = [];
  globalThis.location = { href: "https://rumbo.test/p/AAAAAAAA", reload: () => done.push("recarga") };
  t.after(() => {
    AbortSignal.timeout = own;
    delete globalThis.location;
  });
  (await broken(missing, () => done.push("vuelve")))().onClick();
  for (const [ms, expected] of [[4000, []], [3000, ["vuelve"]]]) {
    t.mock.timers.tick(ms);
    await settle();
    assert.deepEqual(done, expected, "un servidor que recién despierta tarda hasta cuatro segundos, y se lo espera");
  }
});
