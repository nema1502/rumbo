import { getDb, type Db } from "../base/index.ts";
import { conLectura } from "./lectura.ts";
import { procesarEvento } from "./proceso.ts";

export async function recorrerEventos(simular: boolean) {
  const total = { simular, eventos: 0, dieta: 0, datos: 0, solicitud: 0, avisos: 0, borrados: 0, errores: 0 };
  if (!simular && process.env.RUMBO_RETENTION !== "enabled") return total;
  // Una sentencia fallida aborta la transacción de Postgres. Aislar cada lectura de evento.
  const listar = (db: Db) => db.all("SELECT id FROM events ORDER BY id");
  const recorrer = async () => {
    const eventos = simular ? await conLectura(listar, []) : await listar(getDb());
    for (const evento of eventos) {
      try {
        const procesar = (db: Db) => procesarEvento(String(evento.id), { simular, db });
        const datos = simular ? await conLectura(procesar, null) : await procesar(getDb());
        if (!datos) throw new Error("Base no disponible");
        total.eventos++;
        if (datos.avisoFallido) total.errores++;
        for (const campo of ["dieta", "datos", "solicitud", "avisos", "borrados"] as const) total[campo] += datos[campo];
      } catch {
        total.errores++;
      }
    }
    return total;
  };
  return recorrer();
}

let iniciado = false;
export function programarRetencion() {
  if (iniciado || process.env.VERCEL === "1" || process.env.RUMBO_RETENTION !== "enabled") return;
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
