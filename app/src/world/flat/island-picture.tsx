// La isla para la imagen que sale al compartir un enlace (next/og). Quien arma esas imágenes no llama a los componentes que
// están adentro de un <svg>: hay que darle el dibujo ya abierto, hasta que queden solo etiquetas. Tampoco escribe letras
// ahí adentro, así que los números de cada lugar no van.
import { Fragment, cloneElement, isValidElement, type ReactNode, type SVGProps } from "react";
import { FlatMap, type FlatMapProps } from "./Island.tsx";
import type { FlatLight } from "./palette.ts";
import { VIEW, flagLogoBox } from "./view.ts";

/** Todo lo que dibuja la isla es una función sin hooks: se la puede llamar fuera de React. */
const isComponent = (type: unknown): type is (props: object) => ReactNode => typeof type === "function";

function unwrap(node: ReactNode): ReactNode {
  if (Array.isArray(node)) return node.map(unwrap);
  if (!isValidElement<{ children?: ReactNode }>(node)) return node;
  if (isComponent(node.type)) return unwrap(node.type(node.props));
  const children = unwrap(node.props.children);
  return node.type === Fragment ? children : cloneElement(node, undefined, children);
}

interface IslandPictureProps extends Omit<FlatMapProps, "light" | "counts" | "mini"> {
  /** En píxeles. El alto sale del papel (VIEW). */
  width: number;
  /** Una imagen no tiene tema: la luz va fija. */
  light?: Exclude<FlatLight, "auto">;
}

/**
 * Se llama como función, `{islandPicture({ ... })}`, y no como componente: las fotos se bajan antes de dibujar, y para eso
 * el logo tiene que estar a la vista. Va con su dirección completa o como data:, en PNG o JPG.
 */
export function islandPicture({ width, light = "day", ...island }: IslandPictureProps): ReactNode {
  const { logoUrl } = island.look;
  const height = (width * VIEW.height) / VIEW.width;
  const drawing = unwrap(<FlatMap {...island} light={light} />);
  if (!isValidElement<SVGProps<SVGSVGElement>>(drawing)) return null;
  // Una foto adentro de un dibujo que ya va adentro de la imagen no sale: el logo se apoya encima, sobre la bandera.
  const { left, top, ...size } = flagLogoBox();
  const logo = { left: (left * width) / 100, top: (top * height) / 100, width: (size.width * width) / 100, height: (size.height * height) / 100 };
  return (
    <div style={{ display: "flex", position: "relative", width, height }}>
      {cloneElement(drawing, { width, height })}
      {logoUrl && <img src={logoUrl} alt="" width={logo.width} height={logo.height} style={{ position: "absolute", left: logo.left, top: logo.top, objectFit: "contain" }} />}
    </div>
  );
}
