// El enlace de quien auspicia que se cortó, o que nunca existió: lo tiene quien organiza, y puede mandar otro.
import { LostScene } from "@/components/lost/LostScene.tsx";
import { getT } from "@/i18n/server.ts";

export default async function InviteNotFound() {
  const t = await getT();
  return <LostScene title={t("auspicia.cortado.titulo")} line={t("auspicia.cortado.texto")} />;
}
