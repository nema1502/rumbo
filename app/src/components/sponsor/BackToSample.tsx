// El botón de las dos páginas de quien auspicia en el evento de muestra: vuelve a la credencial desde la que se llegó. A quien llegó
// por un enlace, y todavía no tiene ninguna, lo invita a probarlo.
import { VolverACredencial } from "@/components/evento/VolverACredencial.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";

export function BackToSample({ t, event: { id, slug } }: { t: T; event: { id: string; slug: string } }) {
  return (
    <VolverACredencial eventId={id}>
      <BotonEnlace href={`/e/${encodeURIComponent(slug)}`}>{t("muestra.probalo")}</BotonEnlace>
    </VolverACredencial>
  );
}
