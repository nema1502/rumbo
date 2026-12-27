// Qué hay en una parada del camino: lo que se entrega y en qué mesa, o qué falta para que se pueda. Va debajo del tablero, y
// si nadie toca nada cuenta la parada que sigue.
import { Chip, type EstadoChip } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";
import { placeKey } from "@/world/places.ts";
import type { PassDay, Stop } from "./stops.ts";

interface PathDetailProps {
  t: T;
  day: PassDay;
  stop: Stop;
  isNext: boolean;
}

/** Lo que dice la tarjeta, además del nombre del lugar y de cómo está. */
interface Telling {
  text?: string;
  /** Dónde sigue, en esta misma pantalla. */
  link?: { href: string; label: string };
}

export function stopStatus(t: T, { state, used, total, id }: Stop, isNext: boolean): string {
  if (id === "raffle" && state === "ready") return t("mundo.camino.estado.ganaste");
  if (isNext && state !== "started") return t("mundo.camino.estado.espera");
  return t(`mundo.camino.estado.${state}`, { n: used, total });
}

const CHIPS: Record<Stop["state"], EstadoChip> = { done: "listo", started: "pendiente", ready: "pendiente", idle: "neutro", joined: "ganado" };

function tell(t: T, { id, state }: Stop, { checkedIn, booths, team, vote }: PassDay): Telling {
  const isDone = state === "done";
  switch (id) {
    case "gate":
      return { text: t(isDone ? "mundo.camino.gate.listo" : "mundo.camino.gate.falta") };
    case "booths":
      return { text: t("mundo.camino.booths.sellos", { n: booths?.visited ?? 0, total: booths?.goal ?? 0 }), link: { href: "#ruta-titulo", label: t("mundo.camino.booths.ver") } };
    case "teams":
      return { text: team?.name ? t("mundo.camino.teams.listo", { equipo: team.name }) : t("mundo.camino.teams.falta"), link: { href: "#equipo-titulo", label: t("mundo.camino.teams.ver") } };
    case "vote": {
      const progress = vote?.progress ?? "waiting";
      const canVote = checkedIn && vote?.ballotId;
      return {
        text: t(`mundo.camino.vote.${progress === "open" && !checkedIn ? "antes" : progress}`),
        ...(canVote ? { link: { href: `#voto-${vote.ballotId}`, label: t("mundo.camino.vote.ver") } } : {}),
      };
    }
    case "raffle":
      return { text: t(`mundo.camino.raffle.${state === "idle" ? "antes" : state === "joined" ? "adentro" : "gano"}`) };
    default:
      return state === "idle" ? { text: t("mundo.camino.antes") } : {};
  }
}

export function PathDetail({ t, day, stop, isNext }: PathDetailProps) {
  const { text, link } = tell(t, stop, day);
  const { benefits } = stop;
  // En un sorteo sin sortear, el premio todavía no es de nadie: no se dice dónde retirarlo.
  const given = stop.id === "raffle" && stop.total === 0 ? [] : benefits;
  return (
    <div className="path-detail">
      <p className="path-detail-name">
        <strong>{t(placeKey(stop.id, "nombre"))}</strong>
        <Chip estado={stop.id === "raffle" && stop.state === "ready" ? "ganado" : CHIPS[stop.state]}>{stopStatus(t, stop, isNext)}</Chip>
      </p>
      {text && <p>{text}</p>}
      {given.length > 0 && (
        <ul>
          {given.map((benefit) => (
            <li key={benefit.id} data-redeemed={benefit.redeemed || undefined}>
              <span>{benefit.name}</span>
              <span>{benefit.redeemed ? t("mundo.camino.estado.done") : benefit.station?.trim() || t("evento.credencial.sinMesa")}</span>
            </li>
          ))}
        </ul>
      )}
      {link && (
        <a className="enlace" href={link.href}>
          {link.label}
        </a>
      )}
    </div>
  );
}
