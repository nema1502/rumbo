"use client";
// La tarjeta del QR: blanca y sin nada encima, para que la lea cualquier cámara. La sostiene la brújula y, cuando la puerta la lee,
// cae y es el puente. El código lo arma QrRotante.tsx; acá solo se lo muestra.
import { useQr } from "@/components/evento/QrRotante.tsx";
import { useT } from "@/i18n/client.tsx";

/** Con el QR abajo es un puente: no hay nada para leer ahí. */
export function PassPlate({ isUp }: { isUp: boolean }) {
  const t = useT();
  const { svg, fallo, lugar } = useQr();
  return (
    <div className="pass-rail">
      <div ref={lugar} className="pass-plate credencial-qr" role="img" aria-hidden={!isUp} aria-label={t(svg ? "evento.credencial.qr" : "evento.credencial.preparando")}>
        {svg && <div className="pass-qr" dangerouslySetInnerHTML={{ __html: svg }} />}
      </div>
      {fallo && (
        <p className="pass-plate-failed" role="alert">
          {t("evento.credencial.qrFallo")}
        </p>
      )}
    </div>
  );
}
