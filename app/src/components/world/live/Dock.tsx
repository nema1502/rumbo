"use client";
// Los botones de la pantalla en vivo: chicos, abajo, y se esconden solos cuando nadie mueve el ratón. En la pared queda la
// isla. Con el teclado aparecen al llegar a ellos.
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";

export interface DockAction {
  icon?: IconName;
  label: string;
  onPress?(): void;
  /** Si lleva a otra página. */
  href?: string;
  hrefLang?: string;
  /** El que conviene que se vea: tiene su color. */
  main?: boolean;
  /** En un celular no va: no hace falta, y ahí cada lugar cuenta. */
  wide?: boolean;
}

export function Dock({ actions, hidden }: { actions: readonly DockAction[]; hidden: boolean }) {
  const t = useT();
  return (
    <nav className="live-dock" aria-label={t("mundo.vivo.opciones")} data-hidden={hidden || undefined}>
      {actions.map((action, i) => (
        <DockItem key={action.label} action={action} arrive={i === 0} />
      ))}
    </nav>
  );
}

/** `arrive`: acá cae el foco al volver de otra vista (PantallaVivo.tsx). */
function DockItem({ action, arrive }: { action: DockAction; arrive: boolean }) {
  const { icon, label, onPress, href, hrefLang, main, wide } = action;
  const inside = (
    <>
      {icon && <Icon name={icon} />}
      <span>{label}</span>
    </>
  );
  if (href !== undefined) {
    return (
      <a href={href} hrefLang={hrefLang}>
        {inside}
      </a>
    );
  }
  return (
    <button type="button" data-main={main || undefined} data-wide={wide || undefined} data-arrive={arrive || undefined} onClick={onPress}>
      {inside}
    </button>
  );
}
