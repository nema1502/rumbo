"use client";
// Solo en el evento de muestra: hacer de voluntario con el mismo aparato en el que está la credencial. Un botón lee la que está
// abierta en este navegador (entra por el mismo camino que una lectura de la cámara, onLeer), otro pasa al puesto que sigue sin
// escribir su código, y una línea dice qué conviene hacer. Con otro celular se sigue usando la cámara.
import { useCallback, useEffect, useState } from "react";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { backToPass, isLent, lastPass, lentPayload, passHref, type SamplePass } from "@/lib/credencial-prestada.ts";
import type { ScanSnapshot, Verdict } from "@/lib/escaner-api.ts";
import { nextStation, stationMove, type SampleStation } from "@/lib/guia-muestra.ts";

const guardadaDe = (eventId: string): SamplePass | null => {
  try {
    return lastPass(localStorage, eventId);
  } catch {
    return null;
  }
};

interface Props {
  snapshot: ScanSnapshot;
  /** Si en este navegador hay una credencial de este evento abierta: sin ella, el escáner prende la cámara. */
  onAbierta: (hay: boolean) => void;
  /** Qué dio la última lectura en este puesto. */
  ultima: Verdict["kind"] | null;
  /** Se está abriendo otro puesto. */
  cambiando: boolean;
  /** Lo último leído todavía no llegó al servidor: si se cierra la pestaña ahora, queda sin anotar. */
  anotando: boolean;
  desfaseMs: number;
  onLeer: (texto: string) => void;
  onPuesto: (station: SampleStation) => void;
}

export function LeerAbierta({ snapshot, onAbierta, ultima, cambiando, anotando, desfaseMs, onLeer, onPuesto }: Props) {
  const t = useT();
  /** La última credencial de este navegador, y si está abierta. */
  const [pase, setPase] = useState<SamplePass | null>(null);
  const abierta = isLent(pase);
  const [falta, setFalta] = useState(false);
  const { event, station, gate, sampleStations = [] } = snapshot;
  const enPuerta = station.kind === "gate";
  const siguiente = nextStation(sampleStations, enPuerta ? null : station.id, pase?.benefits);
  const move = stationMove(ultima, enPuerta && siguiente !== null);

  useEffect(() => {
    const mirar = () => {
      const guardada = guardadaDe(event.id);
      setPase(guardada);
      onAbierta(isLent(guardada));
    };
    mirar();
    window.addEventListener("storage", mirar);
    document.addEventListener("visibilitychange", mirar);
    return () => {
      window.removeEventListener("storage", mirar);
      document.removeEventListener("visibilitychange", mirar);
    };
  }, [event.id, onAbierta]);

  const leer = useCallback(async () => {
    const guardada = guardadaDe(event.id);
    setFalta(!isLent(guardada));
    if (isLent(guardada)) onLeer(await lentPayload(guardada, gate?.station ?? null, Date.now() + desfaseMs));
  }, [event.id, gate?.station, desfaseMs, onLeer]);

  const tocaLeer = move === "read" || move === "again";
  const tocaVolver = move === "back" || move === "refused";
  const paraLeer = (
    <Boton key="leer" grande={tocaLeer} variante={abierta && tocaLeer ? "primario" : "secundario"} disabled={cambiando} onClick={() => void leer()}>
      {t(ultima === "ok" || ultima === "already" ? "muestra.escaner.otraVez" : "muestra.escaner.leer")}
    </Boton>
  );
  const paraSeguir = siguiente && (
    <Boton key="seguir" grande={move === "next"} variante={abierta && move === "next" ? "primario" : "secundario"} disabled={cambiando} onClick={() => onPuesto(siguiente)}>
      {t("muestra.escaner.siguiente", { puesto: siguiente.name || t("escaner.puerta") })}
    </Boton>
  );
  const paraVolver = abierta && (
    <Boton key="volver" grande={tocaVolver} variante={tocaVolver ? "primario" : "secundario"} disabled={anotando} aria-busy={anotando} onClick={() => backToPass(pase)}>
      {t(anotando ? "muestra.escaner.anotando" : "muestra.escaner.volver")}
    </Boton>
  );

  return (
    <section className="esc-muestra">
      {abierta && (
        <p key={move} role="status">
          {t(`muestra.escaner.${move}`)}
        </p>
      )}
      {tocaVolver ? [paraVolver, paraLeer, paraSeguir] : move === "next" ? [paraSeguir, paraLeer, paraVolver] : [paraLeer, paraSeguir, paraVolver]}
      {!abierta && (falta || pase) && (
        <Aviso tono="alerta">
          {t("muestra.escaner.ninguna")}{" "}
          <a className="enlace" href={pase ? passHref(pase) : `/e/${encodeURIComponent(event.slug)}`}>
            {pase ? t("muestra.volverA", { nombre: pase.name }) : t("muestra.escaner.inscribirme")}
          </a>
        </Aviso>
      )}
    </section>
  );
}
