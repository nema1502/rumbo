// La geografía de la brújula: a qué distancia del centro y a qué altura está cada cosa. Es la misma en todos los mundos.
// Dónde va cada lugar está en ../places.ts, que también usa el dibujo.

/** La altura del suelo firme, donde se apoyan los lugares. */
export const GROUND_HEIGHT = 0.6;
/** La ronda de la plaza: por ahí va la gente de un lugar a otro. */
export const RING_ROAD = 4.05;
/** Hasta dónde llega lo que rodea la isla. Ahí empieza el aro. */
export const SEA_RADIUS = 19;
/** El aro, donde espera quien todavía no entró. */
export const RIM_RADIUS = 19.75;
export const RIM_HEIGHT = 0.8;
/** Por dónde da vueltas el barco. */
export const LANE_RADIUS = 15.3;
/** Dónde flota la marca de un lugar que falta. */
export const MARKER_RADIUS = 10.2;
