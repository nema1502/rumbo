"use client";
// La credencial abierta se pone al día sola: mientras la pantalla está a la vista pide la credencial cada minuto
// y al volver a la pestaña, y actualiza solo el estado y los chips de los canjes. Quien la deja abierta toda la
// mañana ve que ya entró y que el desayuno ya está canjeado. Pide con fuente=base: lee solo la base, nunca la
// cadena. Sin señal queda lo último que mostró, sin avisos.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { combinarEstado, type EstadoConsultado } from "@/lib/credencial-local.ts";
import type { LiveGate } from "@/lib/qr-live.ts";
import { Chip, type EstadoChip } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { BenefitState } from "@/server/evento/credencial.ts";

const POLL_MS = 60_000;
/** Recién leída en un evento con auspicio: falta poco para que cuente, y se dice apenas pasa. */
const POLL_COUNTING_MS = 15_000;

const CHIP: Record<BenefitState, EstadoChip> = {
  pendiente: "pendiente",
  canjeado: "listo",
  pagada: "listo",
  paraRetirar: "pendiente",
  sorteo: "neutro",
  ganado: "ganado",
  entregado: "listo",
};

const AlDia = createContext<EstadoConsultado>({ checkedIn: false, benefits: [] });

export function useEstadoCredencial() {
  return useContext(AlDia);
}

function Check() {
  return (
    <svg className="check" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** Guarda el estado de la credencial y lo pide de nuevo; sin clave (accessKey vacía) no pide nada. */
export function CredencialAlDia({ passId, accessKey, initial, children }: { passId: string; accessKey: string; initial: EstadoConsultado; children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoConsultado>(() => ({ ...initial, consulta: performance.timeOrigin }));
  const ocupado = useRef(false);
  const [baja, setBaja] = useState(false);
  const t = useT();

  const traer = useCallback(async () => {
    if (!accessKey || ocupado.current) return;
    ocupado.current = true;
    try {
      // El inicio del pedido, comparable entre pestañas, no el momento en que terminó la descarga.
      const consulta = performance.timeOrigin + performance.now();
      const res = await fetch(`/api/pase/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}&fuente=base`, { cache: "no-store" });
      if (res.status === 403 && (await res.json()).error === "revoked") setBaja(true);
      if (!res.ok) return;
      const data = (await res.json()) as EstadoConsultado & { live?: { gate?: LiveGate } };
      if (Array.isArray(data.benefits)) {
        const gate = data.live?.gate;
        const { visit } = data;
        setEstado((antes) => ({ ...combinarEstado(antes, data), consulta, ...(gate ? { gate } : {}), ...(visit ? { visit } : {}) }));
      }
    } catch {
      /* sin conexión: queda lo último, y se reintenta en el próximo ciclo */
    } finally {
      ocupado.current = false;
    }
  }, [passId, accessKey]);

  const falta = estado.checkedIn && !estado.visit && typeof estado.gate?.station === "number";
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void traer();
    }, falta ? POLL_COUNTING_MS : POLL_MS);
    const alVolver = () => {
      if (!document.hidden) void traer();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [traer, falta]);

  if (baja) return <p role="alert">{t("cuenta.existente.baja")}</p>;
  return <AlDia.Provider value={estado}>{children}</AlDia.Provider>;
}

/** El chip del estado: entró, o la inscripción (paga o gratis). */
export function EstadoCredencial({ paid }: { paid: boolean }) {
  const t = useT();
  const { checkedIn } = useContext(AlDia);
  return (
    <Chip estado="listo">
      {checkedIn && <Check />}
      {checkedIn ? t("estado.entro") : paid ? t("evento.credencial.paga") : t("evento.credencial.inscripta")}
    </Chip>
  );
}

/** Que su visita contó para el auspicio, con la página donde se ve lo que pagó. En los demás eventos, nada. */
export function VisitaContada() {
  const t = useT();
  const lang = useLang();
  const { visit } = useContext(AlDia);
  if (!visit) return null;
  return (
    <p className="chico">
      {t("pozo.visita", { monto: formatAmount(lang, visit.perPerson), maximo: visit.maxPeople })}{" "}
      <a className="enlace" href={visit.path}>
        {t("pozo.visitaVer")}
      </a>
    </p>
  );
}

/** Lo que le toca a la persona, con el chip de cada canje (siempre palabra y color). */
export function BeneficiosCredencial() {
  const t = useT();
  const { benefits } = useContext(AlDia);
  if (benefits.length === 0) return <p className="apagado chico">{t("evento.credencial.sinBeneficios")}</p>;
  return (
    <ul className="credencial-beneficios">
      {benefits.map((benefit) => (
        <li key={benefit.id}>
          <span>
            {benefit.name}
            <small className="credencial-mesa">{benefit.station?.trim() || t("evento.credencial.sinMesa")}</small>
          </span>
          <Chip estado={CHIP[benefit.state]}>
            {benefit.redeemed && <Check />}
            {t(`evento.beneficio.${benefit.state}`)}
          </Chip>
        </li>
      ))}
    </ul>
  );
}
