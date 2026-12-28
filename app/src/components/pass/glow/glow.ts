// La credencial del final, encendida: toma la que ya está dibujada en la página (GlowCard.tsx) y le pone la luz de la placa de video.
// Se prende una sola vez, con una ola que sale del centro, y después se queda quieta hasta que alguien la inclina. No sabe nada de
// React ni del servidor.
import { ACCENTS } from "@/world/flat/palette.ts";
import type { WorldLook } from "@/world/types.ts";
import { isStill } from "@/components/aura/camera.ts";
import type { Glow } from "../day.ts";
import { ART } from "./art.glsl.ts";
import { AURA } from "./aura.glsl.ts";
import { CARD, ISLE, NEEDLE, NUMBER_Y, numberSize } from "./layout.ts";
import { followLean, type Lean } from "./lean.ts";
import { stillOf, type Moment } from "./moments.ts";
import { openPane, type Pane, type Uniform } from "./pane.ts";
import { pictureOf } from "./picture.ts";
import { RELIEF_RANGE, reliefOf, type Relief } from "./relief.ts";
import { Spring, glide } from "./spring.ts";

export interface GlowOptions {
  look: WorldLook;
  /** El cielo de su hora (sky.ts). */
  sky: readonly string[];
  /** Con cuántas personas adentro llegó. Null si no se sabe. */
  place: number | null;
  glow: Glow;
}

export interface GlowPaint {
  /** Pinta las dos luces a cualquier tamaño, sin tocar lo que se ve: lo usa la imagen para compartir. `moment`: si no van quietas. */
  at(size: { width: number; height: number; density: number }, card: { x: number; y: number; width: number }, moment?: Moment): { aura: HTMLCanvasElement; art: HTMLCanvasElement; bleed: number };
  /** Deja los lienzos como estaban. */
  restore(): void;
}

export interface GlowHandle extends GlowPaint {
  /** La misma luz en dos lienzos sueltos: el video (film.ts) pinta ahí, y la de la página sigue a la vista. */
  copy(): (Pick<GlowPaint, "at"> & { close(): void }) | null;
  /** Si está quieta: lo que cuesta, se hace en ese momento. */
  isResting(): boolean;
  /** Algo le pegó: las luces prendidas crecen de golpe, y se asientan solas. */
  strike(): void;
  close(): void;
}

/** Dónde está la lámpara cuando nadie mueve nada: arriba y a la izquierda, como el sol de la isla. */
const LAMP: Lean = [-0.3, -0.55];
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

const GOLD = ["#ffe9ae", "#f5c451", "#c2831d"];
/** Sobre una credencial amarilla el oro no se ve: ahí el número va estampado en tinta. */
const INK = ["#7d93bb", "#1c3252", "#0b1626"];
const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const rgbs = (hexes: readonly string[]): number[] => hexes.flatMap(rgb);

function colorsOf({ look, sky }: GlowOptions): Record<string, Uniform> {
  const { accent, accentDark, accentLight } = ACCENTS[look.accent];
  return {
    uAccent: rgbs([accentDark[0], accent[0], accentLight[0]]), uGold: rgbs(GOLD), uStampInk: rgbs(look.accent === "yellow" ? INK : GOLD),
    uRest: rgb(sky[0]!), uSky: rgbs(sky), uPoint: rgbs(["#f0642f", "#c0400f"]), uTail: rgbs(["#2a4468", "#12233b"]),
    uDeep: rgb("#16264a"), uOrbit: Number(look.theme === "orbit"),
  };
}

/** Dónde va cada cosa, con la credencial de ese ancho. */
function placesOf(width: number, relief: Relief | null, stamp: number): Record<string, Uniform> {
  const unit = width / CARD.width;
  const [w, h] = relief ? [relief.width * stamp * unit, relief.height * stamp * unit] : [0, 0];
  return {
    uHalf: [(CARD.width / 2) * unit, (CARD.height / 2) * unit], uRound: CARD.round * unit,
    uIsle: [ISLE.x * unit, ISLE.y * unit, ISLE.width * unit, ISLE.height * unit],
    uDigits: [-w / 2, NUMBER_Y * unit - h / 2, w, h], uStamp: stamp,
  };
}

/** `root` es la pantalla entera del final. Null si este celular no puede: queda el marco quieto. */
export async function mountGlow(root: HTMLElement, options: GlowOptions): Promise<GlowHandle | null> {
  const find = <E extends Element>(name: string) => root.querySelector<E>(name)!;
  const card = find<HTMLElement>(".glow-card");
  const [auraCanvas, artCanvas] = [find<HTMLCanvasElement>(".glow-aura"), find<HTMLCanvasElement>(".glow-art")];
  const aura = openPane(auraCanvas, AURA);
  const art = aura && openPane(artCanvas, ART);
  if (!aura || !art) return null;

  const { glow, place } = options;
  let density = Math.min(2, devicePixelRatio);
  const isle = await pictureOf(find<SVGSVGElement>(".glow-isle svg"), ISLE.width * (card.offsetWidth / CARD.width) * density);
  const relief = place === null ? null : await engrave(find(".glow-number"), String(place), density);
  const dress = (aura: Pane, art: Pane) => {
    art.picture("uIsland", isle);
    if (relief) art.picture("uNumber", relief.picture);
    for (const pane of [aura, art]) pane.set(colorsOf(options));
  };
  dress(aura, art);

  const lights = glow.map((value) => Object.assign(new Spring(value > 0 ? 0.3 : 0, 70, 0.45), { target: value }));
  const lean = [new Spring(0, 150, 0.42), new Spring(0, 150, 0.42)] as const;
  const stamp = Object.assign(new Spring(2.1, 250, 0.3), { target: 1, velocity: -3 });
  const startedAt = performance.now();
  if (isStill()) for (const spring of [...lights, stamp]) spring.value = spring.target;

  const fit = () => {
    const [wide, tall] = [root.clientWidth, root.clientHeight];
    const unit = card.offsetWidth / CARD.width;
    aura.size(wide, tall, Math.min(density, Math.sqrt(MOST_POINTS / (wide * tall))));
    art.size(artCanvas.offsetWidth, artCanvas.offsetHeight, density);
    const { left, top, width, height } = card.parentElement!.getBoundingClientRect();
    const from = root.getBoundingClientRect();
    const [x, y] = [left - from.left + width / 2, top - from.top + height / 2];
    // Hasta dónde llegan las puntas de la rosa: el lugar que hay entre el aro y el borde de la pantalla.
    const room = [Math.min(x, wide - x) - card.offsetWidth / 2, Math.min(y, tall - y) - card.offsetHeight / 2];
    aura.set({ uAt: [x, y], uRoom: room.map((free) => Math.max(14, Math.min(free / unit - 25, 120)) * unit) });
    art.set({ uAt: [artCanvas.offsetWidth / 2, artCanvas.offsetHeight / 2] });
  };

  const draw = (now: number) => {
    const [x, y] = [lean[0].value, lean[1].value];
    card.style.transform = x === 0 && y === 0 ? "" : `rotateX(${(-y * MOST_LEAN).toFixed(2)}deg) rotateY(${(x * MOST_LEAN).toFixed(2)}deg)`;
    const passed = isStill() ? 1 : Math.min(1, (now - startedAt) / WAVE_MS);
    const moving = {
      ...placesOf(card.offsetWidth, relief, stamp.value),
      uLight: [LAMP[0] + x * 1.15, LAMP[1] + y * 1.15], uTilt: [x, y], uGlow: lights.map(({ value }) => value),
      uWave: glide(passed) * Math.hypot(root.clientWidth, root.clientHeight), uFront: (1 - passed) ** 2,
      uNeedle: ((NEEDLE.turn + x * 26 - y * 10) * Math.PI) / 180,
    };
    for (const pane of [aura, art]) {
      pane.set(moving);
      pane.draw();
    }
    return passed < 1;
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
  for (const canvas of [auraCanvas, artCanvas]) canvas.addEventListener("webglcontextlost", () => delete root.dataset.lit, { signal: stop.signal });

  fit();
  root.dataset.lit = "";
  wake();

  const restore = () => {
    fit();
    draw(performance.now());
  };
  return {
    isResting: () => ticking === 0,
    strike() {
      if (isStill()) return;
      for (const light of lights) if (light.target > 0) light.velocity += STRUCK;
      wake();
    },
    restore,
    at: (size, at) => paintAt({ aura, art, auraCanvas, artCanvas, relief, glow }, size, at),
    copy() {
      const [auraCanvas, artCanvas] = [document.createElement("canvas"), document.createElement("canvas")];
      const [aura, art] = [openPane(auraCanvas, AURA), openPane(artCanvas, ART)];
      if (!aura || !art) return null;
      dress(aura, art);
      return { at: (size, at, moment) => paintAt({ aura, art, auraCanvas, artCanvas, relief, glow }, size, at, moment), close: () => [aura, art].forEach((pane) => pane.close(true)) };
    },
    close() {
      stop.abort();
      cancelAnimationFrame(ticking);
      resized.disconnect();
      aura.close();
      art.close();
    },
  };
}

/** El número en relieve, con la letra que tiene en la página. Mide en trescientosavos de la credencial. */
async function engrave(number: Element, text: string, density: number): Promise<Relief> {
  const family = getComputedStyle(number).fontFamily;
  const px = numberSize(text.length);
  await document.fonts.load(`800 ${px}px ${family}`, text);
  return reliefOf(text, 800, family, px, density);
}

interface Lent {
  aura: Pane;
  art: Pane;
  auraCanvas: HTMLCanvasElement;
  artCanvas: HTMLCanvasElement;
  relief: Relief | null;
  glow: Glow;
}

function paintAt({ aura, art, auraCanvas, artCanvas, relief, glow }: Lent, { width, height, density }: Parameters<GlowPaint["at"]>[0], card: Parameters<GlowPaint["at"]>[1], moment = stillOf(glow)): ReturnType<GlowPaint["at"]> {
  const unit = card.width / CARD.width;
  const bleed = BLEED * unit;
  const [w, h] = [card.width + 2 * bleed, CARD.height * unit + 2 * bleed];
  const { glow: lights, wave, front, needle, stamp, turn: [x, y] } = moment;
  const now = { ...placesOf(card.width, relief, stamp), uLight: [-0.42 + x * 1.15, -0.5 + y * 1.15], uTilt: [0.1 + x, 0.1 + y], uGlow: lights, uWave: wave, uFront: front, uNeedle: (needle * Math.PI) / 180 };
  aura.size(width, height, density);
  aura.set({ ...now, uAt: [card.x, card.y], uRoom: [width / 2 - card.width / 2 - 25, 82] });
  aura.draw();
  art.size(w, h, density);
  art.set({ ...now, uAt: [w / 2, h / 2] });
  art.draw();
  return { aura: auraCanvas, art: artCanvas, bleed };
}

/** Para que quien la use sepa cuánto aire le deja el relieve al número. */
export const NUMBER_MARGIN = RELIEF_RANGE / 2;
