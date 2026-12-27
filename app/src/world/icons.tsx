// Un dibujo de línea (icon-paths.ts) puesto en una pantalla. Sirve en el servidor y en el navegador.
import type { SVGProps } from "react";
import { ICONS, type IconName } from "./icon-paths.ts";

export { ICONS, type IconName, type ScreenIconName } from "./icon-paths.ts";

/** Toma el color del texto y acompaña a una palabra: por eso el lector de pantalla no lo nombra. */
export function Icon({ name, ...props }: { name: IconName } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
