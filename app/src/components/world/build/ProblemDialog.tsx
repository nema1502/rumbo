"use client";
// Lo que frena una publicación, y qué hacer: entrar con la cuenta, la clave de la casa, el tope del día, o que alguien del
// equipo guardó en el medio. La isla sigue atrás, como estaba.
import { useState, type FormEvent } from "react";
import { Aviso, Boton, BotonEnlace, Campo } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { SaveError } from "@/world/saving.ts";
import type { BuildSettings } from "./BuildStage.tsx";
import { Modal } from "./Modal.tsx";
import type { SaveProblem } from "./saving.ts";

/** Los que se arreglan entrando con la cuenta. */
const NEEDS_ACCOUNT: readonly SaveError[] = ["cuenta", "sesion"];
/** Los que contestan a una clave de la casa que se acaba de probar. */
const ABOUT_KEY: readonly SaveError[] = ["clave", "frenado"];

interface ProblemDialogProps {
  problem: SaveProblem;
  settings: Pick<BuildSettings, "signInHref" | "takesKey">;
  isSaving: boolean;
  onKey(key: string): void;
  onClose(): void;
}

export function ProblemDialog({ problem, settings, isSaving, onKey, onClose }: ProblemDialogProps) {
  const t = useT();
  const { error, text } = problem;
  const { signInHref, takesKey } = settings;
  const isAboutKey = ABOUT_KEY.includes(error);

  if (NEEDS_ACCOUNT.includes(error) || isAboutKey) {
    const keyForm = takesKey && <KeyForm problem={isAboutKey ? text : undefined} isSaving={isSaving} onKey={onKey} />;
    if (!signInHref) {
      return (
        <Modal title={t("mundo.armar.problema")} onClose={onClose}>
          {/* Sin cuentas ni clave, en este servidor nadie crea eventos. */}
          {keyForm || <p>{error === "cuenta" ? t("kit.datos.cerrado") : text}</p>}
        </Modal>
      );
    }
    return (
      <Modal title={t("mundo.armar.entrar.titulo")} onClose={onClose}>
        <p>{t("mundo.armar.entrar.texto")}</p>
        <BotonEnlace href={signInHref} grande>
          {t("mundo.armar.entrar.boton")}
        </BotonEnlace>
        {keyForm && (
          <details open={isAboutKey}>
            <summary>{t("mundo.armar.entrar.clave")}</summary>
            {keyForm}
          </details>
        )}
      </Modal>
    );
  }

  return (
    <Modal title={t(error === "tope" ? "mundo.armar.tope.titulo" : "mundo.armar.problema")} onClose={onClose}>
      <p>{text}</p>
      {error === "tope" && <p>{t("mundo.armar.tope.queda")}</p>}
      {error === "cambiado" && (
        <Boton grande onClick={() => location.reload()}>
          {t("mundo.armar.loUltimo")}
        </Boton>
      )}
    </Modal>
  );
}

function KeyForm({ problem, isSaving, onKey }: { problem?: string; isSaving: boolean; onKey(key: string): void }) {
  const t = useT();
  const [key, setKey] = useState("");
  const send = (event: FormEvent) => {
    event.preventDefault();
    onKey(key);
  };
  return (
    <form className="build-key" onSubmit={send}>
      {problem && <Aviso tono="alerta">{problem}</Aviso>}
      <Campo
        id="build-key"
        etiqueta={t("kit.datos.clave")}
        ayuda={t("kit.datos.claveAyuda")}
        type="password"
        autoComplete="off"
        required
        value={key}
        onChange={(event) => setKey(event.target.value)}
      />
      <Boton type="submit" variante="secundario" aria-busy={isSaving}>
        {t(isSaving ? "mundo.armar.unMomento" : "mundo.armar.publicar")}
      </Boton>
    </form>
  );
}
