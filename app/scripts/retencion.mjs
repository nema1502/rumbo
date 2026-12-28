import { fileURLToPath } from "node:url";

const ayuda = `node scripts/retencion.mjs --dry-run | --run
node scripts/retencion.mjs --request SLUG PASS_ID | --keep-name SLUG PASS_ID | --hide-name SLUG PASS_ID
Simulá sin enviar ni borrar. Para ejecutar o registrar una solicitud verificada: RUMBO_RETENTION=enabled.
Sin aviso confirmado, --run cuenta el evento en errores y sale con código 1.
Without a confirmed notice, --run counts the event in errores and exits with code 1.
Preview without mail or erasure. To run or record a verified request: RUMBO_RETENTION=enabled.`;
const pedidos = new Map([["--request", "solicitud"], ["--keep-name", "conservar"], ["--hide-name", "ocultar"]]);
const [modo, ...args] = process.argv.slice(2);
const simular = modo === "--dry-run";

async function ejecutar() {
  if (modo === "--help" && !args.length) return console.log(ayuda);
  if (!(pedidos.has(modo) ? args.length === 2 && args.every(a => a.trim() && !a.startsWith("-")) :
    (simular || modo === "--run") && !args.length)) {
    process.exitCode = 1;
    return console.error(ayuda);
  }
  if (!simular && process.env.RUMBO_RETENTION !== "enabled") {
    process.exitCode = 1;
    return console.error("Retención apagada. / Retention disabled.");
  }
  process.chdir(fileURLToPath(new URL("../", import.meta.url)));
  const { getDb, closeDb } = await import("../src/server/base/index.ts");
  try {
    if (pedidos.has(modo)) {
      const { registrarPedido } = await import("../src/server/retencion/proceso.ts");
      const evento = await getDb().one("SELECT id FROM events WHERE slug = ?", [args[0]]);
      if (!evento) throw new Error();
      await registrarPedido(evento.id, args[1], pedidos.get(modo));
      return console.log("Pedido registrado. / Request recorded.");
    }
    const { recorrerEventos } = await import("../src/server/retencion/tarea.ts");
    const resumen = await recorrerEventos(simular);
    console.log(JSON.stringify(resumen));
    if (resumen.errores) process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

ejecutar().catch(() => {
  process.exitCode = 1;
  console.error("Revisá la base y el pedido. / Check the database and request.");
});
