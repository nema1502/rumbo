// Cuando el enlace de una credencial no abre: sin clave, con la clave cambiada o con un pase que no existe.
// Se dice lo mismo en los tres casos, para no contar si el pase existe.
import { LostScene } from "@/components/lost/LostScene.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";
import { ACCOUNT_PATH } from "@/lib/cuenta.ts";
import { accountsEnabled } from "@/server/cuentas-habilitadas.ts";

export default async function PassNotFound() {
  const t = await getT();
  // Con cuentas, la credencial de quien se inscribió con la suya está ahí.
  const hasAccounts = accountsEnabled();
  return (
    <LostScene
      title={t("perdido.credencial")}
      line={t("perdido.credencialLinea")}
      action={
        <BotonEnlace href={hasAccounts ? ACCOUNT_PATH : "/eventos"} grande>
          {t(hasAccounts ? "perdido.cuenta" : "cuenta.sin.eventos")}
        </BotonEnlace>
      }
    />
  );
}
