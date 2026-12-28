// Una persona parada en su brújula, delante de la isla del evento: por entrar. El dibujo se acomoda solo al lugar que queda.
import type { ReactNode } from "react";
import { Dial } from "@/components/scene/Dial.tsx";
import "./entry.css";

export function Stage({ isle, children }: { isle: ReactNode; children: ReactNode }) {
  return (
    <div className="stage">
      <div className="stage-isle">{isle}</div>
      <Dial className="podium" />
      {children}
    </div>
  );
}
