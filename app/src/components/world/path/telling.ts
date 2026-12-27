// Qué se dice de una parada: cómo está, qué falta para que se pueda y dónde seguir. Devuelve las claves de los textos
// (i18n/mundo-camino.ts), y así se prueba que existan todas; los escribe PathDetail.tsx.
import type { Vars } from "../../../i18n/index.ts";
import type { PassDay, Stop } from "./stops.ts";

export interface Phrase {
  key: string;
  vars?: Vars;
}

export interface Telling {
  status: Phrase;
  text?: Phrase;
  /** Dónde se hace, en esta misma pantalla. */
  link?: Phrase & { href: string };
}

const say = (path: string, vars?: Vars): Phrase => ({ key: `mundo.camino.${path}`, vars });
const linkTo = (href: string, path: string): Pick<Telling, "link"> => ({ link: { ...say(path), href } });

export function tellingOf(stop: Stop, day: PassDay, isNext: boolean): Telling {
  const status = statusOf(stop, day, isNext);
  // Terminado el evento, lo que no se hizo ya no se explica.
  return day.isOver && stop.state === "idle" ? { status } : { status, ...explain(stop, day) };
}

function statusOf({ id, state, used, total }: Stop, { isOver }: PassDay, isNext: boolean): Phrase {
  if (id === "raffle" && state === "ready") return say("estado.won");
  if (isNext && state === "ready") return say("estado.next");
  if (isOver && state === "idle") return say("estado.over");
  return say(`estado.${state}`, { n: used, total });
}

function explain(stop: Stop, { checkedIn, isCounted, booths, team, vote, cards }: PassDay): Omit<Telling, "status"> {
  switch (stop.id) {
    case "gate":
      return { text: say(!checkedIn ? "gate.antes" : isCounted ? "gate.cuenta" : "gate.listo") };
    case "booths":
      return {
        text: say("booths.sellos", { n: booths?.visited ?? 0, total: booths?.goal ?? 0 }),
        ...(cards.includes("booths") && linkTo("#ruta-titulo", "booths.ver")),
      };
    case "teams":
      return {
        text: team?.name ? say("teams.listo", { equipo: team.name }) : say("teams.falta"),
        ...(cards.includes("team") && linkTo("#equipo-titulo", "teams.ver")),
      };
    case "vote": {
      if (vote?.progress !== "open") return { text: say(`vote.${vote?.progress ?? "waiting"}`) };
      return checkedIn ? { text: say("vote.open"), ...linkTo(`#voto-${vote.ballotId}`, "vote.ver") } : { text: say("vote.antes") };
    }
    case "raffle":
      if (stop.total > 0) return { text: say("raffle.gano") };
      return { text: say(checkedIn ? "raffle.adentro" : "raffle.antes") };
    default:
      return checkedIn ? {} : { text: say("antes") };
  }
}
