"use client";
// El veredicto de una lectura, a pantalla entera: verde (entró, canjeado), amarillo (ya entró, ya canjeado, con la hora) o rojo (no
// corresponde, con el motivo). Siempre palabra y color, y el nombre tan grande como entre. Está entero en el primer cuadro, sin
// ninguna animación: quien atiende lo ve de reojo y ya mira a la persona que sigue. Se cierra solo a los pocos segundos, o al tocar;
// con Entregar igual espera una decisión, y en el evento de muestra, que toquen el botón del paso que sigue.
import { useEffect, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Person } from "@/components/scene/Person.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate, sameDay } from "@/i18n/index.ts";
import { emWidth, firstName, widestWord } from "@/lib/em-width.ts";
import { kindLabelKey } from "@/lib/credential-kinds.ts";
import type { ScanStation, Verdict } from "@/lib/escaner-api.ts";
import type { StationCount } from "@/lib/escaner-conteo.ts";
import type { SponsorNote } from "@/lib/escaner-presencia.ts";
import { Tally } from "./Tally.tsx";

interface Props {
  veredicto: Verdict;
  puesto: ScanStation;
  timezone: string;
  /** Si quien entró cuenta para el auspicio, también al releer a quien había entrado con la impresa. Null si no hay nada que decir. */
  auspicio: SponsorNote | null;
  /** Cuántas personas hay adentro, con esta ya contada. */
  count: StationCount;
  onCerrar: () => void;
  onEntregar?: () => void;
  /** Solo en el evento de muestra: el botón del paso que sigue, en lugar de Siguiente. */
  step?: ReactNode;
}

/** Cuánto queda en pantalla: lo que no corresponde, un poco más, para leer el motivo. */
const DISMISS_MS: Record<Verdict["kind"], number> = { ok: 3500, already: 4500, no: 6500 };

const SIGNS: Record<Verdict["kind"], string> = { ok: "M13.5 22.8l6 6L31 16.4", already: "M22 11v12l7.5 4.5", no: "M15 15l14 14M29 15 15 29" };

function Sign({ kind }: { kind: Verdict["kind"] }) {
  return (
    <svg className="esc-veredicto-icono" viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="19" />
      <path d={SIGNS[kind]} />
    </svg>
  );
}

/** El nombre que se dice en voz alta, gigante, y abajo lo que le sigue. */
function Name({ name }: { name: string }) {
  const called = firstName(name);
  return (
    <p className="esc-veredicto-nombre" data-dato>
      <b className="esc-veredicto-pila" style={{ "--wide": emWidth(called) } as CSSProperties}>
        {called}
      </b>
      {name.trim().slice(called.length)}
    </p>
  );
}

type Translate = ReturnType<typeof useT>;

const DONE = { checkin: "escaner.entro", redeem: "escaner.canjeado", visit: "stands.escaner.visita" } as const;
const REPEATED = { checkin: "escaner.yaEntro", redeem: "escaner.yaCanjeado", visit: "stands.escaner.yaVisito" } as const;

function titleOf(verdict: Verdict, t: Translate): string {
  if (verdict.kind === "no") return t("escaner.noCorresponde");
  return t((verdict.kind === "ok" ? DONE : REPEATED)[verdict.action]);
}

/** Por qué no, o qué se le entrega. La hora de lo repetido va aparte. */
function detailOf(verdict: Verdict, { kind, name }: ScanStation, t: Translate): string | null {
  if (verdict.kind === "no") return t(verdict.reason === "sold_out" ? "kit.escaner.agotadoMotivo" : `escaner.motivo.${verdict.reason}`, { beneficio: name });
  if (verdict.kind === "already" || kind === "gate") return null;
  // En un stand, una visita nueva dice lo que pasa con el contacto: la persona decide desde su celular.
  return kind === "stand" ? t("stands.escaner.pregunta") : name;
}

export function Veredicto({ veredicto, puesto, timezone, auspicio, count, onCerrar, onEntregar, step }: Props) {
  const t = useT();
  const lang = useLang();
  const waits = Boolean(onEntregar || step);

  useEffect(() => {
    if (waits) return;
    const id = setTimeout(onCerrar, DISMISS_MS[veredicto.kind]);
    return () => clearTimeout(id);
  }, [veredicto, onCerrar, waits]);

  // "Ya entró a las 09:03"; si fue otro día (una hackatón de dos días), con el día: "Ya entró el 21 nov, 18:40".
  const when = (iso: string) =>
    sameDay(iso, Date.now(), timezone)
      ? t("escaner.aLas", { hora: formatDate(lang, iso, timezone, { hour: "2-digit", minute: "2-digit" }) })
      : t("escaner.elDia", { fecha: formatDate(lang, iso, timezone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) });

  const title = titleOf(veredicto, t);
  const detail = detailOf(veredicto, puesto, t);
  // En un stand, quien no aceptó compartir su contacto no tiene nombre, y el código del pase no lo reemplaza: con
  // "Visita registrada" alcanza. En la puerta y en las mesas el código sirve para buscar a la persona en el panel.
  const isVisit = veredicto.kind !== "no" && veredicto.action === "visit";
  const unnamed = !veredicto.name && veredicto.passId && !isVisit ? t("escaner.sinNombre", { id: veredicto.passId }) : null;
  const { credential, team } = veredicto;
  const left = veredicto.kind === "ok" ? (veredicto.left ?? null) : null;

  /** Mientras espera que se decida, Escape lo cierra y la tecla Tab no se va a lo que quedó atrás. */
  function keepInside(event: KeyboardEvent<HTMLDivElement>) {
    if (!waits) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      onCerrar();
    }
    if (event.key !== "Tab") return;
    const stops = event.currentTarget.querySelectorAll<HTMLElement>("button, summary");
    const [first, last] = [stops[0], stops[stops.length - 1]];
    const [from, to] = event.shiftKey ? [first, last] : [last, first];
    if (event.target !== from) return;
    event.preventDefault();
    to?.focus();
  }

  return (
    <div
      className={`esc-veredicto esc-veredicto-${veredicto.kind}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      aria-live="assertive"
      data-named={veredicto.name ? "" : undefined}
      style={onEntregar ? { overflowY: "auto" } : undefined}
      onClick={waits ? undefined : onCerrar}
      onKeyDown={keepInside}
    >
      <div className="esc-veredicto-panel">
        {/* Sin un nombre que decir, lo que manda es la palabra: crece hasta donde entre la más larga. */}
        <h2 className="esc-veredicto-titulo" style={{ "--wide": widestWord(title) } as CSSProperties}>
          <Sign kind={veredicto.kind} />
          {title}
          {puesto.kind === "gate" && veredicto.kind === "ok" && veredicto.action === "checkin" && veredicto.name && veredicto.characterCode && (
            <span style={{ "--person": "min(14cqw, 56px)", marginInlineStart: "auto" } as CSSProperties}>
              <Person seed={veredicto.name} code={veredicto.characterCode} />
            </span>
          )}
        </h2>
        <div className="esc-veredicto-persona">
          {veredicto.name && <Name name={veredicto.name} />}
          {unnamed && <p className="esc-veredicto-nombre">{unnamed}</p>}
          {/* Quien asiste no lleva rótulo: el que se mira es el de un jurado, una mentora o quien ayuda. */}
          {credential && credential !== "attendee" && <p className="esc-veredicto-quien">{t(kindLabelKey(credential))}</p>}
          {team && <p className="esc-veredicto-equipo">{t("kit.credencial.equipo", { nombre: team })}</p>}
          {veredicto.kind === "already" && <p className="esc-veredicto-detalle">{when(veredicto.at)}</p>}
          {detail && <p className="esc-veredicto-detalle">{detail}</p>}
          {veredicto.kind === "ok" && veredicto.diet && (
            <p className="esc-veredicto-dieta">
              <span>{t("kit.escaner.dieta")}</span> {veredicto.diet}
            </p>
          )}
          {left !== null && <p className="esc-veredicto-detalle">{left === 0 ? t("kit.escaner.ultima") : t("kit.escaner.quedan", { n: left })}</p>}
          {/* Cómo se leyó, si no fue el QR del celular: la credencial impresa, que se puede copiar, o marcada a mano. */}
          {veredicto.kind !== "no" && veredicto.via && <p className="esc-veredicto-via">{t(`escaner.via.${veredicto.via}`)}</p>}
          {veredicto.kind !== "no" && auspicio && <p className="esc-veredicto-auspicio" data-note={auspicio}>{t(`escaner.auspicio.${auspicio}`)}</p>}
        </div>
      </div>
      <div className="esc-veredicto-pie">
        <Tally count={count} />
        {onEntregar && <Why title={t("escaner.entregarIgual")}>{t("escaner.entregarIgualAyuda")}</Why>}
      </div>
      <div className="esc-accion">
        {onEntregar && (
          <button
            type="button"
            className="esc-veredicto-boton"
            autoFocus
            onClick={(event) => {
              event.stopPropagation();
              onEntregar();
            }}
          >
            {t("escaner.entregarIgual")}
          </button>
        )}
        {step ?? (
          <button type="button" className="esc-veredicto-boton" onClick={onCerrar}>
            {t("escaner.siguiente")}
          </button>
        )}
      </div>
    </div>
  );
}
