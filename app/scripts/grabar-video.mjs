// In English: films the published app on testnet and edits the video of the landing page, the loop of each README and the vertical
// one for social networks, in both languages. Nothing is simulated: if a screen does not say what it should, it stops.
//
// Graba la app publicada, contra la red de prueba, y arma con eso el video de la portada, el bucle de cada README y el parado para
// las redes, en inglés y en castellano. Nada se simula: Chrome abre la app, un guion la toca como la tocaría una persona, y si una
// pantalla no dice lo que tiene que decir, se corta.
//
//   node scripts/grabar-video.mjs
//
// Así, sin decirle nada, hace todo. Lo que se le puede decir:
//
//   --base <dirección>       la app que se filma, si no es la publicada
//   --wall <evento>          de quién es la pared, si no es whole-day. Uno de muestra que ya tuvo su día: se lo ve entero otra vez
//   --lang en,es             los idiomas
//   --evento <uno>,<otro>    el evento de muestra de cada idioma, si no es el de siempre
//   --fase todo              grabar, componer o todo
//   --escena vote,wall       solo esas (abajo está la lista): se vuelve a grabar todo lo que usan, y no se toca lo demás
//   --seguir                 no repite lo que ya quedó: para retomar si se cortó, o para sumar una escena a las que ya están
//   --pieza video,bucle      cuáles se arman: video, bucle y vertical
//   --salida <carpeta>       dónde quedan. Si no se dice, en data/video/listo
//   --musica <archivo>       otra música. Sin decirle nada, a cada video se le compone la suya con lo que se ve en él; con
//                            --musica no, van en silencio, y se entienden igual
//   --sin heart,claps        le saca esas capas a la música, por si alguna molesta. Están en MIX, en lib/video/music.mjs
//
// En orden: lib/video/takes.mjs dice qué se filma, lib/video/stage/scenes.js cómo se ve cada escena, lib/video/words.mjs qué se lee, y
// lib/video/music.mjs cómo suena. Hacen falta Chrome y ffmpeg (FFMPEG=<ruta>, o en el PATH), y no hace falta ninguna clave. Tarda unos
// quince minutos por idioma. Cada corrida inscribe a una persona inventada por idioma en el evento de muestra: entra, vota y se lleva su
// insignia. Si una escena suya se graba sola, es otra persona, que hace lo de antes sin que se la filme. Las palabras de la app salen de
// esta copia, así que tiene que ser la misma versión que la publicada. Lo filmado queda en app/data/video, que no se versiona.
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { APP_DIR } from "./lib/env.mjs";
import { Chrome } from "./lib/video/chrome.mjs";
import { assemble, contactSheet, loop, openStage, poster, renderScene, still } from "./lib/video/compose.mjs";
import { perform, save } from "./lib/video/music.mjs";
import { Shoot, TAKES } from "./lib/video/takes.mjs";

const { values: options } = parseArgs({
  options: {
    base: { type: "string", default: "https://rumbo-eventos.vercel.app" },
    wall: { type: "string", default: "whole-day" },
    lang: { type: "string", default: "en,es" },
    evento: { type: "string" },
    fase: { type: "string", default: "todo" },
    escena: { type: "string" },
    seguir: { type: "boolean", default: false },
    pieza: { type: "string", default: "video,bucle,vertical" },
    trabajo: { type: "string", default: join(APP_DIR, "data", "video") },
    salida: { type: "string" },
    musica: { type: "string" },
    sin: { type: "string" },
    port: { type: "string", default: "9485" },
  },
});

/** El evento de muestra de siempre, en cada idioma. */
const SAMPLE = { en: "community-hackathon", es: "hackaton-de-la-comunidad" };

/** De qué tomas sale cada escena, y en el video parado cuáles cambian: las que no tienen ninguna se dibujan enteras. Con --escena se
 *  puede nombrar una escena o una toma. */
const SCENES = {
  problem: [], intro: ["build"], build: ["build"], gate: ["gate"], again: ["gate"], sponsor: ["gate", "crowd"], vote: ["vote"], badge: ["badge", "gate"], wall: ["wall"], race: ["race", "gate"], end: [],
  phones: ["gate"],
};
const UPRIGHT = { build: "build-phone" };

/**
 * Lo que se entrega. `cover` es el segundo del cartel o de la imagen quieta, `megabytes`, lo más que puede pesar, y `sheet`, la hoja
 * para revisarlo. `light` es la versión que va en el repositorio, donde un archivo no puede pasar de 4 MB: a ese peso, más chica se
 * ve mejor.
 */
const PIECES = {
  video: {
    size: { width: 1920, height: 1080 }, scenes: ["problem", "intro", "build", "gate", "again", "sponsor", "vote", "badge", "wall", "race", "end"], megabytes: 10, name: "rumbo", cover: 7.9,
    light: { width: 1600, megabytes: 4, sound: 96 }, sheet: { columns: 6, width: 480 },
  },
  bucle: { size: { width: 1200, height: 790 }, scenes: ["phones"], megabytes: 3, name: "rumbo", cover: 5.4, sheet: { columns: 4, width: 600 } },
  vertical: { size: { width: 1080, height: 1920 }, scenes: ["problem", "intro", "build", "gate", "again", "sponsor", "vote", "badge", "end"], megabytes: 12, name: "rumbo-vertical", cover: 7.9, sheet: { columns: 10, width: 270 } },
};
const takesOf = (piece, scene) => SCENES[scene].map((take) => (piece === "vertical" && UPRIGHT[take]) || take);

const base = options.base.replace(/\/+$/, "");
const port = Number(options.port);
const work = resolve(options.trabajo);
const output = resolve(options.salida ?? join(work, "listo"));
const langs = options.lang.split(",");
const samples = options.evento?.split(",") ?? langs.map((lang) => SAMPLE[lang]);
const pieces = options.pieza.split(",").filter((name) => PIECES[name]);
const chosen = options.escena?.split(",");
const start = Date.now();
const say = (line) => console.log(`${String(Math.round((Date.now() - start) / 1000)).padStart(5)} s  ${line}`);

/** Dónde queda una toma. La de la terminal es la misma en los dos idiomas. */
const folderOf = (lang, take) => join(work, TAKES[take].isShared ? "todos" : lang, take);
const isDone = (lang, take) => existsSync(join(folderOf(lang, take), "take.json"));

// ---------- Grabar ----------

/** Las que necesitan esas piezas o, si se nombraron escenas o tomas, solo esas. */
const wanted = Object.keys(TAKES).filter((take) =>
  pieces.some((piece) => PIECES[piece].scenes.some((scene) => takesOf(piece, scene).includes(take) && (!chosen || chosen.includes(take) || chosen.includes(scene)))),
);

/** Las que siguen con la misma persona van juntas, en el mismo navegador. */
const batches = (takes) => takes.reduce((all, take) => (TAKES[take].after && all.at(-1)?.includes(TAKES[take].after) ? [...all.slice(0, -1), [...all.at(-1), take]] : [...all, [take]]), []);

const TRIES = 3;

async function filmBatch(lang, takes) {
  const { density } = TAKES[takes[0]];
  const chrome = density && (await Chrome.open({ port, lang, density }));
  const cast = {};
  try {
    for (const take of takes) {
      const began = Date.now();
      const shoot = new Shoot({ chrome, base, lang, sample: samples[langs.indexOf(lang)], wall: options.wall, cast, folder: folderOf(lang, take) });
      await TAKES[take].film(shoot);
      await shoot.save();
      say(`${lang}, ${take}: grabada en ${Math.round((Date.now() - began) / 1000)} s`);
    }
  } finally {
    await chrome?.close();
  }
}

async function film(lang) {
  for (const batch of batches(wanted)) {
    for (let attempt = 1; ; attempt++) {
      // La de la terminal se graba una vez, y al retomar no se repite lo que ya está
      const left = batch.filter((take) => !(isDone(lang, take) && (options.seguir || attempt > 1 || (TAKES[take].isShared && lang !== langs[0]))));
      if (left.length === 0) break;
      try {
        await filmBatch(lang, left);
        break;
      } catch (error) {
        say(`${lang}, ${left.join(" y ")}: ${error.message}`);
        if (attempt === TRIES) throw new Error(`no salió en ${TRIES} intentos. Lo demás quedó: para seguir desde acá, el mismo comando con --seguir`);
      }
    }
  }
}

// ---------- Componer ----------

const HERE = join(dirname(fileURLToPath(import.meta.url)), "lib", "video");
const dateOf = (file) => statSync(file).mtimeMs;
/** Cuándo cambió por última vez lo que dibuja las escenas. */
const edited = Math.max(...["compose.mjs", "art.mjs", "words.mjs", ...readdirSync(join(HERE, "stage")).map((name) => join("stage", name))].map((name) => dateOf(join(HERE, name))));

/** La música que se pidió o, si no se dijo nada, la de ese video: `score` es lo que se ve en él, con sus segundos. */
function musicFor(score, file) {
  if (options.musica) return options.musica === "no" ? undefined : options.musica;
  const { sides, loudness } = perform(score, { without: options.sin?.split(",") });
  save(file, sides);
  say(`su música, a ${loudness.toFixed(1)} LUFS`);
  return file;
}

async function compose(lang) {
  const { art } = await import("./lib/video/art.mjs");
  const drawings = await art();
  mkdirSync(output, { recursive: true });
  for (const piece of pieces) {
    const { size, scenes, megabytes, name, cover, light, sheet } = PIECES[piece];
    const parts = join(work, lang, "montaje", piece);
    mkdirSync(parts, { recursive: true });
    const folders = Object.fromEntries([...new Set(scenes.flatMap((scene) => takesOf(piece, scene)))].map((take) => [take, folderOf(lang, take)]));
    const missing = Object.keys(folders).filter((take) => !isDone(lang, take));
    if (missing.length > 0) throw new Error(`faltan tomas en ${lang}: ${missing.join(", ")}`);

    /** Una escena se dibuja de nuevo si cambió lo que se filmó, cómo se dibuja, o si se la pidió. */
    const isStale = (scene, file) =>
      !existsSync(file) || chosen?.includes(scene) || dateOf(file) < Math.max(edited, ...takesOf(piece, scene).map((take) => dateOf(join(folders[take], "take.json"))));
    const files = scenes.map((scene) => ({ scene, file: join(parts, `${scene}.mp4`) }));
    const stale = files.filter(({ scene, file }) => isStale(scene, file));
    const stage = await openStage({ port: port + 1, lang, size, folders, drawings });
    // Cuánto dura, dónde empieza cada escena, qué suena y en qué ratos cambia de a poco el cuadro entero: todo en segundos del video
    const score = { seconds: 0, cuts: [], beats: [], fades: [] };
    try {
      for (const { scene } of files) {
        const { seconds, beats, fades } = await stage.about(scene);
        const from = score.seconds;
        score.cuts.push({ scene, from });
        score.beats.push(...beats.map(([t, kind]) => ({ t: from + t, scene, kind })));
        score.fades.push(...fades.map((ends) => ends.map((t) => from + t)));
        score.seconds += seconds;
      }
      for (const { scene, file } of stale) say(`${lang}, ${piece}, ${scene}: ${await renderScene(stage, scene, file, takesOf(piece, scene))} cuadros`);
      if (stage.problems.length > 0) throw new Error(`la mesa de montaje falló: ${stage.problems[0]}`);
    } finally {
      await stage.close();
    }

    const { seconds, fades } = score;
    const list = files.map(({ file }) => file);
    const target = join(output, `${name}-${lang}`);
    if (piece === "bucle") {
      say(`${lang}, ${piece}: ${seconds} s y ${await loop(list[0], `${target}.webp`, { megabytes })}`);
      await still(list[0], cover, `${target}-still.webp`);
      await contactSheet(list[0], `${target}-bucle-cuadros.jpg`, { seconds, ...sheet });
      continue;
    }
    const music = musicFor(score, join(parts, "musica.wav"));
    const weight = await assemble(list, `${target}.mp4`, { seconds, megabytes, music, fades });
    if (light) await assemble(list, `${target}-liviano.mp4`, { seconds, music, fades, ...light });
    await poster(`${target}.mp4`, cover, `${target}.jpg`, Math.min(1280, size.width));
    await contactSheet(`${target}.mp4`, `${target}-cuadros.jpg`, { seconds, ...sheet });
    say(`${lang}, ${piece}: ${seconds} s y ${weight.toFixed(1)} MB en ${target}.mp4`);
  }
}

try {
  const unknown = chosen?.filter((name) => !SCENES[name] && !TAKES[name]) ?? [];
  if (unknown.length > 0) throw new Error(`no existe ${unknown.join(", ")}. Hay: ${[...new Set([...Object.keys(SCENES), ...Object.keys(TAKES)])].join(", ")}`);
  if (samples.length !== langs.length) throw new Error(`--evento lleva un evento por idioma: ${langs.join(" y ")}`);
  for (const lang of langs) {
    if (options.fase !== "componer") await film(lang);
    if (options.fase !== "grabar") await compose(lang);
  }
  say("terminado");
} catch (error) {
  console.error(`\nNo salió: ${error.message}`);
  process.exitCode = 1;
}
