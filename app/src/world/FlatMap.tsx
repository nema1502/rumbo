// La isla dibujada: la misma del motor, en un SVG de pocos KB y sin JavaScript. Es lo que se ve al instante mientras el
// motor carga, lo que queda si el equipo no tiene placa de video, la miniatura de cada tipo de evento, la tapa de cada
// evento y el fondo del camino de quien asiste. No usa hooks ni identificadores: sirve igual en el servidor, en el
// navegador y dentro de una imagen.
import type { ReactNode } from "react";
import "./world.css";
import { BUILDINGS } from "./flat/Buildings.tsx";
import { Plaza, Ring } from "./flat/Compass.tsx";
import { Person, RingCrowd, insideFigures, waitingFigures } from "./flat/Crowd.tsx";
import { Bridge, Land, Shallows } from "./flat/Land.tsx";
import { Buoy, CountBadge, Flag, NextHalo, ViewerPin } from "./flat/Marks.tsx";
import { Traveller, gardenOf } from "./flat/Nature.tsx";
import { paintFor, type FlatLight } from "./flat/palette.ts";
import { Sky, Surroundings } from "./flat/Surroundings.tsx";
import { VIEW, placeOnPaper, round } from "./flat/view.ts";
import type { OptionalPlaceId, PlaceId, WorldLook } from "./types.ts";

export interface FlatMapProps {
  look: WorldLook;
  places: readonly OptionalPlaceId[];
  /** Los que se pueden sumar: esperan en el agua, sin pintar. Solo mientras se arma. */
  offered?: readonly OptionalPlaceId[];
  /** Cuántas personas entraron: están adentro, una figura por cada una. */
  inside?: number;
  /** Cuántas faltan: esperan en el aro. */
  waiting?: number;
  /** Si quienes esperan ya se inscribieron. Sin pintar, son lugares libres. */
  painted?: boolean;
  /** La inscripción ya abrió: la puerta se abre. */
  open?: boolean;
  /** El número de cada lugar, en una etiqueta. World.tsx pone los suyos, que se leen a cualquier tamaño. */
  counts?: Partial<Record<PlaceId, number>>;
  /** El lugar que sigue en el camino de quien mira, y en cuál está. */
  next?: PlaceId | null;
  viewer?: PlaceId | null;
  /** Para verla chica, desde unos 120 píxeles: menos detalle y los lugares más grandes. */
  mini?: boolean;
  /** Con cielo hasta los bordes, para una tapa: la isla entra entera y el fondo llena la caja, sea del ancho que sea. */
  cover?: boolean;
  light?: FlatLight;
  /** Lo que dice el lector de pantalla. Si falta, el dibujo es un adorno al lado de un texto. */
  label?: string;
  className?: string;
}

/** En chico los edificios crecen: si no, a 160 píxeles no se distingue una taza de un faro. */
const MINI_SCALE = 1.32;
/** Dónde anda el bote, o el cohete. Con boyas en el agua no sale: se las llevaría por delante. */
const TRAVELLER = { island: { x: -142, y: 46 }, orbit: { x: 158, y: -52 } } as const;

/** Algo parado en la isla. Se dibuja de atrás para adelante, según dónde apoya. */
interface Standing {
  key: string;
  y: number;
  draw: ReactNode;
}

export function FlatMap(props: FlatMapProps) {
  const { look, places, offered = [], inside = 0, waiting = 0, painted = true, open = true, counts = {}, next, viewer } = props;
  const { mini = false, cover = false, light = "auto", label, className = "" } = props;
  const c = paintFor(look, light);
  const scale = mini ? MINI_SCALE : 1;
  const present: PlaceId[] = ["gate", ...places];
  const outside = waitingFigures(waiting);
  const traveller = TRAVELLER[look.theme];
  const land = { c, theme: look.theme, places, mini };

  const standing: Standing[] = present.flatMap((id) => {
    const Building = BUILDINGS[id];
    const at = placeOnPaper(id);
    const building = (
      <g transform={`translate(${round(at.x)} ${round(at.y)}) scale(${scale})`}>
        <Building c={c} emblem={look.emblem} open={open} />
      </g>
    );
    return [{ key: id, y: at.y, draw: building }, ...(mini ? [] : gardenOf(id, at, c))];
  });
  for (const figure of insideFigures(inside)) standing.push({ key: figure.key, y: figure.y, draw: <Person c={c} figure={figure} painted /> });

  return (
    <svg
      className={`flat ${className}`}
      data-world={look.theme}
      data-accent={look.accent}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {cover && <Sky theme={look.theme} c={c} mini={mini} />}
      <Surroundings theme={look.theme} c={c} mini={mini} />
      <Shallows {...land} />
      <Ring c={c} side="back" mini={mini} />
      <RingCrowd c={c} figures={outside} side="back" painted={painted} />
      <Flag c={c} look={look} mini={mini} />
      <Land {...land} />
      {open && <Bridge c={c} />}
      <Plaza c={c} mini={mini} />
      {next && <NextHalo c={c} id={next} />}
      {offered.length === 0 && (
        <g transform={`translate(${traveller.x} ${traveller.y})`}>
          <g className="flat-traveller">
            <Traveller theme={look.theme} c={c} />
          </g>
        </g>
      )}
      {offered.map((id) => <Buoy key={id} c={c} id={id} theme={look.theme} />)}
      {standing.sort((a, b) => a.y - b.y).map(({ key, draw }) => <g key={key}>{draw}</g>)}
      <Ring c={c} side="front" mini={mini} />
      <RingCrowd c={c} figures={outside} side="front" painted={painted} />
      {present.map((id) => counts[id] !== undefined && <CountBadge key={id} c={c} id={id} count={counts[id]} scale={scale} />)}
      {viewer && <ViewerPin c={c} id={viewer} scale={scale} overBadge={counts[viewer] !== undefined} />}
    </svg>
  );
}

/** El cielo solo, para el fondo de una pantalla entera: con el dibujo encima, o con el motor. */
export function FlatSky({ look, light = "auto" }: { look: WorldLook; light?: FlatLight }) {
  return (
    <svg className="flat flat-sky" data-world={look.theme} data-accent={look.accent} viewBox="-700 -450 1400 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <Sky theme={look.theme} c={paintFor(look, light)} mini={false} />
    </svg>
  );
}
