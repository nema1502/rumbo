"use client";
// El QR de la credencial en el celular: se arma solo cada 20 segundos, sin red, con la clave que el servidor
// entregó al abrir la credencial (src/lib/qr-live.ts). Una captura de pantalla vale lo que dura su ventana
// y la siguiente. Si el reloj del celular está desfasado, se corrige con la hora del servidor (src/lib/reloj.ts):
// al abrir, cada minuto mientras la pantalla está a la vista, al volver a ella y apenas se nota que el reloj
// saltó (el monotónico no salta: si los dos avanzaron distinto, el de pared se movió).
// En un evento con puerta de dos firmas, apenas puede, el QR lo firma este celular (src/lib/qr-celular.ts).
// Debajo, "Copiar el código" copia el texto del QR vigente: con eso un escáner sin cámara (una laptop, un
// celular por http) lo pega en "Escribir el código".
import { useEffect, useRef, useState } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { useT } from "@/i18n/client.tsx";
import { WINDOW_SECONDS, msUntilNextWindow, windowOf } from "@/lib/qr-codec.ts";
import { certifiedPhone, currentPayload, type CertifiedPhone } from "@/lib/qr-celular.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { mantenerPantalla } from "@/lib/escaner-dispositivo.ts";
import { renderQrSvg } from "@/lib/qr-svg.ts";
import { CLOCK_REMEASURE_MS, clockJumpSince, clockMark, measureClockOffset } from "@/lib/reloj.ts";
import { useEstadoCredencial } from "./CredencialAlDia.tsx";

const CHECK_EVERY_MS = 500;
/** Cuánto dura la marca de "Copiado". */
const COPIED_MS = 2000;
/** Cada cuánto se vuelve a pedir el certificado de este celular si el servidor no contestó. */
const CERTIFY_AGAIN_MS = 30_000;

/** `accessKey`: la clave del enlace, para certificar este celular. La copia guardada no la tiene. */
export function QrRotante({ grant, accessKey = "" }: { grant: LiveGrant; accessKey?: string }) {
  const t = useT();
  const { gate = grant.gate } = useEstadoCredencial();
  const puerta = useRef(gate);
  puerta.current = gate;
  const celular = useRef<CertifiedPhone | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);
  /** La ventana que se está mostrando y cuántos milisegundos le quedaban cuando se armó, para la barra. */
  const [ventana, setVentana] = useState<{ numero: number; resta: number } | null>(null);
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
        setVentana({ numero, resta: msUntilNextWindow(ahora) });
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

  return (
    <div className="credencial-qr-bloque">
      <div ref={bloque} className="credencial-qr" role="img" aria-label={t(svg ? "evento.credencial.qr" : "evento.credencial.preparando")}>
        {svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="credencial-qr-vacio">{t("evento.credencial.preparando")}</div>}
      </div>
      {fallo ? (
        <p className="credencial-qr-aviso chico" role="alert">
          {t("evento.credencial.qrFallo")}
        </p>
      ) : (
        <>
          {ventana && (
            <div className="credencial-qr-barra" aria-hidden="true">
              <span key={ventana.numero} style={{ animationDuration: `${ventana.resta}ms` }} />
            </div>
          )}
          {svg && (
            <BotonCopiar
              className="credencial-qr-copiar"
              texto={() => contenido.current}
              etiqueta={t("evento.credencial.copiarCodigo")}
              listo={t("evento.credencial.codigoCopiado")}
              duracionMs={COPIED_MS}
              title={t("evento.credencial.copiarCodigoAria")}
            />
          )}
          <p className="credencial-qr-aviso chico apagado">{t("evento.credencial.qrRota", { segundos: WINDOW_SECONDS })}</p>
        </>
      )}
    </div>
  );
}
