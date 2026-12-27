"use client";
// El veredicto de una lectura, a pantalla entera: verde (entró, canjeado), amarillo (ya entró, ya
// canjeado, con la hora) o neutro (no corresponde, con el motivo). Siempre palabra y color. Se cierra
// solo a los pocos segundos, o al tocar; con Entregar igual espera una decisión explícita.
import { useEffect } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate, sameDay } from "@/i18n/index.ts";
import { kindLabelKey } from "@/lib/credential-kinds.ts";
import type { ScanStation, Verdict } from "@/lib/escaner-api.ts";
import type { SponsorNote } from "@/lib/escaner-presencia.ts";

interface Props {
  veredicto: Verdict;
  puesto: ScanStation;
  timezone: string;
  /** Si quien entró cuenta para el auspicio. Null si el evento no tiene uno que pague por persona. */
  auspicio: SponsorNote | null;
  onCerrar: () => void;
  onEntregar?: () => void;
}

/** Cuánto queda en pantalla: lo que no corresponde, un poco más, para leer el motivo. */
const DISMISS_MS: Record<Verdict["kind"], number> = { ok: 3500, already: 4500, no: 6500 };

function Icono({ kind }: { kind: Verdict["kind"] }) {
  const common = { className: "esc-veredicto-icono", viewBox: "0 0 64 64", fill: "none", stroke: "currentColor", strokeWidth: 5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (kind === "ok") {
    return (
      <svg {...common}>
        <circle cx="32" cy="32" r="27" />
        <path d="M19 33l9 9 17-19" />
      </svg>
    );
  }
  if (kind === "already") {
    return (
      <svg {...common}>
        <circle cx="32" cy="32" r="27" />
        <path d="M32 17v16l10 6" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="32" cy="32" r="27" />
      <path d="M13 13l38 38" />
    </svg>
  );
}

export function Veredicto({ veredicto, puesto, timezone, auspicio, onCerrar, onEntregar }: Props) {
  const t = useT();
  const lang = useLang();

  useEffect(() => {
    if (onEntregar) return;
    const id = setTimeout(onCerrar, DISMISS_MS[veredicto.kind]);
    return () => clearTimeout(id);
  }, [veredicto, onCerrar, onEntregar]);

  const titulo =
    veredicto.kind === "ok"
      ? t(veredicto.action === "checkin" ? "escaner.entro" : veredicto.action === "visit" ? "stands.escaner.visita" : "escaner.canjeado")
      : veredicto.kind === "already"
        ? t(veredicto.action === "checkin" ? "escaner.yaEntro" : veredicto.action === "visit" ? "stands.escaner.yaVisito" : "escaner.yaCanjeado")
        : t("escaner.noCorresponde");

  // "Ya entró a las 09:03"; si fue otro día (una hackatón de dos días), con el día: "Ya entró el 21 nov, 18:40".
  const cuando = (iso: string) =>
    sameDay(iso, Date.now(), timezone)
      ? t("escaner.aLas", { hora: formatDate(lang, iso, timezone, { hour: "2-digit", minute: "2-digit" }) })
      : t("escaner.elDia", { fecha: formatDate(lang, iso, timezone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) });

  // En un stand, una visita nueva dice lo que pasa con el contacto: la persona decide desde su celular.
  const detalle =
    veredicto.kind === "already"
      ? cuando(veredicto.at)
      : veredicto.kind === "no"
        ? veredicto.reason === "sold_out"
          ? t("kit.escaner.agotadoMotivo", { beneficio: puesto.name })
          : t(`escaner.motivo.${veredicto.reason}`, { beneficio: puesto.name })
        : puesto.kind === "stand"
          ? t("stands.escaner.pregunta")
          : puesto.kind === "benefit"
            ? puesto.name
            : null;

  // En un stand, quien no aceptó compartir su contacto no tiene nombre, y el código del pase no lo reemplaza: con
  // "Visita registrada" alcanza. En la puerta y en las mesas el código sirve para buscar a la persona en el panel.
  const esVisita = veredicto.kind !== "no" && veredicto.action === "visit";
  const nombre = veredicto.name || (veredicto.passId && !esVisita ? t("escaner.sinNombre", { id: veredicto.passId }) : null);
  // Cómo se leyó, si no fue el QR del celular: la credencial impresa (que se puede copiar) o marcada a mano.
  const via = veredicto.kind !== "no" && veredicto.via ? t(`escaner.via.${veredicto.via}`) : null;
  // Quién es en el evento: el voluntario que atiende una mesa ve de un vistazo si es jurado, mentoría o asistente.
  const quien = veredicto.credential ? t(kindLabelKey(veredicto.credential)) : null;
  const quedan = veredicto.kind === "ok" && veredicto.left !== undefined && veredicto.left !== null ? veredicto.left : null;

  return (
    <div
      className={`esc-veredicto esc-veredicto-${veredicto.kind}`} role="dialog" aria-modal="true" aria-label={titulo} aria-live="assertive"
      style={onEntregar ? { overflowY: "auto", gridTemplateRows: "1fr auto auto" } : undefined}
      onClick={onEntregar ? undefined : onCerrar}
      onKeyDown={(event) => {
        if (!onEntregar) return;
        if (event.key === "Escape") { event.stopPropagation(); onCerrar(); }
        if (event.key !== "Tab") return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && event.target === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && event.target === last) { event.preventDefault(); first?.focus(); }
      }}
    >
      <div className="esc-veredicto-panel">
        <Icono kind={veredicto.kind} />
        <h2 className="esc-veredicto-titulo">{titulo}</h2>
        {nombre && <p className="esc-veredicto-nombre">{nombre}</p>}
        {quien && (
          <p className={`esc-veredicto-quien${veredicto.credential && veredicto.credential !== "attendee" ? " esc-veredicto-quien-staff" : ""}`}>
            {quien}
            {veredicto.team ? `, ${t("kit.credencial.equipo", { nombre: veredicto.team })}` : ""}
          </p>
        )}
        {detalle && <p className="esc-veredicto-detalle">{detalle}</p>}
        {onEntregar && <p className="esc-veredicto-detalle">{t("escaner.entregarIgualAyuda")}</p>}
        {via && <p className="esc-veredicto-via">{via}</p>}
        {veredicto.kind === "ok" && auspicio && <p className="esc-veredicto-detalle">{t(`escaner.auspicio.${auspicio}`)}</p>}
        {veredicto.kind === "ok" && veredicto.diet && (
          <p className="esc-veredicto-dieta">
            <span>{t("kit.escaner.dieta")}</span> {veredicto.diet}
          </p>
        )}
        {quedan !== null && <p className="esc-veredicto-detalle">{quedan === 0 ? t("kit.escaner.ultima") : t("kit.escaner.quedan", { n: quedan })}</p>}
      </div>
      {onEntregar && (
        <button type="button" className="esc-veredicto-boton" autoFocus onClick={(event) => { event.stopPropagation(); onEntregar(); }}>
          {t("escaner.entregarIgual")}
        </button>
      )}
      <button type="button" className="esc-veredicto-boton" onClick={onCerrar}>
        {t("escaner.siguiente")}
      </button>
    </div>
  );
}
