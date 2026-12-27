import assert from "node:assert/strict";
import { createDecipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { backupKey, restore } from "./lib/copia.mjs";

try {
  assert.equal(process.argv.length, 3);
  const bytes = readFileSync(process.argv[2]);
  assert(bytes.length > 28);
  const cipher = createDecipheriv("aes-256-gcm", backupKey(), bytes.subarray(0, 12), { authTagLength: 16 });
  cipher.setAuthTag(bytes.subarray(-16));
  const clear = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]);
  await restore(JSON.parse(clear.toString("utf8")));
  console.log("Copia restaurada en local. / Backup restored locally.");
} catch {
  console.error("No se pudo restaurar. Revisá la copia, la llave y la base local vacía con las mismas migraciones. / Restore failed. Check the backup, key and empty local database with matching migrations.");
  process.exitCode = 1;
}
