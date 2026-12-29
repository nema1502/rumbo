// La imagen que sale al pegar en un chat el enlace de un perfil: la persona en grande, de noche, delante de su rosa de oro y con la luz del
// acabado que eligió, y al lado su nombre. Es la misma escena de su página (PublicAlbum.tsx). La arma next/og, que no tiene hoja de estilos ni
// variables: acá cada color va ya escrito.
import { cloneElement, isValidElement, type ReactNode } from "react";
import { emWidth } from "@/lib/em-width.ts";
import { OG_COLORS } from "@/lib/og/evento.ts";
import { OG_FONTS } from "@/lib/og/fonts.ts";
import type { PublicProfile } from "@/lib/perfil.ts";
import { fitName } from "@/components/world/cover/fit-name.ts";
import { SHARE_SIZE } from "@/components/world/cover/share-image.tsx";
import { eventColors } from "@/components/scene/event-colors.ts";
import { dressOf, finishOf, type FinishId } from "@/components/pass/glow/finish.ts";
import { GlowPerson } from "@/components/pass/glow/GlowPerson.tsx";
import { Rose } from "@/components/pass/wardrobe/HeroStage.tsx";
import { unwrap } from "@/world/flat/island-picture.tsx";
import type { WorldLook } from "@/world/types.ts";

type Vars = Readonly<Record<string, string>>;

/** Los colores de la escena que en la app están en hero-stage.css. Una prueba cuida que sean los mismos. */
export const LIGHTS: Readonly<Record<FinishId, Vars>> = {
  black: { "--wall": "#050409", "--halo": "var(--sky-2)", "--edge": "var(--sky-4)", "--ray": "#f5c451", "--ray-dim": "#7a4a10", "--glow-1": "var(--sky-4)", "--glow-2": "var(--sky-3)" },
  color: { "--wall": "#050409", "--halo": "var(--event)", "--edge": "var(--event-light)", "--ray": "#f5c451", "--ray-dim": "#7a4a10", "--glow-1": "#fff7ec", "--glow-2": "var(--event-light)" },
  chrome: { "--wall": "#070a16", "--halo": "#6f86c9", "--edge": "#ffffff", "--ray": "#dfe5f6", "--ray-dim": "#55628f", "--glow-1": "#ffffff", "--glow-2": "#ffffff" },
};

/** Con los colores en lugar de las variables, de adentro hacia afuera: una puede valer otra, o traerla por si falta. */
function written(value: string, vars: Vars): string {
  const next = value.replace(/var\((--[\w-]+)(?:, ?([^()]+))?\)/g, (_, name: string, other = "none") => vars[name] ?? other);
  return next === value ? value : written(next, vars);
}

interface DrawnProps {
  className?: string;
  style?: Record<string, unknown>;
  children?: ReactNode;
  [name: string]: unknown;
}

/** El dibujo con cada color escrito, y lo que en la app pinta la hoja de estilos (hero.css). */
function paint(node: ReactNode, vars: Vars): ReactNode {
  if (Array.isArray(node)) return node.map((child) => paint(child, vars));
  if (!isValidElement<DrawnProps>(node)) return node;
  const { className, style, children, ...rest } = node.props;
  const own = Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, typeof value === "string" ? written(value, vars) : value]));
  if (className === "hero-dusk") own.fill = own.stroke = "#07060b";
  if (className === "hero-shadow") Object.assign(own, { fill: "#050508", opacity: 0.42 });
  if (className === "hero-band") own.fill = own.stroke = written(String(style?.["--band"]), vars);
  return cloneElement(node, { ...own, className: undefined, style: undefined }, paint(children, vars));
}

/** Dónde está la persona: del medio a la derecha, y tan cerca que se la reconoce en la miniatura de un chat. */
const [SUN, HERO] = [{ x: 838, y: 330, scale: 1.72 }, { x: 838, y: 24, scale: 2.36 }];
/** El lugar del nombre. */
const NAME = { width: 470, height: 300 };

interface SharePictureProps {
  profile: Pick<PublicProfile, "name" | "community" | "character">;
  look: WorldLook;
  /** La hora de la luz de su página. */
  hour: number;
  logo: ReactNode;
}

export function sharePicture({ profile: { name, community, character }, look, hour, logo }: SharePictureProps) {
  const finish = finishOf(character);
  const { sky } = dressOf(finish, hour, look.accent);
  const vars: Vars = { ...LIGHTS[finish], ...eventColors(look), "--marca-punta": OG_COLORS.acento, ...Object.fromEntries(sky.map((shade, i) => [`--sky-${i}`, shade])) };
  const person = unwrap(<GlowPerson seed={name} code={character} finish={finish} />);
  const [wall, halo, plate] = [written("var(--wall)", vars), written("var(--halo)", vars), finish === "chrome" ? "#ffffff" : "#ffe9ae"];
  const { size, lines } = fitName(name, NAME);
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", background: wall, color: OG_COLORS.texto, fontFamily: OG_FONTS.text }}>
      <svg width={SHARE_SIZE.width} height={SHARE_SIZE.height} viewBox={`0 0 ${SHARE_SIZE.width} ${SHARE_SIZE.height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <radialGradient id="share-halo" gradientUnits="userSpaceOnUse" cx={SUN.x} cy={SUN.y} r="560">
          <stop offset=".3" stopColor={halo} stopOpacity=".9" />
          <stop offset=".62" stopColor={halo} stopOpacity=".34" />
          <stop offset="1" stopColor={halo} stopOpacity="0" />
        </radialGradient>
        <rect width={SHARE_SIZE.width} height={SHARE_SIZE.height} fill="url(#share-halo)" />
        <g transform={`translate(${SUN.x} ${SUN.y}) scale(${SUN.scale})`}>{paint(unwrap(<Rose finish={finish} />), vars)}</g>
        <g transform={`translate(${HERO.x} ${HERO.y}) scale(${HERO.scale}) translate(-120 14)`}>{isValidElement<DrawnProps>(person) && paint(person.props.children, vars)}</g>
      </svg>
      <div style={{ position: "absolute", left: 0, top: 0, width: 600, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "46px 0 54px 54px" }}>
        {logo}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", flexDirection: "column", fontFamily: OG_FONTS.display, fontSize: size, lineHeight: 0.98, letterSpacing: "-0.035em", whiteSpace: "nowrap" }}>
            {lines.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
          {community && <div style={{ display: "flex", color: plate, fontFamily: OG_FONTS.display, fontSize: Math.min(44, NAME.width / emWidth(community)), letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>{community}</div>}
        </div>
      </div>
    </div>
  );
}
