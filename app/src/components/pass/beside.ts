// La persona y su nombre: ella nunca lo tapa. Con el QR arriba se para en la orilla, a la derecha y debajo del nombre. Si el nombre llega
// hasta ahí, baja hasta quedar debajo del último renglón que la alcanza; y donde ya no hay lugar, el nombre le deja su costado.
// Acá se mide el nombre. Dónde queda cada uno en cada pantalla lo dicen pass.css y pass-wide.css.
import type { CSSProperties } from "react";
import { fluid, LINE, NAME_ROOM, nameLines, nameSize, WIDE, WIDE_ROOM, type Room } from "../scene/big-name.ts";

/** El lugar del nombre al costado de la persona: dos renglones, para que la línea de abajo no llegue al botón. */
const BESIDE_ROOM: Room = { width: 280, height: 90, most: 66 };
/** Un renglón más largo que esto llega hasta ella, contando la silla y el resplandor entero. En una pantalla baja es más chica y deja más lugar. */
export const REACH = 213;
export const LOW_REACH = 268;
/** Un nombre que entra justo se corta distinto en un celular de 360 y en uno de 430: vale el que más baja. */
const WIDTHS = [336, 390];

/** Cuántos renglones del nombre pasan de ese ancho, contando desde arriba hasta el último que pasa. */
export function linesPast(name: string, reach: number): number {
  const size = nameSize(name, NAME_ROOM);
  // Se cuenta a mano: sin findLastIndex, que es de 2022, un celular viejo se quedaba sin credencial.
  const upToLast = (lines: readonly number[]) => lines.reduce((last, line, i) => (line > reach ? i + 1 : last), 0);
  return Math.max(...WIDTHS.map((width) => upToLast(nameLines(name, size, width))));
}

/** Lo que las hojas de estilo necesitan saber de este nombre. */
export function besideName(name: string): { "data-long"?: "1" | "2"; style: CSSProperties } {
  const [size, wide, low] = [nameSize(name, NAME_ROOM), nameSize(name, WIDE_ROOM), linesPast(name, LOW_REACH)];
  /** Hasta dónde bajan esos renglones. */
  const floor = (lines: number, letter = size) => Math.ceil(lines * LINE * letter);
  const style = {
    "--name-floor": fluid(floor(linesPast(name, REACH))),
    "--low-floor": fluid(floor(low)),
    "--beside-name": fluid(nameSize(name, BESIDE_ROOM)),
    "--wide-name": fluid(wide, WIDE),
    "--wide-floor": fluid(floor(nameLines(name, wide, WIDE_ROOM.width).length, wide), WIDE),
  } as CSSProperties;
  return { style, ...(low > 0 && { "data-long": low > 1 ? "2" : "1" }) };
}
