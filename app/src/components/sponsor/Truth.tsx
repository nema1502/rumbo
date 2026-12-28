// La línea de la verdad en corto, siempre a la vista: que la plata es de prueba, que la gente es inventada. Cuando el botón de la
// escena es para volver a la credencial, comprobarlo queda acá, a un toque.
import type { ReactNode } from "react";

interface TruthProps {
  children: ReactNode;
  /** Lo que dice el enlace de comprobar. Solo si el botón de abajo es otro. */
  check?: string | undefined;
  /** La puerta al juego de /auspiciar, si este servidor lo ofrece. */
  door?: ReactNode;
}

export function Truth({ children, check, door }: TruthProps) {
  return (
    <div className="truth" data-door={door ? "" : undefined}>
      <p className="scene-note">{children}</p>
      {door}
      {check && (
        <a className="truth-check" href="#comprobar">
          {check}
        </a>
      )}
    </div>
  );
}
