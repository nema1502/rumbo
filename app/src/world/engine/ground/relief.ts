// El corte del terreno: a cada distancia de la orilla, qué altura tiene. Lo usan la placa, para doblar el piso, y las
// personas, para pisarlo. Es una sola tabla escrita dos veces, en TypeScript y en el lenguaje de la placa, para que nadie
// camine por el aire si alguien la cambia.
import { smoothstep } from "../kit/math.ts";

/** Una subida: entre estas dos distancias de la orilla (negativas afuera, positivas adentro), cuánto sube el suelo. */
export interface ReliefStep {
  from: number;
  to: number;
  rise: number;
}

export interface Relief {
  /** La altura del fondo, lejos de la orilla. */
  floor: number;
  steps: readonly ReliefStep[];
}

export const heightOf = (relief: Relief, shore: number): number =>
  relief.steps.reduce((height, step) => height + step.rise * smoothstep(step.from, step.to, shore), relief.floor);

/** En el lenguaje de la placa un número suelto necesita su punto: 1.0 y no 1. */
export const glslNumber = (value: number): string => value.toFixed(4);

/** La misma función, escrita para la placa: `float reliefHeight(float shore)`. */
export function reliefGlsl({ floor, steps }: Relief): string {
  const terms = steps.map(
    ({ from, to, rise }) => `${glslNumber(rise)} * smoothstep(${glslNumber(from)}, ${glslNumber(to)}, shore)`,
  );
  return `float reliefHeight(float shore) { return ${[glslNumber(floor), ...terms].join(" + ")}; }`;
}
