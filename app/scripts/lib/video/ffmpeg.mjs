// Lo que se le pide a ffmpeg, y cómo se guarda lo filmado. Una toma son cientos de fotos: sueltas pesan cientos de megas, y juntas
// en un archivo de video, veinte veces menos. Así queda guardada, y se la abre en fotos solo mientras se monta con ella.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const FFMPEG = [process.env.FFMPEG, join(process.env.LOCALAPPDATA ?? "", "Programs", "ffmpeg", "bin", "ffmpeg.exe")].find((path) => path && existsSync(path)) ?? "ffmpeg";

/** Corre ffmpeg. Con `feed`, le va pasando cuadros por la entrada. */
export async function ffmpeg(args, feed) {
  const child = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["pipe", "ignore", "pipe"] });
  let problem = "";
  child.stderr.on("data", (data) => (problem += data));
  const done = new Promise((ok, fail) => {
    child.on("error", fail);
    child.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg salió con ${code}: ${problem.slice(0, 400)}`))));
  });
  done.catch(() => {});
  if (feed) await feed((picture) => (child.stdin.write(picture) ? undefined : new Promise((next) => child.stdin.once("drain", next))));
  child.stdin.end();
  await done;
}

/** Cuántos segundos dura un archivo. Lo dice ffmpeg al abrirlo, aunque después se queje de que no se le pidió nada. */
export async function lengthOf(file) {
  const child = spawn(FFMPEG, ["-hide_banner", "-i", file], { stdio: ["ignore", "ignore", "pipe"] });
  let said = "";
  child.stderr.on("data", (data) => (said += data));
  await new Promise((done, fail) => child.on("close", done).on("error", fail));
  const [, hours, minutes, seconds] = /Duration: (\d+):(\d+):([\d.]+)/.exec(said) ?? [];
  if (!seconds) throw new Error(`no se pudo abrir ${file}: ${said.slice(-200)}`);
  return hours * 3600 + minutes * 60 + Number(seconds);
}

const packed = (folder, name) => join(folder, `${name}.mp4`);
/** Un cuadro del archivo por cada foto: ni uno más ni uno menos, que las horas van aparte. Y los colores, como están. */
const AS_IT_IS = ["-fps_mode", "passthrough", "-pix_fmt", "yuvj420p"];

/** Junta en un archivo las fotos de una película, y las saca. */
export async function pack(folder, name) {
  const photos = join(folder, name);
  // El video pide medidas pares: si la pantalla mide un punto más, el último renglón se pierde
  await ffmpeg(["-framerate", "30", "-start_number", "0", "-i", join(photos, "%d.jpg"), "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0", ...AS_IT_IS, "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", packed(folder, name)]);
  rmSync(photos, { recursive: true });
}

/** Vuelve a abrir en fotos una película guardada. */
export async function unpack(folder, name) {
  const photos = join(folder, name);
  mkdirSync(photos, { recursive: true });
  await ffmpeg(["-i", packed(folder, name), ...AS_IT_IS, "-start_number", "0", "-q:v", "2", join(photos, "%d.jpg")]);
}

/** Saca las fotos de una película que ya está guardada. */
export function putAway(folder, name) {
  if (existsSync(packed(folder, name))) rmSync(join(folder, name), { recursive: true, force: true });
}
