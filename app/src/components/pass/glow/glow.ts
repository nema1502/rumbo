// La credencial del final, encendida: toma la que ya está dibujada en la página (GlowCard.tsx) y le pone la luz de la placa de video.
// Se prende con una ola que sale del centro, y después se queda quieta hasta que alguien la inclina o le cambia el acabado. No sabe
// nada de React ni del servidor.
import { ACCENTS } from "@/world/flat/palette.ts";
import type { WorldLook } from "@/world/types.ts";
import { isStill } from "@/components/scene/camera.ts";
import type { Glow } from "../day.ts";
import { ART } from "./art.glsl.ts";
import { HALO } from "./halo.glsl.ts";
import { FINISHES, type Dress } from "./finish.ts";
import { CARD, DIAL, ISLE, NEEDLE, numberSize } from "./layout.ts";
import { followLean } from "./lean.ts";
import { climbing, stillOf, type Moment } from "./moments.ts";
import { openPane, type Pane, type Uniform } from "./pane.ts";
import { pictureOf } from "./picture.ts";
import { RELIEF_MARGIN, reliefOf, type Relief } from "./relief.ts";
import { Spring, glide } from "./spring.ts";
import { angleOf } from "./turn.ts";

export interface GlowOptions {
  look: WorldLook;
  /** El acabado con el que abre (finish.ts). */
  dress: Dress;
  /** Con cuántas personas adentro llegó. Null si no se sabe. */
  place: number | null;
  glow: Glow;
}

export interface GlowPaint {
  /** Pinta las dos luces a cualquier tamaño, sin tocar lo que se ve: lo usa la imagen para compartir. `moment`: si no van quietas. */
  at(size: { width: number; height: number; density: number }, card: { x: number; y: number; width: number }, moment?: Moment): { halo: HTMLCanvasElement; art: HTMLCanvasElement; bleed: number };
  /** Deja los lienzos como estaban. */
  restore(): void;
}

export interface GlowHandle extends GlowPaint {
  /** La misma luz en dos lienzos sueltos: el video (film.ts) pinta ahí, y la de la página sigue a la vista. */
  copy(): (Pick<GlowPaint, "at"> & { close(): void }) | null;
  /** Trae lo que le falta para ese acabado: su isla, ya dibujada en la página. */
  prepare(dress: Dress): Promise<void>;
  /** La credencial empezó a dar la vuelta (turn.ts): la luz se junta en el medio y la acompaña. */
  follow(spin: Animation): void;
  /** Le cambia el acabado, y la prende de nuevo desde el centro. */
  wear(dress: Dress): void;
  /** Si está quieta: lo que cuesta, se hace en ese momento. */
  isResting(): boolean;
  /** Algo le pegó: las luces prendidas crecen de golpe, y se asientan solas. */
  strike(): void;
  close(): void;
}

/** Cuánto se inclina, en grados, con el dedo en el borde. */
export const MOST_LEAN = 13;
/** Lo que el arte se sale de la credencial, en trescientosavos: la isla es más ancha que ella. */
export const BLEED = 28;
/** Con cuánta fuerza crecen las luces con un golpe: llegan a un cuarto más. */
const STRUCK = 4.5;
const WAVE_MS = 1100;
/** El número cae un poco después de que se hizo la luz. */
const STAMP_AT_MS = 420;
/** En una pantalla grande la luz no necesita más puntos que estos: son formas grandes y planas. */
const MOST_POINTS = 2_200_000;

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const rgbs = (hexes: readonly string[]): number[] => hexes.flatMap(rgb);

/** Los tonos que entran en el espejo del número (art.glsl.ts). */
const MIRROR_TONES = 9;

function colorsOf(look: WorldLook, { finish, sky, metal, stamp, mirror, middle }: Dress): Record<string, Uniform> {
  const { accent, accentDark, accentLight } = ACCENTS[look.accent];
  const tones = Array.from({ length: MIRROR_TONES }, (_, i) => mirror?.[Math.min(i, mirror.length - 1)] ?? ([1, stamp[1]] as const));
  return {
    uMirror: rgbs(tones.map(([, color]) => color)), uMirrorAt: tones.map(([at]) => at), uMiddle: [middle.y, middle.disc, middle.rings],
    uAccent: rgbs([accentDark[0], accent[0], accentLight[0]]), uGold: rgbs(metal), uStampInk: rgbs(stamp),
    uRest: rgb(sky[0]!), uSky: rgbs(sky), uPoint: rgbs(["#f0642f", "#c0400f"]), uTail: rgbs(["#2a4468", "#12233b"]),
    uDeep: rgb("#16264a"), uOrbit: Number(look.theme === "orbit"), uFinish: FINISHES.indexOf(finish),
  };
}

/** Dónde va cada cosa, con la credencial de ese ancho. */
function placesOf(width: number, relief: Engraved | null, stamp: number, { middle }: Dress): Record<string, Uniform> {
  const unit = width / CARD.width;
  // El relieve se hace una vez, y cada acabado lo lleva a su tamaño
  const size = relief ? (stamp * unit * numberSize(relief.digits, middle)) / numberSize(relief.digits, DIAL) : 0;
  const [w, h] = relief ? [relief.width * size, relief.height * size] : [0, 0];
  return {
    uHalf: [(CARD.width / 2) * unit, (CARD.height / 2) * unit], uRound: CARD.round * unit,
    uIsle: [ISLE.x * unit, ISLE.y * unit, ISLE.width * unit, ISLE.height * unit],
    uDigits: [-w / 2, middle.number * unit - h / 2, w, h], uCast: [relief?.height ?? 1, RELIEF_MARGIN], uStamp: stamp,
  };
}

/** `root` es la pantalla entera del final. Null si este celular no puede: queda el marco quieto. */
export async function mountGlow(root: HTMLElement, options: GlowOptions): Promise<GlowHandle | null> {
  const find = <E extends Element>(name: string) => root.querySelector<E>(name)!;
  const card = find<HTMLElement>(".glow-card");
  const [haloCanvas, artCanvas] = [find<HTMLCanvasElement>(".glow-halo"), find<HTMLCanvasElement>(".glow-art")];
  const halo = openPane(haloCanvas, HALO);
  const art = halo && openPane(artCanvas, ART);
  if (!halo || !art) return null;

  const { look, glow, place } = options;
  let { dress } = options;
  let density = Math.min(2, devicePixelRatio);
  /** La isla de día y la del eclipse, cada una dibujada la primera vez que hace falta. */
  const isles = new Map<Dress["isle"], HTMLImageElement>();
  const prepare = async ({ isle }: Dress) => {
    if (isles.has(isle)) return;
    isles.set(isle, await pictureOf(find<SVGSVGElement>(`.glow-isle[data-light="${isle}"] svg`), ISLE.width * (card.offsetWidth / CARD.width) * density));
  };
  await prepare(dress);
  const relief = place === null ? null : await engrave(find(".glow-number"), String(place), density);
  const paint = (halo: Pane, art: Pane) => {
    art.picture("uIsland", isles.get(dress.isle)!);
    for (const pane of [halo, art]) pane.set(colorsOf(look, dress));
  };
  const open = (halo: Pane, art: Pane) => {
    if (relief) art.picture("uNumber", relief.picture);
    paint(halo, art);
  };
  open(halo, art);

  const lights = glow.map((value) => Object.assign(new Spring(value > 0 ? 0.3 : 0, 70, 0.45), { target: value }));
  const lamps = climbing();
  const lean = [new Spring(0, 150, 0.42), new Spring(0, 150, 0.42)] as const;
  const stamp = Object.assign(new Spring(2.1, 250, 0.3), { target: 1, velocity: -3 });
  let startedAt = performance.now();
  /** La vuelta que está dando, y si ya cambió. */
  let spin: Animation | null = null;
  let isLeaving = false;
  /** Lo que hay afuera de la ola mientras pasa: el cielo de la que tenía. */
  let before = dress.sky[0];
  if (isStill()) for (const spring of [...lights, stamp]) spring.value = spring.target;

  const fit = () => {
    const [wide, tall] = [root.clientWidth, root.clientHeight];
    const unit = card.offsetWidth / CARD.width;
    halo.size(wide, tall, Math.min(density, Math.sqrt(MOST_POINTS / (wide * tall))));
    art.size(artCanvas.offsetWidth, artCanvas.offsetHeight, density);
    const { left, top, width, height } = card.parentElement!.getBoundingClientRect();
    const from = root.getBoundingClientRect();
    const [x, y] = [left - from.left + width / 2, top - from.top + height / 2];
    // Hasta dónde llegan las puntas de la rosa: el lugar que hay entre el aro y el borde de la pantalla.
    const room = [Math.min(x, wide - x) - card.offsetWidth / 2, Math.min(y, tall - y) - card.offsetHeight / 2];
    halo.set({ uAt: [x, y], uRoom: room.map((free) => Math.max(14, Math.min(free / unit - 25, 120)) * unit) });
    art.set({ uAt: [artCanvas.offsetWidth / 2, artCanvas.offsetHeight / 2] });
  };

  const draw = (now: number) => {
    const [x, y] = [lean[0].value, lean[1].value];
    card.style.transform = x === 0 && y === 0 ? "" : `rotateX(${(-y * MOST_LEAN).toFixed(2)}deg) rotateY(${(x * MOST_LEAN).toFixed(2)}deg)`;
    const angle = angleOf(spin);
    const turned = (angle * Math.PI) / 180;
    // Al salir, la luz se junta en el medio, y llega cuando la credencial está de canto
    const kept = isLeaving ? Math.max(0, 1 - angle / 90) ** 2 : 1;
    const passed = isStill() ? 1 : Math.max(0, Math.min(1, (now - startedAt) / WAVE_MS));
    const moving = {
      ...placesOf(card.offsetWidth, relief, stamp.value, dress),
      uLight: [dress.lamp[0] + x * 1.15 + Math.sin(turned) * 0.9, dress.lamp[1] + y * 1.15], uTilt: [x, y], uBack: Number(angle > 90 && angle < 270), uRest: rgb(passed < 1 ? before : dress.sky[0]), uFacing: Math.max(0.04, Math.abs(Math.cos(turned))), uGlow: lamps(lights),
      uWave: glide(passed) * kept * Math.hypot(root.clientWidth, root.clientHeight), uFront: isLeaving ? 0.35 : (1 - passed) ** 2,
      uNeedle: ((NEEDLE.turn + x * 26 - y * 10) * Math.PI) / 180,
    };
    for (const pane of [halo, art]) {
      pane.set(moving);
      pane.draw();
    }
    return passed < 1 || angle < 360;
  };

  // ---------- Cada cuadro ----------

  let ticking = 0;
  let last = 0;
  let slow = 0;
  const frame = (now: number) => {
    // Si no llega, baja la nitidez de la luz: primero que se mueva bien. Las letras no dependen de esto.
    slow = last > 0 && now - last > 21 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 14 && density > 1) {
      [density, slow] = [Math.max(1, density * 0.75), 0];
      fit();
    }
    const seconds = last > 0 ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const isFalling = now - startedAt >= STAMP_AT_MS && stamp.step(seconds);
    const isMoving = [...lights, ...lean].map((spring) => spring.step(seconds)).includes(true);
    const isWaving = draw(now);
    ticking = isWaving || isFalling || isMoving ? requestAnimationFrame(frame) : 0;
    if (ticking === 0) last = 0;
  };
  const wake = () => (ticking ||= requestAnimationFrame(frame));

  const stop = new AbortController();
  followLean(card, ([x, y]) => {
    if (isStill()) return;
    [lean[0].target, lean[1].target] = [x, y];
    wake();
  }, stop.signal);
  const resized = new ResizeObserver(() => (fit(), draw(performance.now())));
  resized.observe(root);
  // Si la placa suelta los lienzos, queda el marco quieto de siempre.
  for (const canvas of [haloCanvas, artCanvas]) canvas.addEventListener("webglcontextlost", () => delete root.dataset.lit, { signal: stop.signal });

  fit();
  root.dataset.lit = "";
  wake();

  const restore = () => {
    fit();
    draw(performance.now());
  };
  return {
    prepare,
    follow(started) {
      [spin, isLeaving] = [started, true];
      wake();
    },
    wear(next) {
      [before, dress] = [dress.sky[0], next];
      paint(halo, art);
      if (!isStill()) {
        [startedAt, isLeaving] = [performance.now(), false];
        // El número vuelve a caer cuando la credencial ya está de frente
        [stamp.value, stamp.velocity] = [2.25, -3];
      }
      wake();
    },
    isResting: () => ticking === 0,
    strike() {
      if (isStill()) return;
      for (const light of lights) if (light.target > 0) light.velocity += STRUCK;
      wake();
    },
    restore,
    at: (size, at) => paintAt({ halo, art, haloCanvas, artCanvas, relief, glow, dress }, size, at),
    copy() {
      const [haloCanvas, artCanvas] = [document.createElement("canvas"), document.createElement("canvas")];
      const [halo, art] = [openPane(haloCanvas, HALO), openPane(artCanvas, ART)];
      if (!halo || !art) return null;
      open(halo, art);
      const worn = dress;
      return { at: (size, at, moment) => paintAt({ halo, art, haloCanvas, artCanvas, relief, glow, dress: worn }, size, at, moment), close: () => [halo, art].forEach((pane) => pane.close(true)) };
    },
    close() {
      stop.abort();
      cancelAnimationFrame(ticking);
      resized.disconnect();
      halo.close();
      art.close();
    },
  };
}

/** El número en relieve, y cuántas cifras tiene. */
type Engraved = Relief & { digits: number };

/** Con la letra que tiene en la página. Mide en trescientosavos de la credencial. */
async function engrave(number: Element, text: string, density: number): Promise<Engraved> {
  const family = getComputedStyle(number).fontFamily;
  const px = numberSize(text.length, DIAL);
  await document.fonts.load(`800 ${px}px ${family}`, text);
  return { ...reliefOf(text, 800, family, px, density), digits: text.length };
}

interface Lent {
  halo: Pane;
  art: Pane;
  haloCanvas: HTMLCanvasElement;
  artCanvas: HTMLCanvasElement;
  relief: Engraved | null;
  glow: Glow;
  dress: Dress;
}

/** Hasta dónde llegan las puntas de la rosa en la imagen y en el video, para arriba. Para los costados, lo que quede. */
const TIPS = 82;
/** En la negra las puntas entran enteras, y el resplandor ya es negro cuando llega al borde. */
const AIR = 6;
const VEIL = 64;

function paintAt({ halo, art, haloCanvas, artCanvas, relief, glow, dress }: Lent, { width, height, density }: Parameters<GlowPaint["at"]>[0], card: Parameters<GlowPaint["at"]>[1], moment = stillOf(glow)): ReturnType<GlowPaint["at"]> {
  const unit = card.width / CARD.width;
  const bleed = BLEED * unit;
  const [w, h] = [card.width + 2 * bleed, CARD.height * unit + 2 * bleed];
  const { glow: lights, wave, front, needle, stamp, turn: [x, y] } = moment;
  const isBlack = dress.finish === "black";
  const from = isBlack ? dress.lamp : [-0.42, -0.5];
  const beside = width / 2 - card.width / 2 - 25;
  const now = { ...placesOf(card.width, relief, stamp, dress), uLight: [from[0] + x * 1.15, from[1] + y * 1.15], uTilt: [0.1 + x, 0.1 + y], uGlow: lights, uWave: wave, uFront: front, uBack: 0, uFacing: 1, uNeedle: (needle * Math.PI) / 180 };
  halo.size(width, height, density);
  halo.set({ ...now, uAt: [card.x, card.y], uRoom: [isBlack ? beside / 1.12 - AIR : beside, TIPS], uVeil: isBlack ? VEIL : 0 });
  halo.draw();
  art.size(w, h, density);
  art.set({ ...now, uAt: [w / 2, h / 2] });
  art.draw();
  return { halo: haloCanvas, art: artCanvas, bleed };
}
