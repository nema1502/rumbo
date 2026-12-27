"use client";
// La clave del evento, detrás de un toque. Es un <details> del navegador: sin JavaScript abre igual. Con él, al abrirse el campo ya
// tiene el foco y sale el teclado.
import type { ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";

interface LoginKeyProps {
  /** Empieza abierta: se probó una clave y no era. */
  isOpen: boolean;
  /** La clave es la única puerta: el botón va grande, como el principal de cualquier escena. */
  isOnlyWay: boolean;
  /** El formulario. */
  children: ReactNode;
}

export function LoginKey({ isOpen, isOnlyWay, children }: LoginKeyProps) {
  const t = useT();
  return (
    <details className="login-key" open={isOpen} onToggle={({ currentTarget }) => currentTarget.open && currentTarget.querySelector("input")?.focus()}>
      <summary className={`boton ${isOnlyWay ? "boton-primario boton-grande" : "boton-secundario"}`}>
        <span className="login-key-ask">{t("cuenta.llave.tengo")}</span>
        <span className="login-key-back">
          <Icon name="back" />
          <span className="oculto-visual">{t("accion.volver")}</span>
        </span>
      </summary>
      {children}
    </details>
  );
}
