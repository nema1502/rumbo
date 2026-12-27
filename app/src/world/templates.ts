// Qué pone cada plantilla en su isla con un solo toque: los lugares, lo que conviene elegir ahí, qué día, a qué hora y
// cómo se ve. Las comidas, quién ayuda, el cupo y los días ya los dice la plantilla (lib/plantillas.ts): el plan los toma
// de ahí (plan.ts), y acá no se repiten.
import type { TemplateId } from "../lib/plantillas.ts";
import type { OptionalPlaceId, PlaceOptions, WorldLook } from "./types.ts";

/** El día de la semana como lo cuenta Date: 0 es domingo. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
const THURSDAY: Weekday = 4;
const SATURDAY: Weekday = 6;

export interface TemplateWorld {
  /** Los lugares que pone, en el orden en que caen sobre la isla. */
  places: readonly OptionalPlaceId[];
  /** Los que conviene sumar después, del que más al que menos. */
  suggests: readonly OptionalPlaceId[];
  /** Lo que se elige en un lugar y la plantilla no dice. Lo que falta queda como en DEFAULT_OPTIONS (places.ts). */
  options: Partial<Pick<PlaceOptions, "booths" | "raffle" | "vote">>;
  shirtsFor: PlaceOptions["shirts"]["for"];
  weekday: Weekday;
  /** A qué hora empieza, de 0 a 23. */
  hour: number;
  look: Omit<WorldLook, "logoUrl">;
}

export const TEMPLATE_WORLDS: Record<TemplateId, TemplateWorld> = {
  hackaton: {
    places: ["fountain", "food", "teams", "coffee", "stage", "vote", "raffle"],
    suggests: ["booths", "shirts"],
    options: { vote: { topic: "project" } },
    shirtsFor: "everyone",
    weekday: SATURDAY,
    hour: 9,
    look: { theme: "orbit", accent: "orange", emblem: "code" },
  },
  meetup: {
    places: ["food", "stage", "coffee", "raffle"],
    suggests: ["vote", "fountain", "booths", "shirts", "teams"],
    options: { vote: { topic: "topic" } },
    shirtsFor: "everyone",
    weekday: THURSDAY,
    hour: 19,
    look: { theme: "island", accent: "pink", emblem: "chat" },
  },
  taller: {
    // Lo que se lleva cada persona de un taller es su kit: el lugar es el mismo que el de las poleras.
    places: ["food", "stage", "shirts", "coffee"],
    suggests: ["vote", "raffle", "fountain", "teams", "booths"],
    options: { vote: { topic: "topic" } },
    shirtsFor: "everyone",
    weekday: SATURDAY,
    hour: 15,
    look: { theme: "island", accent: "yellow", emblem: "tools" },
  },
  devfest: {
    places: ["stage", "food", "coffee", "booths", "raffle", "fountain"],
    suggests: ["shirts", "vote", "teams"],
    options: { vote: { topic: "talk" }, booths: { count: 5 } },
    shirtsFor: "crew",
    weekday: SATURDAY,
    hour: 9,
    look: { theme: "island", accent: "green", emblem: "megaphone" },
  },
  "build-with-ai": {
    places: ["stage", "food", "coffee", "teams", "raffle"],
    suggests: ["vote", "fountain", "shirts", "booths"],
    options: { vote: { topic: "project" } },
    shirtsFor: "crew",
    weekday: SATURDAY,
    hour: 9,
    look: { theme: "orbit", accent: "blue", emblem: "spark" },
  },
  iwd: {
    places: ["stage", "food", "coffee", "raffle", "shirts"],
    suggests: ["vote", "booths", "fountain", "teams"],
    options: { vote: { topic: "talk" }, raffle: { prizes: 3 } },
    shirtsFor: "everyone",
    weekday: SATURDAY,
    hour: 9,
    look: { theme: "island", accent: "violet", emblem: "star" },
  },
};

/** El aspecto de un evento que no salió de una plantilla: la isla con playa y la brújula de Rumbo. */
const PLAIN_LOOK: TemplateWorld["look"] = { theme: "island", accent: "orange", emblem: "compass" };

/** Cómo se ve un evento al que nadie le eligió el aspecto. Null es un evento armado a mano, sin plantilla. */
export function defaultLook(template: TemplateId | null): WorldLook {
  return { ...(template ? TEMPLATE_WORLDS[template].look : PLAIN_LOOK), logoUrl: null };
}

/** Cuántos nombres tiene el dado para cada tipo de evento. */
export const NAMES_EACH = 12;

/** Las claves de los nombres que se proponen (i18n/mundo-armar.ts). Solo la primera lleva la ciudad. */
export function nameKeys(template: TemplateId): string[] {
  return Array.from({ length: NAMES_EACH }, (_, i) => `mundo.nombre.${template}.${i + 1}`);
}
