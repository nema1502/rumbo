// El enlace del proyector: la pantalla en vivo en modo solo lectura. Lo que comparten el servidor
// (src/server/vivo.ts, src/app/vivo/[slug]/page.tsx) y la pantalla en el navegador (components/vivo/PantallaVivo.tsx).

/** El parámetro con el que el enlace del proyector trae su clave: /vivo/<evento>?pantalla=... */
export const SCREEN_KEY_QUERY = "pantalla";

/**
 * Quién abrió la pantalla en vivo: quien organiza, con su clave del panel (ve el enlace del proyector y maneja el
 * sorteo), o el proyector, con su propio enlace (solo mira: sin el panel ni los botones del sorteo). La de un evento de
 * muestra la mira cualquiera, sin enlace especial.
 */
export type ScreenAccess = { kind: "organizer"; screenKey: string } | { kind: "screen"; key: string } | { kind: "sample" };

/** Qué se ve: la isla con lo que está pasando, las cifras grandes, o "El día otra vez". */
export type ScreenView = "island" | "numbers" | "day";

/** Con qué se abre directo en cada una: /vivo/<evento>?dia=1. Así un enlace, o recargar la página, cae en la misma. */
export const VIEW_QUERY: Record<ScreenView, Record<string, string>> = { island: {}, numbers: { vista: "cifras" }, day: { dia: "1" } };

export function viewFrom(query: Record<string, string | string[] | undefined>): ScreenView {
  if (query.dia === "1") return "day";
  return query.vista === "cifras" ? "numbers" : "island";
}
