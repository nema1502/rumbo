// La isla para la imagen que sale al compartir un enlace (next/og). Quien arma esas imágenes no llama a los componentes que
// están adentro de un <svg>: hay que darle el dibujo ya abierto, hasta que queden solo etiquetas. Tampoco escribe letras
// ahí adentro, así que los números de cada lugar no van.
import { Fragment, cloneElement, isValidElement, type ReactNode, type SVGProps } from "react";
import { FlatMap, type FlatMapProps } from "./Island.tsx";
import type { FlatLight } from "./palette.ts";

/** Todo lo que dibuja la isla es una función sin hooks: se la puede llamar fuera de React. */
const isComponent = (type: unknown): type is (props: object) => ReactNode => typeof type === "function";

function unwrap(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(unwrap);
  if (!isValidElement<{ children?: ReactNode }>(node)) return node;
  if (isComponent(node.type)) return unwrap(node.type(node.props));
  const children = unwrap(node.props.children);
  return node.type === Fragment ? children : cloneElement(node, undefined, children);
}

interface IslandPictureProps extends Omit<FlatMapProps, "light" | "counts"> {
  width: number;
  height: number;
  /** Una imagen no tiene tema: la luz va fija. */
  light?: Exclude<FlatLight, "auto">;
}

/**
 * Se llama como función, `{islandPicture({ ... })}`, y no como componente: el logo de la bandera se baja antes de dibujar,
 * y para eso tiene que estar a la vista. Va con su dirección completa o como data:.
 */
export function islandPicture({ width, height, light = "day", ...island }: IslandPictureProps): ReactNode {
  const drawing = unwrap(<FlatMap {...island} light={light} />);
  return isValidElement<SVGProps<SVGSVGElement>>(drawing) ? cloneElement(drawing, { width, height }) : null;
}
