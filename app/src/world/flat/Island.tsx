// La composición de la isla dibujada, de atrás para adelante. No usa hooks, identificadores ni hoja de estilos: así sirve
// igual en el servidor, en el navegador y adentro de una imagen. En una página se importa de ../FlatMap.tsx, que trae los
// colores que siguen al tema, y en una imagen, island-picture.tsx.
import type { ReactNode } from "react";
import { BUILDINGS, Lit } from "./Buildings.tsx";
import { Plaza, Ring, RING_LAMPS, RingLamps, RingLights } from "./Compass.tsx";
import { Person, RingCrowd, insideFigures, waitingFigures } from "./Crowd.tsx";
import { Bridge, Land, Shallows } from "./Land.tsx";
import { Buoy, CountBadge, Flag, NextHalo, ViewerPin } from "./Marks.tsx";
import { Traveller, gardenOf } from "./Nature.tsx";
import { gilded, obsidian, paintFor, type FlatLight } from "./palette.ts";
import { Sky, Surroundings } from "./Surroundings.tsx";
import { VIEW, placeOnPaper, round } from "./view.ts";
import type { OptionalPlaceId, PlaceId, WorldLook } from "../types.ts";

export interface FlatMapProps {
  look: WorldLook;
  places: readonly OptionalPlaceId[];
  /** Los que se pueden sumar: esperan en el agua, sin pintar. Solo mientras se arma. */
  offered?: readonly OptionalPlaceId[];
  /** Cuántas personas entraron: están adentro, una figura por cada una. */
  inside?: number;
  characters?: readonly (string | null)[];
  /** Cuántas faltan: esperan en el aro. */
  waiting?: number;
  /** Si quienes esperan ya se inscribieron. Sin pintar, son lugares libres. */
  painted?: boolean;
  /** La inscripción ya abrió: la puerta se abre. */
  open?: boolean;
  /** Sin la puerta, para cuando hay una persona grande parada en su lugar: las dos torres le asoman como otro par de piernas. */
  hasGate?: boolean;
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
  /**
   * La medianoche de fin de año: cuántos focos del aro quedan prendidos mientras se cuenta, o "lit" desde las doce, cuando la isla
   * se pone de negro y oro, la aguja busca el norte y salta quien entró.
   */
  midnight?: number | "lit" | null;
  /** El filo y las luces del aro. En órbita van siempre: sin mar atrás, el aro se perdería en lo oscuro. */
  ringLights?: boolean;
  /** La bandera sobre tela clara, para cuando el fondo ya es del color del evento. */
  paperFlag?: boolean;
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
  const { look, places, offered = [], inside = 0, waiting = 0, painted = true, open = true, hasGate = true, counts = {}, next, viewer } = props;
  const { mini = false, cover = false, midnight = null, paperFlag = false, label, className = "" } = props;
  const isLit = midnight === "lit";
  const light = isLit ? "eclipse" : (props.light ?? "auto");
  const lamps = isLit ? RING_LAMPS : (midnight ?? 0);
  const c = paintFor(look, light);
  const isEclipse = light === "eclipse";
  const rim = isEclipse ? obsidian(c) : c;
  const scale = mini ? MINI_SCALE : 1;
  const present: PlaceId[] = hasGate ? ["gate", ...places] : [...places];
  const outside = waitingFigures(waiting);
  const traveller = TRAVELLER[look.theme];
  const hasRingLights = (props.ringLights ?? look.theme === "orbit") && !mini;
  const land = { c, theme: look.theme, places, mini };

  const standing: Standing[] = present.flatMap((id) => {
    const Building = BUILDINGS[id];
    const at = placeOnPaper(id);
    const building = (
      <g transform={`translate(${round(at.x)} ${round(at.y)}) scale(${scale})`}>
        <Building c={c} emblem={look.emblem} open={open} theme={look.theme} />
        {isEclipse && <Lit id={id} />}
      </g>
    );
    return [{ key: id, y: at.y, draw: building }, ...(mini ? [] : gardenOf(id, at, c))];
  });
  for (const figure of insideFigures(inside)) {
    const person = <Person c={c} figure={figure} painted code={props.characters?.[figure.index]} />;
    standing.push({ key: figure.key, y: figure.y, draw: isLit ? <g className="flat-inside">{person}</g> : person });
  }

  return (
    <svg
      className={`flat ${className}`}
      data-world={look.theme}
      data-accent={look.accent}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {cover && <Sky theme={look.theme} c={c} mini={mini} isEclipse={isEclipse} />}
      <Surroundings theme={look.theme} c={c} mini={mini} />
      <Shallows {...land} />
      <Ring c={rim} side="back" mini={mini} />
      {hasRingLights && <RingLights c={rim} side="back" />}
      {lamps > 0 && <RingLamps side="back" lit={lamps} />}
      <RingCrowd c={c} theme={look.theme} figures={outside} side="back" painted={painted} />
      <Flag c={c} look={look} mini={mini} paper={paperFlag} />
      <Land {...land} />
      {open && <Bridge c={isLit ? gilded(c) : c} theme={look.theme} />}
      <Plaza c={c} mini={mini} spins={isLit} />
      {next && <NextHalo c={c} id={next} />}
      {offered.length === 0 && (
        <g transform={`translate(${traveller.x} ${traveller.y})`}>
          <g className="flat-traveller">
            <Traveller theme={look.theme} c={c} />
          </g>
        </g>
      )}
      {offered.map((id) => <Buoy key={id} c={c} id={id} theme={look.theme} />)}
      {standing.sort((a, b) => a.y - b.y).map(({ key, draw }) => <g key={key} className="flat-standing">{draw}</g>)}
      <Ring c={rim} side="front" mini={mini} />
      {hasRingLights && <RingLights c={rim} side="front" />}
      {lamps > 0 && <RingLamps side="front" lit={lamps} />}
      <RingCrowd c={c} theme={look.theme} figures={outside} side="front" painted={painted} />
      {present.map((id) => counts[id] !== undefined && <CountBadge key={id} c={c} id={id} theme={look.theme} count={counts[id]} scale={scale} />)}
      {viewer && <ViewerPin c={c} id={viewer} scale={scale} overBadge={counts[viewer] !== undefined} />}
    </svg>
  );
}

/** El cielo solo, para el fondo de una pantalla entera: con el dibujo encima, o con el motor. */
export function FlatSky({ look, light = "auto" }: { look: WorldLook; light?: FlatLight }) {
  return (
    <svg className="flat flat-sky" data-world={look.theme} data-accent={look.accent} viewBox="-700 -450 1400 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <Sky theme={look.theme} c={paintFor(look, light)} mini={false} isEclipse={light === "eclipse"} />
    </svg>
  );
}
