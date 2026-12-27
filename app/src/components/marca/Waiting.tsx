"use client";
// La espera: la marca baila y, al lado, dice por qué hay que esperar. El motivo no es opcional: para quien usa un lector de
// pantalla es lo único que hay, y para los demás es la diferencia entre "está trabajando" y "se colgó". Va siempre adentro de
// una zona que se anuncie sola (aria-live o role="status"), que ya esté en la página antes de que empiece la espera, y sin nada
// alrededor con aria-busy: eso le pide al lector que se calle hasta que termine.
import type { ReactNode } from "react";
import { DancingMark } from "./DancingMark.tsx";

interface Props {
  why: string;
  /** El avance, o cuánto falta. */
  children?: ReactNode;
}

export function Waiting({ why, children }: Props) {
  return (
    <div className="aviso espera">
      <DancingMark dancing />
      <div className="espera-texto">
        <p className="espera-porque">{why}</p>
        {children}
      </div>
    </div>
  );
}
