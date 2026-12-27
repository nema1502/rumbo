// La marca en una imagen de compartir: la brújula y el nombre, siempre sobre tinta, porque la brújula tiene el trazo claro.
import { OG_COLORS } from "@/lib/og/evento.ts";
import { OG_FONTS } from "@/lib/og/fonts.ts";

const PILL = {
  display: "flex", alignSelf: "flex-start", alignItems: "center", gap: 14, padding: "9px 26px 10px 12px", borderRadius: 40, background: OG_COLORS.fondo,
  color: OG_COLORS.texto, fontFamily: OG_FONTS.display, fontSize: 35, letterSpacing: "-0.02em",
} as const;

/** La brújula del logo (site/assets/logo.svg): anillo, aguja con la punta naranja girada 35 grados y el eje hueco. */
export function ShareLogo() {
  return (
    <div style={PILL}>
      <svg width="50" height="50" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="29" fill="none" stroke={OG_COLORS.texto} strokeWidth="4" opacity=".75" />
        <g transform="rotate(35 32 32)">
          <path d="M32 4 L41 32 L32 28 L23 32 Z" fill="#E8541E" />
          <path d="M32 60 L23 32 L32 36 L41 32 Z" fill={OG_COLORS.texto} opacity=".85" />
        </g>
        <circle cx="32" cy="32" r="4" fill="none" stroke={OG_COLORS.texto} strokeWidth="3" />
      </svg>
      Rumbo
    </div>
  );
}
