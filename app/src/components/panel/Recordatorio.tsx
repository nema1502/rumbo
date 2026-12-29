"use client";

import { useState } from "react";
import { Boton } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import type { ResendResult } from "@/server/evento/recordatorio.ts";

export function Recordatorio({ slug }: { slug: string }) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResendResult | "error" | null>(null);

  async function reenviar() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/admin/${slug}/recordatorio?lang=${lang}`, { method: "POST" });
      setResult(res.ok ? await res.json() : "error");
    } catch {
      setResult("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Boton variante="secundario" className="boton-chico" disabled={busy} aria-busy={busy} onClick={reenviar}>
        {busy ? t("panel.recordatorio.enviando") : t("panel.recordatorio.boton")}
      </Boton>
      <p role="status">{result === "error" ? t("panel.recordatorio.error") : result && t("panel.recordatorio.resumen", { ...result })}</p>
    </div>
  );
}
