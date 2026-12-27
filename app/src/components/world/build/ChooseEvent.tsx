"use client";
// "¿Qué armamos?": seis islas en miniatura. Se toca una y aparece armada. Cada una es también un enlace: se puede compartir,
// abrir en otra pestaña, y anda antes de que la página termine de cargar.
import type { MouseEvent, Ref } from "react";
import { useT } from "@/i18n/client.tsx";
import { TEMPLATES, type TemplateId } from "@/lib/plantillas.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { TEMPLATE_WORLDS } from "@/world/templates.ts";
import type { OptionalPlaceId, WorldPlan } from "@/world/types.ts";
import { newIslandHref } from "./address.ts";
import { openFrom } from "./open-from.ts";
import "./choose.css";

/** Del que más se arma al que menos. */
const ORDER: readonly TemplateId[] = ["hackaton", "meetup", "taller", "devfest", "build-with-ai", "iwd"];

interface ChooseEventProps {
  /** El título recibe el foco cuando se vuelve acá. */
  title: Ref<HTMLHeadingElement>;
  /** La isla que quedó a medio armar en esta pestaña. */
  kept: WorldPlan | null;
  /** Los lugares que este servidor no puede cumplir: las islas se muestran sin ellos. */
  without: readonly OptionalPlaceId[];
  onChoose(template: TemplateId): void;
  onResume(): void;
}

export function ChooseEvent({ title, kept, without, onChoose, onResume }: ChooseEventProps) {
  const t = useT();
  const follow = (event: MouseEvent<HTMLAnchorElement>, open: () => void) => {
    // Con Ctrl o con la rueda se pide otra pestaña: de eso se ocupa el navegador.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    openFrom(event, open);
  };
  return (
    <section className="choose">
      <h1 ref={title} tabIndex={-1}>
        {t("mundo.armar.que")}
      </h1>
      <p>{t("mundo.armar.queBajada")}</p>
      {kept && (
        <a className="choose-kept" href={newIslandHref(kept.template)} onClick={(event) => follow(event, onResume)}>
          <span className="choose-picture">
            <FlatMap mini cover look={kept.look} places={kept.places} />
          </span>
          <span>
            <small>{t("mundo.armar.seguir")}</small>
            <strong>{kept.name}</strong>
          </span>
        </a>
      )}
      <ul className="choose-events">
        {ORDER.map((id) => {
          const { look, places } = TEMPLATE_WORLDS[id];
          return (
            <li key={id}>
              <a href={newIslandHref(id)} onClick={(event) => follow(event, () => onChoose(id))}>
                <span className="choose-picture">
                  <FlatMap mini cover look={{ ...look, logoUrl: null }} places={places.filter((place) => !without.includes(place))} />
                </span>
                <strong>{t(TEMPLATES[id].nameKey)}</strong>
                <small>{t("mundo.armar.personas", { n: TEMPLATES[id].capacity })}</small>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
