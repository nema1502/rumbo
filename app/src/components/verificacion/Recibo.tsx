import { formatDate, makeT, type Lang } from "@/i18n/index.ts";
import type { ArchivedReceipt } from "@/server/evidencia.ts";

export function Recibo({ receipt, lang, timezone }: { receipt: ArchivedReceipt; lang: Lang; timezone: string }) {
  const t = makeT(lang);
  return (
    <p className="chico">
      {t("verificacion.recibo", {
        numero: receipt.ledger,
        fecha: formatDate(lang, receipt.createdAt, timezone, { dateStyle: "medium", timeStyle: "long" }),
        resultado: receipt.result === "success" ? t("verificacion.aceptada") : t("verificacion.fallida"),
      })}
    </p>
  );
}
