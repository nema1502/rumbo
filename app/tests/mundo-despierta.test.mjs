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
      assert.ok(html.includes(`<p data-dato="true">${name.replace("'", "&#x27;")}</p>`), `${lang}: ${name}`);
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

test("si lo que falló es un archivo que no llegó, «Probar de nuevo» recarga: volver a dibujar no lo pide otra vez", async (t) => {
  const { componente, nodes } = await import("./lib/componente.mjs");
  const { exports, render } = componente("app/error.tsx", { "@/components/lost/LostScene.tsx": { LostScene: ({ action }) => action }, "@/components/ui.tsx": { Boton: "Boton" }, "@/i18n/client.tsx": { useT: () => (key) => key } });
  assert.ok(exports.default);
  t.mock.method(console, "error", () => {});
  const done = [];
  globalThis.location = { reload: () => done.push("recarga") };
  t.after(() => delete globalThis.location);
  const missing = Object.assign(new Error("Loading chunk 4912 failed."), { name: "ChunkLoadError" });
  for (const error of [missing, new TypeError("Failed to fetch dynamically imported module: /_next/x.js"), new Error("otra cosa")]) {
    nodes(render("default", { error, reset: () => done.push("dibuja") })).find((node) => node.type === "Boton").props.onClick();
  }
  assert.deepEqual(done, ["recarga", "recarga", "dibuja"]);
});
