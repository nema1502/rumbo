// Sin cargar .env ni abrir datos al pedir ayuda o rechazar los argumentos.
import { pathToFileURL } from "node:url";

export const HELP = `Uso: node scripts/sincronizar-pendientes.mjs --evento SLUG
     node scripts/sincronizar-pendientes.mjs --help

Recorre solo las entradas y los canjes ya persistidos de ese evento, de a uno,
con su clientId original: primero entradas, después canjes, por hora de lectura.
Usa la base y la cadena configuradas en el entorno del proceso; no carga .env.
Es una operación local de administración, no una ruta pública.
Con SQLite, detener antes otros procesos que sincronicen esa misma base.
No recupera la cola que todavía está solo en un celular.
Consulta los hashes anteriores con la lógica normal del escáner antes de reenviar.
No fuerza rechazos ni inventa entradas para canjes sin check-in.
Las filas sin clientId y los rechazos permanentes se listan sin enviarse.
Salida JSON: evento y resultados por id/clientId, acción, estado, hash y error.
Códigos de salida: 0 sin pendientes; 1 quedan registros para revisar;
2 invocación inválida, evento inexistente o fallo operativo.`;

async function openRuntime() {
  const { getRepo } = await import("../src/server/repo.ts");
  const { closeDb } = await import("../src/server/base/index.ts");
  return { repo: getRepo(), close: closeDb };
}

// La prueba inyecta repo/cadena falsos; la CLI nunca acepta módulos o archivos del usuario.
export async function main(args, { open = openRuntime, stdout = console.log, stderr = console.error } = {}) {
  if (args.length === 1 && args[0] === "--help") { stdout(HELP); return 0; }
  if (args.length !== 2 || args[0] !== "--evento" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args[1]) || args[1].length > 60) {
    stderr("Uso inválido. Consultá --help.");
    return 2;
  }
  try {
    const { replayPending } = await import("../src/server/escaner-reenviar.ts");
    const runtime = await open();
    try {
      const report = await replayPending(runtime.repo, args[1], runtime.chain);
      if (!report) { stderr("Evento inexistente."); return 2; }
      stdout(JSON.stringify(report));
      return report.results.some((r) => r.status !== "synced") ? 1 : 0;
    } finally {
      await runtime.close();
    }
  } catch {
    // No imprimir excepciones de configuración/base que puedan incluir secretos.
    stderr("No se pudo completar la sincronización. Revisá la configuración y los registros del servidor.");
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
