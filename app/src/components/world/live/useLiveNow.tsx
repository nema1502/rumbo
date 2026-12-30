// La escena de lo que está pasando ahora. Si se corta la señal queda quieta, y dice desde cuándo.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Connection, Live } from "@/components/vivo/useLive.ts";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount, formatDate, otherLang, type T } from "@/i18n/index.ts";
import type { LiveState } from "@/server/vivo.ts";
import { Dock, type DockAction } from "./Dock.tsx";
import type { Scene } from "./scene.ts";
import type { MidnightNow } from "./useMidnight.ts";
import { soundFace } from "./SoundButton.tsx";
import { useFullscreen, useIdle } from "./useQuietScreen.ts";
import { useSound } from "./useWallSound.ts";

interface LiveNowOptions {
  slug: string;
  live: Live;
  /** Quien organiza tiene además las cifras, el sorteo, el enlace del proyector y la vuelta al panel. */
  manages: boolean;
  languageHref: string;
  /** A dónde entra quien mira desde su celular, si la pared está abierta a cualquiera. */
  joinHref: string | null;
  midnight: MidnightNow | null;
  onDay(): void;
  onNumbers(): void;
  onRaffle(): void;
  onProjector(): void;
}

/** La gente empieza a llegar un rato antes de la hora. */
const DOORS_OPEN_MS = 2 * 3600_000;

/** Con la puerta abierta y nadie adentro, la pantalla dice que se puede pasar. */
function idleText(t: T, { world, event, generatedAt }: LiveState): string | null {
  const isTime = Date.parse(generatedAt) >= Date.parse(event.startsAt) - DOORS_OPEN_MS;
  return world.entered === 0 && !world.ended && isTime ? t("mundo.vivo.cinta.nadie") : null;
}

export function useLiveNow({ slug, live: { state, connection }, manages, languageHref, joinHref, midnight, ...on }: LiveNowOptions): Scene {
  const t = useT();
  const lang = useLang();
  const isIdle = useIdle();
  const fullscreen = useFullscreen();
  const sound = useSound();
  const { world, benefits, event, generatedAt, characters, champion } = state;
  const now = useMemo(() => ({ world: characters ? { ...world, characters, champion } : world, served: benefits }), [world, benefits, characters, champion]);
  const count = (n: number) => formatAmount(lang, n);
  const time = formatDate(lang, generatedAt, event.timezone, { hour: "2-digit", minute: "2-digit" });
  // Se dice una vez, al abrir: si no, la cinta empezaría de nuevo con cada persona que entra.
  const [intro] = useState(() => t("mundo.vivo.cinta.adentro", { n: count(world.entered), total: count(world.registered) }));

  const actions: DockAction[] = [];
  if (world.entered > 0) actions.push({ label: t("mundo.vivo.dia"), face: { icon: "replay" }, onPress: on.onDay, isMain: true });
  if (joinHref) actions.push({ label: t("mundo.vivo.cruza"), face: { icon: "pass" }, href: joinHref, only: "phone", isMain: world.entered === 0 });
  if (manages) {
    actions.push({ label: t("mundo.vivo.cifras"), face: { icon: "figures" }, onPress: on.onNumbers });
    actions.push({ label: t("mundo.vivo.sorteo"), face: { icon: "raffle" }, onPress: on.onRaffle });
    actions.push({ label: t("mundo.vivo.proyector"), face: { icon: "share" }, onPress: on.onProjector });
  }
  if (fullscreen.available) {
    const label = t(fullscreen.on ? "mundo.vivo.salirCompleta" : "mundo.vivo.completa");
    actions.push({ label, face: { icon: "fullscreen" }, onPress: fullscreen.toggle, only: "wall" });
  }
  if (sound.state !== "none") {
    const { label, icon } = soundFace(sound.state);
    actions.push({ label: t(label), face: { icon }, onPress: sound.toggle, isSound: true });
  }
  actions.push({ label: t("nav.idiomaAria"), face: { text: t("nav.idioma") }, href: languageHref, hrefLang: otherLang(lang) });
  if (manages) actions.push({ label: t("mundo.vivo.panel"), face: { icon: "back" }, href: `/admin/${slug}` });

  return {
    kind: "live",
    isFinished: world.ended,
    now,
    clock: Date.parse(generatedAt),
    time,
    intro,
    idle: idleText(t, state),
    status: connection === "ok" && !world.ended ? <OnAir /> : null,
    notice: connection === "ok" ? null : <Notice connection={connection} slug={slug} manages={manages} time={time} />,
    // Terminado el evento, lo que queda es mirarlo otra vez: el botón no se esconde.
    controls: <Dock actions={actions} isHidden={isIdle && !world.ended} />,
    midnight,
    day: null,
  };
}

function OnAir() {
  const t = useT();
  return (
    <span className="live-chip">
      <i aria-hidden="true" />
      {t("mundo.vivo.enVivo")}
    </span>
  );
}

/** Por qué está todo quieto. */
function Notice({ connection, slug, manages, time }: { connection: Exclude<Connection, "ok">; slug: string; manages: boolean; time: string }) {
  const t = useT();
  if (connection === "offline") {
    return (
      <p role="alert">
        {t("mundo.vivo.sinSenal", { hora: time })} <small>{t("mundo.vivo.reintenta")}</small>
      </p>
    );
  }
  return <p role="alert">{manages ? <Link href={`/admin/${slug}`}>{t("vivo.sesionVencida")}</Link> : t("vivo.proyector.vencido")}</p>;
}
