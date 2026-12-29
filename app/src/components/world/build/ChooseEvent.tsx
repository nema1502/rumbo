"use client";
// "¿Qué armamos?": seis islas alrededor de una brújula. La aguja apunta a la que se está por tocar; se toca una y aparece
// armada. La que ya se venía armando en esta pestaña está en su lugar, con su nombre y su color. Cada una es también un enlace:
// se puede compartir, abrir en otra pestaña, y anda antes de que la página termine de cargar.
import { useEffect, type MouseEvent, type Ref } from "react";
import { useT } from "@/i18n/client.tsx";
import { TEMPLATES, type TemplateId } from "@/lib/plantillas.ts";
import { FlatMap, FlatSky } from "@/world/FlatMap.tsx";
import { useSimpleMap } from "@/world/simple-map.ts";
import { TEMPLATE_WORLDS, defaultLook } from "@/world/templates.ts";
import type { OptionalPlaceId, WorldPlan } from "@/world/types.ts";
import { warmUpEngine } from "@/world/useWorldEngine.ts";
import { SimpleMapPiece } from "./SimpleMap.tsx";
import { newIslandHref } from "./address.ts";
import { openFrom } from "./open-from.ts";
import "./choose.css";

/** Del que más se arma al que menos: así se recorren con Tab, y así van alrededor de la brújula (choose.css). */
const ORDER: readonly TemplateId[] = ["hackaton", "meetup", "taller", "devfest", "build-with-ai", "iwd"];
const SKY = defaultLook("hackaton");

interface ChooseEventProps {
  /** El título recibe el foco cuando se vuelve acá. */
  title: Ref<HTMLHeadingElement>;
  /** Las islas que quedaron a medio armar en esta pestaña. */
  kept: Partial<Record<TemplateId, WorldPlan>>;
  /** Los lugares que este servidor no puede cumplir: las islas se muestran sin ellos. */
  without: readonly OptionalPlaceId[];
  onChoose(template: TemplateId): void;
}

export function ChooseEvent({ title, kept, without, onChoose }: ChooseEventProps) {
  const t = useT();
  const isSimple = useSimpleMap();
  // Mientras se elige, el motor se va bajando: la isla que se toque aparece en el momento. Con el mapa simple no hace falta.
  useEffect(() => (isSimple ? undefined : warmUpEngine()), [isSimple]);
  const follow = (event: MouseEvent<HTMLAnchorElement>, id: TemplateId) => {
    // Con Ctrl o con la rueda se pide otra pestaña: de eso se ocupa el navegador.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    openFrom(event, () => onChoose(id));
  };
  return (
    <section className="choose" data-light="night" data-page-light="night">
      <FlatSky look={SKY} light="night" />
      <h1 ref={title} tabIndex={-1}>
        {t("mundo.armar.que")}
      </h1>
      <div className="choose-dial">
        <Needle />
        <ul>
          {ORDER.map((id) => {
            const own = kept[id];
            const places = own?.places ?? TEMPLATE_WORLDS[id].places.filter((place) => !without.includes(place));
            return (
              <li key={id}>
                <a href={newIslandHref(id)} onClick={(event) => follow(event, id)}>
                  <FlatMap mini light="day" look={own?.look ?? defaultLook(id)} places={places} />
                  <strong data-dato={own ? "" : undefined}>{own?.name || t(TEMPLATES[id].nameKey)}</strong>
                  {own && <small>{t("mundo.armar.seguir")}</small>}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
      <SimpleMapPiece />
    </section>
  );
}

/** La brújula. Hacia dónde apunta la aguja lo dice la hoja de estilos, según qué isla se señala. */
function Needle() {
  return (
    <svg className="choose-compass" viewBox="-100 -100 200 200" aria-hidden="true">
      <circle r="96" />
      <circle className="choose-marks" r="88" pathLength="72" />
      <g className="choose-needle">
        <path className="choose-point" d="M0-74 17 0 0-9-17 0Z" />
        <path className="choose-tail" d="M0 74-17 0 0 9 17 0Z" />
      </g>
      <circle className="choose-hub" r="7" />
    </svg>
  );
}
