// Qué hay en una parada del camino: lo que se entrega y en qué mesa, o qué falta para que se pueda. Va debajo del tablero, y
// si nadie toca nada cuenta la parada que sigue.
import { Chip, type EstadoChip } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { placeKey } from "@/world/places.ts";
import type { Stop, StopState } from "./stops.ts";
import type { Phrase, Telling } from "./telling.ts";

const CHIPS: Record<StopState, EstadoChip> = { done: "listo", started: "pendiente", ready: "pendiente", idle: "neutro", joined: "ganado" };

export function PathDetail({ t, stop, telling: { status, text, link } }: { t: T; stop: Stop; telling: Telling }) {
  const { id, state, total, benefits } = stop;
  const say = ({ key, vars }: Phrase) => t(key, vars);
  const isPrizeWaiting = id === "raffle" && state === "ready";
  // Mientras no se sortea, el premio no es de nadie: no se dice dónde retirarlo.
  const given = total > 0 ? benefits : [];
  return (
    <div className="path-detail">
      <p className="path-detail-name">
        <strong>{t(placeKey(id, "nombre"))}</strong>
        <Chip estado={isPrizeWaiting ? "ganado" : CHIPS[state]}>{say(status)}</Chip>
      </p>
      {text && <p>{say(text)}</p>}
      {given.length > 0 && (
        <ul>
          {given.map(({ id: benefitId, name, redeemed, station }) => (
            <li key={benefitId}>
              <span>{name}</span>
              <span>{redeemed ? t("mundo.camino.estado.done") : station?.trim() || t("evento.credencial.sinMesa")}</span>
            </li>
          ))}
        </ul>
      )}
      {link && (
        <a className="enlace" href={link.href}>
          {say(link)}
        </a>
      )}
    </div>
  );
}
