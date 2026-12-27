"use client";
// El botón redondo de las escenas: abre el idioma, el tema y el ingreso, que en las demás pantallas van en la cabecera.
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { esEscaner } from "@/components/escaner/ruta.ts";
import { SelectorIdioma } from "@/components/SelectorIdioma.tsx";
import { BotonTema } from "@/components/Tema.tsx";
import { useT } from "@/i18n/client.tsx";
import { Pop } from "./Pop.tsx";

/** Lo que va adentro del menú. El layout pone lo mismo que en la cabecera, con el ingreso si este servidor lo tiene. */
const MenuItems = createContext<ReactNode>(
  <>
    <SelectorIdioma />
    <BotonTema />
  </>,
);

export function SceneMenuItems({ items, children }: { items: ReactNode; children: ReactNode }) {
  return <MenuItems.Provider value={items}>{children}</MenuItems.Provider>;
}

export function SceneMenu() {
  const t = useT();
  const items = useContext(MenuItems);
  // En el escáner no va nada que saque de la página: con la fila adelante se toca sin querer (FueraDelEscaner.tsx).
  if (esEscaner(usePathname())) return null;
  return (
    <Pop
      className="scene-menu"
      label={t("aura.menu")}
      icon={
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 9h14M5 15h14" />
        </svg>
      }
    >
      {items}
    </Pop>
  );
}
