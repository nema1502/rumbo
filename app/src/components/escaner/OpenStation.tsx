"use client";
// Abrir un puesto: el código que dio quien organiza, y nada más. Son doce letras y el aro tiene doce luces: cada una prende la suya,
// y el puesto se abre con el aro completo. Hace falta conexión esta única vez.
import type { FormEvent, ReactNode } from "react";
import { Dial, type DialLight } from "@/components/scene/Dial.tsx";
import { MenuIcon } from "@/components/scene/MenuIcon.tsx";
import { Pop } from "@/components/scene/Pop.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { Aviso, Boton, Campo } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { STATION_CODE_LENGTH, parseStationCodeInput } from "@/lib/station-code.ts";

/** Por qué se cerró solo el puesto que estaba abierto, y cuánto quedó sin mandar. */
export interface ClosedNotice {
  texto: "escaner.eventoTerminado" | "escaner.sacadoDelPuesto";
  sinMandar: number;
}

interface Props {
  code: string;
  isOpening: boolean;
  isOffline: boolean;
  error: string | null;
  closed: ClosedNotice | null;
  /** El idioma va acá y no con el puesto abierto: recarga la página, y con la fila adelante no se toca. */
  settings: ReactNode;
  onCode: (code: string) => void;
  onOpen: () => void;
}

/** Cuántas luces van prendidas. Los guiones y los espacios no son parte del código. */
function lightsOf(code: string): DialLight[] {
  const written = code.replace(/[\s-]/g, "").length;
  return Array.from({ length: STATION_CODE_LENGTH }, (_, i) => (i < written ? "on" : "off"));
}

export function OpenStation({ code, isOpening, isOffline, error, closed, settings, onCode, onOpen }: Props) {
  const t = useT();
  const isReady = parseStationCodeInput(code) !== null;
  const open = (event: FormEvent) => {
    event.preventDefault();
    onOpen();
  };
  return (
    <form className="esc-pantalla esc-abrir" data-light="night" onSubmit={open}>
      <SceneBar
        aside={
          <Pop className="scene-menu" label={t("escena.menu")} icon={<MenuIcon />}>
            {settings}
          </Pop>
        }
      />
      <h1 className="oculto-visual">{t("escaner.titulo")}</h1>
      <div className="esc-abrir-cuerpo">
        {isOffline && <Aviso tono="alerta">{t("escaner.sinRedParaAbrir")}</Aviso>}
        {closed && (
          <Aviso tono={closed.texto === "escaner.sacadoDelPuesto" ? "alerta" : undefined}>
            {t(closed.texto)}
            {closed.sinMandar > 0 && ` ${t("escaner.quedanSinMandar", { n: closed.sinMandar })}`}
          </Aviso>
        )}
        <Dial className="esc-aro" lights={lightsOf(code)}>
          <Campo
            id="esc-codigo"
            className="esc-campo-codigo"
            etiqueta={t("escaner.codigo")}
            error={error ?? undefined}
            value={code}
            onChange={(event) => onCode(event.target.value.toUpperCase())}
            placeholder="ABCD-EFGH-JKLM"
            autoFocus
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            maxLength={STATION_CODE_LENGTH + 4}
            required
          />
        </Dial>
        <Why title={t("escaner.codigo")}>
          <p>{t("escaner.codigoAyuda")}</p>
          <p>{t("escaner.codigoIncompleto")}</p>
        </Why>
      </div>
      <div className="esc-accion">
        <Boton type="submit" grande disabled={!isReady} aria-busy={isOpening}>
          {t("escaner.abrir")}
        </Boton>
      </div>
    </form>
  );
}
