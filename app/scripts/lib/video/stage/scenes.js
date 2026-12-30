// Las escenas del video. Cada una arma sus piezas una vez y después dibuja cualquier instante suyo, así se la puede montar sola.
// `t` va en segundos desde que empieza. `pick(ancho, parado)` elige según el cuadro: el de la portada es ancho, y el de las redes va
// parado, con las palabras arriba y un solo celular.
//
// Además de dibujarse, cada una dice sus `beats`: qué se ve caer, y en qué segundo. Con eso se compone la música (music.mjs). Y si en
// algún rato el cuadro entero cambia de a poco, lo dice en `fades`: ahí el video necesita más datos, o se ve en cuadraditos.
import { Phone, Reel, Screen, Speed, Wave, Words, add, clamp, cutting, easeBoth, easeIn, easeOut, fitted, mix, part, path, rings, settle } from "./kit.js";

const [INK, NIGHT, GOLD, ORANGE] = ["#0f1c2e", "#0b1830", "#f5c451", "#ff7a45"];
/** Los aros del cielo cuando amanece y cuando atardece: los colores son los de la pantalla filmada. */
const DAWN_STEPS = [22, 44, 70, 100];
const DUSK_STEPS = [22, 38, 58, 82, 110, 142];
const picker = ({ isTall }) => (wide, tall) => (isTall ? tall : wide);
const fill = (root, className = "", inside = "") => add(root, "div", `fill ${className}`, inside);
const painted = (element, background) => Object.assign(element.style, { background }) && element;
/** Un destello, del medio hacia afuera. */
const FLASH = "radial-gradient(circle at 50% 50%, rgba(255, 244, 220, 0.9), rgba(255, 200, 120, 0) 55%)";
/** Donde se juntan las monedas: de ahí sale la aguja. */
const GLOW = "radial-gradient(circle at 50% 50%, #fff4dc 0, #ffd874 90px, rgba(245, 196, 81, 0.42) 190px, rgba(245, 196, 81, 0) 430px)";
/** El cielo de la app, de lado a lado. */
const sky = (root, art) => painted(fill(root, "", art.sky), NIGHT);

/** Lo mismo varias veces seguidas, para los `beats`. */
const each = (count, from, every, kind) => Array.from({ length: count }, (_, i) => [from + i * every, kind]);

/** Un golpe: la cámara se acerca apenas y tiembla un instante. Lo que se acerca tapa el borde que dejaría a la vista el temblor. */
function shake(t, at, size) {
  const age = t - at;
  if (age < 0 || age > 0.36) return "";
  const left = (1 - age / 0.36) ** 2;
  return `translate(${Math.sin(age * 95) * left * size}px, ${Math.cos(age * 80) * left * size}px) scale(${1 + Math.max(0.021, size / 480) * left})`;
}

// ---------- Se anotaron 49, y fueron 35 ----------

/** Una moneda de frente. */
const COIN = `<svg viewBox="0 0 100 100"><circle cx="50" cy="53" r="46" fill="#d49a25"/><circle cx="50" cy="48" r="46" fill="${GOLD}"/><circle cx="50" cy="48" r="37" fill="none" stroke="#d49a25" stroke-width="4" opacity=".6"/><text x="50" y="69" text-anchor="middle" font-family="Bricolage" font-weight="800" font-size="60" fill="${INK}">$</text></svg>`;
/** El centro de la cabeza de una persona y el tamaño de la moneda que la tapa, en anchos de su lugar. */
const HEAD = { above: 1.475, coin: 0.84 };
/** De una persona a la que sigue, cuando pasa algo de a una. */
const TICK = 0.05;

/** Cada quien en su lugar, de día. Quienes no fueron quedan de madera; se hace de noche, y lo que brilla es lo que se pagó por nadie. */
export function problem(root, { art, takes, words }, frame) {
  const pick = picker(frame);
  const { width, height } = frame;
  const { signedUp, came, people, wooden } = art.crowd;
  const { rows, width: room } = art.crowd.seats[pick("wide", "tall")];
  const missing = signedUp - came;
  // La cuenta termina de bajar a los 2,2: el número queda quieto el tiempo de leerlo, y la frase de quién paga, el doble
  const [EMPTIES, DARKENS, GATHERS, ENDS] = [1.5, 3, 5.1, 5.5];
  /** Cuándo llega la primera moneda. */
  const PAID = DARKENS + 0.25;
  const floor = pick(1148, 1930);
  painted(fill(root), rings(takes.gate.facts.rings, { x: width / 2, y: 104, steps: DAWN_STEPS }));
  const night = new Wave(root, NIGHT);
  const stars = fill(night.element, "", art.sky);
  const photo = fill(root);
  const money = fill(root);
  const glow = painted(fill(root), GLOW);

  // Los lugares vacíos van repartidos por toda la foto, y se vacían salteados
  const share = (index) => Math.floor((index * missing) / signedUp);
  const order = rows.flat().filter(({ index }) => share(index + 1) > share(index)).sort((a, b) => ((a.index * 17) % signedUp) - ((b.index * 17) % signedUp)).map(({ index }) => index);
  const folk = rows.flatMap((row, at) => row.map((seat) => ({ ...seat, at, turn: order.indexOf(seat.index) }))).reverse().map(({ index, at, turn, x, y, size, paper }) => {
    const element = add(photo, "div", "folk", people[index] + (turn < 0 ? "" : wooden));
    Object.assign(element.style, { left: `${paper.x}px`, top: `${paper.y}px`, width: `${paper.width}px`, height: `${paper.height}px` });
    const [painting, bare] = element.children;
    painting.toggleAttribute("data-waves", index % 3 === 0);
    const place = { x: width / 2 + x - room / 2, y: floor + y };
    const coin = turn < 0 ? null : add(money, "div", "coin", COIN);
    if (coin) coin.style.width = `${HEAD.coin * size}px`;
    return { element, painting, bare, coin, turn, place, size, index, comes: -0.3 + 0.36 * Math.abs(x / room - 0.5) * 2 + at * 0.05 };
  });

  // La cuenta va adentro de la frase, adelante en inglés y atrás en castellano: cada frase le guarda su lugar, y va de una a otra
  const shape = pick("wide", "tall");
  const both = [words.signedUp[shape], words.came[shape]];
  const size = fitted(both.flat(), pick(232, 250), pick(1720, 940));
  const top = pick(92, 130);
  const lines = both.map((text) => new Words(root, text, { x: width / 2, y: top, size, color: INK, align: "center" }));
  const count = new Words(root, ["00."], { x: 0, y: 0, size, color: "#e8541e" });
  const [digits] = count.words;
  const from = digits.parentElement.getBoundingClientRect();
  const [stands, moves] = lines.map(({ words: parts }) => {
    const slot = parts.find((part) => /\d/.test(part.textContent));
    slot.style.visibility = "hidden";
    const { left, top: down } = slot.parentElement.getBoundingClientRect();
    return { x: left - from.left, y: down - from.top, dot: slot.textContent.replace(/\d/g, "") };
  });
  const pays = new Words(root, words.rest[shape], { x: width / 2, y: pick(48, 110), size: pick(176, 150), width: pick(1760, 960), align: "center", accent: GOLD });

  return {
    seconds: ENDS,
    beats: [[0, "crowd"], [0.5, "number"], [EMPTIES, "hit"], ...each(missing, EMPTIES, TICK, "wood"), [DARKENS, "dark"], ...each(missing, PAID, TICK, "coin"), [GATHERS, "gather"]],
    fades: [[ENDS - 0.2, ENDS]],
    draw(t) {
      const dark = easeBoth(part(t, DARKENS, DARKENS + 0.4));
      const leaves = easeIn(part(t, GATHERS, ENDS));
      night.grow(easeOut(part(t, DARKENS, DARKENS + 0.5)), { x: width / 2, y: height * pick(0.76, 0.3) });
      stars.style.transform = `scale(${mix(1, 1.16, leaves)})`;

      for (const { element, painting, bare, coin, turn, place, size: wide, index, comes } of folk) {
        const rise = (1 - settle((t - comes) / 0.6)) * wide * 2.5;
        const turned = turn < 0 ? 0 : part(t, EMPTIES - 0.1 + turn * TICK, EMPTIES + 0.12 + turn * TICK);
        const isBare = turned > 0.5;
        if (bare) [painting, bare].forEach(({ style }, i) => (style.display = (i === 1) === isBare ? "" : "none"));
        // Quien fue se mueve apenas todo el tiempo. Lo de madera, no.
        const alive = isBare ? 0 : 1;
        const hop = Math.sin(turned * Math.PI) * wide * 0.16 + alive * Math.abs(Math.sin(t * 5.2 + index * 1.7)) * wide * 0.022;
        const falls = PAID + turn * TICK;
        const pressed = turn >= 0 && t > falls ? Math.exp(-(t - falls) * 14) * wide * 0.12 : 0;
        const down = leaves * (height * 0.7 + (floor - place.y));
        element.style.transform = `translate(${place.x}px, ${place.y + rise - hop + pressed + down}px) scaleX(${Math.max(0.04, Math.abs(Math.cos(turned * Math.PI)))})`;
        // De día la madera es apenas más opaca que la gente; de noche es lo único que brilla
        element.style.filter = isBare ? `brightness(${mix(0.9, 1, dark)})` : dark > 0 ? `brightness(${mix(1, 0.3, dark)})` : "";
        painting.style.setProperty("--wave", `${-122 - 12 * Math.sin(t * 13 + index)}deg`);
        if (!coin) continue;
        const drop = part(t, falls - 0.26, falls);
        const goes = easeIn(part(t, GATHERS + turn * 0.008, ENDS - 0.06));
        const [headX, headY] = [place.x, place.y - HEAD.above * wide + pressed];
        const [x, y] = [mix(headX, width / 2, goes), mix(headY - (1 - easeIn(drop)) * (headY + wide), height / 2, goes)];
        const spin = Math.cos((1 - drop) * Math.PI * 2.5);
        coin.style.visibility = drop > 0 && goes < 1 ? "" : "hidden";
        coin.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${mix(1, 0.4, goes) * Math.max(0.08, Math.abs(spin))}, ${mix(1, 0.4, goes)})`;
      }

      lines[0].draw(t, 0.06, EMPTIES - 0.12);
      lines[1].draw(t, EMPTIES + 0.02, DARKENS - 0.12);
      // La cuenta sube hasta quienes se anotaron, y baja de a una por cada lugar que queda vacío
      const gone = clamp(Math.floor((t - EMPTIES) / TICK + 1e-6) + 1, 0, missing);
      const said = gone > 0 ? signedUp - gone : Math.round(mix(1, signedUp, easeOut(part(t, -0.18, 0.5))));
      const slides = easeBoth(part(t, EMPTIES - 0.1, EMPTIES + 0.25));
      const beat = gone > 0 && gone < missing ? 1.05 : 1 + 0.12 * (1 - settle((t - EMPTIES - missing * TICK) / 0.4)) * (gone === missing ? 1 : 0);
      digits.textContent = `${said}${(slides < 0.5 ? stands : moves).dot}`;
      count.draw(t, -0.16, DARKENS - 0.12);
      count.element.style.transform = `translate(${mix(stands.x, moves.x, slides)}px, ${mix(stands.y, moves.y, slides)}px) scale(${beat})`;
      // Entra cuando la noche ya llegó a las palabras
      pays.draw(t, DARKENS + 0.16, GATHERS - 0.02);
      glow.style.opacity = String(part(t, ENDS - 0.2, ENDS));
      glow.style.transform = `scale(${mix(0.3, 1, easeOut(part(t, ENDS - 0.2, ENDS)))})`;
      root.style.transform = shake(t, DARKENS, 5);
    },
  };
}

// ---------- La aguja se planta, y adentro del aro cae una isla ----------

/** En qué segundo se planta la aguja. Los últimos cuadros del baile casi no se mueven: a la vista, frena antes de terminar. */
const LANDS = 1;
const SETTLED = 40 / 30;

/** La marca, en su papel de 64. */
class Mark {
  constructor(root, { landing, colors }) {
    this.landing = landing;
    this.element = add(root, "div", "", `<svg class="mark" viewBox="0 0 64 64"><path fill="${colors.cream}"/><path fill="${colors.tip}"/></svg>`).firstChild;
    this.shapes = this.element.querySelectorAll("path");
  }

  /** Baila, y se planta en el segundo LANDS. */
  spin(t) {
    const drawing = this.landing[clamp(Math.round((t - LANDS + SETTLED) * 30), 0, this.landing.length - 1)];
    this.shapes.forEach((shape, i) => shape.setAttribute("d", drawing[i]));
  }

  /** `rx` es la mitad del ancho del aro, en puntos del cuadro. */
  put({ x, y, rx, turn = 0 }) {
    this.element.style.transform = `translate(${x - 32}px, ${y - 33.3}px) rotate(${turn}deg) scale(${rx / 29})`;
  }
}

export function intro(root, { art, words, takes }, frame) {
  const pick = picker(frame);
  const { width, height } = frame;
  const night = sky(root, art);
  const mark = new Mark(root, art);
  const isle = fill(root, "", art.island + art.islandCard);
  const [whole, card] = isle.children;
  const parts = [...whole.querySelectorAll("[data-part]")].map((element) => ({ element, name: element.dataset.part }));
  const standing = parts.filter(({ name }) => name.startsWith("stands"));
  const flash = painted(fill(root), FLASH);
  const glow = painted(fill(root), GLOW);
  const title = new Words(root, words.build[pick("wide", "tall")], pick({ x: 110, y: 250, size: 226, width: 600 }, { x: 80, y: 150, size: 206, width: 920 }));
  // Lo que sigue: la isla del principio termina siendo la primera de las seis para elegir
  const take = takes[pick("build", "build-phone")];
  const next = new Screen(root, take, pick("build", "build-phone"));
  const box = take.facts.card;

  const start = { x: width / 2, y: height * 0.5, rx: pick(236, 270), turn: 35 };
  const home = pick({ x: 1330, y: 610, rx: 640, turn: 0 }, { x: 540, y: 1190, rx: 505, turn: 0 });
  /** El aro de la isla mide 208 de su papel, que tiene 444 de ancho. */
  const place = ({ style }, { x, y, rx, turn }) => (style.transform = `translate(${x - 222}px, ${y - 182}px) rotate(${turn}deg) scale(${rx / 208})`);
  for (const { style } of [whole, card]) style.cssText = "width: 444px; height: 338px; left: 0; top: 0; transform-origin: 222px 182px";
  const BORN = LANDS + 0.42;

  return {
    seconds: 3,
    beats: [[0, "needle"], [LANDS, "hit"], [BORN, "island"], [BORN + 0.62, "thud"]],
    fades: [[0, 0.5], [LANDS - 0.05, LANDS + 0.4]],
    draw(t) {
      night.style.transform = `scale(${mix(1.16, 1, easeOut(part(t, 0, 3)))})`;
      // Se planta, golpea, y la cámara se mete en el aro hasta que es el de la isla
      const dive = easeBoth(part(t, LANDS + 0.12, LANDS + 0.72));
      const back = easeBoth(part(t, 2.52, 2.98));
      next.look(next.whole, frame);
      const goal = { ...next.onFrame({ x: box.x + box.width / 2, y: box.y + (box.height * 182) / 338 }), rx: (box.width * next.scale * 208) / 444, turn: 0 };
      const at = path(dive, [[0, start], [1, path(back, [[0, home], [1, goal, (k) => k]]), (k) => k]]);
      mark.spin(t);
      // Sale de donde se juntaron las monedas
      mark.put({ ...at, rx: at.rx * mix(1.14, 1, easeOut(part(t, 0, 0.9))) * settle((t + 0.06) / 0.42), turn: at.turn - 35 });
      mark.element.style.opacity = String(1 - part(dive, 0.45, 0.75));
      const hit = part(t, LANDS - 0.05, LANDS + 0.4);
      flash.style.opacity = String(hit > 0 && hit < 1 ? 0.55 * (1 - hit) ** 2 : 0);
      glow.style.opacity = String((1 - part(t, 0, 0.45)) ** 2);
      glow.style.transform = `scale(${mix(1, 2.1, easeOut(part(t, 0, 0.45)))})`;

      isle.style.opacity = String(part(dive, 0.35, 0.65));
      place(whole, at);
      place(card, at);
      whole.style.opacity = String(1 - part(back, 0.55, 0.85));
      card.style.opacity = String(part(back, 0.35, 0.7));
      for (const { element, name } of parts) {
        const { style } = element;
        if (name === "land") style.transform = `translateY(${(1 - settle(part(t, BORN, BORN + 0.55) * 1.6)) * 120}px) scale(${settle(part(t, BORN, BORN + 0.5) * 1.5)})`;
        if (name === "flag" || name === "traveller" || name === "around") style.opacity = String(part(t, BORN + 0.1, BORN + 0.4));
      }
      standing.forEach(({ element }, i) => {
        const lands = BORN + 0.42 + i * 0.021;
        const fall = part(t, lands - 0.3, lands);
        const bounce = Math.sin(part(t, lands, lands + 0.24) * Math.PI) * 9;
        element.style.transform = `translateY(${-240 * (1 - easeIn(fall)) - bounce}px)`;
        element.style.opacity = String(clamp(fall * 6));
      });
      title.draw(t, LANDS + 0.5, 2.46);

      next.reel.box.style.opacity = String(easeBoth(part(t, 2.62, 2.94)));
      next.show(next.reel.taps[0].t - (CHOSEN + 3 - t) * 1000);
      root.style.transform = shake(t, LANDS, 9) || shake(t, BORN + 0.62, 6);
    },
  };
}

// ---------- Se toca Hackatón, caen los lugares, se tira el dado y se toca Publicar ----------

/** Cuándo se toca Hackatón: la escena de antes termina en esa misma página, un rato antes. */
const CHOSEN = 0.5;

export function build(root, { takes, words }, frame) {
  const pick = picker(frame);
  const name = pick("build", "build-phone");
  const take = takes[name];
  const screen = new Screen(root, take, name);
  // Una sombra para que se lea lo que va encima de la página: a lo ancho, en la esquina; en el parado, sobre los datos del evento
  const dark = painted(fill(root), pick("linear-gradient(68deg, rgba(5, 11, 24, 0.94), rgba(5, 11, 24, 0.72) 26%, rgba(5, 11, 24, 0) 52%)", "linear-gradient(rgb(5, 11, 24) 20%, rgba(5, 11, 24, 0) 34%)"));
  const title = new Words(root, words.game[pick("wide", "tall")], pick({ x: 96, y: 690, size: 176 }, { x: 80, y: 120, size: 176, width: 920 }));
  const speed = new Speed(root, pick({ x: 1690, y: 60 }, { x: 80, y: 500 }));
  const flood = new Wave(root, ORANGE);
  const { taps } = screen.reel;
  const [card, publish] = [taps[0], taps.at(-1)];
  const { opened, world, placed } = take.marks;
  const { hole, rolls } = take.facts;
  const [FALLEN, PLAYS, PRESSED, ENDS] = pick([3.3, 3.5, 5.5, 6], [2.4, 2.5, 4, 4.5]);
  /** Lo que se mira cada isla que sale del dado. Al tocarlo, la página queda un instante sin isla: ese rato se corta. */
  const [EACH, TOUCH, EMPTY] = [0.5, 0.07, 230];
  const LEAVES = PLAYS + EACH * rolls.length;
  const before = rolls[0].t - (PLAYS - FALLEN) * 1000;
  // Del rato en que la isla espera, vacía, se ve apenas el principio
  const [falling, down] = [Math.max(opened + 420, world + 250), Math.min(placed, before)];
  const time = cutting([
    [0, card.t - CHOSEN * 1000], [CHOSEN, card.t], [CHOSEN + 0.45, opened + 420], [CHOSEN + 0.45, falling],
    [FALLEN, down], [FALLEN, before],
    ...rolls.flatMap(({ t }, i) => {
      const at = PLAYS + i * EACH;
      return [[at, t], [at + TOUCH, t + TOUCH * 1000], [at + TOUCH, t + EMPTY], [at + EACH, Math.min(t + EMPTY + (EACH - TOUCH) * 1000, (rolls[i + 1]?.t ?? Infinity) - 10)]];
    }),
    [LEAVES, publish.t - (PRESSED - LEAVES) * 1000], [ENDS, publish.t + (ENDS - PRESSED) * 1000],
  ]);
  const { whole } = screen;
  const isle = { x: hole.x + hole.width / 2, y: hole.y + hole.height / 2 };
  const camera = [
    [0, whole], [CHOSEN, { x: mix(whole.x, card.x, 0.3), y: mix(whole.y, card.y, 0.3), zoom: 1.07 }], [CHOSEN + 0.7, { ...isle, zoom: pick(1.34, 1.03) }, easeOut],
    [FALLEN - 0.1, { ...isle, zoom: pick(1.16, 1) }, (k) => k], [PLAYS, { ...whole, zoom: pick(1.03, 1) }], [LEAVES, whole],
    [PRESSED, { x: publish.x, y: publish.y, zoom: 1.7 }],
  ];
  return {
    seconds: ENDS,
    beats: [[CHOSEN, "tap"], [CHOSEN + 0.45, "places"], ...each(rolls.length, PLAYS, EACH, "dice"), [PRESSED, "tap"]],
    draw(t) {
      screen.look(path(t, camera), frame);
      screen.show(time(t));
      dark.style.opacity = String(part(t, CHOSEN + 0.6, CHOSEN + 1.2) * (1 - part(t, FALLEN - 0.35, FALLEN + 0.1)));
      title.draw(t, CHOSEN + 0.75, FALLEN - 0.3);
      speed.draw(t, CHOSEN + 0.45, FALLEN, (down - falling) / 1000 / (FALLEN - CHOSEN - 0.45));
      flood.grow(easeIn(part(t, PRESSED + 0.06, ENDS - 0.06)), screen.onFrame(publish));
    },
  };
}

// ---------- Una lectura: verde, y del otro lado amanece ----------

/** El amanecer de la app dura esto, y arranca despacio. */
const DAWN = { seconds: 0.95, curve: (k) => (easeBoth(k) + easeOut(k)) / 2 };

export function gate(root, { art, takes, words }, frame) {
  const pick = picker(frame);
  const take = takes.gate;
  const { scan, green, dawn, crossing, landed, coin, again: next } = take.marks;
  const { yes } = take.facts.colors;
  const [READ, WAKES, ENDS] = pick([1.5, 3, 6.5], [1, 2, 5.5]);
  painted(fill(root), ORANGE);
  const night = new Wave(root, NIGHT);
  fill(night.element, "", art.sky);
  // Las palabras van una vez en cada luz: la que crece las trae de su color
  const lines = [words.scan.wide, words.inside.wide];
  const size = fitted(lines.flat(), pick(158, 156), pick(644, 780));
  const top = pick(540 - size * 0.98, 70);
  const say = (parent, color, accent = color) => lines.map((line, i) => new Words(parent, line, { x: pick(104, 80), y: top + i * size, size, color, ...(i > 0 ? { accent } : {}) }));
  const byNight = say(fill(root), "#f4efe6");
  const verdict = new Wave(root, yes.back);
  const byVerdict = say(verdict.element, yes.ink);
  const day = new Wave(root);
  const byDay = say(day.element, INK, "#e8541e");
  const door = new Phone(root, take, "gate");
  const guest = new Phone(root, take, "guest");
  const speed = new Speed(root, pick({ x: 110, y: top + size * 2 + 50 }, { x: 850, y: 262 }));
  const guestTime = cutting([[0, scan - 950], [0.95, scan], [READ, scan], [WAKES, dawn], [ENDS, dawn + (ENDS - WAKES) * 1000]]);
  const seen = door.reel.after(green);
  const doorTime = cutting([[0, scan - 950], [0.95, scan - 5], [READ - 0.04, scan - 5], [READ, seen], [ENDS, Math.max(seen, next - 60)]]);
  const wait = take.speed(green, dawn, WAKES - READ);
  /** En qué segundo de la escena pasa algo que pasó en la credencial. El número sube apenas pisa del otro lado. */
  const [CROSSES, STEPS] = [crossing, landed].map((time) => WAKES + (time - dawn) / 1000);

  return {
    seconds: ENDS,
    beats: [[0, "night"], [READ, "green"], [WAKES, "dawn"], [CROSSES, "bridge"], [STEPS, "step"], [STEPS + 0.19, "number"]],
    draw(t) {
      night.grow(easeOut(part(t, 0, 0.42)), { x: frame.width / 2, y: frame.height / 2 });
      const rise = (from) => (1 - settle((t - from) / 0.75)) * frame.height * 0.85;
      const hero = easeBoth(part(t, WAKES + 0.15, WAKES + 1.15));
      const drift = part(t, WAKES + 1.15, ENDS);
      const guestAt = pick(
        { x: mix(1050, 1310, hero), y: mix(556 + rise(0.1), 596, hero), height: mix(1010, 1350 + 40 * drift, hero), lean: mix(-2.5, 0, hero), turn: mix(9, 0, hero) },
        { x: mix(-520, 540, easeOut(part(t, WAKES - 0.5, WAKES))), y: mix(1180, 1270, hero), height: mix(1460, 1620 + 50 * drift, hero) },
      );
      const doorAt = pick(
        { x: mix(1576, 2480, easeIn(part(t, WAKES + 0.1, WAKES + 0.7))), y: 556 + rise(0.22), height: 1010, lean: 2.5, turn: -9 },
        { x: mix(540, 1640, easeIn(part(t, WAKES - 0.5, WAKES - 0.02))), y: 1180 + rise(0.1), height: 1460 },
      );
      guest.put(guestAt);
      door.put(doorAt);
      // La moneda es de otra escena: si ya cayó, acá se queda en el instante anterior
      guest.show(Math.min(guestTime(t), coin - 60));
      door.show(doorTime(t));
      verdict.grow(easeOut(part(t, READ - 0.02, READ + 0.44)), doorAt);
      day.element.style.background = rings(take.facts.rings, { x: guestAt.x, y: 104, steps: DAWN_STEPS });
      day.grow(DAWN.curve(part(t, WAKES + 0.16, WAKES + 0.16 + DAWN.seconds)), { x: guestAt.x, y: guestAt.y - 0.18 * guestAt.height });
      for (const [one, two] of [byNight, byVerdict, byDay]) {
        one.draw(t, 0.4);
        two.draw(t, READ + 0.12);
      }
      speed.draw(t, READ + 0.3, WAKES, wait);
    },
  };
}

// ---------- La misma credencial, otra vez: no ----------

export function again(root, { takes, words }, frame) {
  const pick = picker(frame);
  const take = takes.gate;
  const { again: tap, amber } = take.marks;
  const { yes, again: no } = take.facts.colors;
  // Primero lo que pasó, y después quién lo dice: el celular de la puerta, que decide solo. Su «no» cae como un sello. Que el contrato
  // también dice que no se ve en la escena de la terminal
  const [READ, SAYS, STAMPS, ENDS] = pick([0.5, 1.6, 2.5, 3.5], [0.5, 1.4, 2, 3]);
  painted(fill(root), yes.back);
  const verdict = new Wave(root, no.back);
  const shape = pick("wide", "tall");
  const title = new Words(verdict.element, words.once[shape], { ...pick({ x: 104, y: 270, size: 300, width: 1000 }, { x: 80, y: 130, size: 210, width: 920 }), color: no.ink });
  const [stamp, ...above] = [...words.refused[shape]].reverse();
  const who = above.reverse();
  const size = fitted(who, pick(178, 150), pick(1010, 920));
  const top = pick(196, 84);
  const says = new Words(verdict.element, who, { x: pick(104, 80), y: top, size, color: no.ink });
  const door = new Phone(root, take, "gate");
  // En el parado no hay lugar al costado: el sello cae sobre el celular
  const refusal = new Words(root, [stamp], { ...pick({ x: 104, y: top + size * 0.92 * who.length - 30, size: 430 }, { x: 330, y: 1250, size: 520 }), color: "#ac390b" });
  const seen = door.reel.after(amber);
  const time = cutting([[0, tap - READ * 1000], [READ - 0.04, tap - 5], [READ, seen], [ENDS, seen + 2000]]);
  return {
    seconds: ENDS,
    beats: [[READ, "amber"], [STAMPS, "no"]],
    draw(t) {
      const grows = easeOut(part(t, 0, ENDS));
      const at = pick({ x: 1500, y: 622, height: mix(1180, 1250, grows), lean: 3 * (1 - settle(t / 0.5)), turn: -5 }, { x: 540, y: 1220, height: mix(1480, 1560, grows), lean: 3 * (1 - settle(t / 0.5)) });
      door.put(at);
      door.show(time(t));
      verdict.grow(easeOut(part(t, READ - 0.02, READ + 0.36)), at);
      title.draw(t, READ + 0.1, SAYS - 0.12);
      says.draw(t, SAYS);
      const lands = part(t, STAMPS - 0.14, STAMPS);
      refusal.draw(lands > 0 ? 9 : -1, 0);
      Object.assign(refusal.element.style, { transformOrigin: "30% 60%", transform: `scale(${mix(2.4, 1, easeIn(lands))}) rotate(${mix(-14, -4, lands)}deg)`, opacity: String(clamp(lands * 3)) });
      root.style.transform = shake(t, READ, 10) || shake(t, STAMPS, 12);
    },
  };
}

// ---------- La moneda, y la fila de 35 ----------

export function sponsor(root, { takes, words }, frame) {
  const pick = picker(frame);
  const { gate: take, crowd: workshop } = takes;
  const { coin } = take.marks;
  const [OPENS, NIGHTFALL, ENDS] = pick([3, 6, 8.5], [2.5, 4, 5.5]);
  const across = pick(1400, 540);
  painted(fill(root), rings(take.facts.rings, { x: across, y: 104, steps: DAWN_STEPS }));
  const title = new Words(root, words.sponsor[pick("wide", "tall")], { ...pick({ x: 104, y: 345, size: 142, width: 780 }, { x: 80, y: 120, size: 150, width: 920 }), color: INK, accent: "#ac390b" });
  const guest = new Phone(root, take, "guest");
  const gold = new Wave(root, GOLD);
  // La misma gente dos veces, en el mismo lugar: parada en las monedas, y de noche con su credencial encendida
  const page = pick({ width: 1440, height: 810 }, { width: 390, height: 844 });
  const layer = () => {
    const wave = new Wave(root);
    const sheet = add(wave.element, "div");
    sheet.style.cssText = `position: absolute; left: 0; top: 0; width: ${page.width}px; height: ${page.height}px; transform-origin: 0 0`;
    return { wave, sheet };
  };
  const [byDay, byNight] = [layer(), layer()];
  const photo = add(byDay.sheet, "img");
  photo.src = `${workshop.url}/${pick("pool", "pool-phone")}.png`;
  photo.decoding = "sync";
  photo.style.cssText = "width: 100%; height: 100%";
  const lights = new Reel(byNight.sheet, workshop, pick("report", "report-phone"));
  lights.box.style.inset = "0";
  const lit = workshop.marks[pick("report", "report-phone")];
  // La página ya dice que la gente es inventada y la plata, de prueba: encima va lo mismo, en grande
  const note = add(root, "p", "fine");
  note.dataset.pill = "";
  note.style.fontSize = "42px";
  note.textContent = words.replayed;
  /** Cuándo cae la moneda. */
  const PAYS = pick(2, 1.5);
  const starts = coin - (PAYS - 1.3) * 1000;
  const time = cutting([[0, starts], [ENDS, starts + ENDS * 1000]]);
  // Primero, de cerca, cuánto pagó y cuánto le volvió; después, cuántas personas son. La hoja de la página, que asoma abajo, queda afuera
  const camera = pick(
    [[OPENS + 0.3, { x: 1040, y: 560, zoom: 1.95 }], [OPENS + 1.5, { x: 1040, y: 562, zoom: 1.88 }, (k) => k], [OPENS + 2.5, { x: 720, y: 394, zoom: 1.03 }], [ENDS, { x: 720, y: 389, zoom: 1.062 }, (k) => k]],
    [[OPENS + 0.3, { x: 195, y: 440, zoom: 1.1 }], [OPENS + 1.3, { x: 195, y: 400, zoom: 1 }], [ENDS, { x: 195, y: 400, zoom: 1.03 }, (k) => k]],
  );
  // Desde que se ve cuánto pagó: es una repetición, y tiene que leerse junto con la plata
  const told = OPENS + 0.45;
  return {
    seconds: ENDS,
    beats: [[PAYS, "coin"], [OPENS, "gold"], [OPENS + 0.4, "crowd"], [OPENS + pick(2.5, 1.1), "number"], [NIGHTFALL, "night"], ...each(6, NIGHTFALL + 0.5, 0.11, "lights")],
    draw(t) {
      const near = easeBoth(part(t, 0, 1.6));
      // A lo ancho la cámara se acerca a la fuente y a la persona. En el parado el celular va entero, debajo de las palabras.
      const height = pick(mix(1440, 1840, near), mix(1540, 1640, near));
      const y = pick(540 - ((mix(495, 512, near) - 422) * height) / 844, 440 + height / 2);
      guest.put({ x: across, y, height });
      guest.show(time(t));
      title.draw(t, 0.25, OPENS + 0.1);
      const from = { x: across, y: y + ((486 - 422) * height) / 844 };
      gold.grow(easeIn(part(t, OPENS, OPENS + 0.34)), from);

      const look = path(t, camera);
      const scale = Math.max(frame.width / page.width, frame.height / page.height) * look.zoom;
      const left = clamp(frame.width / 2 - look.x * scale, frame.width - page.width * scale, 0);
      const top = clamp(frame.height / 2 - look.y * scale, frame.height - page.height * scale, 0);
      for (const { sheet } of [byDay, byNight]) sheet.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
      byDay.wave.grow(easeOut(part(t, OPENS + 0.3, OPENS + 0.72)), from);
      byNight.wave.grow(easeBoth(part(t, NIGHTFALL, NIGHTFALL + 0.6)), { x: left + page.width * 0.72 * scale, y: top + page.height * 0.6 * scale });
      lights.show(lit + Math.max(0, t - NIGHTFALL - 0.25) * 1000);

      const where = workshop.facts.truth[pick("pool", "pool-phone")];
      // De cerca, ese lugar de la página queda afuera del cuadro: la nota espera arriba a la izquierda, y va a su lugar con la cámara
      const moves = easeBoth(part(t, OPENS + 1.5, OPENS + 2.5));
      // En el parado tapa entero lo que dice la página, que de noche queda un poco más arriba
      const lower = mix(where.y, workshop.facts.truth["report-phone"].y, easeBoth(part(t, NIGHTFALL, NIGHTFALL + 0.6)));
      Object.assign(note.style, pick(
        { left: `${mix(56, left + (where.x - 14) * scale, moves)}px`, top: `${mix(48, top + (where.y + where.height) * scale - note.offsetHeight + 6, moves)}px` },
        { display: "grid", alignContent: "center", left: `${left + where.x * scale - 30}px`, top: `${top + lower * scale - 10}px`, minWidth: `${where.width * scale + 60}px`, minHeight: `${where.height * scale + 20}px` },
      ));
      note.style.visibility = t < told ? "hidden" : "";
      note.style.transform = `scale(${settle((t - told) / 0.5)})`;
    },
  };
}

// ---------- El voto se dobla, se enciende y sube ----------

export function vote(root, { art, takes, words }, frame) {
  const pick = picker(frame);
  const take = takes.vote;
  const { asked, flag, cast, up } = take.marks;
  const [FLAG, CAST, BORN, UP, ENDS] = pick([1, 2, 3.85, 5, 8], [0.7, 1.25, 2.45, 3, 5]);
  const at = pick({ x: 1430, y: 556 }, { x: 540, y: 1235 });
  sky(root, art);
  const dusk = painted(fill(root), rings(take.facts.rings, { x: at.x, y: 108, steps: DUSK_STEPS }));
  const title = new Words(root, words.vote.wide, { ...pick({ x: 104, y: 380, size: 184, width: 940 }, { x: 80, y: 80, size: 172, width: 740 }), accent: "#ffc766" });
  const phone = new Phone(root, take, "guest");
  const speed = new Speed(root, pick({ x: 1660, y: 70 }, { x: 850, y: 110 }));
  /** Hasta acá se dobla y nace el farol, a su paso. Después el celular arma la prueba y la red la cuenta: esa espera se acelera. */
  const born = cast + (BORN - CAST) * 1000;
  const time = cutting([[0, Math.max(asked, flag - FLAG * 1000)], [FLAG, flag], [CAST - 0.45, cast - 450], [CAST, cast], [BORN, born], [UP, up], [ENDS, up + (ENDS - UP) * pick(1000, 1250)]]);
  /** Lo que tarda en hacerse de noche. */
  const FALLS = pick(2.6, 2.1);
  return {
    seconds: ENDS,
    beats: [[0, "dusk"], [FLAG, "tap"], [CAST, "tap"], [BORN, "wait"], [UP, "lantern"]],
    fades: [[UP, Math.min(ENDS, UP + FALLS)]],
    draw(t) {
      const rise = (1 - settle(t / 0.7)) * frame.height * 0.7;
      const follow = easeBoth(part(t, UP - 0.2, UP + 1.6));
      // A lo ancho el celular se ve entero hasta que se toca Votar, y recién ahí se acerca
      const near = easeBoth(part(t, CAST + 0.1, CAST + 1.3));
      phone.put({ x: at.x, y: rise + pick(mix(556, 642, near), at.y + 40 * follow), height: pick(mix(1040, 1250, near), mix(1520, 1640, follow)), turn: pick(-5, 0) });
      phone.show(time(t));
      dusk.style.opacity = String(1 - easeBoth(part(t, UP, UP + FALLS)));
      title.draw(t, 0.4);
      speed.draw(t, BORN, UP, take.speed(born, up, UP - BORN));
    },
  };
}

// ---------- La credencial se enciende, y le cae la medalla ----------

/** A qué distancia del borde del cuadro van las lámparas, y cuánto hay de una a la que sigue. */
const LAMPS = { inset: 30, every: 58 };

/** Dónde va cada lámpara del marco, dando la vuelta. */
function lampsAround({ width, height }) {
  const { inset, every } = LAMPS;
  const [across, down] = [width - 2 * inset, height - 2 * inset];
  const [columns, rows] = [across, down].map((side) => Math.round(side / every));
  const along = (count, place) => Array.from({ length: count }, (_, i) => place(i / count));
  return [
    ...along(columns, (k) => ({ x: inset + across * k, y: inset })),
    ...along(rows, (k) => ({ x: width - inset, y: inset + down * k })),
    ...along(columns, (k) => ({ x: width - inset - across * k, y: height - inset })),
    ...along(rows, (k) => ({ x: inset, y: height - inset - down * k })),
  ];
}
const LAMP = '<svg viewBox="-30 -30 60 60"><circle r="28" fill="#ff9a3c" opacity=".2"/><circle r="17" fill="#ffc766" opacity=".5"/><circle r="10" fill="#fff4dc"/></svg>';
/** Lo que se ve de la pantalla de la puerta: que leyó, y a quién. Más abajo hay otra cuenta, que acá no viene al caso. */
const VERDICT = { width: 390, height: 432 };

/** La curva con la que cae en la app (components/badge/drop.ts): cubic-bezier(0.5, 0, 0.9, 0.55). */
function drops(k) {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (1.5 * (1 - middle) ** 2 * middle + 2.7 * (1 - middle) * middle ** 2 + middle ** 3 < k) low = middle;
    else high = middle;
  }
  return 1.65 * (1 - low) * low ** 2 + low ** 3;
}

export function badge(root, { art, takes, words }, frame) {
  const pick = picker(frame);
  const { width, height } = frame;
  const { badge: take, gate: before } = takes;
  const { lit, falls, hit } = take.marks;
  const { medal, deep, drawing } = take.facts;
  const [far = NIGHT, middle = far, near = middle, hot = near] = take.facts.sky;
  // La puerta la leyó, y con eso se enciende: la ola de luz, las lámparas y el número. Silencio. La medalla pega más grande que el celular
  // y no se mueve más: lo que se va es lo otro
  const [LIT, HIT, OPENS, ENDS] = pick([0.7, 2.7, 4.2, 5.7], [0.5, 2.1, 3.6, 4.6]);
  const FALLS = HIT - (hit - falls) / 1000;
  const at = pick({ x: 1376, y: 540 }, { x: 540, y: 1240 });
  /** Con el golpe tiembla todo menos la medalla: es oro, y lo que cede es lo demás. Como en la app. */
  const world = fill(root);

  sky(world, art);
  // Al encenderse la credencial, lo de alrededor se apaga: la noche del farol se va
  const dark = painted(fill(world), far);
  // El resplandor de su hora, que sale de atrás de la credencial, con sus rayos
  const glow = painted(fill(world), `radial-gradient(circle at ${at.x}px ${at.y}px, ${hot} 0, ${near} ${height * pick(0.52, 0.3)}px, ${middle} ${height * pick(1.02, 0.56)}px, ${far} ${height * pick(1.6, 0.9)}px)`);
  const beams = add(world, "i", "beams");
  Object.assign(beams.style, { left: `${at.x}px`, top: `${at.y}px` });
  // El destello va atrás del celular: adelante lavaría la medalla justo cuando pega
  const flash = painted(fill(world), `radial-gradient(circle at ${at.x}px ${at.y}px, rgba(255, 246, 224, 0.98), rgba(255, 214, 130, 0.5) 30%, rgba(255, 190, 90, 0) 68%)`);
  // El cielo de la ventana es el de la app, y sale de la medalla
  const opening = new Wave(world);
  const [inner, outer] = [height * pick(0.62, 0.34), height * pick(1.12, 0.56)];
  opening.element.style.background = `repeating-conic-gradient(from -4.5deg at ${at.x}px ${at.y}px, rgba(255, 255, 255, 0.07) 0 8.9deg, transparent 9.1deg 17.9deg, rgba(255, 255, 255, 0.07) 18deg), radial-gradient(circle at ${at.x}px ${at.y}px, ${deep[2]} 0 ${inner}px, ${deep[1]} ${inner + 2}px ${outer}px, ${deep[0]} ${outer + 2}px)`;
  const lamps = lampsAround(frame).map((place, i) => {
    const element = add(world, "i", "lamp", LAMP);
    Object.assign(element.style, { left: `${place.x}px`, top: `${place.y}px` });
    return { element, i, away: Math.hypot(place.x - at.x, place.y - at.y) };
  });

  const phone = new Phone(world, take, "guest");
  const veil = add(phone.element, "i", "veil");
  const door = add(world, "div", "verdict");
  Object.assign(door.style, { width: `${VERDICT.width}px`, height: `${VERDICT.height}px` });
  const verdict = new Reel(door, before, "gate");
  Object.assign(verdict.box.style, { width: "390px", height: "844px" });
  // El dedo ya se fue
  verdict.touch(0, false);

  // La medalla es la de la página, con el número de esa persona, y va suelta: no vive en el celular
  const size = pick(960, 900);
  const struck = add(root, "i", "struck", drawing);
  Object.assign(struck.style, { left: `${at.x - size / 2}px`, top: `${at.y - size / 2}px`, width: `${size}px`, height: `${size}px` });
  const sheen = add(add(struck, "i", "struck-shine"), "i");
  const shape = pick("wide", "tall");
  const said = (lines, wanted) => {
    const fits = fitted(lines, wanted, pick(740, 890));
    return new Words(root, lines, { ...pick({ x: 104, y: 540 - fits * 0.48 * lines.length }, { x: 80, y: 92 }), size: fits, accent: GOLD });
  };
  const [there, kept] = [said(words.youWereThere[shape], pick(280, 200)), said(words.onStellar[shape], pick(260, 230))];

  // La película espera apagada, se enciende, y se para justo antes de la caída. Salta al golpe, y al irse el celular vuelve a ese
  // instante: así la medalla es una sola. El rato en que la credencial está encendida y quieta se corta
  const [dusk, still] = [phone.reel.after(lit), falls - 30];
  const CUT = FALLS - 0.1;
  const time = cutting([
    [LIT, dusk], [CUT, dusk + (CUT - LIT) * pick(1000, 1400)], [CUT, still - 100], [FALLS, still], [HIT, still],
    [HIT, hit], [HIT + 0.9, hit + 900], [OPENS, hit + 900], [OPENS, still],
  ]);
  /** El celular con la medalla de su pantalla en ese lugar del cuadro. */
  const aimed = (tall) => ({ x: at.x - ((medal.x + medal.width / 2 - 195) * tall) / 844, y: at.y - ((medal.y + medal.height / 2 - 422) * tall) / 844, height: tall });
  // Empieza donde lo dejó el farol, y la cámara se acerca mientras cae
  const closer = aimed(pick(1760, 1560));
  const camera = [[0, pick({ x: 1430, y: 642, height: 1250 }, { x: 540, y: 1275, height: 1640 })], [HIT - 0.45, aimed(pick(1340, 1500))], [HIT, closer, easeIn], [ENDS, { ...closer, height: closer.height * 1.03 }, (k) => k]];

  return {
    seconds: ENDS,
    beats: [[0, "door"], [LIT, "ignite"], [HIT, "strike"], [OPENS, "opens"]],
    fades: [[LIT, FALLS], [HIT, HIT + 0.6]],
    draw(t) {
      // Lo que dijo la puerta se mete en la credencial, y ahí se enciende
      const enters = easeIn(part(t, LIT - 0.25, LIT + 0.02));
      // Siempre el mismo cuadro. Se lo pide recién acá: al armar la escena las fotos todavía están guardadas
      verdict.show(before.marks.green + 250);
      const doorAt = pick({ x: 510, y: 540, scale: 1.86 }, { x: 540, y: 640, scale: 2.1 });
      const [x, y] = [mix(doorAt.x, at.x, enters), mix(doorAt.y, at.y, enters)];
      door.style.visibility = enters < 1 ? "" : "hidden";
      door.style.transform = `translate(${x}px, ${y}px) rotate(${mix(-3, 8, enters)}deg) scale(${doorAt.scale * mix(1, 0.12, enters) * mix(0.82, 1, settle(t / 0.4))}) translate(-50%, -50%)`;

      // Con el cielo de la ventana se cae todo, menos la medalla
      const gone = easeIn(part(t, OPENS, OPENS + 0.42)) * height * 1.5;
      const place = path(t, camera);
      phone.put({ ...place, y: place.y + gone, turn: pick(-5, 0) * (1 - easeBoth(part(t, 0.3, HIT - 0.3))) });
      phone.show(time(t));
      // El velo de la app: mientras cae, y para que la credencial espere apagada. En el golpe ya está filmado
      veil.style.opacity = String(t < FALLS ? 0.8 * (1 - part(t, LIT, LIT + 0.12)) : t < HIT ? 0.72 * easeIn(part(t, FALLS, HIT)) : t < OPENS ? 0 : 0.72);
      const down = drops(part(t, FALLS, HIT));
      struck.style.visibility = t < FALLS ? "hidden" : "";
      struck.style.transform = `translate(${-0.1 * width * (1 - down)}px, ${-(at.y + size * 0.9) * (1 - down)}px) rotate(${-250 * (1 - down)}deg) scale(${mix(1.5, 1, down) * (1 + 0.02 * part(t, HIT, ENDS))})`;
      // Le cruza un brillo cuando pega, y otro cuando queda sola
      const shines = t < OPENS ? HIT + 0.26 : OPENS + 0.36;
      sheen.style.transform = `translateX(${mix(-75, 75, easeBoth(part(t, shines, shines + 0.62)))}%)`;

      const age = t - HIT;
      // La luz: se prende con la credencial, contiene la respiración mientras cae, y con el golpe sale toda junta
      const light = path(t, [[LIT, 0], [LIT + 0.35, 0.62, easeOut], [HIT - 0.5, 0.5], [HIT - 0.04, 0.12, easeOut], [HIT, 1, (k) => k], [HIT + 0.7, 0.86]]);
      dark.style.opacity = String(easeBoth(part(t, 0, LIT)));
      glow.style.opacity = String(light);
      beams.style.opacity = String(light);
      beams.style.transform = `rotate(${t * 5 + 26 * easeOut(clamp(age / 1.4))}deg)`;
      flash.style.opacity = String(age < 0 ? 0 : 0.95 * (1 - part(age, 0.03, 0.42)) ** 2);

      // Las lámparas se prenden desde la medalla para afuera, después se turnan, y con el cielo nuevo se apagan en el mismo orden
      for (const { element, i, away } of lamps) {
        const reached = away / 5200;
        const since = age - reached;
        const on = since < 0 ? 0 : 0.72 + 0.28 * Math.cos(Math.PI * (Math.floor(t * 4) + i)) + 0.6 * Math.exp(-since * 5);
        element.style.opacity = String(clamp(0.13 * part(t, LIT, LIT + 0.3) + on) * (1 - part(t - OPENS - reached, 0, 0.08)));
        element.style.transform = `scale(${since < 0 ? 0.62 : 0.86 + 0.5 * Math.exp(-since * 7)})`;
      }

      opening.grow(easeBoth(part(t, OPENS - 0.02, OPENS + 0.5)), at);
      // Primero se mira la medalla. La última palabra cae con la nota
      there.draw(t, HIT + 0.46 - 0.125 * (there.words.length - 1), OPENS - 0.2, 0.125);
      kept.draw(t, OPENS + 0.08);
      world.style.transform = shake(t, HIT, 17);
    },
  };
}

// ---------- La pared: el día entero otra vez ----------

export function wall(root, { takes, words }, frame) {
  const take = takes.wall;
  const { doors, over, columns = over, lined = over } = take.marks;
  // Entra la gente, el día se acelera hasta que cierra la votación, los votos se acomodan en columnas, y corta a la foto del final.
  // En un día sin votación se acelera hasta la foto.
  const CLOSES = 6;
  const [RUNS, COUNTS, LINED, ENDS] = [2, columns < over ? 4 : CLOSES, columns < over ? 5.6 : CLOSES, 8.5];
  const screen = new Screen(root, take, "wall");
  const { width, height } = screen.reel.view;
  /**
   * Desde la esquina del número hasta la línea del día. Una ficha entra entera o, si está al costado de la isla, no entra. Al
   * acercarse, el número no se mueve de su esquina.
   */
  const framed = ({ hole, panels }, closer = 1) => {
    const beside = panels.filter(({ x }) => x > hole.x + hole.width * 0.9).map(({ x }) => x - 10);
    const below = panels.filter((panel) => panel.width > width / 2).map(({ y }) => y - 10);
    const across = Math.min(width, ...beside, (Math.min(height, ...below) * frame.width) / frame.height) / closer;
    return { x: across / 2, y: (across * frame.height) / frame.width / 2, zoom: width / across };
  };
  const { during, over: ended } = take.facts;
  const camera = [[0, framed(during)], [CLOSES, framed(during)], [CLOSES, framed(ended)], [ENDS, framed(ended, 1.04)]];
  const dark = painted(fill(root), "linear-gradient(0deg, rgba(5, 11, 24, 0.94), rgba(5, 11, 24, 0.7) 24%, rgba(5, 11, 24, 0) 46%)");
  const title = new Words(root, words.day.wide, { x: 96, y: 700, size: 164 });
  // Debajo de la hora del evento, que es lo que corre
  const speed = new Speed(root, { x: 38, y: 478 });
  const ran = doors + 200 + RUNS * 1000;
  const time = cutting([[0, doors + 200], [RUNS, ran], [COUNTS, columns], [LINED, lined], [CLOSES, lined + (CLOSES - LINED) * 1000], [CLOSES, over], [ENDS, over + (ENDS - CLOSES) * 1000]]);
  /** Cuánto se acelera cada tramo, en el reloj de la página: el día otra vez ya es un día en un minuto. */
  const [rushed, counting] = [(columns - ran) / 1000 / (COUNTS - RUNS), (lined - columns) / 1000 / (LINED - COUNTS)];
  return {
    seconds: ENDS,
    beats: [[0, "space"], [RUNS, "rush"], ...(COUNTS < CLOSES ? [[COUNTS, "columns"]] : []), [CLOSES, "hit"]],
    draw(t) {
      screen.look(path(t, camera), frame);
      screen.show(time(t));
      dark.style.opacity = String(1 - part(t, RUNS - 0.2, RUNS + 0.4));
      title.draw(t, 0.25, RUNS);
      if (t < COUNTS) speed.draw(t, RUNS, COUNTS, rushed);
      else speed.draw(t, COUNTS, LINED, counting);
    },
  };
}

// ---------- La carrera, en la terminal ----------

/** Lo que contestó el contrato en una línea de pnpm race: "Table one: REFUSED, AlreadyCheckedIn (#4), in ledger 6475688". */
function answerIn(line) {
  const [, table, answer, why, ledger] = /^\s*(Table \w+): (ACCEPTED|REFUSED)(?:, (.+?))?, in (ledger \d+)/.exec(line) ?? [];
  return answer && { table, answer, why, ledger };
}

export function race(root, { art, takes, words }) {
  const { lines, took } = takes.race.facts;
  sky(root, art);
  const box = add(root, "div", "terminal", "<header><i></i><i></i><i></i></header><div><pre></pre></div>");
  const title = new Words(root, words.check.wide, { x: 104, y: 78, size: 140 });
  const HEIGHT = 700;
  Object.assign(box.style, { left: "104px", top: "290px", width: "1712px", height: `${HEIGHT}px` });
  const sheet = box.querySelector("pre");
  const asked = add(sheet, "span");
  asked.dataset.kind = "asked";
  const rows = lines.map(({ t, line }) => {
    const element = add(sheet, "span");
    element.textContent = line || " ";
    element.dataset.kind = answerIn(line)?.answer ?? (/https:/.test(line) ? "link" : "");
    return { element, t };
  });
  // Las dos respuestas de la puerta, una que pasó y otra que no, con los colores del veredicto en la app
  const { yes, again: no } = takes.gate.facts.colors;
  const answers = lines.map(({ line }) => answerIn(line)).filter(Boolean).slice(0, 2);
  const panels = answers.map(({ table, answer, why, ledger }) => {
    const panel = add(root, "div", "answer", `<p>${table}</p><b>${answer}</b><p>${[why, ledger].filter(Boolean).join("<br>")}</p>`);
    const { back, ink } = answer === "ACCEPTED" ? yes : no;
    Object.assign(panel.style, { background: back, color: ink });
    return panel;
  });
  const speed = new Speed(root, { x: 1640, y: 318 });
  const [TYPED, DONE, FIRST, EACH] = [0.5, 2.1, 2.5, 0.5];
  return {
    seconds: 5.5,
    beats: [[0.1, "keys"], ...answers.map(({ answer }, i) => [FIRST + i * EACH, answer === "ACCEPTED" ? "green" : "amber"])],
    draw(t) {
      const typed = "pnpm race".slice(0, Math.round(part(t, 0.1, TYPED) * 9));
      asked.textContent = `$ ${typed}${t < TYPED && Math.floor(t * 4) % 2 === 0 ? "█" : ""}`;
      const now = part(t, TYPED, DONE) * took;
      let bottom = 0;
      for (const { element, t: at } of rows) {
        const isOut = t > TYPED && at <= now;
        element.style.display = isOut ? "" : "none";
        if (isOut) bottom = element.offsetTop + element.offsetHeight;
      }
      // Como en cualquier terminal, lo nuevo empuja a lo viejo para arriba
      sheet.style.transform = `translateY(${-Math.max(0, bottom - HEIGHT + 120)}px)`;
      title.draw(t, 0.1);
      speed.draw(t, TYPED, DONE, took / 1000 / (DONE - TYPED));
      box.style.transform = `translateY(${(1 - settle(t / 0.6)) * 500}px)`;
      panels.forEach((panel, i) => {
        const comes = settle((t - FIRST + 0.1 - i * EACH) / 0.55);
        panel.style.visibility = comes > 0 ? "" : "hidden";
        panel.style.transform = `translate(${104 + i * 868}px, ${1130 - 660 * comes}px) rotate(${(1 - clamp(comes)) * (i ? 7 : -7)}deg)`;
      });
      box.style.opacity = String(1 - 0.55 * part(t, DONE + 0.3, DONE + 0.8));
    },
  };
}

// ---------- La marca ----------

export function end(root, { art, words }, frame) {
  const pick = picker(frame);
  const { width, height } = frame;
  sky(root, art);
  const mark = new Mark(root, art);
  const size = pick(250, 220);
  const middle = height * pick(0.36, 0.38);
  const name = add(root, "p", "name", "Rumbo");
  name.style.fontSize = `${size}px`;
  const promise = new Words(root, words.whole[pick("wide", "tall")], { x: width / 2, y: height * pick(0.565, 0.51), size: pick(104, 116), align: "center" });
  const lines = [[words.address, 2, pick(58, 56), "#f4efe6"], [words.built, 2.2, pick(50, 44), "#c9d3e0"]].map(([text, from, fontSize, color], i) => {
    const element = add(root, "p", "fine");
    element.textContent = text;
    Object.assign(element.style, { left: "0", width: `${width}px`, textAlign: "center", top: `${height * pick(0.755, 0.69) + i * 92}px`, fontSize: `${fontSize}px`, color });
    return { element, from };
  });
  return {
    seconds: pick(4.5, 3.5),
    beats: [[0, "needle"], [LANDS, "hit"], [1.2, "logo"], [1.5, "text"], [2, "text"], [2.5, "rest"]],
    draw(t) {
      const goes = easeBoth(part(t, 1.0, 1.5));
      const [half, gap] = [size * 0.47, size * 0.47 * 2.24];
      const left = (width - gap - name.offsetWidth) / 2;
      mark.spin(t);
      mark.put({ x: mix(width / 2, left + half, goes), y: mix(height * 0.48, middle, goes), rx: mix(pick(240, 270), half, goes) });
      const comes = settle(Math.max(0, t - 1.2) / 0.6);
      Object.assign(name.style, { left: `${left + gap}px`, top: `${middle - size * 0.57}px`, transform: `translateX(${(1 - comes) * -120}px)`, opacity: String(part(t, 1.2, 1.4)) });
      promise.draw(t, 1.5);
      for (const { element, from } of lines) {
        element.style.opacity = String(part(t, from, from + 0.25));
        element.style.transform = `translateY(${(1 - settle(Math.max(0, t - from) / 0.6)) * 40}px)`;
      }
      root.style.transform = shake(t, LANDS, 7);
    },
  };
}

// ---------- El bucle del README: los tres celulares a la vez ----------

/** El último rato se funde con el principio: así vuelve a empezar sin que se note. */
const LOOP = { seconds: 12, fades: 0.7 };

export function phones(root, { art, takes }, { width, height }) {
  const take = takes.gate;
  const { scan, green, dawn, inside, again: tap, amber, coin, counted } = take.marks;
  const [READ, WAKES, AGAIN, FALLS] = [1.3, 2.3, 6.1, 7.5];
  const ARRIVED = WAKES + (inside - dawn) / 1000;
  /** La moneda tarda esto en llegar a la persona: ahí sube el número de quien auspicia. */
  const LANDS_AT = FALLS + 1.35;
  const table = () => {
    const layer = sky(root, art);
    const three = ["guest", "gate", "pool"].map((name) => new Phone(layer, take, name));
    three.forEach((phone, i) => phone.put({ x: width * (0.5 + (i - 1) * 0.325), y: height * 0.52, height: height * 0.885 }));
    return { layer, reels: three.map(({ reel }) => reel), draw: (t) => three.forEach((phone, i) => phone.show(times[i](t))) };
  };
  const [now, next] = [table(), table()];
  const [, door, pool] = now.reels;
  /** Lo que muestra cada celular, de izquierda a derecha. Las esperas se acortan, y se dice cuánto. */
  const times = [
    cutting([[0, scan - 1000], [READ, scan], [WAKES, dawn], [ARRIVED, inside], [FALLS, coin - 60], [LOOP.seconds, coin - 60 + (LOOP.seconds - FALLS) * 1000]]),
    cutting([[0, scan - 1250], [READ, scan - 5], [READ + 0.05, door.after(green)], [AGAIN, tap - 5], [AGAIN + 0.05, door.after(amber)], [LOOP.seconds, amber + 2300]]),
    cutting([[0, pool.times[0]], [LANDS_AT, counted - 60], [LOOP.seconds, counted - 60 + (LOOP.seconds - LANDS_AT) * 1000]]),
  ];
  const waits = [[READ + 0.25, WAKES, take.speed(green, dawn, WAKES - READ)], [ARRIVED, FALLS, take.speed(inside, coin, FALLS - ARRIVED)]];
  const speed = new Speed(root, { x: 0, y: 9 });
  speed.element.style.zoom = "0.52";
  return {
    seconds: LOOP.seconds,
    draw(t) {
      now.draw(t);
      const back = part(t, LOOP.seconds - LOOP.fades, LOOP.seconds);
      next.layer.style.opacity = String(easeBoth(back));
      if (back > 0) next.draw(0);
      const wait = waits.find(([from, to]) => t >= from && t < to);
      speed.element.style.left = `${width / 2 / 0.52 - 75}px`;
      speed.draw(t, ...(wait ?? [0, 0, 0]));
    },
  };
}
