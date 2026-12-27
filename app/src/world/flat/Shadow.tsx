// La sombra de lo que está parado en la isla: una elipse en el piso.
import type { Paint } from "./palette.ts";

export function Shadow({ c, width, height = width * 0.3 }: { c: Paint; width: number; height?: number }) {
  return <ellipse cy="1" rx={width} ry={height} fill={c("shadow")} opacity=".16" />;
}
