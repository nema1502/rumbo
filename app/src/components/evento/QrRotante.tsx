"use client";
// El QR de la credencial en el celular: se arma solo cada 20 segundos, sin red, con la clave que el servidor
// entregó al abrir la credencial (src/lib/qr-live.ts). Una captura de pantalla vale lo que dura su ventana
// y la siguiente. Si el reloj del celular está desfasado, se corrige con la hora del servidor (src/lib/reloj.ts):
// al abrir, cada minuto mientras la pantalla está a la vista, al volver a ella y apenas se nota que el reloj
// saltó (el monotónico no salta: si los dos avanzaron distinto, el de pared se movió).
// En un evento con puerta de dos firmas, apenas puede, el QR lo firma este celular (src/lib/qr-celular.ts).
// Acá no se dibuja: quien lo muestra (components/pass/PassPlate.tsx) y quien lo copia (CopyCode.tsx) lo piden con useQr().
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { msUntilNextWindow, windowOf } from "@/lib/qr-codec.ts";
import { certifiedPhone, currentPayload, type CertifiedPhone } from "@/lib/qr-celular.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { mantenerPantalla } from "@/lib/escaner-dispositivo.ts";
import { renderQrSvg } from "@/lib/qr-svg.ts";
import { CLOCK_REMEASURE_MS, clockJumpSince, clockMark, measureClockOffset } from "@/lib/reloj.ts";
import { useEstadoCredencial } from "./CredencialAlDia.tsx";

const CHECK_EVERY_MS = 500;
/** Cada cuánto se vuelve a pedir el certificado de este celular si el servidor no contestó. */
const CERTIFY_AGAIN_MS = 30_000;

export interface QrDeAhora {
  /** El dibujo, o null mientras se arma el primero. */
  svg: string | null;
  /** Este navegador no lo pudo armar. */
  fallo: boolean;
  /** Cuántos segundos le quedaban al primero que se armó: la punta del aro arranca desde ahí. */
  restaban: number | null;
  /** El texto del QR vigente, para un escáner sin cámara. */
  texto: () => string;
  /** Va en el elemento donde se lo dibuja: mientras está a la vista, la pantalla no se apaga. */
  lugar: RefObject<HTMLDivElement | null>;
}

const Qr = createContext<QrDeAhora>({ svg: null, fallo: false, restaban: null, texto: () => "", lugar: { current: null } });
export const useQr = () => useContext(Qr);

/** `accessKey`: la clave del enlace, para certificar este celular. La copia guardada no la tiene. */
export function QrRotante({ grant, accessKey = "", children }: { grant: LiveGrant; accessKey?: string; children: ReactNode }) {
  const { gate = grant.gate } = useEstadoCredencial();
  const puerta = useRef(gate);
  puerta.current = gate;
  const celular = useRef<CertifiedPhone | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  const [restaban, setRestaban] = useState<number | null>(null);
  const desfase = useRef(0);
  const actual = useRef(-1);
  /** El texto del QR que está en pantalla: lo que copia "Copiar el código". */
  const contenido = useRef("");

  const bloque = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bloque.current || !("IntersectionObserver" in window)) return mantenerPantalla();
    let soltar: (() => void) | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) soltar ??= mantenerPantalla();
      else {
        soltar?.();
        soltar = undefined;
      }
    });
    observer.observe(bloque.current);
    return () => {
      observer.disconnect();
      soltar?.();
    };
  }, []);

  // Se pide aunque todavía no haya pozo: si después se queda sin señal, ya lo tiene.
  const account = gate?.account;
  useEffect(() => {
    if (!account) return;
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const certificar = async () => {
      const listo = await certifiedPhone(grant.passId, account, accessKey);
      if (!vivo) return;
      if (listo === "retry") {
        reloj = setTimeout(() => void certificar(), CERTIFY_AGAIN_MS);
        return;
      }
      celular.current = listo;
      // Que el próximo chequeo arme el QR de nuevo, sin esperar a que cambie la ventana.
      actual.current = -1;
    };
    void certificar();
    return () => {
      vivo = false;
      clearTimeout(reloj);
      celular.current = null;
    };
  }, [grant.passId, account, accessKey]);

  useEffect(() => {
    let vivo = true;
    let midiendo = false;
    actual.current = -1;
    let marca = clockMark();

    async function medir() {
      if (midiendo) return;
      midiendo = true;
      const medida = await measureClockOffset();
      midiendo = false;
      // Sin medida (sin red) se conserva la última que sí se midió. Un 0 medido también se aplica: el reloj se
      // sincronizó solo y volvió a estar bien, y con la corrección de antes el QR saldría de una ventana vieja.
      if (vivo && medida !== null) desfase.current = medida;
    }

    async function armar() {
      // Si el reloj de pared saltó desde la última mirada, lo que se midió ya no vale: se vuelve a medir.
      const ahoraMarca = clockMark();
      if (clockJumpSince(marca, ahoraMarca) !== 0) void medir();
      marca = ahoraMarca;
      const ahora = Date.now() + desfase.current;
      const numero = windowOf(ahora);
      if (numero === actual.current) return;
      actual.current = numero;
      try {
        const texto = await currentPayload(grant, puerta.current, celular.current, ahora);
        if (!vivo) return;
        contenido.current = texto;
        setSvg(renderQrSvg(texto, { cellSize: 4, margin: 2 }));
        setRestaban((primero) => primero ?? msUntilNextWindow(ahora) / 1000);
        setFallo(false);
      } catch {
        if (vivo) setFallo(true);
      }
    }

    void armar();
    const id = setInterval(() => void armar(), CHECK_EVERY_MS);
    const cadaMinuto = setInterval(() => {
      if (document.visibilityState === "visible") void medir();
    }, CLOCK_REMEASURE_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") {
        void medir();
        void armar();
      }
    };
    document.addEventListener("visibilitychange", alVolver);
    // Con red, se corrige el reloj; si cambia la ventana, el próximo chequeo arma el QR que corresponde.
    void medir();
    return () => {
      vivo = false;
      clearInterval(id);
      clearInterval(cadaMinuto);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [grant]);

  const qr = useMemo(() => ({ svg, fallo, restaban, texto: () => contenido.current, lugar: bloque }), [svg, fallo, restaban]);
  return <Qr.Provider value={qr}>{children}</Qr.Provider>;
}
