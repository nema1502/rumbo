// Un nombre, tan grande como entre: el de la persona, el del evento. "Lía" llena el renglón, y un nombre de siete palabras se
// reparte en varios sin cortarse. El tamaño se calcula con las letras, así sale igual del servidor y del navegador.
import type { CSSProperties } from "react";
import { fluid, nameSize } from "./big-name.ts";
import "./big.css";

interface BigNameProps {
  children: string;
  as?: "h1" | "h2" | "p" | "strong";
  /** El lugar que tiene, en píxeles de un celular de 390. En una pantalla ancha se agranda con --name-scale (big.css). */
  width?: number;
  height?: number;
  most?: number;
  className?: string;
}

export function BigName({ children, as: Tag = "h1", width = 350, height = 150, most = 76, className = "" }: BigNameProps) {
  return (
    <Tag className={`big-name ${className}`} data-dato style={{ "--name-size": fluid(nameSize(children, { width, height, most })) } as CSSProperties}>
      {children}
    </Tag>
  );
}
