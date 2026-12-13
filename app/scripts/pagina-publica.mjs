// El JSON de la página pública con los números de cada evento (site/numeros.html). Lee la lista de eventos, toma
// solo los que tienen `optIn: true` (la comunidad dijo que sí) y arma sus números con el mismo código del informe
// (src/server/informe.ts), desde la base o desde el JSON de `scripts/informe.mjs --json`. La suma y lo que queda
// afuera (lo que quien organiza carga a mano, lo de quien auspicia) están en src/server/informe/publico.ts.
//
// Uso:
//   node scripts/pagina-publica.mjs --eventos <lista.json> [--salida <archivo.json>]
// Sin --salida, el JSON queda en site/datos/numeros.json, que es el que lee la página.
//
// La lista:
//   { "events": [
//       { "slug": "devfest-scz", "optIn": true, "photo": "assets/numeros/devfest-scz.jpg",
//         "alt": { "es": "La fila de la puerta", "en": "The line at the door" } },
//       { "slug": "meetup-lpz", "optIn": true, "datos": "informes/meetup-lpz.json", "video": "https://..." },
//       { "slug": "hackaton-cbba", "optIn": false }
//   ] }
// Un evento sin "optIn": true no entra, y de él no se lee nada. "datos" (relativo a la lista) usa ese JSON en vez de
// la base. "photo" y "video" van como rutas del sitio (assets/...) o enlaces https.
//
// En la red de prueba, los enlaces a stellar.expert dejan de abrir cuando la red se reinicia (el 16 de diciembre de
// 2026): conviene armar el JSON antes, desde la base o desde los JSON del informe que ya estaban guardados.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { APP_DIR } from "./lib/env.mjs";
import { validateUniqueEventSlugs } from "../src/server/informe/consentimiento.ts";

const { values } = parseArgs({
  options: {
    eventos: { type: "string" },
    salida: { type: "string" },
  },
});

let usedDb = false;
try {
  if (!values.eventos) throw new Error("Pasá --eventos <lista.json>: los eventos y si su comunidad aceptó mostrarlos.");
  // Las rutas relativas se leen desde donde se corrió el comando, antes de que abrir la base cambie a app/.
  const lista = resolve(values.eventos);
  const salida = values.salida ? resolve(values.salida) : join(APP_DIR, "..", "site", "datos", "numeros.json");
  const config = JSON.parse(readFileSync(lista, "utf8"));
  if (!Array.isArray(config?.events)) throw new Error(`${values.eventos} tiene que traer "events": una lista.`);
  validateUniqueEventSlugs(config.events);

  const { buildPublicPageData, isPublicOptIn } = await import("../src/server/informe/publico.ts");
  const { reportFromDb, reportFromFile } = await import("./lib/informe-datos.mjs");
  const { validateReportData } = await import("./lib/informe-pdf.mjs");
  const optIns = config.events.filter(isPublicOptIn);

  const reports = [];
  for (const entry of optIns) {
    let data;
    if (entry.datos) data = reportFromFile(resolve(dirname(lista), entry.datos));
    else {
      usedDb = true;
      data = (await reportFromDb(entry.slug)).data;
    }
    validateReportData(data);
    if (data.event.slug !== entry.slug) throw new Error(`${entry.datos} es de ${data.event.slug}, no de ${entry.slug}.`);
    reports.push(data);
  }

  const page = buildPublicPageData(reports, optIns);
  mkdirSync(dirname(salida), { recursive: true });
  writeFileSync(salida, `${JSON.stringify(page, null, 2)}\n`);
  const afuera = config.events.length - optIns.length;
  console.log(`Página pública: ${page.events.length} eventos en ${salida}${afuera > 0 ? ` (${afuera} sin el sí de su comunidad, afuera)` : ""}.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

// Con Postgres el pool deja las conexiones abiertas un rato: se cierra, así el script termina enseguida.
if (usedDb) {
  const { closeDb } = await import("../src/server/base/index.ts");
  await closeDb();
}
