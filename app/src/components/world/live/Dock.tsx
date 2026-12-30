"use client";
// Los botones de la pantalla en vivo: chicos, abajo, y se esconden solos cuando nadie mueve el ratón. En la pared queda la
// isla. Solo el principal lleva su nombre escrito: los demás lo dicen al pasar por arriba, y siempre a un lector de pantalla.
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";

export interface DockAction {
  label: string;
  /** Su dibujo, o dos letras: "EN". */
  face: { icon: IconName } | { text: string };
  onPress?(): void;
  /** Si lleva a otra página. */
  href?: string;
  hrefLang?: string;
  /** El que conviene que se vea: tiene su color y su nombre. */
  isMain?: boolean;
  /** Va solo en una pantalla grande, o solo en un celular. */
  only?: "wall" | "phone";
  /** El del sonido, que está una sola noche: ahí la barra se aprieta un poco para que entre igual (sound.css). */
  isSound?: boolean;
}

export function Dock({ actions, isHidden }: { actions: readonly DockAction[]; isHidden: boolean }) {
  const t = useT();
  return (
    <nav className="live-dock" aria-label={t("mundo.vivo.opciones")} data-hidden={isHidden || undefined}>
      {actions.map((action, i) => (
        <DockItem key={action.label} action={action} isFirst={i === 0} />
      ))}
    </nav>
  );
}

/** El primero lleva data-arrive: ahí cae el foco al volver de otra vista (PantallaVivo.tsx). */
function DockItem({ action, isFirst }: { action: DockAction; isFirst: boolean }) {
  const { label, face, onPress, href, hrefLang, isMain, only, isSound } = action;
  const shared = { "data-main": isMain || undefined, "data-only": only, "data-sound": isSound, "data-arrive": isFirst || undefined, "aria-label": label, title: isMain ? undefined : label };
  const inside = (
    <>
      {"icon" in face ? <Icon name={face.icon} /> : <span>{face.text}</span>}
      {isMain && <span>{label}</span>}
    </>
  );
  if (href !== undefined) {
    return (
      <a href={href} hrefLang={hrefLang} {...shared}>
        {inside}
      </a>
    );
  }
  return (
    <button type="button" onClick={onPress} {...shared}>
      {inside}
    </button>
  );
}
