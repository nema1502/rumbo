// Lo que el video dibuja y no filma: la isla, la gente del principio y la marca. No hay copias: sale del mismo código que usa la app, así que si allá cambia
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
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return next(url, context);
    const source = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: TSX }).outputText;
    return { format: "module", source, shortCircuit: true };
  },
});

const flat = (name) => import(pathToFileURL(join(SRC, "world", "flat", name)).href);
const component = (name) => import(pathToFileURL(join(SRC, "components", name)).href);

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

/** Un sábado de verdad: cuánta gente tenía su lugar, y cuánta entró (docs/replay.md). */
const { confirmed: SIGNED_UP, entered: CAME } = JSON.parse(readFileSync(join(APP_DIR, "scripts", "data", "workshop-2026-08-22.json"), "utf8"));
/** Una semilla por persona (person/look.ts), elegidas para que dos que están cerca no se parezcan. No es la lista de nadie. */
const FOLK =
  "Kanti Bruno Jorge Teo Walter Olga Kiara Quique Raúl Ivo Vilma Abi Orlando Elsa Gina Nayra Jazmín Illari Hugo Dino Flor Yola Duna Zara Tito Brisa Beto Eva Sonia Ramiro Wara Emi Rosa Ismael Vera Sol Gladys Lucho Gael Coco Carmen Iris Ruth Clara Pamela Nina Silvia Ariel Tomi".split(" ");
/** El lugar para la foto, en puntos del cuadro. Se pasa apenas de los costados: parece que la gente sigue. */
const ROOMS = { wide: { width: 1990, height: 800, most: 240 }, tall: { width: 1130, height: 1250, most: 300 } };

/** La gente que se anotó, cada quien con su cara, y la figura de madera que queda en un lugar libre. Se paran como en la app. */
async function crowd() {
  const [{ Figure, PAPER }, { lookOf }, { paperOn }, { seatPeople }] = await Promise.all(
    ["scene/person/Figure.tsx", "scene/person/look.ts", "sponsor/Cast.tsx", "sponsor/crowd-seats.ts"].map(component),
  );
  const figure = (props) => renderToStaticMarkup(h("svg", { viewBox: `0 ${-PAPER.above} ${PAPER.width} ${PAPER.height}` }, h(Figure, props)));
  const seats = Object.entries(ROOMS).map(([shape, room]) => [shape, { width: room.width, rows: seatPeople(SIGNED_UP, SIGNED_UP, room).rows.map((row) => row.map((seat) => ({ ...seat, paper: paperOn(seat.size) }))) }]);
  return {
    signedUp: SIGNED_UP,
    came: CAME,
    people: FOLK.slice(0, SIGNED_UP).map((seed) => figure({ look: lookOf(seed) })),
    wooden: figure({ look: lookOf(""), bare: true }),
    seats: Object.fromEntries(seats),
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
  return { ...(await island()), crowd: await crowd(), landing: landing(), colors: { cream: CREAM, tip: TIP_COLOR } };
}
