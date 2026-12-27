"use client";
// La isla con lo que está pasando ahora. Si se corta la señal queda quieta, con la hora del último dato.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Connection, Live } from "@/components/vivo/useLive.ts";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount, formatDate, otherLang } from "@/i18n/index.ts";
import type { EventWorld } from "@/server/world/event-world.ts";
import { Dock, type DockAction } from "./Dock.tsx";
import { LiveIsland } from "./LiveIsland.tsx";
import { useFullscreen, useIdle } from "./useQuietScreen.ts";

interface LiveNowProps {
  slug: string;
  live: Live;
  island: EventWorld;
  /** Quien organiza tiene además el sorteo, el enlace del proyector y la vuelta al panel. */
  manages: boolean;
  languageHref: string;
  onDay(): void;
  onNumbers(): void;
  onRaffle(): void;
  onProjector(): void;
}

export function LiveNow({ slug, live: { state, connection }, island, manages, languageHref, onDay, onNumbers, onRaffle, onProjector }: LiveNowProps) {
  const t = useT();
  const lang = useLang();
  const idle = useIdle();
  const fullscreen = useFullscreen();
  const { world, benefits, event, generatedAt } = state;
  const now = useMemo(() => ({ world, served: benefits }), [world, benefits]);

  // La cinta avisa que volvió la señal, hasta el dato siguiente: es lo que quiere saber quien miraba la pantalla quieta.
  const [before, setBefore] = useState(connection);
  const [cameBackWith, setCameBackWith] = useState<typeof state | null>(null);
  if (connection !== before) {
    setBefore(connection);
    if (connection === "ok") setCameBackWith(state);
  }
  const opening = world.ended ? "fin" : world.entered === 0 ? "nadie" : "empieza";
  const headline = t(`mundo.vivo.cinta.${cameBackWith === state ? "volvio" : opening}`, { n: formatAmount(lang, world.entered) });

  const actions: DockAction[] = [];
  if (world.entered > 0) actions.push({ icon: "replay", label: t("mundo.vivo.dia"), onPress: onDay, main: true });
  actions.push({ icon: "figures", label: t("mundo.vivo.cifras"), onPress: onNumbers });
  if (manages) {
    actions.push({ icon: "raffle", label: t("mundo.vivo.sorteo"), onPress: onRaffle });
    actions.push({ icon: "share", label: t("mundo.vivo.proyector"), onPress: onProjector });
  }
  if (fullscreen.available) {
    const label = t(fullscreen.on ? "mundo.vivo.salirCompleta" : "mundo.vivo.completa");
    actions.push({ icon: "fullscreen", label, onPress: fullscreen.toggle, wide: true });
  }
  actions.push({ label: t("nav.idioma"), href: languageHref, hrefLang: otherLang(lang) });
  if (manages) actions.push({ icon: "back", label: t("mundo.vivo.panel"), href: `/admin/${slug}` });

  const time = formatDate(lang, generatedAt, event.timezone, { hour: "2-digit", minute: "2-digit" });
  return (
    <LiveIsland
      event={event}
      capacity={state.capacity ?? state.issued}
      island={island}
      now={now}
      clock={Date.parse(generatedAt)}
      time={time}
      headline={headline}
      status={<Status connection={connection} ended={world.ended} />}
      notice={connection === "ok" ? undefined : <Notice connection={connection} slug={slug} manages={manages} time={time} />}
      wall={!manages}
    >
      {/* Terminado el evento, lo que queda es mirarlo otra vez: el botón no se esconde. */}
      <Dock actions={actions} hidden={idle && !world.ended} />
    </LiveIsland>
  );
}

function Status({ connection, ended }: { connection: Connection; ended: boolean }) {
  const t = useT();
  if (connection !== "ok") {
    return (
      <span className="live-chip" data-tone="alert">
        {t("estado.sinConexion")}
      </span>
    );
  }
  if (ended) {
    return (
      <span className="live-chip" data-tone="over">
        {t("mundo.vivo.termino")}
      </span>
    );
  }
  return (
    <span className="live-chip" data-tone="live">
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
