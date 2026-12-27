// La cara de una de las acciones del pie de la hoja: un dibujo en su redondel y una palabra abajo.
import type { ReactNode } from "react";

export function ToolFace({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <>
      <i aria-hidden="true">{icon}</i>
      <span>{children}</span>
    </>
  );
}
