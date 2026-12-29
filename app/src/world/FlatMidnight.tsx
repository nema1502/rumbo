"use client";
// La medianoche de fin de año sobre la isla dibujada: los fuegos, en un lienzo, y el año escrito con focos. Es lo que se ve en un
// equipo sin placa de video, y mientras el motor se baja.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { displayFont, displayFontReady } from "./display-font.ts";
import { paintShow, type Layer, type Stage } from "./flat/fireworks.ts";
import { RING, TILT, VIEW } from "./flat/view.ts";
import { APART, letter, type Lettering } from "./midnight-letters.ts";
import { DIGITS_AT, LAST_SPARK, stillSecond } from "./midnight-show.ts";

/** El lienzo no pasa de este ancho: sin placa, cada punto cuesta, y estos trazos agrandados se ven igual. */
const MAX_WIDTH = 1366;

/** Dónde quedó el aro del dibujo, en puntos del lienzo. */
function stageOf(canvas: HTMLCanvasElement, paper: Element | null): Stage {
  const { width, height } = canvas;
  const box = canvas.getBoundingClientRect();
  const place = paper?.getBoundingClientRect() ?? box;
  const scale = width / Math.max(1, box.width);
  const unit = (place.width / VIEW.width) * scale;
  const middle = ((RING.outer + RING.inner) / 2) * unit;
  return {
    width,
    height,
    ring: { x: (place.x - box.x) * scale - VIEW.x * unit, y: (place.y - box.y) * scale - VIEW.y * unit, rx: middle, ry: middle * TILT },
  };
}

interface FlatFireworksProps {
  layer: Layer;
  since(): number;
  /** Quietos, como en una foto. */
  still: boolean;
  /** El papel donde está dibujada la isla. */
  paper: RefObject<HTMLElement | null>;
}

export function FlatFireworks({ layer, since, still, paper }: FlatFireworksProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    let request = 0;
    const now = () => (still ? stillSecond(since()) : since());
    const paint = () => paintShow(context, layer, now(), stageOf(element, paper.current));
    const next = () => {
      paint();
      // Con la última chispa apagada no queda nada que pintar en toda la noche.
      if (now() < LAST_SPARK) request = requestAnimationFrame(next);
    };
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element;
      element.width = Math.min(MAX_WIDTH, clientWidth);
      element.height = Math.round((element.width * clientHeight) / Math.max(1, clientWidth));
      paint();
    });
    observer.observe(element);
    if (!still) next();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(request);
    };
  }, [layer, since, still, paper]);
  return <canvas className="flat-fireworks" ref={canvas} aria-hidden="true" />;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** El año escrito con focos, en el papel de la isla: enorme durante los fuegos, y después, chico sobre el aro. */
export function FlatYear({ year }: { year: number }) {
  const [lettering, setLettering] = useState<Lettering | null>(null);
  useEffect(() => {
    let left = false;
    void displayFontReady().then(() => {
      if (!left) setLettering(letter(year, displayFont));
    });
    return () => {
      left = true;
    };
  }, [year]);
  if (!lettering) return null;
  const { dots, width } = lettering;
  return (
    <svg className="flat-year" viewBox={`${round(-width / 2)} -0.6 ${round(width)} 1.2`} aria-hidden="true" fill="none" strokeLinecap="round">
      {DIGITS_AT.map((at, digit) => {
        const bulbs = dots.filter((dot) => dot.digit === digit).map(({ x, y }) => `M${round(x)} ${round(-y)}h.001`).join("");
        return (
          <g key={digit} style={{ "--at": `${at}s` } as CSSProperties}>
            <path d={bulbs} stroke="#e09a22" strokeWidth={APART * 1.16} />
            <path d={bulbs} stroke="#fff3d2" strokeWidth={APART * 0.72} />
          </g>
        );
      })}
    </svg>
  );
}
