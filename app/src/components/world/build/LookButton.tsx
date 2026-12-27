"use client";
// Los dos botones que muestran cómo queda: "Tu isla", que la viste, y la credencial, que se abre para verla entera. Cada uno
// lleva lo suyo dibujado como está ahora.
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import type { WorldLook } from "@/world/types.ts";
import type { QrDrawing } from "./sample-qr.ts";
import { openerId } from "./state.ts";

interface LookButtonProps {
  look: WorldLook;
  isOpen: boolean;
  onOpen(): void;
}

export function LookButton({ look, isOpen, onOpen }: LookButtonProps) {
  const t = useT();
  return (
    <button type="button" id={openerId("look")} className="build-look" aria-expanded={isOpen} onClick={onOpen}>
      <LookFlag look={look} />
      <span>{t("mundo.armar.tuIsla")}</span>
    </button>
  );
}

/** La bandera del evento, chica: su dibujo o su logo, en su color. "flat" trae los colores de la isla (world.css). */
export function LookFlag({ look }: { look: WorldLook }) {
  return (
    <span className="build-flag flat" data-accent={look.accent} data-logo={look.logoUrl !== null || undefined}>
      {look.logoUrl ? <img src={look.logoUrl} alt="" /> : <Icon name={look.emblem} />}
    </span>
  );
}

/** La credencial, chiquita y colgada: con el color del evento y su QR. */
export function PassButton({ look, qr, onOpen }: { look: WorldLook; qr: QrDrawing; onOpen(): void }) {
  const t = useT();
  return (
    <button type="button" className="build-badge" aria-label={t("mundo.armar.pase.ver")} title={t("mundo.armar.pase.ver")} onClick={onOpen}>
      <span className="build-badge-paper flat" data-accent={look.accent}>
        <QrCode qr={qr} />
      </span>
    </button>
  );
}

/** El QR de muestra, siempre sobre blanco. */
export function QrCode({ qr }: { qr: QrDrawing }) {
  return (
    <svg className="build-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} aria-hidden="true" shapeRendering="crispEdges">
      <path d={qr.path} />
    </svg>
  );
}
