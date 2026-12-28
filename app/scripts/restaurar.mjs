// pnpm db:restaurar <archivo>: comprueba que una copia sirve. La carga en el Postgres vacío de esta máquina que diga
// RUMBO_RESTORE_URL (el que levanta pnpm db:local --datos memoria), y arma ahí las tablas con las mismas migraciones.
//
// No toca ninguna otra base: ni lee DATABASE_URL, ni acepta una de afuera, ni una que ya tenga datos. MANUAL.md, "Copias de la base".
import { createDecipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { backupKey, explain, need, restore, sizeOf } from "./lib/copia.mjs";

/** Lo que dice la copia, si está entera y la llave es la suya: antes de comprobarlo no se usa nada. */
function open(bytes, key) {
  need(bytes.length > 28, "el archivo no es una copia.");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12), { authTagLength: 16 });
  cipher.setAuthTag(bytes.subarray(-16));
  const clear = cipher.update(bytes.subarray(12, -16));
  try {
    cipher.final();
  } catch {
    need(false, "la llave no es la de esta copia, o el archivo está dañado.");
  }
  return JSON.parse(clear.toString("utf8"));
}

try {
  need(process.argv[2], "falta el archivo de la copia.");
  const data = open(readFileSync(process.argv[2]), backupKey());
  await restore(data);
  console.log(`Copia restaurada en esta máquina: ${sizeOf(data)}.`);
} catch (error) {
  console.error(`No se restauró la copia: ${explain(error)}`);
  process.exitCode = 1;
}
