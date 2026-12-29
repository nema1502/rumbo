// Lo que tiene atrás la persona en el ropero: la rosa de la brújula y, adentro, su credencial hecha un disco, con el acabado puesto: el
// eclipse de la negra, el dial del color del evento o el nácar de la de cromo. Cómo se pinta cada una, en wardrobe.css. No usa hooks.
const POINTS = 32;
const BASE = 136;
/** Hasta dónde llega cada punta: las de los rumbos, más lejos. La del sur no va: saldría por debajo de los pies. */
const tallOf = (point: number): number => (point === POINTS / 2 ? BASE : point % 8 === 0 ? 196 : point % 4 === 0 ? 180 : point % 2 === 0 ? 164 : 152);

const at = (turn: number, far: number): string => `${(Math.sin(turn) * far).toFixed(1)} ${(-Math.cos(turn) * far).toFixed(1)}`;
/** Todas las caras que miran para el mismo lado, en un solo trazo. */
const facets = (side: 1 | -1): string =>
  Array.from({ length: POINTS }, (_, i) => {
    const turn = (i / POINTS) * 2 * Math.PI;
    return `M${at(turn, tallOf(i))}L${at(turn + (side * Math.PI) / POINTS, BASE)}L${at(turn, BASE)}Z`;
  }).join("");
const [LIT, DIM] = [facets(-1), facets(1)];

export function Rose() {
  return (
    <svg className="wardrobe-rose" viewBox="-200 -200 400 400" aria-hidden="true">
      <path d={LIT} fill="var(--ray)" />
      <path d={DIM} fill="var(--ray-dim)" />
      <circle r={BASE + 1} fill="var(--wall)" stroke="var(--ray)" strokeWidth="3" />
      <circle r={BASE - 9} fill="none" stroke="var(--ray)" strokeWidth="6" strokeDasharray="1.6 9.483" opacity=".7" />
    </svg>
  );
}

/** Dónde está parada: un disco de laca con sus luces prendidas en el borde. */
export function Floor() {
  return (
    <svg className="wardrobe-floor" viewBox="-160 -44 320 88" aria-hidden="true">
      <ellipse cy="6" rx="150" ry="34" fill="var(--ray-dim)" />
      <ellipse rx="150" ry="34" fill="#08070b" stroke="var(--ray)" strokeWidth="2.4" />
      <ellipse rx="138" ry="29" fill="none" stroke="var(--edge)" strokeWidth="4.4" strokeLinecap="round" strokeDasharray="0 19.6" />
    </svg>
  );
}
