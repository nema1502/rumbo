// Recursos del celular: una adquisición por período visible y limpieza también si llega tarde.
import { normalizeStationCode, STATION_CODE_LENGTH } from "./station-code.ts";

type Parar = () => void;
type Visibilidad = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

export function mientrasVisible(
  iniciar: (vigente: () => boolean) => Promise<Parar | void> | Parar | void,
  doc: Visibilidad = document,
  pagina: Pick<Window, "addEventListener" | "removeEventListener"> = window,
): Parar {
  let cerrado = false;
  let fuera = false;
  let actual: { parar?: Parar } | null = null;
  const ocultar = () => {
    const anterior = actual;
    actual = null;
    anterior?.parar?.();
  };
  const actualizar = () => {
    if (cerrado || fuera || doc.visibilityState !== "visible") return ocultar();
    if (actual) return;
    const turno: { parar?: Parar } = {};
    actual = turno;
    const vigente = () => !cerrado && actual === turno;
    void (async () => {
      try {
        const parar = await iniciar(vigente);
        if (!vigente()) parar?.();
        else turno.parar = parar || undefined;
      } catch {
        // API ausente, batería baja o permiso denegado: el puesto sigue funcionando.
      }
    })();
  };
  const salir = () => { fuera = true; ocultar(); };
  const volver = () => { fuera = false; actualizar(); };
  doc.addEventListener("visibilitychange", actualizar);
  pagina.addEventListener("pagehide", salir);
  pagina.addEventListener("pageshow", volver);
  actualizar();
  return () => {
    cerrado = true;
    ocultar();
    doc.removeEventListener("visibilitychange", actualizar);
    pagina.removeEventListener("pagehide", salir);
    pagina.removeEventListener("pageshow", volver);
  };
}

export function mantenerPantalla(
  doc: Visibilidad = document,
  nav: { wakeLock?: Pick<WakeLock, "request"> } = navigator,
  pagina: Pick<Window, "addEventListener" | "removeEventListener"> = window,
): Parar {
  return mientrasVisible(async () => {
    const lock = await nav.wakeLock?.request("screen");
    return () => { void lock?.release().catch(() => {}); };
  }, doc, pagina);
}

/** Se consume antes de cargar recursos. No interpreta URLs pegadas: eso le corresponde al parser. */
export function consumirCodigoFragmento(
  lugar: Pick<Location, "hash" | "pathname" | "search">,
  historial: Pick<History, "state" | "replaceState">,
): string | null {
  if (!lugar.hash) return null;
  const fragmento = lugar.hash.slice(1);
  try {
    historial.replaceState(historial.state, "", lugar.pathname + lugar.search);
  } catch {
    return null; // Si no se puede retirar de la dirección, no se abre automáticamente.
  }
  const codigo = normalizeStationCode(fragmento);
  return codigo.length === STATION_CODE_LENGTH ? codigo : null;
}

/** No manda fragmentos, APIs ni recursos de terceros ajenos al caché del escáner. */
export function urlsRecursosSeguros(recursos: Iterable<string>, origen: string): string[] {
  const urls = new Set<string>();
  for (const recurso of recursos) {
    try {
      const url = new URL(recurso, origen);
      if (url.hash || url.username || url.password || !["https:", "http:"].includes(url.protocol)) continue;
      if (url.origin !== origen && !["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) continue;
      if (url.pathname.startsWith("/api/")) continue;
      urls.add(url.href);
    } catch { /* un recurso inválido no impide guardar los otros */ }
  }
  return [...urls];
}
