import { LostScene } from "@/components/lost/LostScene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";

export default async function NotFound() {
  const t = await getT();
  return (
    <LostScene
      title={t("perdido.titulo")}
      line={t("perdido.linea")}
      action={
        <BotonEnlace href="/eventos" grande>
          {t("cuenta.sin.eventos")}
        </BotonEnlace>
      }
    />
  );
}
