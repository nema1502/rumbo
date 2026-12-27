// Abrir una votación del evento: lo piden el formulario y la que ya viene propuesta. Crea su contrato, así que tarda unos
// segundos, y después la pregunta y las opciones no se cambian: por eso cada pantalla pregunta antes.
import { VOTES_FOR_SECRECY } from "@/lib/voto/mezcla.ts";

/** Con cinco ya cuesta adivinar un voto, pero alcanza con que unos pocos se pongan de acuerdo: se sugieren diez. */
export const MINIMO = { desde: 5, hasta: 1024, sugerido: VOTES_FOR_SECRECY };
/** El tope del contrato y del servidor (OPTIONS_MAX): alcanza para los equipos de una hackatón. */
export const MAX_OPCIONES = 32;

/** Cómo salió: abierta, la sesión del panel vencida, o la clave del texto que dice por qué no. */
export type Apertura = "abierta" | "vencida" | { error: string };

export async function abrirVotacion(slug: string, votacion: { question: string; options: string[]; minEnrolled: number }): Promise<Apertura> {
  try {
    const body = JSON.stringify({ action: "create", ...votacion });
    const res = await fetch(`/api/admin/${slug}/votacion`, { method: "POST", headers: { "content-type": "application/json" }, body });
    if (res.status === 401) return "vencida";
    if (res.ok) return "abierta";
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    return { error: error === "not_published" || error === "too_many" ? `voto.panel.error.${error}` : "voto.panel.error.crear" };
  } catch {
    return { error: "voto.panel.error.crear" };
  }
}
