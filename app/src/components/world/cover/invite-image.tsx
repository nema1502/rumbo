// La imagen de rumbo/armar, el enlace para armar un evento: la misma escena que se abre, seis islas alrededor de la brújula. Nadie
// tiene que leer qué es: se ve que hay que elegir una.
import type { CSSProperties, ReactNode } from "react";
import { makeT } from "@/i18n/index.ts";
import type { TemplateId } from "@/lib/plantillas.ts";
import { OG_COLORS } from "@/lib/og/evento.ts";
import { OG_FONTS } from "@/lib/og/fonts.ts";
import { islandPicture, skyPicture } from "@/world/flat/island-picture.tsx";
import { VIEW } from "@/world/flat/view.ts";
import { TEMPLATE_WORLDS, defaultLook } from "@/world/templates.ts";
import { SHARE_SIZE } from "./share-image.tsx";

/** Dónde va el medio de cada isla, desde el medio de la brújula: las mismas seis, en los mismos lugares que en la pantalla. */
const ISLANDS: readonly [id: TemplateId, x: number, y: number][] = [
  ["hackaton", -374, -208], ["meetup", 374, -208], ["taller", 462, -8], ["devfest", 374, 192], ["build-with-ai", -374, 192], ["iwd", -462, -8],
];
const ISLAND_WIDTH = 246;
const CENTER = { x: SHARE_SIZE.width / 2, y: 342 };
const COMPASS = 300;
const SKY = defaultLook("hackaton");

const LAYER: CSSProperties = { position: "absolute", left: 0, top: 0, width: SHARE_SIZE.width, height: SHARE_SIZE.height, display: "flex" };
const at = (x: number, y: number, width: number, height: number): CSSProperties => ({ position: "absolute", left: CENTER.x + x - width / 2, top: CENTER.y + y - height / 2, display: "flex" });

export function inviteImage({ logo }: { logo: ReactNode }) {
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", overflow: "hidden", background: OG_COLORS.fondo, color: OG_COLORS.texto }}>
      <div style={LAYER}>{skyPicture({ ...SHARE_SIZE, look: SKY, light: "night" })}</div>
      <div style={at(0, 0, COMPASS, COMPASS)}>
        <svg width={COMPASS} height={COMPASS} viewBox="-100 -100 200 200">
          <circle r="95" fill={OG_COLORS.fondo} stroke={OG_COLORS.texto} strokeWidth="5" />
          <g transform="rotate(35)">
            <path d="M0-76 18 0 0-9-18 0Z" fill={OG_COLORS.acento} />
            <path d="M0 76-18 0 0 9 18 0Z" fill={OG_COLORS.texto} />
          </g>
          <circle r="7" fill={OG_COLORS.fondo} stroke={OG_COLORS.texto} strokeWidth="4" />
        </svg>
      </div>
      {ISLANDS.map(([id, x, y]) => (
        <div key={id} style={at(x, y, ISLAND_WIDTH, (ISLAND_WIDTH * VIEW.height) / VIEW.width)}>
          {islandPicture({ width: ISLAND_WIDTH, light: "day", look: defaultLook(id), places: TEMPLATE_WORLDS[id].places })}
        </div>
      ))}
      <div style={{ ...LAYER, height: 200, justifyContent: "center", paddingTop: 36, fontFamily: OG_FONTS.display, fontSize: 76, letterSpacing: "-0.04em" }}>
        {makeT("es")("mundo.armar.que")}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 24, display: "flex", justifyContent: "center" }}>{logo}</div>
    </div>
  );
}
