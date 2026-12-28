// In English: the guide of the sample event. Which steps it has, which ones are done and which one comes now. Nothing here is
// drawn, so any screen can show the same path.
//
// La guía del evento de muestra: qué pasos tiene, cuáles están hechos y cuál toca. Acá no se dibuja nada: hoy la muestran la
// credencial (components/pass/day.ts) y el escáner (components/escaner/SampleMove.tsx), y sirve para otra pantalla.
import { stationLink, type PassLink } from "./station-code.ts";

/** Un puesto del evento de muestra, con su código a la vista: es público a propósito. */
export interface SampleStation {
  /** Doce letras y números, sin guiones. */
  code: string;
  /** El beneficio de su mesa, o null en la puerta. */
  benefitId: string | null;
  /** El nombre del beneficio. La puerta va vacía: la interfaz la traduce. */
  name: string;
}

/** Lo que el servidor sabe del camino de una credencial de muestra. */
export interface GuideState {
  stations: SampleStation[];
  /** Null si el auspicio todavía no abrió. */
  sponsor: {
    /** La página del auspicio. */
    path: string;
    /** En USDC. */
    perPerson: number;
    /** Qué número de persona contada es esta, o null si todavía no contó. */
    place: number | null;
    /** Por qué ya no va a contar: el auspicio llegó a su tope, o la entrada quedó sin las dos firmas. */
    closed: "full" | "missed" | null;
  } | null;
  /** La votación abierta, si hay una. */
  ballot: string | null;
  /** El informe para quien auspicia, si se compartió. */
  report: string | null;
}

/** Lo que ya hizo esta persona. */
export interface GuideProgress {
  checkedIn: boolean;
  benefits: ReadonlyArray<{ id: string; redeemed: boolean }>;
  /** Esto lo sabe solo el navegador: que votó, y que abrió el informe. */
  voted: boolean;
  reportSeen: boolean;
}

export type GuideStepId = "door" | "table" | "sponsor" | "vote" | "report";
/**
 * "now": el que toca. "open": se puede hacer ya, aunque toque otro. "counting": pasa solo, hay que esperar. "missed": ya no va
 * a pasar, y no frena a los demás.
 */
export type GuideStepStatus = "done" | "now" | "open" | "later" | "counting" | "missed";
export interface GuideStep {
  id: GuideStepId;
  status: GuideStepStatus;
  /** A dónde lleva su botón. */
  href: string;
}

/** La mesa de la guía: la primera de lo que trae esta entrada. */
export function guideTable(stations: readonly SampleStation[], benefits: GuideProgress["benefits"]): SampleStation | null {
  return stations.find((s) => s.benefitId !== null && benefits.some((b) => b.id === s.benefitId)) ?? null;
}

/** `from`: de qué credencial es la guía, así el escáner que abre sabe a quién leer. */
export function guideSteps({ stations, sponsor, ballot, report }: GuideState, { checkedIn, benefits, voted, reportSeen }: GuideProgress, from?: PassLink): GuideStep[] {
  const door = stations.find((s) => s.benefitId === null);
  const table = guideTable(stations, benefits);
  const steps: Array<{ id: GuideStepId; done: boolean; href: string }> = [
    ...(door ? [{ id: "door" as const, done: checkedIn, href: stationLink(door.code, from) }] : []),
    ...(table ? [{ id: "table" as const, done: benefits.some((b) => b.id === table.benefitId && b.redeemed), href: stationLink(table.code, from) }] : []),
    ...(sponsor ? [{ id: "sponsor" as const, done: sponsor.place !== null, href: sponsor.path }] : []),
    ...(ballot ? [{ id: "vote" as const, done: voted, href: `#voto-${ballot}` }] : []),
    ...(report ? [{ id: "report" as const, done: reportSeen, href: report }] : []),
  ];
  // El auspicio no se toca: paga solo, mientras la persona sigue con lo demás.
  const now = steps.find((s) => !s.done && s.id !== "sponsor");
  const statusOf = ({ id, done }: (typeof steps)[number]): GuideStepStatus => {
    if (done) return "done";
    if (id === "sponsor" && checkedIn) return sponsor?.closed ? "missed" : "counting";
    if (id === now?.id) return "now";
    // Votar lleva su espera, y no todos quieren: el informe no depende de eso.
    return id === "report" && checkedIn ? "open" : "later";
  };
  return steps.map((step) => ({ id: step.id, href: step.href, status: statusOf(step) }));
}

export const isGuideOver = (steps: readonly GuideStep[]): boolean => steps.every((s) => s.status === "done" || s.status === "missed");

/** El puesto que sigue, salteando las mesas de lo que esa entrada no trae (`mine`, si se sabe). Después del último, la puerta. */
export function nextStation(stations: readonly SampleStation[], currentBenefitId: string | null, mine: readonly string[] | null = null): SampleStation | null {
  const at = stations.findIndex((s) => s.benefitId === currentBenefitId);
  const rest = [...stations.slice(at + 1), ...stations.slice(0, Math.max(at, 0))];
  return rest.find((s) => s.benefitId === null || !mine || mine.includes(s.benefitId)) ?? null;
}

/** Lo que conviene hacer en un puesto según la última lectura: leer, leer otra vez para ver que no pasa, y seguir o volver. */
export type StationMove = "read" | "again" | "next" | "back" | "refused";
export function stationMove(lastVerdict: "ok" | "already" | "no" | null, goesOn: boolean): StationMove {
  if (lastVerdict === null) return "read";
  if (lastVerdict === "no") return "refused";
  if (lastVerdict === "ok") return "again";
  return goesOn ? "next" : "back";
}
