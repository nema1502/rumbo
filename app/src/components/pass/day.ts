// Por dónde va una credencial en su día, dicho para su escena: las luces del aro y cuál es el único botón. En el evento de
// muestra son los cinco pasos de la guía; en los demás, los lugares que le tocan a esa entrada. Acá no se dibuja ni se
// escribe nada, y se prueba solo (tests/credencial-escena.test.mjs).
import { isStaffKind, type CredentialKind } from "../../lib/credential-kinds.ts";
import type { GuideStep } from "../../lib/guia-muestra.ts";
import type { PassDay, Path, Stop } from "../world/path/stops.ts";

/** Una luz del aro: apagada, la que sigue (late) o prendida, porque ya pasó. */
export type Light = "off" | "next" | "on";

/** Late una sola: la del botón. Si solo falta que el auspicio cuente, la suya; y si ya no va a contar, queda apagada. */
export function guideLights(steps: readonly GuideStep[]): Light[] {
  const next = steps.find(({ status }) => status === "now") ?? steps.find(({ status }) => status === "counting");
  return steps.map((step) => (step.status === "done" ? "on" : step === next ? "next" : "off"));
}

/** El paso del botón. Sin uno que toque, el que se puede hacer ya; y si solo falta que el auspicio cuente, ir a verlo contar. */
export function stepToDo(steps: readonly GuideStep[]): GuideStep | null {
  const first = (wanted: GuideStep["status"]) => steps.find(({ status }) => status === wanted);
  return first("now") ?? first("open") ?? first("counting") ?? null;
}

const isWalked = ({ state }: Stop): boolean => state === "done" || state === "started";

/** Una luz por cada lugar que depende de ella: el sorteo no, porque ahí no tiene nada que hacer. */
export function pathLights({ stops, next }: Path): Light[] {
  return stops.filter(({ total }) => total > 0).map((stop) => (isWalked(stop) ? "on" : stop.id === next ? "next" : "off"));
}

/** Sin camino que leer, el aro tiene una sola luz: la puerta. */
export const doorLight = (checkedIn: boolean): Light[] => [checkedIn ? "on" : "next"];

/** El resplandor del personaje, de 0 a 4 bandas. Al entrar se enciende con dos, y suma una con cada cosa que hace: con tres, está entero. */
export function glowOf(lights: readonly Light[]): 0 | 2 | 3 | 4 {
  const done = lights.filter((light) => light === "on").length;
  if (done === 0) return 0;
  return done === 1 ? 2 : done === 2 ? 3 : 4;
}

/** Pasado este rato ya no está en la puerta: puede estar mostrando el QR en una mesa. */
const AT_THE_DOOR_MS = 90_000;

/** Si la puerta la leyó recién. Entonces el puente cae solo; si no, el QR se queda donde está hasta que la persona lo toque. */
export const justEntered = (at: string | null | undefined, now: number): boolean => Boolean(at) && now - Date.parse(at as string) < AT_THE_DOOR_MS;

/**
 * Lo que enciende cada parte del marco de la credencial del final (glow/), de 0 a 1: el cielo de su hora si entró, el aro si retiró
 * algo, las luces por los stands que visitó, la aguja si votó, y la rosa de oro si es de quienes hacen el evento. No hay un orden,
 * ninguna se compra, y ninguna se enciende por algo que no pasó.
 */
export type Glow = readonly [arrived: number, picked: number, toured: number, voted: number, helped: number];

type Deeds = Pick<PassDay, "checkedIn" | "benefits" | "booths" | "vote">;

export function glowFrom({ checkedIn, benefits, booths, vote }: Deeds, kind: CredentialKind): Glow {
  if (!checkedIn) return [0, 0, 0, 0, 0];
  const toured = booths && booths.goal > 0 ? Math.min(1, booths.visited / booths.goal) : 0;
  return [1, Number(benefits.some(({ redeemed }) => redeemed)), toured, Number(vote?.progress === "voted"), Number(isStaffKind(kind))];
}

/** Quien terminó la guía del evento de muestra hizo los dos lados: se enciende entera. */
export const FULL_GLOW: Glow = [1, 1, 1, 1, 1];
