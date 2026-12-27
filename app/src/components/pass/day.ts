// Por dónde va una credencial en su día, dicho para su escena: las luces del aro y cuál es el único botón. En el evento de
// muestra son los cinco pasos de la guía; en los demás, los lugares que le tocan a esa entrada. Acá no se dibuja ni se
// escribe nada, y se prueba solo (tests/credencial-escena.test.mjs).
import type { GuideStep, GuideStepStatus } from "../../lib/guia-muestra.ts";
import type { Path, Stop } from "../world/path/stops.ts";

/** Una luz del aro: apagada, la que sigue (late) o prendida, porque ya pasó. */
export type Light = "off" | "next" | "on";

const GUIDE_LIGHT: Record<GuideStepStatus, Light> = {
  done: "on",
  now: "next",
  // El auspicio cuenta solo: mientras tarda, su luz también late.
  counting: "next",
  open: "off",
  later: "off",
  // Ya no va a contar. No se prende algo que no pasó.
  missed: "off",
};

export const guideLights = (steps: readonly GuideStep[]): Light[] => steps.map(({ status }) => GUIDE_LIGHT[status]);

/** El paso del botón. Sin uno que toque, el que se puede hacer ya; y si solo falta esperar, ninguno. */
export function stepToDo(steps: readonly GuideStep[]): GuideStep | null {
  return steps.find(({ status }) => status === "now") ?? steps.find(({ status }) => status === "open") ?? null;
}

const isWalked = ({ state }: Stop): boolean => state === "done" || state === "started";

/** Una luz por cada lugar que depende de ella: el sorteo no, porque ahí no tiene nada que hacer. */
export function pathLights({ stops, next }: Path): Light[] {
  return stops.filter(({ total }) => total > 0).map((stop) => (isWalked(stop) ? "on" : stop.id === next ? "next" : "off"));
}

/** Sin camino que leer, el aro tiene una sola luz: la puerta. */
export const doorLight = (checkedIn: boolean): Light[] => [checkedIn ? "on" : "next"];

/** El aura del personaje, de 0 a 4: crece con cada cosa que hizo, y nada más. */
export const glowOf = (lights: readonly Light[]): number => Math.min(4, lights.filter((light) => light === "on").length);
