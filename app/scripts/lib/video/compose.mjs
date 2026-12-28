// El montaje: una página propia dibuja cada cuadro con lo que se filmó (stage/), y ffmpeg los junta. Cada escena queda en su archivo,
// así que cambiar una no obliga a dibujar las demás.
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Chrome } from "./chrome.mjs";
import { ffmpeg, lengthOf, putAway, unpack } from "./ffmpeg.mjs";
import { ADDRESS, WORDS } from "./words.mjs";

export const FPS = 30;
const STAGE = pathToFileURL(join(fileURLToPath(new URL(".", import.meta.url)), "stage", "stage.html")).href;

// Los cuadros llegan en JPEG, con sus colores enteros (BT.601). El video sale en BT.709 y con las marcas puestas: es lo que todos
// los navegadores muestran igual, también Safari en el celular.
const TO_VIDEO = "scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p";
const COLOR = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
// La vuelta: de un cuadro del video a una imagen. Hay que decirlo entero: si no, el verde de la app sale de otro verde.
const FROM_VIDEO = "in_color_matrix=bt709:in_range=limited";
const TO_WEBP = `scale=${FROM_VIDEO},format=bgra`;
const toJpeg = (width) => `scale=${width}:-2:flags=lanczos:${FROM_VIDEO}:out_color_matrix=bt601:out_range=full,format=yuvj420p`;

/** Cuántas veces más datos lleva un rato en que todo el cuadro cambia de a poco. */
const FADES = 3.5;

/** La mesa, con todo lo filmado en ese idioma ya puesto. */
export async function openStage({ port, lang, size, folders, drawings }) {
  const takes = Object.fromEntries(
    Object.entries(folders).map(([name, folder]) => [name, { url: pathToFileURL(folder).href, ...JSON.parse(readFileSync(join(folder, "take.json"), "utf8")) }]),
  );
  const chrome = await Chrome.open({ port, density: 1, flags: ["--allow-file-access-from-files"] });
  try {
    const page = await chrome.page("montaje", size);
    await page.go(STAGE);
    await page.until("window.show", "la mesa de montaje");
    await page.eval(`window.load(${JSON.stringify({ takes, art: drawings, words: { ...WORDS[lang], address: ADDRESS } })}, ${JSON.stringify(size)})`);
    const inPhotos = new Set();
    const reelsOf = (name) => Object.keys(takes[name].reels);
    /** Deja en fotos solo lo que filmaron esas tomas: todas juntas son gigas. */
    const keepOpen = async (names) => {
      for (const name of inPhotos) {
        if (names.includes(name)) continue;
        for (const reel of reelsOf(name)) putAway(folders[name], reel);
        inPhotos.delete(name);
      }
      for (const name of names) {
        if (inPhotos.has(name)) continue;
        inPhotos.add(name);
        for (const reel of reelsOf(name)) await unpack(folders[name], reel);
      }
    };
    return {
      keepOpen,
      about: (scene) => page.eval(`window.about(${JSON.stringify(scene)})`),
      async picture(scene, t, quality = 95) {
        await page.eval(`window.show(${JSON.stringify(scene)}, ${t})`);
        const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality, optimizeForSpeed: true });
        return Buffer.from(data, "base64");
      },
      problems: page.errors,
      async close() {
        await chrome.close();
        await keepOpen([]);
      },
    };
  } catch (error) {
    await chrome.close();
    throw error;
  }
}

/** Una escena, cuadro por cuadro, casi sin perder nada. `takes`: de qué tomas sale. */
export async function renderScene(stage, scene, file, takes) {
  await stage.keepOpen(takes);
  const frames = Math.round((await stage.about(scene)).seconds * FPS);
  await ffmpeg(["-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "pipe:0", "-vf", TO_VIDEO, ...COLOR, "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", file], async (write) => {
    for (let frame = 0; frame < frames; frame++) await write(await stage.picture(scene, frame / FPS));
  });
  return frames;
}

/**
 * Junta las escenas y lo deja del peso y del ancho que se pide: primero mira dónde hacen falta más datos, y después los reparte.
 * `sound`: lo que ocupa la música, en kilobits por segundo. `fades`: los ratos en que todo el cuadro cambia de a poco.
 */
export async function assemble(files, target, { seconds, megabytes, width, music, sound = 128, fades = [] }) {
  // Lo de paso queda con las escenas, y no al lado del video
  const [list, notes] = ["escenas.txt", "reparto"].map((name) => join(dirname(files[0]), name));
  writeFileSync(list, files.map((file) => `file '${file.replaceAll("\\", "/")}'`).join("\n"));
  const rate = `${Math.floor((megabytes * 8000 * 0.95) / seconds - (music ? sound : 0))}k`;
  const input = ["-f", "concat", "-safe", "0", "-i", list];
  // Tarda más que lo de siempre, y se nota donde más se mueve, que es la pared acelerada, y en las noches (aq-mode). El nivel es el
  // que abre cualquier celular: sin pedirlo, sale uno que en los más viejos no se ve.
  const quality = ["-preset", "slower", "-tune", "animation", "-aq-mode", "3", "-level:v", "4.1", "-refs", "4"];
  // Entre dos cuadros de esos casi no hay diferencia, así que les toca poco, y se ven en cuadraditos: ahí van más datos
  const zones = fades.length > 0 ? ["-x264-params", `zones=${fades.map(([from, to]) => `${Math.round(from * FPS)},${Math.round(to * FPS) - 1},b=${FADES}`).join("/")}`] : [];
  const video = [...(width ? ["-vf", `scale=${width}:-2:flags=lanczos`] : []), "-c:v", "libx264", ...quality, ...zones, "-b:v", rate, "-pix_fmt", "yuv420p", ...COLOR, "-passlogfile", notes];
  // La que se compuso para el video termina con él, y no se le toca el final; una más larga se corta y se va apagando
  const leaves = music && (await lengthOf(music)) > seconds + 0.5 ? ["-af", `afade=t=out:st=${seconds - 2}:d=2`] : [];
  const heard = music ? ["-map", "0:v", "-map", "1:a", ...leaves, "-c:a", "aac", "-b:a", `${sound}k`, "-t", String(seconds)] : ["-an"];
  await ffmpeg([...input, ...video, "-pass", "1", "-an", "-f", "null", process.platform === "win32" ? "NUL" : "/dev/null"]);
  await ffmpeg([...input, ...(music ? ["-i", music] : []), ...video, "-pass", "2", ...heard, "-movflags", "+faststart", "-map_metadata", "-1", target]);
  return statSync(target).size / 1e6;
}

/** Cuántos cuadros por segundo lleva el bucle, y con qué calidades se prueba. */
const LOOP_FPS = 20;
const QUALITIES = [80, 75, 70, 60, 50];

/** El bucle de un README: una imagen animada que vuelve a empezar sola. Se prueba con menos calidad hasta que entra en su peso. */
export async function loop(file, target, { megabytes }) {
  for (const quality of QUALITIES) {
    await ffmpeg(["-i", file, "-vf", `fps=${LOOP_FPS},${TO_WEBP}`, "-c:v", "libwebp_anim", "-quality", String(quality), "-compression_level", "6", "-loop", "0", "-an", "-map_metadata", "-1", target]);
    const weight = statSync(target).size / 1e6;
    if (weight <= megabytes) return `${weight.toFixed(1)} MB con calidad ${quality}`;
  }
  throw new Error(`el bucle no entra en ${megabytes} MB: hay que achicarlo`);
}

/** Un cuadro del bucle, quieto: es lo que ve en el README quien pidió menos movimiento. */
export const still = (file, second, target) => ffmpeg(["-ss", String(second), "-i", file, "-frames:v", "1", "-vf", TO_WEBP, "-c:v", "libwebp", "-quality", "88", "-map_metadata", "-1", target]);

/** Un cuadro del video, para el cartel, de ese ancho. */
export const poster = (video, second, target, width) => ffmpeg(["-ss", String(second), "-i", video, "-frames:v", "1", "-vf", toJpeg(width), "-q:v", "3", "-map_metadata", "-1", target]);

/** Un cuadro por segundo en una sola hoja, para revisarlo de un vistazo. */
export const contactSheet = (video, target, { seconds, columns, width }) =>
  ffmpeg(["-i", video, "-vf", `fps=1,${toJpeg(width)},tile=${columns}x${Math.ceil(seconds / columns)}:padding=6:color=0x333333`, "-frames:v", "1", "-q:v", "3", target]);
