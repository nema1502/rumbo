import { getDb } from "../base/index.ts";
import { procesarEvento } from "./proceso.ts";

export async function recorrerEventos(simular: boolean) {
  const total = { simular, eventos: 0, dieta: 0, datos: 0, solicitud: 0, avisos: 0, borrados: 0, errores: 0 };
  if (!simular && process.env.RUMBO_RETENTION !== "enabled") return total;
  const eventos = await getDb().all("SELECT id FROM events ORDER BY id");
  for (const evento of eventos) {
    try {
      const datos = await procesarEvento(String(evento.id), { simular });
      total.eventos++;
      for (const campo of ["dieta", "datos", "solicitud", "avisos", "borrados"] as const) total[campo] += datos[campo];
    } catch {
      total.errores++;
    }
  }
  return total;
}

let iniciado = false;
export function programarRetencion() {
  if (iniciado || process.env.RUMBO_RETENTION !== "enabled") return;
  iniciado = true;
  async function ciclo() {
    try {
      const total = await recorrerEventos(false);
      if (total.errores) console.error("[retención] Eventos con errores:", total.errores);
    } catch {
      console.error("[retención] No se pudo recorrer los eventos.");
    } finally {
      setTimeout(ciclo, 3600000).unref();
    }
  }
  void ciclo();
}
