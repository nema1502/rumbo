import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { existsSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { backupKey, snapshot } from "./lib/copia.mjs";

function destination(file) {
  assert(isAbsolute(file));
  const dir = realpathSync(dirname(file));
  const info = statSync(dir);
  assert(info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077));
  for (let path = dir; ; path = dirname(path)) {
    assert(!existsSync(join(path, ".git")));
    if (dirname(path) === path) break;
  }
  const target = join(dir, basename(file));
  assert(!existsSync(target));
  return target;
}

try {
  assert.equal(process.argv.length, 3);
  const file = destination(process.argv[2]);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", backupKey(), nonce);
  const encrypted = cipher.update(JSON.stringify(await snapshot()));
  writeFileSync(file, Buffer.concat([nonce, encrypted, cipher.final(), cipher.getAuthTag()]),
    { flag: "wx", mode: 0o600, flush: true });
  console.log("Copia cifrada. / Encrypted backup saved.");
} catch {
  console.error("No se guardó la copia. Revisá la carpeta privada, el nombre nuevo, la llave y la base. / Backup failed. Check the private directory, unused filename, key and database.");
  process.exitCode = 1;
}
