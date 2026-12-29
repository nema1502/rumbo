"use client";
// Lo primero que ve quien auspicia: cuánto paga por persona y hasta cuántas, sobre la isla del evento, con la fuente esperando su plata. Y
// un botón. Lo que hay que saber antes de tocarlo, que la llave queda en este navegador, está al lado.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Big } from "@/components/scene/Big.tsx";
import { Scene, type SceneTone } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import "@/components/entry/entry.css";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { Deal } from "@/lib/sponsor/types.ts";
import type { WorldLook } from "@/world/types.ts";
import { Reload } from "./Reload.tsx";
import type { SeatTrouble } from "./seat-view.ts";
import "./seat.css";

interface DealSceneProps {
  tone: SceneTone;
  look: WorldLook;
  event: string;
  isle: ReactNode;
  deal: Deal;
  /** Este celular ya había empezado: falta terminar. */
  isHalf: boolean;
  /** Todavía no se sabe si lo empezó este celular o es de otro. */
  isLooking: boolean;
  /** Este navegador no guarda llaves: acá no se puede. */
  isUnsaved: boolean;
  trouble: SeatTrouble | null;
  /** `from`: de dónde sale la noche. */
  onDeposit: (from: Element) => void;
}

/** Safari, y todo navegador en un iPhone, borra lo que guardó una página a la que no se entra en siete días. */
const forgets = (agent: string): boolean => /iPhone|iPad|iPod/.test(agent) || (/Safari/.test(agent) && !/Chrome|Chromium|Android/.test(agent));

/** Lo que hay que saber de la llave antes de poner la plata. */
export function KeyFacts() {
  const t = useT();
  const [isForgetful, setForgetful] = useState(false);
  useEffect(() => setForgetful(forgets(navigator.userAgent)), []);
  return (
    <>
      <p>{t("auspicia.llave.que")}</p>
      <p>{t("auspicia.llave.cuidado")}</p>
      <p>{t(isForgetful ? "auspicia.llave.safari" : "auspicia.llave.volver")}</p>
    </>
  );
}

export function DealScene({ tone, look, event, isle, deal, isHalf, isLooking, isUnsaved, trouble, onDeposit }: DealSceneProps) {
  const t = useT();
  const lang = useLang();
  const n = (value: number) => formatAmount(lang, value);
  const [perPerson, advance] = [Number(deal.perPerson), Number(deal.advance)];
  const total = n(perPerson * deal.maxPeople);
  const form = useRef<HTMLFormElement>(null);
  const action = trouble === "changed" ? (
    <>
      <Aviso tono="alerta">{t("auspicia.falla.changed")}</Aviso>
      <Reload />
    </>
  ) : isUnsaved ? (
    <>
      <Aviso tono="alerta">{t("auspicia.sinGuardar")}</Aviso>
      <BotonCopiar chico={false} variante="primario" texto={() => window.location.href} etiqueta={t("panel.compartir.copiar")} listo={t("panel.puestos.copiado")} />
    </>
  ) : (
    <>
      {trouble && <Aviso tono="alerta">{t(`auspicia.falla.${trouble}`)}</Aviso>}
      {/* Un formulario, y no onClick: lo que se toca antes de que la página despierte no se pierde. */}
      <form ref={form} action={() => form.current ? onDeposit(form.current) : undefined}>
        <Boton type="submit" disabled={isLooking} aria-busy={isLooking || undefined}>
          {isLooking ? t("auspicia.trato.buscando") : isHalf ? t("auspicia.trato.seguir") : t("auspicia.trato.boton", { n: total })}
        </Boton>
      </form>
      <div className="scene-note">
        <span>{t("auspicia.trato.nota")}</span>
        <Why title={t("auspicia.llave.titulo")}>
          <KeyFacts />
        </Why>
      </div>
    </>
  );
  return (
    <Scene tone={tone} look={look} className="event-scene seat-deal" action={action}>
      <SceneBar event={event} />
      <h1 className="oculto-visual">
        {t("auspicia.titulo")}, {event}
      </h1>
      <header className="event-head llegan">
        <Big value={perPerson} lead={t("auspicia.trato.pagas")} label={t("auspicia.trato.por")} />
        <p className="seat-most">
          {t("auspicia.trato.hasta", { n: n(deal.maxPeople) })}
          {advance > 0 && ` ${t("auspicia.trato.anticipo", { n: n(advance) })}`}
        </p>
      </header>
      <div className="event-isle">{isle}</div>
    </Scene>
  );
}
