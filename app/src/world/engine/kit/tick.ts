/** Lo que recibe en cada cuadro todo lo que se mueve. */
export interface Tick {
  /** Cuánto pasó desde el cuadro anterior, en segundos. */
  dt: number;
  /** El reloj de los vaivenes: banderas, agua, humo. Con movimiento reducido no corre, y quedan quietos en una buena pose. */
  time: number;
  /** Cuánto se prenden las luces: 0 de día, 1 de noche. */
  night: number;
  /** La persona pidió menos movimiento: se ve cómo quedó todo, sin el camino. */
  still: boolean;
}
