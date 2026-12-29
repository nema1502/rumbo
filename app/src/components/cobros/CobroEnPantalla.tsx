"use client";
// Lo que el stand le muestra a quien compra. De noche, el QR adentro de la brújula y la punta que busca a quien lo lea; el aro lleva tres
// luces: lo leyó, tocó pagar, entró. Cuando entra, la pantalla es verde de una vez, con el monto gigante, y la moneda cae en el frasco.
// Un toque en cualquier lado sigue con la próxima persona de la fila.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { Rolling } from "@/components/scene/Big.tsx";
import { BrowserTint } from "@/components/scene/BrowserTint.tsx";
import { isStill, tick } from "@/components/scene/camera.ts";
import { Dial, type DialLight } from "@/components/scene/Dial.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { LogoRumbo } from "@/components/Marca.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import type { ChargePhase } from "@/lib/cobros/reglas.ts";
import { secondsLeft } from "@/lib/cobros/pantalla.ts";
import { billQr } from "@/lib/cobros/qr.ts";
import { mantenerPantalla } from "@/lib/escaner-dispositivo.ts";
import { openDialog } from "@/lib/open-dialog.ts";
import type { Till } from "@/server/cobros/caja.ts";
import type { WorldLook } from "@/world/types.ts";
import { Icon } from "@/world/icons.tsx";
import { Bag } from "./booth/Bag.tsx";
import { Booth } from "./booth/Booth.tsx";
import { Coin } from "./booth/Coin.tsx";
import { Jar } from "./booth/Jar.tsx";
import { packedOf } from "./booth/packed.ts";
import { PaidSign } from "./booth/PaidSign.tsx";
import { Price } from "./Price.tsx";
import "./cobro.css";
import type { ShownCharge } from "./useCaja.ts";
import { lineText, price, spokenMoney, tillProblem } from "./words.ts";

interface Props {
  cobro: ShownCharge;
  origen: string;
  caja: Till;
  look: WorldLook;
  sinSenal: boolean;
  error: string | null;
  /** Anula el cobro. Si no se puede (sin señal, o el pago ya salió), vuelve a la mesa y lo deja. */
  alAnular: () => void;
  alSeguir: () => void;
  alRepetir: () => void;
}

/** Un pago tarda unos cinco segundos. Pasado esto, quien atiende puede seguir con la fila: si entra, aparece en sus ventas. */
const TARDA_MS = 12_000;

/** Las tres luces del aro: lo leyó, tocó pagar, entró. */
const LIGHTS: Partial<Record<ChargePhase, readonly DialLight[]>> = { open: ["next", "off", "off"], seen: ["on", "next", "off"], paying: ["on", "on", "next"] };

export function CobroEnPantalla({ cobro, origen, caja, look, sinSenal, error, alAnular, alSeguir, alRepetir }: Props) {
  const t = useT();
  const lang = useLang();
  const { phase, cents, items } = cobro;
  const pago = phase === "paid";
  const pagando = phase === "paying";
  const vencio = phase === "expired";
  const qr = useMemo(() => billQr(origen, cobro.code), [origen, cobro.code]);
  const quedan = useQuedan(cobro.expiresAt, phase === "open" || phase === "seen");
  const tarda = useTarda(pagando);
  /** Dejar este cobro como está y volver a la mesa: no se puede anular, porque puede estar pago. */
  const soloSalir = sinSenal || tarda;
  /** Lo de hoy antes de esta venta. Sube cuando la moneda cayó en el frasco, sin esperar a que la caja se ponga al día. */
  const [antes] = useState(caja.today);
  const cayo = useCayo(pago);
  const hoy = cayo ? { count: Math.max(caja.today.count, antes.count + 1), cents: Math.max(caja.today.cents, antes.cents + cents) } : antes;

  const titulo = useId();
  const ventana = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    openDialog(ventana.current);
    // Si no, el navegador le da el foco a "Anular", y un Enter tiraría la cuenta.
    ventana.current?.focus();
  }, []);
  useEffect(() => mantenerPantalla(), []);
  useEffect(() => {
    if (phase === "seen") tick();
  }, [phase]);
  // Escape, o "atrás" en Android: lo mismo que el botón de abajo. Mientras se está pagando no hay adónde volver.
  const alVolver = (event: SyntheticEvent) => {
    event.preventDefault();
    if (pago) alSeguir();
    else if (!pagando || soloSalir) alAnular();
  };

  const estado = pago ? "cobros.pagado" : sinSenal ? "cobros.qr.sinSenal" : tarda ? "cobros.qr.tarda" : vencio ? "cobros.qr.vencio" : pagando ? "cobros.qr.pagando" : phase === "seen" ? "cobros.qr.mirando" : "cobros.qr.leer";
  const stand = (children: ReactNode) => (
    <Booth name={caja.stand.name} logoUrl={caja.stand.logoUrl} look={look} isGlad={pago}>
      {children}
    </Booth>
  );
  const monto = (
    <p className="price-line">
      <Price cents={cents} className={pago ? "paid-price" : "bill-price"} />
      <small>{t("cobros.prueba")}</small>
    </p>
  );
  const frasco = (
    <span className="bill-jar">
      <Jar count={hoy.count} />
      {pago && <Coin className="bill-coin" />}
      <b data-dato>
        <Rolling text={price(lang, hoy.cents)} />
      </b>
    </span>
  );

  return (
    <dialog ref={ventana} tabIndex={-1} className="bill" data-phase={phase} data-long={soloSalir || undefined} aria-label={t("cobros.qr.titulo", { monto: spokenMoney(t, lang, cents) })} onClick={pago ? alSeguir : undefined} onCancel={alVolver} onClose={() => openDialog(ventana.current)}>
      {pago ? (
        <section className="paid flat" data-world={look.theme} data-accent={look.accent}>
          <BrowserTint day="#45e8b4" night="#45e8b4" />
          <h2 id={titulo} className="paid-title">
            <PaidSign /> {t(estado)}
          </h2>
          {monto}
          {stand(frasco)}
          <div className="scene-action">
            <button type="button" className="boton boton-primario paid-go" autoFocus aria-describedby={titulo} onClick={alSeguir}>
              {t("cobros.siguiente")}
            </button>
          </div>
        </section>
      ) : (
        <Scene
          tone="night"
          look={look}
          isle={stand(
            <>
              {frasco}
              <Bag things={packedOf(items)} />
            </>,
          )}
          action={
            (vencio || soloSalir) && (
              <button type="button" className="boton boton-primario" onClick={vencio ? alRepetir : alAnular}>
                {t(vencio ? "cobros.qr.otro" : "cobros.qr.seguir")}
              </button>
            )
          }
        >
          <div className="scene-bar" data-named="">
            <span className="marca">
              <LogoRumbo />
            </span>
            <span className="scene-bar-event" data-dato>
              {caja.stand.name}
            </span>
            {sinSenal ? (
              <Icon className="scene-bar-aside" name="noSignal" />
            ) : (
              !pagando && (
                <button type="button" className="scene-bar-aside round-button" aria-label={t("cobros.qr.anular")} onClick={alAnular}>
                  <Icon name="close" />
                </button>
              )
            )}
          </div>
          {monto}
          <p className="bill-things" data-dato>
            {items.map((item) => lineText(t, item)).join(", ")}
          </p>
          <Dial hasQr lights={vencio ? ["off", "off", "off"] : LIGHTS[phase]!} needle={pagando ? "search" : phase === "seen" || vencio || sinSenal ? "aim" : "seek"}>
            {pagando ? <Coin className="bill-spin" /> : <div className="bill-qr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: qr }} />}
          </Dial>
          <p className="bill-status" role="status">
            {t(estado)}
          </p>
          {quedan !== null && !soloSalir && <p className="bill-left">{t("cobros.qr.vence", { n: quedan })}</p>}
          {error && (
            <p className="bill-left" role="alert">
              {tillProblem(t, error)}
            </p>
          )}
        </Scene>
      )}
    </dialog>
  );
}

/** Si la moneda ya cayó (cobro.css). Sin movimiento, cae en el acto. */
const FALLS_MS = 600;
function useCayo(pago: boolean): boolean {
  const [cayo, setCayo] = useState(false);
  useEffect(() => {
    if (!pago) return;
    const timer = setTimeout(() => setCayo(true), isStill() ? 0 : FALLS_MS);
    return () => clearTimeout(timer);
  }, [pago]);
  return cayo;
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
