"use client";
// Lo que sigue al deslizar en la página de quien auspicia. Antes de poner la plata, el trato entero. Después, los celulares de la puerta
// para autorizarlos o retirarlos, cómo volver a este lugar, y lo que todavía hay que creer.
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { SceneMore } from "@/components/scene/Scene.tsx";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { Boton } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { Deal, DoorPhone } from "@/lib/sponsor/types.ts";
import { whatsappHref } from "@/lib/whatsapp.ts";
import { Proofs } from "../check-parts.tsx";
import { KeyFacts } from "./DealScene.tsx";
import { Letters } from "./DoorPhoneAsk.tsx";
import "../check.css";
import "./seat.css";

/** Lo que se sabe del evento, ya escrito por el servidor. */
export interface SeatEvent {
  name: string;
  /** Su página, si está a la vista de cualquiera. */
  path: string | null;
  when: string;
  where: string;
  organizer: string;
  /** Hasta cuándo cuenta la puerta. */
  closes: string;
}

export function DealMore({ event, deal }: { event: SeatEvent; deal: Deal }) {
  const t = useT();
  const lang = useLang();
  const n = (value: number) => formatAmount(lang, value);
  const [perPerson, advance] = [Number(deal.perPerson), Number(deal.advance)];
  return (
    <SceneMore className="check">
      <section>
        <h2>{t("pozo.trato.titulo")}</h2>
        <dl className="check-deal">
          <Term label={t("auspicia.trato.por")} value={n(perPerson)} />
          <Term label={t("pozo.trato.maximo")} value={n(deal.maxPeople)} />
          <Term label={t("auspicia.trato.en")} value={n(perPerson * deal.maxPeople)} />
          {advance > 0 && <Term label={t("pozo.trato.anticipo")} value={n(advance)} />}
        </dl>
        <p>{t("auspicia.trato.cierra", { fecha: event.closes })}</p>
      </section>
      <AboutEvent event={event} />
      <section>
        <h3>{t("auspicia.llave.titulo")}</h3>
        <KeyFacts />
      </section>
    </SceneMore>
  );
}

interface SeatMoreProps {
  event: SeatEvent;
  /** El enlace de esta página, para volver. */
  path: string;
  phones: readonly DoorPhone[];
  changing: string | null;
  /** Ya no se puede autorizar ni retirar a nadie. */
  isOver: boolean;
  onPhone: (key: string, counts: boolean) => void;
}

export function SeatMore({ event, path, phones, changing, isOver, onPhone }: SeatMoreProps) {
  const t = useT();
  const whole = () => new URL(path, window.location.origin).toString();
  // Se escribe al tocar: el servidor no sabe desde qué dirección se abrió la página, el navegador sí.
  const write = ({ currentTarget }: MouseEvent<HTMLAnchorElement>) => {
    currentTarget.href = whatsappHref(t("auspicia.volver.mensaje", { evento: event.name, enlace: whole() }));
  };
  return (
    <SceneMore className="check">
      <section>
        <h2>{t("auspicia.puerta.titulo")}</h2>
        {phones.length === 0 && <p>{t("auspicia.puerta.nadie")}</p>}
        <ul className="seat-phones">
          {phones.map(({ key, letters, status }) => {
            const counts = status === "active";
            const isChanging = changing === key;
            return (
              <li key={key} data-status={status}>
                <Letters>{letters}</Letters>
                <span>{t(`auspicia.puerta.estado.${status}`)}</span>
                {!isOver && (
                  <Boton
                    variante="secundario"
                    onClick={() => changing === null && onPhone(key, !counts)}
                    aria-disabled={(changing !== null && !isChanging) || undefined}
                    aria-busy={isChanging || undefined}
                    aria-label={t(counts ? "auspicia.puerta.retirarAria" : "auspicia.puerta.contarAria", { letras: letters })}
                  >
                    {t(isChanging ? (counts ? "auspicia.puerta.retirando" : "auspicia.puerta.contando") : counts ? "auspicia.puerta.retirar" : "auspicia.puerta.contar")}
                  </Boton>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h3>{t("auspicia.volver.titulo")}</h3>
        <p>{t("auspicia.volver.texto")}</p>
        <div className="seat-ways">
          <a className="boton boton-secundario" href={path} target="_blank" rel="noopener noreferrer" onClick={write}>
            {t("auspicia.volver.whatsapp")}
          </a>
          <BotonCopiar chico={false} texto={whole} etiqueta={t("panel.compartir.copiar")} listo={t("panel.puestos.copiado")} />
        </div>
      </section>
      <Proofs title={t("auspicia.creer.titulo")} items={[t("auspicia.creer.celular"), t("auspicia.creer.pagina")]} />
      <AboutEvent event={event} />
    </SceneMore>
  );
}

/** Qué evento es: quien auspicia puede llegar sin haberlo visto nunca. */
function AboutEvent({ event: { name, path, when, where, organizer } }: { event: SeatEvent }) {
  const t = useT();
  return (
    <section>
      <h3 data-dato>{name}</h3>
      <p data-dato>
        {when}. {where}.
      </p>
      <p>{t("auspicia.trato.organiza", { nombre: organizer })}</p>
      {path && (
        <Link className="check-event" href={path} prefetch={false}>
          {t("auspicia.trato.evento")}
        </Link>
      )}
    </section>
  );
}

const Term = ({ label, value }: { label: string; value: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
);
