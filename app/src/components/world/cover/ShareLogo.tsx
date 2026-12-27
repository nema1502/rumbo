// El logo en una imagen de compartir: claro y siempre sobre tinta, porque atrás puede haber un cielo de cualquier color.
import { Lockup } from "@/components/marca/Lockup.tsx";
import { OG_COLORS } from "@/lib/og/evento.ts";

export function ShareLogo() {
  return (
    <div style={{ display: "flex", alignSelf: "flex-start", padding: "12px 24px 12px 18px", borderRadius: 40, background: OG_COLORS.fondo }}>
      <Lockup height={48} ink={OG_COLORS.texto} />
    </div>
  );
}
