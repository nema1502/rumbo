// De qué forma es la isla. Es una grilla que en cada punto guarda a cuánto está la orilla: positivo adentro, negativo
// afuera. Cada lugar suma su pedazo de tierra, y los pedazos se juntan como gotas. Cuando un lugar crece, crece la
// grilla, y con ella la playa, el pasto, los senderos y la espuma, que salen todos de acá.
//
// Acá no hay dibujo: la placa lee la grilla como una textura (terrain.ts) y la gente la usa para saber dónde pisa.
import { DataUtils } from "three";
import { clamp, lerp } from "../kit/math.ts";

/** Cuántos casilleros tiene la grilla por lado. */
export const FIELD_CELLS = 160;
/** El lado de la grilla, en unidades de la isla. */
export const FIELD_SIZE = 40;
/** Rojo, verde, azul y uno que no se usa: a qué distancia está la orilla, el sendero, y cuánta luz de farol llega. */
const CHANNELS = 4;

const CELL_COUNT = FIELD_CELLS * FIELD_CELLS;
/** Lejos de todo: ni tierra ni sendero. */
const FAR_SHORE = -9;
const FAR_TRAIL = -3;
/** Más allá de esto no hay isla: se ahorra la cuenta. */
const LAND_LIMIT = 16.5;
const TRAIL_LIMIT = 14.5;
/** Un pedazo de tierra más chico que esto todavía no asoma. */
const VISIBLE = 0.02;
/** Cuánto se funden dos pedazos de tierra que se tocan. */
const SOFTNESS = 2.1;

/** Un pedazo de tierra redondo. */
export interface Patch {
  x: number;
  z: number;
  radius: number;
  /** De 0, bajo el agua, a 1. */
  growth: number;
  /** La del medio tiene la costa irregular; las de los lugares son redondas. */
  irregular?: boolean;
}

/** Un sendero, del que se ve la parte que ya creció. */
export interface Trail {
  from: { x: number; z: number };
  to: { x: number; z: number };
  width: number;
  growth: number;
}

/** La luz que un lugar tira al piso de noche. */
export interface Lamp {
  x: number;
  z: number;
  strength: number;
  /** Qué tan lejos llega. */
  spread: number;
  growth: number;
}

const centerOf = (index: number): number => ((index + 0.5) / FIELD_CELLS - 0.5) * FIELD_SIZE;

/** La costa del medio: tres ondas que no coinciden, para que no se vea ni redonda ni repetida. */
const coastWobble = (angle: number): number =>
  0.26 * Math.sin(3 * angle + 1.1) + 0.17 * Math.sin(5 * angle + 0.3) + 0.09 * Math.sin(9 * angle);

/** Junta dos distancias como se juntan dos gotas: donde están cerca, la unión se rellena. */
function joined(a: number, b: number, softness: number): number {
  const overlap = softness - Math.abs(a - b);
  return Math.max(a, b) + (overlap > 0 ? (overlap * overlap * 0.25) / softness : 0);
}

export class IslandField {
  readonly patches: Patch[] = [{ x: 0, z: 0, radius: 6.3, growth: 1, irregular: true }];
  readonly trails: Trail[] = [];
  readonly lamps: Lamp[] = [];
  /** Lo que lee la placa, en números de 16 bits. */
  readonly texels = new Uint16Array(CELL_COUNT * CHANNELS);

  private readonly shore = new Float32Array(CELL_COUNT).fill(FAR_SHORE);
  private readonly x = new Float32Array(CELL_COUNT);
  private readonly z = new Float32Array(CELL_COUNT);
  private readonly radius = new Float32Array(CELL_COUNT);
  private readonly wobble = new Float32Array(CELL_COUNT);
  private staleLand = true;
  private staleMarks = true;

  constructor() {
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      const x = centerOf(cell % FIELD_CELLS);
      const z = centerOf(Math.floor(cell / FIELD_CELLS));
      this.x[cell] = x;
      this.z[cell] = z;
      this.radius[cell] = Math.hypot(x, z);
      this.wobble[cell] = coastWobble(Math.atan2(x, z));
    }
  }

  get stale(): boolean {
    return this.staleLand || this.staleMarks;
  }

  /** Cambió la tierra. */
  landMoved(): void {
    this.staleLand = true;
  }

  /** Cambió un sendero o una luz. Pasa menos, y es la parte cara: por eso va aparte. */
  marksMoved(): void {
    this.staleMarks = true;
  }

  compute(): void {
    if (this.staleLand) this.computeLand();
    if (this.staleMarks) this.computeMarks();
    this.staleLand = false;
    this.staleMarks = false;
  }

  /** A cuánto está la orilla de un punto cualquiera, promediando los cuatro casilleros que lo rodean. */
  shoreAt(x: number, z: number): number {
    const column = clamp((x / FIELD_SIZE + 0.5) * FIELD_CELLS - 0.5, 0, FIELD_CELLS - 1.001);
    const row = clamp((z / FIELD_SIZE + 0.5) * FIELD_CELLS - 0.5, 0, FIELD_CELLS - 1.001);
    const cell = Math.floor(row) * FIELD_CELLS + Math.floor(column);
    const right = column - Math.floor(column);
    const down = row - Math.floor(row);
    const above = lerp(this.shore[cell]!, this.shore[cell + 1]!, right);
    const below = lerp(this.shore[cell + FIELD_CELLS]!, this.shore[cell + FIELD_CELLS + 1]!, right);
    return lerp(above, below, down);
  }

  private computeLand(): void {
    const grown = this.patches
      .filter((patch) => patch.growth > VISIBLE)
      .map((patch) => ({ ...patch, radius: patch.radius * patch.growth, softness: SOFTNESS * Math.min(1, patch.growth) }));
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      const radius = this.radius[cell]!;
      const shore = radius < LAND_LIMIT ? this.landAt(cell, grown) : -Math.max(3, radius - 13);
      this.shore[cell] = shore;
      this.texels[cell * CHANNELS] = DataUtils.toHalfFloat(shore);
    }
  }

  private landAt(cell: number, patches: readonly (Patch & { softness: number })[]): number {
    const x = this.x[cell]!;
    const z = this.z[cell]!;
    let shore = FAR_SHORE;
    for (const patch of patches) {
      const dx = x - patch.x;
      const dz = z - patch.z;
      const squared = dx * dx + dz * dz;
      // Si queda tan lejos que ni toca lo que ya hay, se saltea sin sacar la raíz. Son 25.600 casilleros por cuadro.
      const reach = patch.radius - shore + patch.softness + 0.6;
      if (reach < 0 || squared > reach * reach) continue;
      const inside = patch.radius - Math.sqrt(squared) + (patch.irregular ? this.wobble[cell]! : 0);
      shore = joined(shore, inside, patch.softness);
    }
    return Math.max(shore, FAR_SHORE);
  }

  private computeMarks(): void {
    const trails = this.trails.filter((trail) => trail.growth > VISIBLE);
    const lamps = this.lamps.filter((lamp) => lamp.growth > VISIBLE);
    for (let cell = 0; cell < CELL_COUNT; cell++) {
      const near = this.radius[cell]! < TRAIL_LIMIT;
      const trail = near ? trailAt(this.x[cell]!, this.z[cell]!, trails) : FAR_TRAIL;
      const light = near ? lightAt(this.x[cell]!, this.z[cell]!, lamps) : 0;
      this.texels[cell * CHANNELS + 1] = DataUtils.toHalfFloat(trail);
      this.texels[cell * CHANNELS + 2] = DataUtils.toHalfFloat(light);
    }
  }
}

/** Cuánto falta para salirse del sendero más cercano: positivo encima, negativo afuera. */
function trailAt(x: number, z: number, trails: readonly Trail[]): number {
  let best = FAR_TRAIL;
  for (const { from, to, width, growth } of trails) {
    const alongX = to.x - from.x;
    const alongZ = to.z - from.z;
    const progress = ((x - from.x) * alongX + (z - from.z) * alongZ) / (alongX * alongX + alongZ * alongZ);
    const nearest = clamp(progress, 0, growth);
    best = Math.max(best, width - Math.hypot(x - from.x - alongX * nearest, z - from.z - alongZ * nearest));
  }
  return best;
}

const LIGHT_REACH = 40;
const LIGHT_MAX = 1.3;

function lightAt(x: number, z: number, lamps: readonly Lamp[]): number {
  let light = 0;
  for (const lamp of lamps) {
    const squared = (x - lamp.x) ** 2 + (z - lamp.z) ** 2;
    if (squared < LIGHT_REACH) light += lamp.growth * lamp.strength * Math.exp(-squared / lamp.spread);
  }
  return Math.min(LIGHT_MAX, light);
}
