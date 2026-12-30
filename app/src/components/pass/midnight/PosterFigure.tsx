// La figura de la que sale el afiche de fin de año (glow/poster.ts): la suya, siempre con el acabado negro y con luz de oro, sea cual sea el
// que eligió para su credencial. La ropa sí es la que eligió. Está en la página y no se ve: de acá se copian los trazos y los colores.
import type { RefObject } from "react";
import { lookOf } from "@/components/scene/person/look.ts";
import { GlowPerson } from "../glow/GlowPerson.tsx";
import type { PosterOptions } from "../glow/poster.ts";
import "./poster-figure.css";

export function PosterFigure({ place, name, code }: { place: RefObject<HTMLDivElement | null>; name: string; code?: string | null }) {
  return (
    <div ref={place} className="poster-figure" data-seated={lookOf(name, code).wheelchair || undefined}>
      <GlowPerson seed={name} code={code} finish="black" />
    </div>
  );
}

export const figureIn = (place: HTMLElement): Pick<PosterOptions, "figure" | "isSeated"> => ({ figure: place.querySelector<SVGSVGElement>("svg.hero")!, isSeated: place.dataset.seated !== undefined });
