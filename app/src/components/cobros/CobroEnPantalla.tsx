"use client";
// El QR que muestra el stand, y lo que pasa después: la está mirando, la está pagando, y el verde con el sello en el mismo
// momento en que lo ve quien pagó. Un toque en cualquier lado sigue con la próxima persona de la fila.
import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { secondsLeft } from "@/lib/cobros/pantalla.ts";
import { billQr } from "@/lib/cobros/qr.ts";
import { mantenerPantalla } from "@/lib/escaner-dispositivo.ts";
import { Monto, Sello, errorEscrito, lineaEscrita, montoEscrito } from "./Papel.tsx";
import type { ShownCharge } from "./useCaja.ts";

interface Props {
  cobro: ShownCharge;
  origen: string;
  timezone: string;
  /** "Hoy: 18 ventas, 54 dólares de prueba", para cuando entra el pago. */
  hoy: string;
  sinSenal: boolean;
  error: string | null;
  /** Anula el cobro. Si no se puede (sin señal, o el pago ya salió), vuelve a la mesa y lo deja. */
  alAnular: () => void;
  alSeguir: () => void;
  alRepetir: () => void;
}

/** Un pago tarda unos cinco segundos. Pasado esto, quien atiende puede seguir con la fila: si entra, aparece en sus ventas. */
const TARDA_MS = 12_000;

/** Cuántas líneas entran al lado del monto. Quien paga las ve todas en su celular. */
const LINEAS = 4;

export function CobroEnPantalla({ cobro, origen, timezone, hoy, sinSenal, error, alAnular, alSeguir, alRepetir }: Props) {
  const t = useT();
  const lang = useLang();
  const { phase } = cobro;
  const pago = phase === "paid";
  const vencio = phase === "expired";
  const qr = useMemo(() => billQr(origen, cobro.code), [origen, cobro.code]);
  const quedan = useQuedan(cobro.expiresAt, phase === "open" || phase === "seen");

  const tarda = useTarda(phase === "paying");
  /** Dejar este cobro como está y volver a la mesa: no se puede anular, porque puede estar pago. */
  const soloSalir = sinSenal || tarda;
  const ventana = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ventana.current?.showModal();
    // Si no, el navegador le da el foco a "Anular", y un Enter tiraría la cuenta.
    ventana.current?.focus();
  }, []);
  useEffect(() => mantenerPantalla(), []);
  // Escape, o "atrás" en Android: lo mismo que el botón de abajo. Mientras se está pagando no hay adónde volver.
  const alVolver = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pago) alSeguir();
    else if (phase !== "paying" || soloSalir) alAnular();
  };

  const estado = pago ? t("cobros.pagado") : vencio ? t("cobros.qr.vencio") : phase === "paying" ? t("cobros.qr.pagando") : phase === "seen" ? t("cobros.qr.mirando") : t("cobros.qr.leer");

  return (
    <dialog ref={ventana} tabIndex={-1} className={`cobro cobro-${phase}`} aria-label={t("cobros.qr.titulo", { monto: montoEscrito(t, lang, cobro.cents) })} onClick={pago ? alSeguir : undefined} onCancel={alVolver} onClose={() => ventana.current?.showModal()}>
      {pago && <div className="inunda" aria-hidden="true" />}
      <div className="ticket-sombra cobro-ticket">
        <div className={`ticket${pago ? " golpe" : ""}`}>
          <div className="cobro-cuenta">
            <Monto t={t} lang={lang} cents={cobro.cents} />
            <ul className="cobro-lineas">
              {cobro.items.slice(0, LINEAS).map((item, i) => (
                <li key={i}>{i === LINEAS - 1 && cobro.items.length > LINEAS ? "..." : lineaEscrita(t, item)}</li>
              ))}
            </ul>
          </div>
          <div className="cobro-qr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: qr }} />
          {pago && <Sello t={t} lang={lang} at={cobro.paidAt ?? new Date().toISOString()} timezone={timezone} cae />}
        </div>
      </div>
      <div className="cobro-pie">
        <p className="cobro-estado" role="status">
          {phase === "paying" && <span className="cobro-avance" aria-hidden="true" />}
          {estado}
        </p>
        {quedan !== null && !pago && <p className="cobro-vence">{t("cobros.qr.vence", { n: quedan })}</p>}
        {soloSalir && !pago && <p className="cobro-aviso">{t(sinSenal ? "cobros.qr.sinSenal" : "cobros.qr.tarda")}</p>}
        {error && !pago && (
          <p className="cobro-aviso" role="alert">
            {errorEscrito(t, error)}
          </p>
        )}
        {pago ? (
          <>
            <p className="cobro-hoy">{hoy}</p>
            <button type="button" className="boton cobro-seguir" autoFocus onClick={alSeguir}>
              {t("cobros.siguiente")}
            </button>
          </>
        ) : vencio ? (
          <>
            <button type="button" className="boton boton-primario cobro-seguir" onClick={alRepetir}>
              {t("cobros.qr.otro")}
            </button>
            <button type="button" className="enlace cobro-anular" onClick={alAnular}>
              {t("cobros.qr.anular")}
            </button>
          </>
        ) : (
          (phase !== "paying" || soloSalir) && (
            <button type="button" className="enlace cobro-anular" onClick={alAnular}>
              {t(soloSalir ? "cobros.caja.mesa" : "cobros.qr.anular")}
            </button>
          )
        )}
      </div>
    </dialog>
  );
}

function useTarda(pagando: boolean): boolean {
  const [tarda, setTarda] = useState(false);
  useEffect(() => {
    setTarda(false);
    if (!pagando) return;
    const timer = setTimeout(() => setTarda(true), TARDA_MS);
    return () => clearTimeout(timer);
  }, [pagando]);
  return tarda;
}

/** Los segundos que faltan, cuando ya son menos de sesenta. */
function useQuedan(expiresAt: string, activo: boolean): number | null {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    const timer = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activo]);
  return activo ? secondsLeft(expiresAt, ahora) : null;
}
