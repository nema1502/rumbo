"use client";

import { useState } from "react";
import { emailAction } from "@/components/login/keys.ts";
import { Aviso, Boton, Campo } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

export function RecoveryEmail({ action }: { action: "bind" | "request" }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const bind = action === "bind";
  if (state === "done") return <p role="status">{t(bind ? "llave.enviado" : "llave.pedido")}</p>;
  return (
    <form method="post" onSubmit={async (event) => {
      event.preventDefault();
      if (state === "busy") return;
      const email = new FormData(event.currentTarget).get("email");
      if (typeof email !== "string") return;
      setState("busy");
      try {
        await emailAction(action, email.trim());
        setState("done");
      } catch {
        setState("failed");
      }
    }}>
      <Campo id="recovery-email" etiqueta={t("llave.correo")} ayuda={t(bind ? "llave.correoAyuda" : "llave.pedirAyuda")} type="email" name="email" autoComplete="email" required />
      <Boton type="submit" disabled={state === "busy"}>{t(bind ? "llave.enviar" : "llave.pedir")}</Boton>
      {state === "failed" && <Aviso tono="alerta">{t(bind ? "llave.errorCorreo" : "llave.errorPedido")}</Aviso>}
    </form>
  );
}
