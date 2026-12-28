// Lo que el video dibuja y no filma: la isla y la marca. No hay copias: sale del mismo código que usa la app, así que si allá cambia
// un color o el logo, acá también.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { ARO, CREAM, TIP_COLOR, draw, tilted } from "../../../src/components/marca/aro.ts";
import { advance, arriving, hasLanded, landingFor } from "../../../src/components/marca/spin.ts";
import { APP_DIR } from "../env.mjs";

const SRC = join(APP_DIR, "src");
const TSX = { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2023 };

// Node entiende TypeScript, pero no los componentes: esos se traducen al cargarlos.
registerHooks({
  resolve: (name, context, next) => next(name.startsWith("@/") ? pathToFileURL(join(SRC, name.slice(2))).href : name, context),
  load(url, context, next) {
    if (!url.endsWith(".tsx")) return next(url, context);
    const source = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: TSX }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});

const flat = (name) => import(pathToFileURL(join(SRC, "world", "flat", name)).href);

/** Lo mismo que FlatMap (src/world/flat/Island.tsx), con cada parte en su grupo para poder moverla sola. */
async function island() {
  const [{ BUILDINGS }, { Plaza, Ring, RingLights }, { RingCrowd, waitingFigures }, { Bridge, Land, Shallows }, { Flag }, { Traveller, gardenOf }, { paintFor }, { Sky, Surroundings }, { VIEW, placeOnPaper }, { TEMPLATE_WORLDS }] =
    await Promise.all(["Buildings.tsx", "Compass.tsx", "Crowd.tsx", "Land.tsx", "Marks.tsx", "Nature.tsx", "palette.ts", "Surroundings.tsx", "view.ts", "../templates.ts"].map(flat));
  const { look: { theme, accent, emblem }, places } = TEMPLATE_WORLDS.hackaton;
  const look = { theme, accent, emblem, logoUrl: null };
  const group = (part, ...children) => h("g", { key: part, "data-part": part }, ...children);
  const crowd = waitingFigures(200);

  /** Entera y de noche, o como la miniatura para elegir, que va de día. */
  const drawing = (mini) => {
    const c = paintFor(look, mini ? "day" : "night");
    const land = { c, theme, places, mini };
    const standing = ["gate", ...places].flatMap((id) => {
      const { x, y } = placeOnPaper(id);
      const building = h("g", { transform: `translate(${x} ${y}) scale(${mini ? 1.32 : 1})` }, h(BUILDINGS[id], { c, emblem, open: true, theme }));
      return [{ id, y, draw: building }, ...(mini ? [] : gardenOf(id, { x, y }, c).map(({ key, ...plant }) => ({ id: `plant ${key}`, ...plant })))];
    });
    const side = (which) => [
      h(Ring, { key: "ring", c, side: which, mini }),
      ...(mini ? [] : [h(RingLights, { key: "lights", c, side: which }), h(RingCrowd, { key: "crowd", c, theme, figures: crowd, side: which, painted: true })]),
    ];
    return [
      group("around", h(Surroundings, { theme, c, mini })),
      group("ring-back", ...side("back")),
      group("flag", h(Flag, { c, look, mini })),
      group("land", h(Shallows, land), h(Land, land), h(Bridge, { c, theme }), h(Plaza, { c, mini })),
      group("traveller", h("g", { transform: "translate(158 -52)" }, h(Traveller, { theme, c }))),
      ...standing.sort((a, b) => a.y - b.y).map(({ id, draw: thing }) => group(`stands ${id}`, thing)),
      group("ring-front", ...side("front")),
    ];
  };
  const paper = { xmlns: "http://www.w3.org/2000/svg", viewBox: `${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`, overflow: "visible" };
  return {
    island: renderToStaticMarkup(h("svg", paper, ...drawing(false))),
    islandCard: renderToStaticMarkup(h("svg", paper, ...drawing(true))),
    sky: renderToStaticMarkup(h("svg", { ...paper, viewBox: "-700 -394 1400 788", preserveAspectRatio: "xMidYMid slice" }, h(Sky, { theme, c: paintFor(look, "night"), mini: false }))),
  };
}

const FPS = 30;
/** Cuántos segundos más que en la app baila antes de frenar. */
const DANCE = 0.5;

/** La marca que baila y se planta: un dibujo por cuadro, con las mismas cuentas que en la app (spin.ts). */
function landing() {
  const spin = arriving();
  const goal = landingFor(spin);
  spin.turn -= DANCE * spin.speed;
  const poses = [];
  while (!hasLanded(spin, goal)) {
    poses.push(tilted(spin.tilt, spin.turn));
    for (let step = 0; step < 4; step++) advance(spin, 1 / FPS / 4, goal);
  }
  return [...poses, ARO].map((pose) => draw(pose, 3)).map(({ ink, tip }) => [ink, tip]);
}

export async function art() {
  return { ...(await island()), landing: landing(), colors: { cream: CREAM, tip: TIP_COLOR } };
}
