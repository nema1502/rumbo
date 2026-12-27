// La lista de eventos de una cuenta de organizador: los que creó y los que coorganiza, cada uno con su panel (o su
// borrador) y el enlace para compartir. La muestran Mis eventos (/admin) y Mi cuenta (/cuenta).
import { CopiarEnlaceDelEvento } from "@/components/panel/EnlaceDelEvento.tsx";
import { Aviso, BotonEnlace, Chip, Tarjeta } from "@/components/ui.tsx";
import { EventBanner } from "@/components/world/cover/EventBanner.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import type { MyEvent } from "@/server/cuenta.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { eventIslands } from "@/server/evento/tapa.ts";

export async function MisEventos({ eventos }: { eventos: MyEvent[] }) {
  const lang = await getLang();
  const t = await getT();
  if (eventos.length === 0) return <Aviso>{t("panel.cuenta.vacio")}</Aviso>;
  const islands = await eventIslands(eventos.map(({ event }) => event));
  return (
    <ul className="lista">
      {eventos.map(({ event, coorganizes }) => {
        const when = formatEventWhen(lang, event);
        const panel = `/admin/${encodeURIComponent(event.slug)}`;
        return (
          <li key={event.id}>
            <Tarjeta>
              <EventBanner island={islands.get(event.id)} />
              <p className="fila">
                <Chip estado={event.published ? "listo" : "pendiente"}>{event.published ? t("panel.cuenta.publicado") : t("panel.cuenta.borrador")}</Chip>
                {coorganizes && <Chip estado="neutro">{t("panel.cuenta.coorganizas")}</Chip>}
              </p>
              <h2>{event.name}</h2>
              <p>
                {when.date}, {when.time}
              </p>
              <p>{formatEventWhere(event)}</p>
              {/* Una sola acción principal en la pantalla ("Crear evento"): el panel de cada uno es secundario. */}
              <div className="fila tarjeta-pie">
                <BotonEnlace href={event.published ? panel : `${panel}/armar`} variante="secundario">
                  {event.published ? t("panel.cuenta.abrirPanel") : t("panel.cuenta.seguirArmando")}
                </BotonEnlace>
                {/* El enlace para compartir, sin tener que abrir el panel ni acordarse de la dirección. */}
                {event.published && <CopiarEnlaceDelEvento slug={event.slug} nombre={event.name} />}
              </div>
            </Tarjeta>
          </li>
        );
      })}
    </ul>
  );
}
