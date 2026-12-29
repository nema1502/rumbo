// Los fuegos de la medianoche, dibujados: trazos gordos de punta redonda y tres tonos de oro, como el resto de la isla dibujada.
// Tocan la misma partitura que los del motor (../midnight-show.ts). Un lienzo alcanza: sin placa de video son unos cientos de
// trazos por cuadro, y cada fuego se pinta de una sola vez.
import { cascadeAt, FLIGHTS, isInTheAir, jetsAge, JETS_LAST, luck, SHOW, type Burst, type BurstKind } from "../midnight-show.ts";

const [PALE, GOLD, DEEP, EMBER] = ["#fff3d2", "#f5c451", "#e09a22", "#a8500f"];

/** Cuántas chispas lleva cada uno, cuántos segundos dura su estela y su grosor, en unidades de la isla. */
const STROKES: Record<BurstKind, { sparks: number; tail: number; width: number }> = {
  willow: { sparks: 54, tail: 0.85, width: 0.13 },
  palm: { sparks: 15, tail: 0.55, width: 0.34 },
  ball: { sparks: 44, tail: 0.3, width: 0.17 },
  ring: { sparks: 36, tail: 0.24, width: 0.2 },
};

export interface Stage {
  width: number;
  height: number;
  /** El aro en la pantalla: su centro, y lo que mide para cada lado. */
  ring: { x: number; y: number; rx: number; ry: number };
}

/** Lo que mide una unidad de la isla en esa pantalla: en una angosta los fuegos son más chicos. */
const unitOf = ({ width, height }: Stage): number => Math.min(width / 34, height / 25);

/** Hacia dónde sale una chispa, vista de frente. */
function aim(kind: BurstKind, i: number, count: number): [x: number, y: number] {
  if (kind === "ring") {
    const turn = (i / count) * Math.PI * 2;
    const far = i % 4 === 3 ? 0.5 : 1;
    return [Math.cos(turn) * far, Math.sin(turn) * far];
  }
  const up = kind === "palm" ? 0.15 + 0.75 * luck(i + 3) : 1 - 2 * ((i * 0.7548777 + 0.21) % 1);
  const out = Math.sqrt(1 - up * up) * Math.cos(((i * 0.5698403) % 1) * Math.PI * 2);
  const far = kind === "willow" ? 0.5 + 0.55 * luck(i + 40) : 0.88 + 0.16 * luck(i + 7);
  return [out * far, up * far];
}

function colorAt(life: number): string {
  if (life < 0.14) return PALE;
  if (life < 0.5) return GOLD;
  return life < 0.78 ? DEEP : EMBER;
}

function paintBurst(context: CanvasRenderingContext2D, burst: Burst, since: number, stage: Stage): void {
  const unit = unitOf(stage);
  const { kind, x, y, size, rise } = burst;
  const center = { x: stage.width * (0.5 + 0.46 * x), y: stage.height * (0.44 - 0.36 * y) };
  const age = since - burst.at;
  if (age < 0) return paintRocket(context, center, x, 1 + age / rise, stage);

  const { lasts, reach, drag, fall } = FLIGHTS[kind];
  const { sparks, tail, width } = STROKES[kind];
  const far = (reach[0] + (reach[1] - reach[0]) * size) * unit;
  const placeAt = (dx: number, dy: number, time: number): [number, number] => {
    const slowed = 1 - Math.exp(-drag * time);
    return [center.x + dx * far * slowed, center.y - dy * far * slowed + fall * unit * (time - slowed / drag)];
  };
  const life = age / lasts;
  context.globalAlpha = Math.min(1, (1 - life) / 0.3);
  context.strokeStyle = colorAt(life);
  context.lineWidth = Math.max(1.2, width * unit * (1 - 0.45 * life));
  // Al final la estela se corta en puntitos: es el oro que se deshace.
  context.setLineDash(life > 0.45 && kind !== "palm" ? [unit * 0.05, unit * (0.3 + 0.5 * life)] : []);
  context.beginPath();
  for (let i = 0; i < sparks; i++) {
    const [dx, dy] = aim(kind, i, sparks);
    context.moveTo(...placeAt(dx, dy, Math.max(0, age - tail)));
    context.quadraticCurveTo(...placeAt(dx, dy, Math.max(0, age - tail * 0.5)), ...placeAt(dx, dy, age));
  }
  context.stroke();
  context.setLineDash([]);
}

function paintRocket(context: CanvasRenderingContext2D, to: { x: number; y: number }, x: number, progress: number, { ring }: Stage): void {
  const from = { x: ring.x + x * ring.rx * 0.5, y: ring.y - ring.ry * 0.3 };
  const at = (share: number): [number, number] => {
    const up = 1 - (1 - Math.max(0, share)) ** 2;
    return [from.x + (to.x - from.x) * up, from.y + (to.y - from.y) * up];
  };
  context.globalAlpha = 1;
  context.strokeStyle = GOLD;
  context.lineWidth = Math.max(2, ring.rx * 0.008);
  context.setLineDash([]);
  context.beginPath();
  context.moveTo(...at(progress - 0.16));
  context.lineTo(...at(progress));
  context.stroke();
}

const JETS = 20;

/** Los chorros que salen del aro para arriba. */
function paintJets(context: CanvasRenderingContext2D, age: number, stage: Stage): void {
  const unit = unitOf(stage);
  const { ring } = stage;
  const heightAt = (speed: number, time: number) => speed * (1 - Math.exp(-1.5 * time)) - 3.1 * (time - (1 - Math.exp(-1.5 * time)) / 1.5);
  const life = age / JETS_LAST;
  context.globalAlpha = Math.min(1, (1 - life) / 0.4);
  context.strokeStyle = colorAt(life);
  context.lineWidth = Math.max(1.4, unit * 0.15);
  context.beginPath();
  for (let i = 0; i < JETS * 5; i++) {
    const turn = ((i % JETS) / JETS) * Math.PI * 2;
    const foot = { x: ring.x + Math.sin(turn) * ring.rx, y: ring.y + Math.cos(turn) * ring.ry };
    const [speed, lean] = [4 + 6 * luck(i), (luck(i + 31) - 0.5) * 2.4];
    const at = (time: number): [number, number] => [foot.x + lean * unit * (1 - Math.exp(-1.5 * time)), foot.y - unit * heightAt(speed, time)];
    context.moveTo(...at(Math.max(0, age - 0.22)));
    context.lineTo(...at(age));
  }
  context.stroke();
}

const DROPS = 130;

/** La cascada que cae del borde del aro. Se ve la de adelante y los costados: la de atrás queda tapada por la isla. */
function paintCascade(context: CanvasRenderingContext2D, since: number, flow: number, stage: Stage): void {
  const unit = unitOf(stage);
  const { ring } = stage;
  for (const [color, from, until] of [[GOLD, 0, 0.45], [DEEP, 0.45, 0.8], [EMBER, 0.8, 1]] as const) {
    context.globalAlpha = 1 - from * 0.5;
    context.strokeStyle = color;
    context.lineWidth = Math.max(1.4, unit * 0.14);
    context.beginPath();
    for (let i = 0; i < DROPS; i++) {
      const lasts = 1.4 + 0.8 * luck(i);
      const turns = since / lasts + luck(i + 200) * 9;
      const life = turns % 1;
      if (life < from || life >= until || luck(i + Math.floor(turns) * 7) > flow) continue;
      const turn = luck(i + 400) * Math.PI - Math.PI / 2;
      const [x, y] = [ring.x + Math.sin(turn) * ring.rx * 1.04, ring.y + Math.cos(turn) * ring.ry * 1.04];
      const fallen = (time: number) => y + unit * 2.6 * time * time;
      context.moveTo(x, fallen(Math.max(0, life * lasts - 0.16)));
      context.lineTo(x, fallen(life * lasts));
    }
    context.stroke();
  }
}

/** Lo que va atrás de la isla, que es el cielo, y lo que sale del aro, que va adelante. */
export type Layer = "sky" | "ring";

/** Un cuadro entero de una de las dos capas, de cero. */
export function paintShow(context: CanvasRenderingContext2D, layer: Layer, since: number, stage: Stage): void {
  context.clearRect(0, 0, stage.width, stage.height);
  context.lineCap = "round";
  if (layer === "sky") for (const burst of SHOW) if (isInTheAir(burst, since)) paintBurst(context, burst, since, stage);
  if (layer === "ring") paintRing(context, since, stage);
  context.globalAlpha = 1;
}

function paintRing(context: CanvasRenderingContext2D, since: number, stage: Stage): void {
  const jets = jetsAge(since);
  if (jets < JETS_LAST) paintJets(context, jets, stage);
  const flow = cascadeAt(since);
  if (flow > 0) paintCascade(context, since, flow, stage);
}
