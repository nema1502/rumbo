// La imagen que sale al pegar el enlace de un evento en un grupo: qué es, cuándo y dónde, y al lado su isla. La arma next/og,
// que no tiene hoja de estilos ni conoce el tema: los colores van escritos, y salen de la isla de cada evento.
import type { CSSProperties, ReactNode } from "react";
import { OG_COLORS, type OgEventCard } from "@/lib/og/evento.ts";
import { islandPicture } from "@/world/flat/island-picture.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import { waitingOf, type EventCoverData } from "./event-island.ts";

export const SHARE_SIZE = { width: 1200, height: 630 };
const ISLAND_WIDTH = 650;

const STYLES = {
  page: { width: "100%", height: "100%", display: "flex", alignItems: "center" },
  words: { flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 0 56px 60px" },
  // El logo va siempre sobre tinta: la brújula tiene el trazo claro
  brand: {
    display: "flex", alignSelf: "flex-start", alignItems: "center", gap: 14, padding: "10px 26px 10px 14px", borderRadius: 40,
    background: OG_COLORS.fondo, color: OG_COLORS.texto, fontSize: 34, fontWeight: 800,
  },
  event: { display: "flex", flexDirection: "column", gap: 18 },
  name: { fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.02em" },
  when: { display: "flex", flexDirection: "column", fontSize: 30, fontWeight: 700 },
  where: { display: "flex", fontSize: 28 },
  organizer: { display: "flex", fontSize: 24, opacity: 0.85 },
} satisfies Record<string, CSSProperties>;

/** El nombre va del tamaño con el que entra en su mitad, sin pasar de cuatro renglones. */
function nameSize({ length }: string): number {
  if (length <= 24) return 68;
  return length <= 44 ? 54 : 42;
}

/** Una isla con playa se ve de día; una en órbita, de noche, con sus luces prendidas. Sin isla, el bloque oscuro de la marca. */
function backdrop(cover: EventCoverData | undefined): { light: "day" | "night"; background: string; color: string } {
  if (!cover) return { light: "night", background: OG_COLORS.fondo, color: OG_COLORS.texto };
  if (cover.look.theme === "orbit") return { light: "night", background: paintFor(cover.look, "night")("deep"), color: OG_COLORS.texto };
  return { light: "day", background: paintFor(cover.look, "day")("tint"), color: OG_COLORS.fondo };
}

interface ShareImageProps {
  card: OgEventCard;
  /** Si no se pudo leer la isla, los datos ocupan toda la imagen. */
  cover: EventCoverData | undefined;
  /** La brújula del logo. */
  mark: ReactNode;
}

export function shareImage({ card, cover, mark }: ShareImageProps) {
  const { light, ...colors } = backdrop(cover);
  return (
    <div style={{ ...STYLES.page, ...colors }}>
      <div style={STYLES.words}>
        <div style={STYLES.brand}>
          {mark}
          <span>Rumbo</span>
        </div>
        <div style={STYLES.event}>
          <div style={{ ...STYLES.name, fontSize: nameSize(card.name) }}>{card.name}</div>
          <div style={STYLES.when}>
            <span>{card.date}</span>
            <span>{card.time}</span>
          </div>
          <div style={STYLES.where}>{card.where}</div>
        </div>
        <div style={STYLES.organizer}>{card.organizer}</div>
      </div>
      {cover && islandPicture({ width: ISLAND_WIDTH, light, look: cover.look, places: cover.places, inside: cover.entered, waiting: waitingOf(cover) })}
    </div>
  );
}
