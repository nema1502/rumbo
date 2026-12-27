"use client";
// Solo en el evento de muestra: hacer de voluntario con el mismo aparato en el que está la credencial. Un botón lee la que está
// abierta en este navegador (entra por el mismo camino que una lectura de la cámara, onLeer), otro pasa al puesto que sigue sin
// escribir su código, y una línea dice qué conviene hacer. Con otro celular se sigue usando la cámara.
import { useCallback, useEffect, useState } from "react";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { lentPass, lentPayload, type LentPass } from "@/lib/credencial-prestada.ts";
import type { ScanSnapshot, Verdict } from "@/lib/escaner-api.ts";
import { nextStation, stationMove, type SampleStation } from "@/lib/guia-muestra.ts";

const abiertaDe = (eventId: string): LentPass | null => {
  try {
    return lentPass(localStorage, eventId);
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
  const [abierta, setAbierta] = useState<LentPass | null>(null);
  const [falta, setFalta] = useState(false);
  const { event, station, gate, sampleStations = [] } = snapshot;
  const move = stationMove(ultima, station.kind === "gate");
  const siguiente = nextStation(sampleStations, station.kind === "gate" ? null : station.id);

  useEffect(() => {
    const mirar = () => {
      const pase = abiertaDe(event.id);
      setAbierta(pase);
      onAbierta(pase !== null);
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
    const pase = abiertaDe(event.id);
    setFalta(!pase);
    if (pase) onLeer(await lentPayload(pase, gate?.station ?? null, Date.now() + desfaseMs));
  }, [event.id, gate?.station, desfaseMs, onLeer]);

  /** La pestaña la abrió la guía: al cerrarla se vuelve a la credencial. Si el navegador no deja, se va a ella desde acá. */
  function volver() {
    if (!abierta) return;
    window.close();
    setTimeout(() => location.assign(`/p/${encodeURIComponent(abierta.grant.passId)}?k=${encodeURIComponent(abierta.accessKey)}`), 300);
  }

  const paraLeer = (
    <Boton key="leer" grande={move === "read" || move === "again"} variante={abierta && (move === "read" || move === "again") ? "primario" : "secundario"} disabled={cambiando} onClick={() => void leer()}>
      {t(ultima === "ok" || ultima === "already" ? "muestra.escaner.otraVez" : "muestra.escaner.leer")}
    </Boton>
  );
  const paraSeguir = siguiente && (
    <Boton key="seguir" grande={move === "next"} variante={abierta && move === "next" ? "primario" : "secundario"} disabled={cambiando} onClick={() => onPuesto(siguiente)}>
      {t("muestra.escaner.siguiente", { puesto: siguiente.name || t("escaner.puerta") })}
    </Boton>
  );
  const paraVolver = abierta && move === "back" && (
    <Boton key="volver" grande disabled={anotando} aria-busy={anotando} onClick={volver}>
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
      {move === "back" ? [paraVolver, paraLeer, paraSeguir] : move === "next" ? [paraSeguir, paraLeer] : [paraLeer, paraSeguir]}
      {falta && !abierta && (
        <Aviso tono="alerta">
          {t("muestra.escaner.ninguna")}{" "}
          <a className="enlace" href={`/e/${encodeURIComponent(event.slug)}`}>
            {t("muestra.escaner.inscribirme")}
          </a>
        </Aviso>
      )}
    </section>
  );
}
