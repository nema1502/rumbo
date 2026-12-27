// La imagen que sale al pegar el enlace de un evento en un grupo: qué es, cuándo y dónde, y al lado su isla. La arma next/og,
// que no tiene hoja de estilos ni conoce el tema: los colores van escritos, y salen de la isla de cada evento.
import type { ReactNode } from "react";
import { OG_COLORS, type OgEventCard } from "@/lib/og/evento.ts";
import { islandPicture } from "@/world/flat/island-picture.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import type { EventCoverData } from "./EventCover.tsx";

export const SHARE_SIZE = { width: 1200, height: 630 };
const ISLAND_WIDTH = 650;

/** El nombre va del tamaño con el que entra en su mitad, sin pasar de cuatro renglones. */
function nameSize(name: string): number {
  if (name.length <= 24) return 68;
  if (name.length <= 44) return 54;
  return 42;
}

interface ShareImageProps {
  card: OgEventCard;
  /** Sin isla (no se pudo leer), los datos ocupan toda la imagen sobre el bloque oscuro de la marca. */
  cover: EventCoverData | undefined;
  /** La brújula del logo. */
  mark: ReactNode;
}

/** Una isla con playa se ve de día; una en órbita, de noche, con sus luces prendidas. */
export function shareImage({ card, cover, mark }: ShareImageProps) {
  const light = cover?.look.theme === "island" ? "day" : "night";
  const paint = cover && paintFor(cover.look, light);
  const background = !paint ? OG_COLORS.fondo : light === "day" ? paint("tint") : paint("deep");
  const color = light === "day" ? OG_COLORS.fondo : OG_COLORS.texto;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", background, color }}>
      <div style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 0 56px 60px" }}>
        <div style={{ display: "flex", alignSelf: "flex-start", alignItems: "center", gap: 14, padding: "10px 26px 10px 14px", borderRadius: 40, background: OG_COLORS.fondo, color: OG_COLORS.texto, fontSize: 34, fontWeight: 800 }}>
          {mark}
          <span>Rumbo</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: nameSize(card.name), fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.02em" }}>{card.name}</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 30, fontWeight: 700 }}>
            <span>{card.date}</span>
            <span>{card.time}</span>
          </div>
          <div style={{ display: "flex", fontSize: 28 }}>{card.where}</div>
        </div>
        <div style={{ display: "flex", fontSize: 24, opacity: 0.85 }}>{card.organizer}</div>
      </div>
      {cover && islandPicture({ width: ISLAND_WIDTH, light, look: cover.look, places: cover.places, inside: cover.entered, waiting: Math.max(0, cover.registered - cover.entered) })}
    </div>
  );
}
