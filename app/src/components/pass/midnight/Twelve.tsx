"use client";
// Lo que se ve en el celular a las doce, a pantalla entera. Las capas ya vienen pintadas (glow/poster.ts), y acá se las pone en su lugar: todo lo
// que se mueve lo mueve la hoja de estilos, con transform y opacity, contado desde las doce. Entre el último número y el afiche, React no hace nada.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { BrowserTint } from "@/components/scene/BrowserTint.tsx";
import { isStill, tick } from "@/components/scene/camera.ts";
import { blend } from "@/components/scene/person/hero/kit.tsx";
import { useT } from "@/i18n/client.tsx";
import { openDialog } from "@/lib/open-dialog.ts";
import { DIGITS_AT, WRITE_SECONDS } from "@/world/midnight-show.ts";
import { AIR, BEYOND, EDGE, FLOOR, GAP, LEAF, POSTER, VEILS, type Layer, type PosterLayers } from "../glow/poster.ts";
import { canSend, send } from "../glow/send.ts";
import "./twelve.css";
import { BREATH, BUZZES, EMBERS, OPENS, RESTS, breathFrames, veilFrames, type Frame } from "./when.ts";

/** Una medida del afiche, en la pantalla. */
const px = (size: number) => `calc(${size} * var(--p))`;
const CENTER = { x: POSTER.width / 2, y: POSTER.height / 2 };
/** Una altura del afiche, en la pantalla: el medio de las dos es el mismo. */
const high = (y: number) => `calc(50% + ${y - CENTER.y} * var(--p))`;
const stops = (list: readonly (readonly [number, string])[]) => list.map(([at, color]) => `${color} ${px(at)}`).join(", ");
const down = ({ from, until, stops: [first, last] }: { from: number; until: number; stops: readonly [string, string] }) => `linear-gradient(${first} ${high(from)}, ${last} ${high(until)})`;

/** La misma luz cuando se calma: de oro y no gris, que es lo que daría apagarla. */
const DIM = [[0, "#ffd06a"], [300, "#f2a834"], [600, "#b8690f"], [900, "#7a3f06"]] as const;

/** Los mismos colores del afiche, escritos para la hoja de estilos: la puerta llega hasta los bordes de cualquier pantalla. */
const PAINT = {
  "--gap": GAP,
  "--edge": EDGE.width,
  "--beyond": `radial-gradient(circle at 50% ${high(BEYOND.y)}, ${stops(BEYOND.stops)})`,
  "--dim": `radial-gradient(circle at 50% ${high(BEYOND.y)}, ${stops(DIM)})`,
  "--spill": stops(LEAF),
  "--edge-color": EDGE.color,
  "--edge-around": `0 0 ${px(EDGE.blur)} ${EDGE.around}`,
  "--shade": down(VEILS.above),
  "--low": down(VEILS.below),
  "--air": `radial-gradient(circle at 50% ${high(AIR.y)}, ${AIR.stops.map((color, i) => `${color} ${px((AIR.reach * i) / 2)}`).join(", ")})`,
  "--floor-top": high(FLOOR.from),
  "--floor": `linear-gradient(${FLOOR.stops[0]}, ${FLOOR.stops[1]} ${px(FLOOR.until - FLOOR.from)})`,
  "--burns": `${WRITE_SECONDS}s`,
} as CSSProperties;

const share = (part: number, whole: number) => `${(100 * part) / whole}%`;

/** Lo que mide la persona en el afiche, de los pies a la cabeza, de pie y en su silla; y qué parte del alto de la pantalla ocupa mientras se cuenta. */
const [TALL, SEATED, FAR] = [1243, 920, 0.44];
/** De lejos ocupa siempre lo mismo: en un celular largo y en uno corto, su cabeza le tapa los pies al número. */
function farScale(isSeated: boolean): number {
  const unit = Math.min(innerWidth / POSTER.width, innerHeight / POSTER.height);
  return Math.min(0.9, (FAR * innerHeight) / ((isSeated ? SEATED : TALL) * unit));
}

/** Cuánto se le da a la pantalla para que termine de aparecer, y desde cuánta diferencia vale la pena corregirla, en milisegundos. */
const [SETTLES, NOTICEABLE] = [600, 10];

/** Una capa, en su lugar del afiche. */
function Painted({ layer: { canvas, x, y, width, height }, className, style }: { layer: Layer; className: string; style?: CSSProperties }) {
  const place = useRef<HTMLElement>(null);
  useLayoutEffect(() => void place.current!.replaceChildren(canvas), [canvas]);
  return <i ref={place} className={className} style={{ ...style, left: share(x, POSTER.width), top: share(y, POSTER.height), width: share(width, POSTER.width), height: share(height, POSTER.height) }} />;
}

interface TwelveProps {
  layers: PosterLayers;
  facts: Layer;
  /** En qué segundo entró, contado desde las doce. */
  since: number;
  /** Ya había pasado: la puerta se le abre de una, y queda el afiche. */
  isLate: boolean;
  /** Cuántos segundos pasaron desde las doce. */
  clock(): number;
  year: number;
  /** El afiche, listo para mandar. Null mientras se arma. */
  file: File | null;
  onLeave: () => void;
}

export function Twelve({ layers, facts, since, isLate, clock, year, file, onLeave }: TwelveProps) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const light = useRef<HTMLElement>(null);
  const veil = useRef<HTMLElement>(null);
  const [isQuiet] = useState(isStill);
  const [small] = useState(() => farScale(layers.isSeated));
  const isCounting = !isLate && since < 0;
  const count = useCount(clock, isCounting);
  useLayoutEffect(() => openDialog(dialog.current), []);
  // Con menos movimiento no hay nada que la hoja de estilos cuente sola: a las doce se cambia
  const [hasStruck, setStruck] = useState(isLate || since >= 0);
  useEffect(() => {
    if (!isQuiet || hasStruck) return;
    const timer = setTimeout(() => setStruck(true), Math.max(0, -clock() * 1000));
    return () => clearTimeout(timer);
  }, [isQuiet, hasStruck, clock]);

  // Lo que siente la mano, cada golpe contado con el mismo reloj
  useEffect(() => {
    if (isLate || isQuiet) return;
    const timers = BUZZES.flatMap(({ at, pattern }) => {
      const left = (at - clock()) * 1000;
      return left > 0 ? [setTimeout(() => tick(pattern), left)] : [];
    });
    return () => timers.forEach(clearTimeout);
  }, [clock, isLate, isQuiet]);

  // Los números laten, y después la luz respira con los fuegos de la pared
  useLayoutEffect(() => {
    if (isLate || isQuiet) return;
    const play = (element: HTMLElement | null, frames: Frame[], from: number, until: number) =>
      since < until && typeof element?.animate === "function" ? [element.animate(frames.map((frame) => ({ ...frame })), { duration: (until - from) * 1000, delay: (from - since) * 1000 })] : [];
    const played = [...play(veil.current, veilFrames(), OPENS, 0), ...play(light.current, breathFrames(), BREATH.from, BREATH.until)];
    return () => played.forEach((one) => one.cancel());
  }, [since, isLate, isQuiet]);

  // Todo se cuenta desde que apareció la pantalla, y un celular justo tarda en dibujarla; o se durmió un rato. Se lo pone en hora: tiene que latir
  // con la pared y con los demás
  useEffect(() => {
    if (isLate || isQuiet) return;
    const align = () => {
      if (document.hidden) return;
      const passed = (clock() - since) * 1000;
      for (const one of dialog.current?.getAnimations?.({ subtree: true }) ?? []) {
        const isShare = (one.effect as KeyframeEffect | null)?.target?.classList.contains("twelve-share");
        if (!isShare && Math.abs(Number(one.currentTime) - passed) > NOTICEABLE) one.currentTime = passed;
      }
    };
    const timer = setTimeout(align, SETTLES);
    document.addEventListener("visibilitychange", align);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", align);
    };
  }, [clock, since, isLate, isQuiet]);

  const { digits, cloth, body, sparks, title, glint, feet, hangs } = layers;
  const style = { ...PAINT, "--at": `${isLate ? 0 : -since}s`, "--feet": feet, "--feet-at": share(feet, POSTER.height), "--small": small, "--ground-top": high(feet - 64), "--hangs-at": share(hangs, POSTER.height) } as CSSProperties;
  return (
    <dialog ref={dialog} className="twelve" data-late={isLate || undefined} data-quiet={isQuiet ? (hasStruck ? "poster" : "count") : undefined} style={style} aria-label={t(since < 0 ? "mundo.anio.empieza" : "mundo.anio.dicho", { anio: year })} onClose={onLeave}>
      <BrowserTint day="#000000" night="#000000" />
      <div className="twelve-camera" aria-hidden="true">
        <div className="twelve-door">
          <i className="twelve-ember" />
          <i ref={light} className="twelve-beyond" />
          <i className="twelve-flood" />
          <i className="twelve-leaf" data-side="left" />
          <i className="twelve-leaf" data-side="right" />
          <i className="twelve-ground" />
          <i className="twelve-low" />
          <i className="twelve-slit" />
          <i className="twelve-shade" />
        </div>
        <i className="twelve-halo" />
        {isCounting && (
          <p className="twelve-count" data-digits={count > 9 ? 2 : 1} data-waits={count > 10 || undefined} style={burning(count)}>
            {Math.min(10, count)}
          </p>
        )}
        <div className="twelve-stage">
          <Painted layer={sparks} className="twelve-sparks" />
          {digits.map(({ gold, hot }, i) => (
            <div key={i} className="twelve-digit" style={{ "--burns-at": `${DIGITS_AT[i]}s` } as CSSProperties}>
              <Painted layer={gold} className="twelve-gold" />
              <Painted layer={hot} className="twelve-hot" />
            </div>
          ))}
          <div className="twelve-person">
            <div className="twelve-cloth">
              <Painted layer={cloth.dark} className="twelve-dark" />
              <Painted layer={cloth.lit} className="twelve-lit" />
            </div>
            <Painted layer={body.dark} className="twelve-dark" />
            <Painted layer={body.lit} className="twelve-lit" />
          </div>
        </div>
        <i className="twelve-air" />
        <i className="twelve-floor" />
        {isCounting && <i ref={veil} className="twelve-veil" />}
      </div>
      <div className="twelve-stage" role="img" aria-label={t("pase.anio.afiche")}>
        <Painted layer={title} className="twelve-title" />
        <Painted layer={glint} className="twelve-glint" />
        <Painted layer={facts} className="twelve-facts" />
      </div>
      {isCounting && (
        <p className="twelve-up" data-gone={count <= 10 || undefined}>
          {t("pase.anio.arriba")}
        </p>
      )}
      {/* La pantalla es el botón que devuelve el QR */}
      <button type="button" className="twelve-back" aria-label={t("pase.verQr")} onClick={() => dialog.current?.close()} />
      {file && <Share file={file} clock={clock} isLate={isLate} />}
    </dialog>
  );
}

/** En cuánto se lee el afiche si ya habían pasado las doce, en segundos. */
const READ_LATE = 1.5;

/** Manda el afiche, que ya está hecho: contesta en el acto. Asoma cuando se terminó de leer. */
function Share({ file, clock, isLate }: Pick<TwelveProps, "clock" | "isLate"> & { file: File }) {
  const t = useT();
  const [left] = useState(() => (isLate ? READ_LATE : RESTS - clock()));
  return (
    <button type="button" className="boton boton-primario twelve-share" style={{ "--left": `${left}s` } as CSSProperties} onClick={() => send(file)}>
      {t(canSend(file) ? "pase.compartir" : "pase.guardar")}
    </button>
  );
}

/** Se cambia un momento antes, cuando el de antes ya se apagó: el golpe de luz, que lo mueve la placa, encuentra el nuevo en su lugar. */
const EARLY = 0.06;

/** El número que toca. Después del uno no se mira más: a las doce la página no hace nada. */
function useCount(clock: () => number, isCounting: boolean): number {
  const countNow = () => Math.max(1, Math.ceil(-clock() - EARLY));
  const [count, setCount] = useState(countNow);
  useEffect(() => {
    if (!isCounting) return;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const now = countNow();
      setCount(now);
      if (now > 1) timer = setTimeout(look, Math.max(1, (1 - now - EARLY - clock()) * 1000));
    };
    look();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, isCounting]);
  return count;
}

/** De qué color arde: del oro casi blanco del diez al naranja hondo del uno. */
function burning(count: number): CSSProperties {
  const cooling = 1 - Math.min(10, count) / 10;
  return { "--ember": `linear-gradient(${EMBERS.map(([at, ten, zero]) => `${blend(ten, zero, cooling)} ${at}`).join(", ")})` } as CSSProperties;
}
