// La isla se adapta a la máquina. Mira cuánto tarda cada cuadro: si le cuesta, baja un escalón de calidad (primero la
// nitidez, después las sombras), y si ni con todo al mínimo llega, avisa para que quede el dibujo.

export interface Quality {
  /** Cuántos puntos dibuja por cada punto de la pantalla, como mucho. */
  pixelRatio: number;
  /** El lado del mapa de sombras, y cada cuántos cuadros se rehace. */
  shadowSize: number;
  shadowEvery: number;
  /** Cada cuántos cuadros se rehace la tierra mientras crece. */
  terrainEvery: number;
  /** Qué parte de las chispas de los fuegos se dibuja. */
  sparks: number;
}

export const QUALITY_LEVELS: readonly Quality[] = [
  { pixelRatio: 2, shadowSize: 2048, shadowEvery: 1, terrainEvery: 1, sparks: 1 },
  { pixelRatio: 1.5, shadowSize: 1024, shadowEvery: 2, terrainEvery: 2, sparks: 0.8 },
  { pixelRatio: 1.25, shadowSize: 1024, shadowEvery: 2, terrainEvery: 2, sparks: 0.6 },
  { pixelRatio: 1.1, shadowSize: 1024, shadowEvery: 3, terrainEvery: 2, sparks: 0.45 },
  { pixelRatio: 0.9, shadowSize: 1024, shadowEvery: 4, terrainEvery: 2, sparks: 0.3 },
];
const LOWEST = QUALITY_LEVELS.length - 1;

/** Con un cuadro más largo que esto ya no se ve fluido (son unos 49 por segundo). */
const SLOW_FRAME = 0.0205;
/** Y con uno más largo que esto, se ve a los saltos (22 por segundo), o directamente trabado (8 por segundo). */
const CHOPPY_FRAME = 0.045;
const STUCK_FRAME = 0.12;
/** Un cuadro tan largo no es lentitud: la pestaña estuvo dormida. */
export const ASLEEP = 1.5;
/** Mientras se arma todo, los primeros cuadros son lentos en cualquier máquina. */
const WARM_UP = 4;
/** Cuántos segundos a los saltos se aguantan antes de rendirse. */
const PATIENCE = 9;
const SHORT_PATIENCE = 3;

export type Verdict = "keep" | "lower" | "giveUp";

export class QualityWatch {
  level: number;
  private elapsed = 0;
  /** Qué parte de los últimos cuadros fueron lentos, de 0 a 1. */
  private slowShare = 0;
  private choppySeconds = 0;

  constructor(level = 0) {
    this.level = level;
  }

  get quality(): Quality {
    return QUALITY_LEVELS[this.level]!;
  }

  /** Lo que tardó el último cuadro, en segundos. */
  sample(frame: number): Verdict {
    if (frame > ASLEEP) return "keep";
    this.elapsed += frame;
    if (this.isHopeless(frame)) return "giveUp";
    if (this.elapsed < WARM_UP) return "keep";
    this.slowShare = this.slowShare * 0.97 + (frame > SLOW_FRAME ? 0.03 : 0);
    if (this.slowShare < 0.6 || this.level === LOWEST) return "keep";
    this.level++;
    // Se le da tiempo al escalón nuevo antes de volver a juzgar.
    this.slowShare = 0.25;
    return "lower";
  }

  private isHopeless(frame: number): boolean {
    const stuck = frame > STUCK_FRAME;
    if (frame > CHOPPY_FRAME) this.choppySeconds += stuck ? frame * 2 : frame;
    else this.choppySeconds = Math.max(0, this.choppySeconds - frame * 2);
    return this.choppySeconds > (stuck || this.level > 2 ? SHORT_PATIENCE : PATIENCE);
  }
}
