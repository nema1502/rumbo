// El video para compartir: seis segundos en vertical, hechos en el celular, sin servidor y sin el QR. Qué pasa en cada cuadro lo dice
// moments.ts. Acá se le pide a la luz de la credencial (glow.ts) cómo se ve en ese instante, se ponen encima la persona y lo que se
// lee (story.ts), y la placa junta todo (film.glsl.ts). El navegador lo codifica (VideoEncoder) y mp4.ts lo guarda. Donde el
// navegador no sabe hacerlo, se comparte la imagen quieta.
import type { Glow } from "../day.ts";
import { FILM } from "./film.glsl.ts";
import { MOST_LEAN, type GlowHandle } from "./glow.ts";
import { FPS, PLAY, momentsOf, type Moment } from "./moments.ts";
import { isSound, mp4, type Frame, type Made } from "./mp4.ts";
import { openPane } from "./pane.ts";
import { TALL, WIDE, personIn, personNow, placeArt, sealNow, spotOf, writeName, writeSource, writeWords, type Pen, type Spot, type StoryOptions, type StoryWords } from "./story.ts";

/** Los dos lados son múltiplos de 16. Hay celulares que recortan lo que sobra, y 1080 no lo es. */
const SIZE = { width: 720, height: 1280 } as const;
const DENSITY = SIZE.width / WIDE;
const BITRATE = 2_500_000;
/** En la negra los resplandores se apagan de a poco: con lo de siempre, lo oscuro se parte en cuadraditos. */
const DARK_BITRATE = 4_000_000;
/** Del que mejor se ve al que sabe hacer cualquiera. */
const CODECS = ["avc1.64001f", "avc1.4d001f", "avc1.42e01f"] as const;
/** Los colores en que lo deja film.glsl.ts. */
const COLORS = { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false } as const;

const wait = (ms = 0) => new Promise((done) => setTimeout(done, ms));

function sheetOf(): Pen {
  const pen = Object.assign(document.createElement("canvas"), SIZE).getContext("2d")!;
  pen.scale(DENSITY, DENSITY);
  return pen;
}

/** Lo que tarda el viento en ir, y en cuántas fotos se lo guarda. En lo que dura el juego de la luz va y vuelve una vez, y termina como empezó:
    al repetirse, el video no salta. */
const [SWAY, SHOTS] = [PLAY / 2, 9];

/** La persona, que no saluda: respira, y el viento le mueve la ropa. Son los movimientos que ya tiene en la página (hero.css), parados en
    cada instante, y dice cuál toca. */
async function breathing(person: SVGSVGElement, words: StoryWords, spot: Spot): Promise<(seconds: number) => (pen: Pen) => void> {
  // Se hace con una copia que no se ve: la de la página no salta.
  const twin = person.cloneNode(true) as SVGSVGElement;
  const aside = document.createElement("div");
  aside.style.cssText = "position:absolute;opacity:0";
  aside.append(twin);
  person.parentElement!.append(aside);
  const shots: ((pen: Pen) => void)[] = [];
  const moves = twin.getAnimations({ subtree: true }) as CSSAnimation[];
  for (const move of moves) {
    // El resplandor ya está prendido; lo demás queda parado, a mano
    if (move.animationName === "hero-lit") move.cancel();
    else move.pause();
  }
  const sways = moves.filter(({ animationName }) => animationName !== "hero-lit");
  for (let i = 0; i < SHOTS; i++) {
    for (const sway of sways) sway.currentTime = (i / (SHOTS - 1)) * Number(sway.effect!.getTiming().duration);
    shots.push(await personNow(twin, words, DENSITY, spot));
  }
  aside.remove();
  return (seconds) => {
    const at = (seconds / SWAY) % 2;
    return shots[Math.round(Math.min(at, 2 - at) * (SHOTS - 1))]!;
  };
}

/** En la negra la persona espera a oscuras y se prende cuando le llega la ola: a cuánto del centro de la credencial está, en px, y en cuánto
    termina de verse. */
const [NEAR, SPREAD] = [60, 110];
const NIGHT = "5, 5, 8";

/** Hacia dónde quedan el ancho y el alto de la credencial al inclinarse: lo mismo que hace la página con rotateX y rotateY. */
function leaning({ turn: [x, y], size }: Moment, { unit }: Spot): Record<"uAcross" | "uDown", number[]> {
  const [a, b] = [(-y * MOST_LEAN * Math.PI) / 180, (x * MOST_LEAN * Math.PI) / 180];
  // A cuánto está quien mira (perspective, en glow.css)
  const eye = 1150 * unit * DENSITY;
  return {
    uAcross: [size * Math.cos(b), size * Math.sin(a) * Math.sin(b), (-size * Math.cos(a) * Math.sin(b)) / eye],
    uDown: [0, size * Math.cos(a), (size * Math.sin(a)) / eye],
  };
}

async function configFor(bitrate: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined") return null;
  for (const codec of CODECS) {
    const config = { codec, ...SIZE, framerate: FPS, bitrate };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config;
  }
  return null;
}

export interface FilmOptions extends Pick<StoryOptions, "dress" | "words"> {
  paint: GlowHandle;
  glow: Glow;
  /** La medalla de haber estado, si la imagen la lleva: el video empieza igual que ella. */
  medal: SVGSVGElement | null;
  signal: AbortSignal;
  /** Cuánto va, de 0 a 1. */
  onStep?: (share: number) => void;
}

/** Se hace después de la imagen (story.ts), que ya trajo las letras. Null si este navegador no sabe, o si ya no hace falta. */
export async function filmStory(root: HTMLElement, { dress, words, paint: shown, glow, medal, signal, onStep }: FilmOptions): Promise<File | null> {
  const config = await configFor(dress.finish === "black" ? DARK_BITRATE : BITRATE);
  const paint = config && shown.copy();
  const film = paint && openPane(document.createElement("canvas"), FILM);
  if (!paint || !film) return null;
  const frames: Frame[] = [];
  let made: Made | undefined;
  let hasFailed = false;
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      made ??= metadata?.decoderConfig;
      hasFailed ||= !made || !isSound(made);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, isKey: chunk.type === "key" });
    },
    error: () => (hasFailed = true),
  });
  try {
    encoder.configure(config);
    const spot = spotOf(dress);
    const personAt = await breathing(personIn(root), words, spot);
    const stick = medal && (await sealNow(medal, words, DENSITY, spot));
    // El pie no se inclina con la credencial: va atrás, con su luz
    const [back, card, text] = [sheetOf(), sheetOf(), sheetOf()];
    const [foot, shade] = [sheetOf(), sheetOf()];
    writeSource(foot, dress);
    writeWords(text, dress, words, spot);
    writeName(text, dress, words, spot);
    film.size(SIZE.width / 4, SIZE.height * 1.5, 1);
    film.set({ uCenter: [spot.x * DENSITY, spot.y * DENSITY] });
    const points = new Uint8Array(SIZE.width * SIZE.height * 1.5);
    const moments = [...momentsOf(glow, words.number !== "", medal !== null)];
    for (const [i, moment] of moments.entries()) {
      // Entre un cuadro y otro la página contesta: se puede mandar la imagen, o cerrar, sin esperar al video
      do await wait();
      while (!signal.aborted && !hasFailed && encoder.encodeQueueSize > 2);
      if (signal.aborted || hasFailed) return null;
      const lit = paint.at({ width: WIDE, height: TALL, density: DENSITY }, spot, moment);
      card.clearRect(0, 0, WIDE, TALL);
      placeArt(card, lit, spot);
      const dark = dress.finish === "black" ? 1 - Math.max(0, Math.min(1, (moment.wave - NEAR) / SPREAD)) : 0;
      if (dark === 0) personAt(moment.sways)(card);
      else {
        shade.globalCompositeOperation = "copy";
        shade.fillStyle = "transparent";
        shade.fillRect(0, 0, WIDE, TALL);
        shade.globalCompositeOperation = "source-over";
        personAt(moment.sways)(shade);
        shade.globalCompositeOperation = "source-atop";
        shade.fillStyle = `rgba(${NIGHT}, ${0.94 * dark})`;
        shade.fillRect(0, 0, WIDE, TALL);
        card.drawImage(shade.canvas, 0, 0, WIDE, TALL);
      }
      card.drawImage(text.canvas, 0, 0, WIDE, TALL);
      stick?.(card, moment);
      for (const layer of [lit.halo, foot.canvas]) back.drawImage(layer, 0, 0, WIDE, TALL);
      film.picture("uBack", back.canvas);
      film.picture("uCard", card.canvas);
      film.set(leaning(moment, spot));
      film.draw();
      if (!film.read(points)) return null;
      const frame = new VideoFrame(points, { format: "I420", codedWidth: SIZE.width, codedHeight: SIZE.height, timestamp: (i * 1e6) / FPS, duration: 1e6 / FPS, colorSpace: COLORS });
      encoder.encode(frame, { keyFrame: i % (2 * FPS) === 0 });
      frame.close();
      onStep?.((i + 1) / moments.length);
    }
    await encoder.flush();
    return made && !hasFailed ? new File([mp4(made, FPS, frames)], "rumbo.mp4", { type: "video/mp4" }) : null;
  } finally {
    if (encoder.state !== "closed") encoder.close();
    paint.close();
    film.close(true);
  }
}
