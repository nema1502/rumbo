// El farol de papel: adentro va un voto, y por afuera son todos iguales. Se enciende de a poco (data-lit, de 0 a 4) mientras el
// celular lo sella y lo manda: ese es el avance.

/** El globo y, adentro, la luz en dos bandas: el mismo dibujo en papel recortado que la isla. */
const PAPER = "M0-62C32-62 50-40 50-8 50 26 36 48 26 58H-26C-36 48-50 26-50-8-50-40-32-62 0-62Z";
const WARM = "M0-38C22-38 36-18 36 8 36 32 27 49 21 58H-21C-27 49-36 32-36 8-36-18-22-38 0-38Z";
const CORE = "M0 0C12 0 21 13 21 29 21 42 15 52 11 58H-11C-15 52-21 42-21 29-21 13-12 0 0 0Z";

export function Lantern({ lit }: { lit: 0 | 1 | 2 | 3 | 4 }) {
  return (
    <svg className="lantern" data-lit={lit} viewBox="-90 -90 180 190" aria-hidden="true">
      <g className="lantern-halo">
        <circle r="88" />
        <circle r="70" />
      </g>
      <path className="lantern-paper" d={PAPER} />
      <path className="lantern-warm" d={WARM} />
      <path className="lantern-core" d={CORE} />
      <path className="lantern-ribs" d="M0-62C-22-38-24 22-16 58M0-62C22-38 24 22 16 58" />
      <path className="lantern-rim" d="M-29 56H29V65H-29Z" />
      <path className="lantern-flame" d="M0 88C-9 83-10 72 0 60 10 72 9 83 0 88Z" />
    </svg>
  );
}

/** Uno lejos: lo mismo con menos trazos, porque puede haber más de cien. */
export function FarLantern() {
  return (
    <svg viewBox="-60 -66 120 134" aria-hidden="true">
      <circle className="lantern-halo" r="70" />
      <path className="lantern-paper" d={PAPER} />
      <path className="lantern-core" d={CORE} />
    </svg>
  );
}
