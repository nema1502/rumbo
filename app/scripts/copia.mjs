// pnpm db:copia <archivo>: guarda en un archivo nuevo y cifrado los datos de las tablas de Rumbo que hay en DATABASE_URL.
//
//   pnpm db:copia "$HOME/copias-rumbo/2026-12-29-cierre.rumbo"
//
// DATABASE_URL y RUMBO_BACKUP_KEY salen solo del entorno: a propósito no lee .env.local. Cuándo hacer una copia, cómo escribir las
// llaves sin que queden en ningún lado y cómo comprobarla: MANUAL.md, "Copias de la base".
import { createCipheriv, randomBytes } from "node:crypto";
import { existsSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, sep } from "node:path";
import { backupKey, explain, need, sizeOf, snapshot } from "./lib/copia.mjs";

const HOW = "una carpeta que ya exista, solo de tu usuario, y con un nombre nuevo";

/** En Windows no hay permisos de Unix: vale lo que está adentro de la carpeta personal, que los demás usuarios no abren. */
function isPrivate(dir) {
  if (process.platform === "win32") return (dir + sep).toLowerCase().startsWith((realpathSync.native(homedir()) + sep).toLowerCase());
  const { uid, mode } = statSync(dir);
  return uid === process.getuid() && !(mode & 0o077);
}

function destination(file = "") {
  need(isAbsolute(file) && existsSync(dirname(file)), `hace falta la ruta completa del archivo, en ${HOW}.`);
  const dir = realpathSync.native(dirname(file));
  need(isPrivate(dir), `otras personas pueden abrir ${dir}. Elegí ${HOW}.`);
  need(!/onedrive|dropbox|google ?drive|icloud|cloudstorage/i.test(dir), `${dir} se sincroniza con la nube. Elegí ${HOW}.`);
  for (let path = dir; ; path = dirname(path)) {
    need(!existsSync(join(path, ".git")), `${path} es un repositorio. Elegí ${HOW}.`);
    if (dirname(path) === path) break;
  }
  const target = join(dir, basename(file));
  need(!existsSync(target), `${target} ya existe, y una copia no se pisa.`);
  return target;
}

try {
  const file = destination(process.argv[2]);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", backupKey(), nonce);
  const data = await snapshot();
  const encrypted = cipher.update(JSON.stringify(data));
  writeFileSync(file, Buffer.concat([nonce, encrypted, cipher.final(), cipher.getAuthTag()]), { flag: "wx", mode: 0o600, flush: true });
  console.log(`Copia cifrada: ${sizeOf(data)}.`);
} catch (error) {
  console.error(`No se guardó la copia: ${explain(error)}`);
  process.exitCode = 1;
}
