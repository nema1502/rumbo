"use client";
// Lo primero que ve quien auspicia: cuánto paga por persona y hasta cuántas, sobre la isla del evento, con la fuente esperando su plata. Y
// un botón. Lo que hay que saber antes de tocarlo, que la llave queda en este navegador, está al lado.
import type { ReactNode } from "react";
import { Big } from "@/components/aura/Big.tsx";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Why } from "@/components/aura/Why.tsx";
import "@/components/entry/entry.css";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { Deal } from "@/lib/sponsor/types.ts";
import type { WorldLook } from "@/world/types.ts";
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
  onDeposit: (button: HTMLButtonElement) => void;
}

/** Lo que hay que saber de la llave antes de poner la plata. */
export function KeyFacts() {
  const t = useT();
  return (
    <>
      <p>{t("auspicia.llave.que")}</p>
      <p>{t("auspicia.llave.cuidado")}</p>
      <p>{t("auspicia.llave.volver")}</p>
    </>
  );
}

export function DealScene({ tone, look, event, isle, deal, isHalf, isLooking, isUnsaved, trouble, onDeposit }: DealSceneProps) {
  const t = useT();
  const lang = useLang();
  const n = (value: number) => formatAmount(lang, value);
  const [perPerson, advance] = [Number(deal.perPerson), Number(deal.advance)];
  const total = n(perPerson * deal.maxPeople);
  const action = isUnsaved ? (
    <Aviso tono="alerta">{t("auspicia.sinGuardar")}</Aviso>
  ) : (
    <>
      {trouble && <Aviso tono="alerta">{t(`auspicia.falla.${trouble}`)}</Aviso>}
      <Boton onClick={({ currentTarget }) => onDeposit(currentTarget)} disabled={isLooking} aria-busy={isLooking || undefined}>
        {isLooking ? t("auspicia.trato.buscando") : isHalf ? t("auspicia.trato.seguir") : t("auspicia.trato.boton", { n: total })}
      </Boton>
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
