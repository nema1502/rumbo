"use client";
// La isla del evento mientras se publica. Está como la dejó quien la armó, con la puerta cerrada: cada credencial que queda
// lista prende su luz, y cuando abre la inscripción se abre la puerta y la gente que espera se pinta.
import { useT } from "@/i18n/client.tsx";
import type { PublishProgress } from "@/server/kit/publicar.ts";
import type { EventWorld } from "@/server/world/event-world.ts";
import { Icon } from "@/world/icons.tsx";
import type { PlaceId } from "@/world/types.ts";
import { World, lightAt } from "@/world/World.tsx";
import "./isla-publicando.css";

/** El evento que se publica, como lo dibuja la isla. */
export interface PublishedWorld {
  name: string;
  city: string;
  capacity: number;
  /** A qué hora empieza, de 0 a 24: con esa luz se la ve. */
  hour: number;
  world: EventWorld;
  /** Las credenciales, en el orden en que se preparan. */
  credentials: string[];
}

interface IslaPublicandoProps {
  event: PublishedWorld;
  progress: PublishProgress;
  /** Un paso está corriendo: la credencial que sigue late. */
  working: boolean;
}

export function IslaPublicando({ event, progress, working }: IslaPublicandoProps) {
  const t = useT();
  const { name, city, capacity, hour, world, credentials } = event;
  const { published, done, total } = progress;
  return (
    <div className="publicando-isla" data-light={lightAt(hour)}>
      <World
        mode="build"
        name={name}
        template={world.template}
        city={city}
        look={world.look}
        capacity={capacity}
        hour={hour}
        places={world.places}
        options={world.options}
        open={published}
        selected={placeInSight(world.places, progress, working)}
        label={t(published ? "mundo.vivo.publicar.abierta" : "mundo.vivo.publicar.cerrada", { evento: name })}
      />
      {done < total && (
        <ol className="publicando-luces">
          {credentials.map((credential, i) => {
            const state = i < done ? "lista" : i === done && working ? "ahora" : "falta";
            return (
              <li key={i} data-state={state}>
                <Icon name={state === "lista" ? "check" : "pass"} />
                <span aria-hidden="true">{credential}</span>
                <span className="oculto-visual">{t(`mundo.vivo.publicar.${state}`, { nombre: credential })}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** Qué se mira de cerca: la puerta hasta que abre y, mientras se terminan las del equipo, un lugar distinto con cada una. */
function placeInSight(places: readonly PlaceId[], { published, done, publicDone, total }: PublishProgress, working: boolean): PlaceId | null {
  if (!published) return working ? "gate" : null;
  const ready = done - publicDone;
  return ready > 0 && done < total && places.length > 0 ? places[(ready - 1) % places.length]! : null;
}
