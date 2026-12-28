import Link from "next/link";
import { getT } from "@/i18n/server.ts";
import { hasPasskey, passkeyOrigin } from "@/server/passkeys/config.ts";
import { verifiedAccountEmail } from "@/server/recovery/service.ts";
import { RecoveryEmail } from "./RecoveryEmail.tsx";

export async function AccountKey({ organizerId }: { organizerId: string }) {
  if (!passkeyOrigin()) return null;
  const t = await getT();
  if (!(await hasPasskey(organizerId))) {
    return <Link className="enlace" href="/entrar?migrar=1">{t("llave.vincular")}</Link>;
  }
  const email = await verifiedAccountEmail(organizerId);
  return (
    <details className="comprobar" open={!email}>
      <summary>{t("llave.correo")}</summary>
      {email ? <p data-dato>{email}</p> : <RecoveryEmail action="bind" />}
      <Link className="enlace" href="/recuperar">{t("llave.cancelar")}</Link>
    </details>
  );
}
