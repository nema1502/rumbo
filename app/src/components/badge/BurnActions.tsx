import { useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { burnBadge } from "./ask.ts";

interface BurnActionsProps {
  passId: string;
  accessKey: string;
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
  onChange: (badge: null) => void;
}

export function BurnActions({ passId, accessKey, onCancel, onBusy, onChange }: BurnActionsProps) {
  const t = useT();
  const [step, setStep] = useState<"ask" | "pending" | "failed">("ask");
  const pending = step === "pending";
  const confirm = async () => {
    if (pending) return;
    setStep("pending");
    onBusy(true);
    const deleted = await burnBadge(passId, accessKey);
    onBusy(false);
    if (deleted) onChange(null);
    else setStep("failed");
  };
  return (
    <footer className="badge-actions badge-burn">
      <p id="badge-warning" className="badge-line">{t("insignia.borrar.aviso")}</p>
      <button type="button" className="boton boton-primario" aria-describedby="badge-warning" disabled={pending} onClick={onCancel} autoFocus>
        {t("insignia.borrar.cancelar")}
      </button>
      <button type="button" className="boton boton-secundario" aria-describedby="badge-warning" aria-busy={pending || undefined} disabled={pending} onClick={confirm}>
        {t(pending ? "insignia.borrar.espera" : "insignia.borrar.confirmar")}
      </button>
      {step === "failed" && <p className="badge-line" role="alert" data-wrong="">{t("insignia.borrar.error")}</p>}
    </footer>
  );
}
