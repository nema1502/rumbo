// La isla que abre la portada, sacada del mismo componente que la dibuja en la app (src/world/FlatMap.tsx). Si la isla
// cambia, se vuelve a sacar:
//
//   node scripts/isla-portada.mjs             lo que está en site/
//   node scripts/isla-portada.mjs --tarjeta   también la imagen que sale al compartir el enlace (site/assets/og.png)
//
// Deja cuatro cosas en site/, y ninguna se edita a mano:
//   index.html   lo que va entre las marcas <!-- cielo --> y <!-- isla -->: los dos cielos y la hackatón, que así se ven
//                apenas se abre la página, y también sin JavaScript
//   og.html      lo mismo, para la tarjeta
//   islas.js     las otras dos, que caen al tocar "Meetup" o "Taller". Se baja aparte, cuando la primera ya cayó
//   isla.css     los colores
//
// Eso no usa la red ni levanta la app, y da siempre lo mismo: tests/isla-portada.test.mjs avisa si quedó viejo. La tarjeta
// sí abre un Chrome aparte, sin ventana, y baja las letras de la marca.
// Cómo se mueve la isla está en site/isla.js, y cómo se acomoda en la página, en site/viaje.css. Los dibujos de las demás escenas
// salen de scripts/viaje-portada.mjs.
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cloneElement, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./lib/componentes.mjs";

const { FlatMap, FlatSky } = await import("../src/world/FlatMap.tsx");
const { BUILDINGS } = await import("../src/world/flat/Buildings.tsx");
const { coastline } = await import("../src/world/flat/coast.ts");
const { RingCrowd } = await import("../src/world/flat/Crowd.tsx");
const { Flag } = await import("../src/world/flat/Marks.tsx");
const { cssName, shadesOf } = await import("../src/world/flat/palette.ts");
const { Surroundings } = await import("../src/world/flat/Surroundings.tsx");
const { RING, TILT, VIEW, placeBox, placeOnPaper, round } = await import("../src/world/flat/view.ts");

export const SITE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "site");

/**
 * Las tres que se tocan. Los lugares, en el orden en que caen, y el aspecto son los que pone la app con un toque
 * (TEMPLATE_WORLDS, en src/world/templates.ts). La gente es inventada, y la portada lo dice.
 */
export const LANDING_ISLANDS = {
  hackaton: {
    look: { theme: "orbit", accent: "orange", emblem: "code" },
    places: ["fountain", "food", "teams", "coffee", "stage", "vote", "raffle"],
    capacity: 60,
    entered: 34,
  },
  meetup: { look: { theme: "island", accent: "pink", emblem: "chat" }, places: ["food", "stage", "coffee", "raffle"], capacity: 45, entered: 21 },
  taller: { look: { theme: "island", accent: "yellow", emblem: "tools" }, places: ["food", "stage", "shirts", "coffee"], capacity: 30, entered: 11 },
};
/** La que se ve al abrir. */
const FIRST = "hackaton";

// ---------- Las piezas ----------

/** Las etiquetas de un pedazo del dibujo, sin cierres que sobran ni más decimales de los que se ven. */
export const draw = (node) =>
  renderToStaticMarkup(node)
    .replace(/><\/(?:path|circle|ellipse|rect)>/g, "/>")
    .replace(/-?\d*\.\d{3,}/g, (number) => String(Number(Number(number).toFixed(2))));
/**
 * De noche, la luz de la plaza y la que sale del observatorio son doradas y transparentes: sobre el azul se ven grises. En la portada,
 * que las muestra de cerca, van naranjas.
 */
const LIGHT = "#ff8a3c";
export const withWarmLight = (markup) =>
  markup
    .replace(/<g fill="(?:#f5c451|var\(--w-gold\))" opacity="(1|var\(--w-glow\))">/g, `<g fill="${LIGHT}" opacity="$1">`)
    .replace(/<g fill="(?:#ffe9ae|var\(--w-bulb\))">/g, `<g fill="${LIGHT}">`);

const attributes = (all) => Object.entries(all).map(([name, value]) => ` ${name}="${value}"`).join("");
const group = (all, content) => `<g${attributes(all)}>${content}</g>`;
const sheet = (name, pieces) => [`<svg class="${name}" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}" aria-hidden="true">`, ...pieces, "</svg>"];

/**
 * El cartel que cuelga entre las dos torres de la puerta: quien entra pasa por atrás. Como la gente va en una hoja encima de
 * todo, esa hoja tiene un hueco justo ahí.
 */
function gateSign() {
  const at = placeOnPaper("gate");
  const parts = BUILDINGS.gate({ c: () => "", emblem: "compass", open: true }).props.children;
  const signs = parts.filter((part) => part.type === "rect").map(({ props }) => [props.x, props.y, props.width, props.height].map(Number));
  if (signs.length === 0) throw new Error("La puerta ya no tiene cartel: hay que volver a mirar por dónde pasa quien entra.");
  const left = Math.min(...signs.map(([x]) => x));
  const top = Math.min(...signs.map(([, y]) => y));
  const right = Math.max(...signs.map(([x, , width]) => x + width));
  const bottom = Math.max(...signs.map(([, y, , height]) => y + height));
  return `M${round(at.x + left)} ${round(at.y + top)}H${round(at.x + right)}V${round(at.y + bottom)}H${round(at.x + left)}Z`;
}
const SIGN_HOLE = `<clipPath id="isla-cartel"><path clip-rule="evenodd" d="M${VIEW.x} ${VIEW.y}h${VIEW.width}v${VIEW.height}h${-VIEW.width}Z${gateSign()}"/></clipPath>`;

/** Quien se para justo atrás de la puerta casi no se ve, y le corta el paso a quien entra. */
const isBehindGate = ({ x, y }) => Math.abs(x) < 27 && y > 28;

/** Si un punto está en tierra firme: una línea que sale de él hacia la derecha cruza la costa un número impar de veces. */
export const isOnLand = ({ x, y }, coast) =>
  coast.reduce((isInside, a, i) => {
    const b = coast[(i + 1) % coast.length];
    const isCrossed = a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
    return isCrossed ? !isInside : isInside;
  }, false);
/** Lejos del borde, para que nadie quede con un pie en el agua: ver EDGE, en Land.tsx. */
const DRY = 0.4;

const isPerson = (piece) => piece.key.startsWith("in ");
const figureOf = (person) => person.props.children.props.figure;

/** Las piezas de la isla dibujada, de atrás para adelante. Lo que está parado en ella viene en una lista, con su nombre. */
function piecesOf({ look, places, capacity, entered }, inside) {
  // Con el doble de gente repartida en todo el aro, en la mitad de adelante, cerca del puente, están los que faltan entrar.
  return FlatMap({ look: { ...look, logoUrl: null }, places, inside, waiting: 2 * (capacity - entered) }).props.children.filter(Boolean);
}
const standingIn = (pieces) => pieces.filter(Array.isArray).flat().filter((piece) => piece?.key);

/** La isla con su cupo justo. Se piden figuras de más, porque las que tapa la puerta y las que caen al agua no van. */
function crowdedIsland(island) {
  const coast = coastline(island.places, DRY, 84);
  for (let inside = island.capacity; ; inside++) {
    const pieces = piecesOf(island, inside);
    const people = standingIn(pieces).filter(isPerson).map(figureOf).filter((figure) => !isBehindGate(figure) && isOnLand(figure, coast));
    if (people.length >= island.capacity) return { pieces, people: people.slice(0, island.capacity) };
  }
}

// ---------- Una isla ----------

/**
 * Una isla en tres hojas, una encima de la otra: el suelo con todo lo que está parado en él, el bote o el cohete, y la
 * gente que espera en el aro. Lo que se mueve va aparte: mover a una persona no obliga a pintar la isla de nuevo.
 */
function islandMarkup(id, island) {
  const { look, places, capacity, entered } = island;
  const { pieces, people } = crowdedIsland(island);
  // Quienes ya entraron se fueron al fondo. Los lugares de adelante son para quienes entran a la vista de todos.
  const free = [...people].sort((a, b) => b.y - a.y).slice(0, capacity - entered);
  const inside = new Set(people.filter((figure) => !free.includes(figure)));

  function standing(piece) {
    const content = draw(piece.props.children);
    if (isPerson(piece)) return inside.has(figureOf(piece)) ? group({ class: "isla-persona", "data-y": round(figureOf(piece).y) }, content) : "";
    // "gate" es la puerta y "gate toborochi", el árbol que tiene al lado: brota cuando ella cayó.
    const [place, plant] = piece.key.split(" ");
    const [, y] = /translate\(\S+ ([-\d.]+)\)/.exec(content);
    const common = { "data-y": round(Number(y)), style: `--n:${["gate", ...places].indexOf(place)}` };
    // Dónde está, para poder tocarlo: izquierda, arriba, ancho y alto, en porcentajes de la isla
    const box = () => Object.values(placeBox(place)).map(round).join(" ");
    return group(plant ? { class: "isla-planta", ...common } : { class: "isla-lugar", "data-lugar": place, "data-caja": box(), ...common }, content);
  }
  /** Quienes esperan más cerca del puente, cada uno en su pieza: después camina por su cuenta. En el espacio, con su casco. */
  const waiting = ({ figures, ...props }) =>
    figures.filter(({ y }) => y > 0).sort((a, b) => a.y - b.y).slice(entered - capacity).map((figure) => {
      const person = draw(createElement(RingCrowd, { ...props, figures: [figure] })).replace("<g ", '<g class="isla-casco" ');
      return group({ class: "isla-espera", "data-x": round(figure.x), "data-y": round(figure.y) }, group({}, person));
    });

  /** La luna, que es lo último que anda por el espacio, lleva su nombre: en un celular no hay lugar para ella. */
  function around(piece) {
    const drawn = draw(piece);
    const last = drawn.lastIndexOf('<g transform="translate(');
    return look.theme === "orbit" ? `${drawn.slice(0, last)}<g class="isla-luna" ${drawn.slice(last + 3)}` : drawn;
  }

  const ground = [];
  let traveller = "";
  let queue = [];
  for (const piece of pieces) {
    if (Array.isArray(piece)) ground.push(...piece.filter((item) => item?.key).map(standing).filter(Boolean));
    else if (piece.type === RingCrowd) queue = piece.props.side === "front" ? waiting(piece.props) : queue;
    else if (piece.type === "g") traveller = draw(piece);
    else if (piece.type === Flag) ground.push(group({ class: "isla-bandera" }, draw(piece)));
    else if (piece.type === Surroundings) ground.push(around(piece));
    else ground.push(draw(piece));
  }
  if (inside.size !== entered || queue.length !== capacity - entered) throw new Error(`${id}: no dan las cuentas. Adentro hay ${inside.size} y esperan ${queue.length}.`);

  const facts = {
    class: "isla-dibujo", "data-tipo": id, "data-world": look.theme, "data-accent": look.accent, "data-cupo": capacity, "data-adentro": entered,
    "data-libres": free.map(({ x, y }) => `${round(x)} ${round(y)}`).join(),
    // Por dónde camina la gente: el aro, cuánto se lo ve achatado, y a qué altura del papel está la puerta
    "data-aro": (RING.outer + RING.inner) / 2, "data-achata": TILT, "data-puerta": round(placeOnPaper("gate").y),
  };
  const lit = look.theme === "orbit" ? ground.map(withWarmLight) : ground;
  return [`<div${attributes(facts)}>`, ...sheet("isla-suelo", lit), ...sheet("isla-viajero", [traveller]), ...sheet("isla-gente", [SIGN_HOLE, '<g clip-path="url(#isla-cartel)">', ...queue, "</g>"]), "</div>"];
}

/**
 * Los dos cielos, sin el fondo: ese color lo pone la portada, que lo cambia de a poco. Las estrellas van en una hoja aparte, para
 * poder borrarlas donde hay letras (una justo al lado de una palabra parece un punto o un acento), y las usan las otras noches.
 */
const skies = () =>
  ["orbit", "island"].flatMap((theme) => {
    const sky = draw(cloneElement(FlatSky({ look: { theme, accent: "orange" } }), { className: "cielo", "data-accent": undefined })).replace(/<rect[^>]*>/, "");
    const [, open, shapes, stars] = /^(<svg[^>]*>)([\s\S]*?)(<g [\s\S]*<\/g>)?<\/svg>$/.exec(sky);
    const sheets = [`${open}${shapes}</svg>`];
    if (stars) sheets.push(`${open.replace('class="cielo"', 'class="cielo estrellas"')}${stars.replace("<g ", '<g id="estrellas" ')}</svg>`);
    return sheets;
  });

// ---------- Los colores ----------

const colorRules = (selector, shades, names) => `${selector}{${names.map((name) => `${cssName(name)}:${shades[name][0]};`).join("")}}\n`;

/**
 * Los colores que el dibujo usa: los de siempre, los que cambian con el mundo y los que cambian con el evento. Son los del día: la
 * portada tiene siempre la misma luz. En órbita el cielo es oscuro, así que ahí van prendidos el faro y la guirnalda.
 */
function colors(markup) {
  const looks = Object.values(LANDING_ISLANDS).map(({ look }) => look);
  const [themes, accents] = ["theme", "accent"].map((key) => [...new Set(looks.map((look) => look[key]))]);
  const paletteWith = (change) => shadesOf({ ...looks[0], ...change });
  const isSame = (name, changes) => new Set(changes.map((change) => paletteWith(change)[name].join())).size === 1;
  // El fondo de cada cielo ("deep" y "tint") lo usa la portada, no el dibujo.
  const used = Object.keys(paletteWith({})).filter((name) => name === "deep" || name === "tint" || markup.includes(`var(${cssName(name)})`));
  const byTheme = used.filter((name) => !isSame(name, themes.map((theme) => ({ theme }))));
  const byAccent = used.filter((name) => !isSame(name, accents.map((accent) => ({ accent }))));
  const always = used.filter((name) => !byTheme.includes(name) && !byAccent.includes(name));
  return [
    colorRules(".mundo", paletteWith({}), always),
    ...themes.map((theme) => colorRules(`[data-world="${theme}"]`, paletteWith({ theme }), byTheme)),
    ...accents.map((accent) => colorRules(`[data-accent="${accent}"]`, paletteWith({ accent }), byAccent)),
    '[data-world="orbit"]{--w-glow:1;}\n',
  ].join("");
}

// ---------- Los archivos ----------

const byHand = "Lo escribe app/scripts/isla-portada.mjs a partir de la isla de la app: no se edita a mano.";

/** Las islas en un solo guion. Lo que se repite de una a otra, como el aro o la puerta, va una sola vez. */
function islandsScript(islands) {
  const lines = [...new Set(Object.values(islands).flat())];
  const lists = Object.entries(islands).map(([id, markup]) => `${id}: isla(${JSON.stringify(markup.map((line) => lines.indexOf(line)))})`);
  return `// Las islas que caen al tocar otro tipo de evento. ${byHand}
(() => {
const piezas = ${JSON.stringify(lines).replaceAll('","', '",\n"')};
const isla = (lista) => lista.map((i) => piezas[i]).join("");
window.RUMBO_ISLAS = { ${lists.join(", ")} };
})();
`;
}

/** Cambia lo que hay entre <!-- nombre --> y <!-- /nombre -->, con los finales de línea que ya tiene el archivo. */
export function between(text, name, lines) {
  const [open, close] = [`<!-- ${name} -->`, `<!-- /${name} -->`];
  const [start, end] = [text.indexOf(open), text.indexOf(close)];
  if (start < 0 || end < start) throw new Error(`Faltan las marcas ${open} y ${close}.`);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return [text.slice(0, start + open.length), ...lines, text.slice(end)].join(eol);
}

/** Lo que va en site/, por nombre de archivo. En los que se escriben a mano, solo cambia lo que está entre las marcas. */
export function landingFiles(site = SITE) {
  const islands = Object.fromEntries(Object.entries(LANDING_ISLANDS).map(([id, island]) => [id, islandMarkup(id, island)]));
  const { [FIRST]: first, ...others } = islands;
  const page = (name) => between(between(readFileSync(join(site, name), "utf8"), "cielo", skies()), "isla", first);
  return {
    "index.html": page("index.html"),
    "og.html": page("og.html"),
    "islas.js": islandsScript(others),
    "isla.css": `/* Los colores de la isla. ${byHand} */\n${colors([...skies(), ...Object.values(islands).flat()].join(""))}`,
  };
}

/** La foto de og.html, en el tamaño que piden las redes. */
async function takeCard() {
  const { launch } = await import("./lib/browser.mjs");
  const [width, height] = [1200, 630];
  const browser = await launch({ width, height });
  try {
    const page = await browser.open(pathToFileURL(join(SITE, "og.html")).href);
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const ready = await page.waitFor("document.readyState === 'complete' && document.fonts.status === 'loaded' && document.fonts.size > 0", 20_000);
    if (!ready.ok) throw new Error("No bajaron las letras de la marca: la tarjeta saldría con otras.");
    await page.screenshot(join(SITE, "assets", "og.png"));
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  for (const [name, text] of Object.entries(landingFiles())) {
    writeFileSync(join(SITE, name), text);
    console.log(`site/${name}`);
  }
  if (process.argv.includes("--tarjeta")) {
    await takeCard();
    console.log("site/assets/og.png");
  }
}
