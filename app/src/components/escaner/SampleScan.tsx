"use client";
// Solo en el evento de muestra: atender la puerta con el mismo aparato en el que está la credencial. Por la mira se ve llegar a la
// misma persona, con su credencial en la mano, y un botón la lee por el mismo camino que una lectura de la cámara (SampleMove.tsx).
// Con otro celular se sigue usando la cámara.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { GlowPerson } from "@/components/pass/glow/GlowPerson.tsx";
import { OwnPerson } from "@/components/pass/wardrobe/OwnPerson.tsx";
import { startFinish } from "@/components/pass/wardrobe/saving.ts";
import { eventColors } from "@/components/scene/event-colors.ts";
import { BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { lentPayload, passHref, type LentPass } from "@/lib/credencial-prestada.ts";
import type { ScanSnapshot } from "@/lib/escaner-api.ts";
import { msUntilNextWindow } from "@/lib/qr-codec.ts";
import { renderQrSvg } from "@/lib/qr-svg.ts";
import { Aim } from "./Aim.tsx";
import { useLentPass } from "./useLentPass.ts";

/** Lo del evento de muestra se baja junto. */
export { reopenPass } from "@/lib/credencial-prestada.ts";
export { SampleMove } from "./SampleMove.tsx";

/** El color del evento de muestra (world/templates.ts): el de la cinta de la credencial. */
const SAMPLE_COLORS = eventColors({ accent: "orange" }) as CSSProperties;

interface Props {
  snapshot: ScanSnapshot;
  clockOffsetMs: number;
  /** Si hay una credencial abierta en este navegador. Sin ella, el escáner prende la cámara. */
  onLent: (isLent: boolean) => void;
  /** Lo de abajo: el número y el botón. Va solo si hay a quién leer. */
  children: ReactNode;
}

export function SampleScan({ snapshot, clockOffsetMs, onLent, children }: Props) {
  const t = useT();
  const { event, station, gate } = snapshot;
  const { pass, lent } = useLentPass(event.id);
  const isOpen = lent !== null;
  useEffect(() => onLent(isOpen), [isOpen, onLent]);

  if (!lent) {
    return (
      <div className="esc-muestra esc-muestra-sin">
        <p className="esc-frase">{t("muestra.escaner.ninguna")}</p>
        <BotonEnlace variante={pass ? "primario" : "secundario"} prefetch={false} replace href={pass ? passHref(pass) : `/e/${encodeURIComponent(event.slug)}`}>
          {t(pass ? "muestra.escaner.volver" : "muestra.escaner.inscribirme")}
        </BotonEnlace>
      </div>
    );
  }
  return (
    <div className="esc-muestra">
      <div className="esc-lente">
        {/* Adentro de la mira ya es de día: es lo único que hay que mirar. */}
        <div className="esc-lente-vista" data-tone="dawn" style={SAMPLE_COLORS}>
          <OwnPerson glow={2} figure={<GlowPerson seed={lent.name} code={lent.character} finish={startFinish(lent.character)} />} />
          <PassInHand pass={lent} station={gate?.station ?? null} clockOffsetMs={clockOffsetMs} />
        </div>
        <Aim />
      </div>
      <p className="esc-frase">{station.kind === "gate" ? t("muestra.escaner.puerta") : station.name}</p>
      {children}
    </div>
  );
}

/** Su credencial como se ve en su pantalla en este momento: el mismo QR, que cambia a la vez. */
function PassInHand({ pass, station, clockOffsetMs }: { pass: LentPass; station: number | null; clockOffsetMs: number }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let isHere = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = async () => {
      const now = Date.now() + clockOffsetMs;
      const text = await lentPayload(pass, station, now);
      if (!isHere) return;
      setQr(renderQrSvg(text, { cellSize: 4, margin: 2 }));
      timer = setTimeout(() => void draw(), msUntilNextWindow(now));
    };
    void draw();
    return () => {
      isHere = false;
      clearTimeout(timer);
    };
  }, [pass, station, clockOffsetMs]);
  // Llega con el QR ya puesto, y no en blanco.
  if (!qr) return null;
  return (
    <div className="esc-en-mano" aria-hidden="true">
      <div className="esc-en-mano-qr" dangerouslySetInnerHTML={{ __html: qr }} />
    </div>
  );
}
