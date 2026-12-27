// Dónde flota cada farol. Son tantos como votos contados, todos iguales, y el que sube se mezcla con ellos: cuál es cuál no se
// sabe, ni acá. Cada quien ocupa siempre el mismo sitio para la misma cantidad, así una pantalla que se abre de nuevo se ve igual.

export interface FloatingLantern {
  /** Del ancho de la pantalla, y del alto que tiene el cielo (--sky-height, en vote.css), en porcentajes. */
  x: number;
  y: number;
  /** Los de más arriba se ven más lejos. Y cuantos más son, más chico es cada uno: así se siguen viendo de a uno. */
  scale: number;
}

/** Con más que estos ya es un cielo lleno: el número lo dice la página de la votación. */
const MOST = 120;
/** El ángulo que reparte puntos sin que se encimen ni formen filas: el de las semillas del girasol. */
const TURN = 2.39996;
/** Hasta estos entran a su tamaño. */
const ROOMY = 20;
/** Lo que se deja libre a los costados. */
const SIDE = 7;

const fraction = (value: number): number => value - Math.floor(value);

/** El sitio del farol número `i` de `count`. El último es el que recién sube. */
export function lanternAt(i: number, count: number): FloatingLantern {
  const reach = Math.sqrt((i + 0.5) / Math.max(count, 1));
  const angle = i * TURN + 0.9;
  // Un círculo estirado hasta los bordes, con un corrimiento chico para que no se note el dibujo.
  const x = 0.5 + 0.5 * reach * Math.cos(angle);
  const y = 0.5 + 0.5 * reach * Math.sin(angle) + 0.05 * (fraction(i * 0.618) - 0.5);
  const height = Math.min(1, Math.max(0, y));
  return { x: SIDE + (100 - 2 * SIDE) * x, y: 100 * height, scale: (0.62 + 0.5 * height) * Math.min(1, Math.sqrt(ROOMY / count)) };
}

export function lanternSky(votes: number): FloatingLantern[] {
  const count = Math.min(MOST, votes);
  return Array.from({ length: count }, (_, i) => lanternAt(i, count));
}
