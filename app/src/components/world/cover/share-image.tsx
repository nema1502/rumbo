// La imagen que sale al pegar el enlace de un evento en un grupo: su mundo de borde a borde y su nombre enorme. En un chat se la
// ve del tamaño de un dedo, así que lo demás son tres datos cortos. La arma next/og, que no tiene hoja de estilos ni conoce el
// tema: los colores van escritos, y salen de la isla de cada evento.
import type { CSSProperties, ReactNode } from "react";
import { OG_COLORS, type OgEventCard } from "@/lib/og/evento.ts";
import { OG_FONTS } from "@/lib/og/fonts.ts";
import { islandPicture, skyPicture } from "@/world/flat/island-picture.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import { waitingOf, type EventCoverData } from "./event-island.ts";
import { fitName } from "./fit-name.ts";

export const SHARE_SIZE = { width: 1200, height: 630 };
/** La isla pasa por atrás del nombre y se sale por abajo: así parece que uno está llegando. La bandera entra entera, con su logo. */
const ISLAND = { width: 850, left: 398, top: 34 };
/** El verde de lo que está listo, en globals.css. */
const FREE = "#48D4B9";
/** El lugar del nombre. */
const NAME = { width: 640, height: 300 };

const STYLES = {
  page: { position: "relative", width: "100%", height: "100%", display: "flex", overflow: "hidden", fontFamily: OG_FONTS.text },
  layer: { position: "absolute", left: 0, top: 0, width: SHARE_SIZE.width, height: SHARE_SIZE.height, display: "flex" },
  words: { flexDirection: "column", justifyContent: "space-between", padding: "46px 0 50px 54px" },
  name: { display: "flex", flexDirection: "column", fontFamily: OG_FONTS.display, lineHeight: 0.98, letterSpacing: "-0.035em", whiteSpace: "nowrap" },
  row: { display: "flex", alignItems: "center", gap: 12, fontSize: 34 },
  fact: { display: "flex", padding: "8px 21px 10px", borderRadius: 30 },
} satisfies Record<string, CSSProperties>;

interface Air {
  light: "day" | "night";
  sky: string;
  ink: string;
  /** El fondo de los datos cortos: casi opaco, porque un lugar de nombre largo llega hasta la isla y se tiene que leer igual. */
  chip: string;
}

/** Una isla con playa se ve de día; una en órbita, de noche, con sus luces prendidas. Sin isla, el bloque oscuro de la marca. */
function airOf(cover: EventCoverData | undefined): Air {
  const night = { light: "night", ink: OG_COLORS.texto, chip: "rgba(48, 56, 69, 0.92)" } as const;
  if (!cover) return { ...night, sky: OG_COLORS.fondo };
  if (cover.look.theme === "orbit") return { ...night, sky: paintFor(cover.look, "night")("deep") };
  return { light: "day", ink: OG_COLORS.fondo, chip: "rgba(255, 255, 255, 0.82)", sky: paintFor(cover.look, "day")("tint") };
}

interface ShareImageProps {
  card: OgEventCard;
  /** Si no se pudo leer la isla, los datos ocupan toda la imagen. */
  cover: EventCoverData | undefined;
  /** Hay una entrada gratis para quien se inscribe. */
  isFree: boolean;
  logo: ReactNode;
}

export function shareImage({ card, cover, isFree, logo }: ShareImageProps) {
  const { light, sky, ink, chip } = airOf(cover);
  const { size, lines } = fitName(card.name, NAME);
  return (
    <div style={{ ...STYLES.page, background: sky, color: ink }}>
      {cover && <div style={STYLES.layer}>{skyPicture({ ...SHARE_SIZE, look: cover.look, light })}</div>}
      {cover && (
        <div style={{ position: "absolute", left: ISLAND.left, top: ISLAND.top, display: "flex" }}>
          {islandPicture({ width: ISLAND.width, light, look: cover.look, places: cover.places, inside: cover.entered, waiting: waitingOf(cover) })}
        </div>
      )}
      {/* Una bruma del color del cielo, para que el nombre se lea aunque el aro pase por atrás. */}
      <div style={{ ...STYLES.layer, backgroundImage: `linear-gradient(90deg, ${sky} 34%, ${sky}00 60%)` }} />
      <div style={{ ...STYLES.layer, ...STYLES.words }}>
        {logo}
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ ...STYLES.name, fontSize: size }}>
            {lines.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
          <div style={STYLES.row}>
            {card.facts.map((fact) => (
              <div key={fact} style={{ ...STYLES.fact, background: chip }}>
                {fact}
              </div>
            ))}
          </div>
        </div>
        <div style={STYLES.row}>
          {isFree && <div style={{ ...STYLES.fact, background: FREE, color: OG_COLORS.fondo }}>Gratis</div>}
          <div style={{ display: "flex", fontSize: 30 }}>{card.organizer}</div>
        </div>
      </div>
    </div>
  );
}
