// El azar del motor. Todo lo que decide lo recibe por parámetro, así las pruebas le pasan uno que siempre da lo mismo.

/** Un número de 0 a 1, sin llegar a 1. */
export type Random = () => number;

export const between = (min: number, max: number, random: Random = Math.random): number => min + random() * (max - min);

/** Una cosa cualquiera de la lista. De una lista que puede venir vacía, puede no salir nada. */
export function pick<T>(list: readonly [T, ...T[]], random?: Random): T;
export function pick<T>(list: readonly T[], random?: Random): T | undefined;
export function pick<T>(list: readonly T[], random: Random = Math.random): T | undefined {
  return list[Math.floor(random() * list.length)];
}

/** La parte decimal: reparte cosas sin que se note el patrón y sin guardar nada (0,1; 0,71; 0,33…). */
export const fraction = (value: number): number => value - Math.floor(value);
