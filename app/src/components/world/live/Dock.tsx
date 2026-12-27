"use client";
// Los botones de la pantalla en vivo: chicos, abajo, y se esconden solos cuando nadie mueve el ratón. En la pared queda la
// isla. Con el teclado aparecen al llegar a ellos.
import { Icon, type IconName } from "@/world/icons.tsx";
import { useT } from "@/i18n/client.tsx";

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
      {actions.map(({ icon, label, onPress, href, hrefLang, main, wide }) => {
        const inside = (
          <>
            {icon && <Icon name={icon} />}
            <span>{label}</span>
          </>
        );
        return href === undefined ? (
          <button key={label} type="button" data-main={main || undefined} data-wide={wide || undefined} onClick={onPress}>
            {inside}
          </button>
        ) : (
          <a key={label} href={href} hrefLang={hrefLang}>
            {inside}
          </a>
        );
      })}
    </nav>
  );
}
