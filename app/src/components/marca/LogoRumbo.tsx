// El logo. Toma los colores del tema: la tinta es la del texto de al lado y la punta es siempre naranja.
import type { ComponentProps } from "react";
import { BOX, draw, poseFor } from "./aro.ts";

/** `size` es a cuántos píxeles se ve, y con eso elige el dibujo: a 24 o menos, el aro va de frente (Firme); si no, acostado. */
export function LogoRumbo({ size = 32, ...props }: { size?: number } & ComponentProps<"svg">) {
  const { ink, tip } = draw(poseFor(size));
  return (
    <svg viewBox={`0 0 ${BOX} ${BOX}`} width={size} height={size} aria-hidden="true" {...props}>
      <path d={ink} fill="currentColor" />
      <path d={tip} fill="var(--marca-punta)" />
    </svg>
  );
}
