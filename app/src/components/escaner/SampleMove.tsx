"use client";
// Solo en el evento de muestra: el botón de lo que toca. Es uno, cambia con lo que dio la última lectura, y va en la mira y también
// sobre el verde y el amarillo: leer, querer pasar dos veces con la misma, seguir con la mesa, y volver a la credencial.
import { Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { backToPass, lentPayload } from "@/lib/credencial-prestada.ts";
import type { ScanSnapshot, Verdict } from "@/lib/escaner-api.ts";
import { nextStation, stationMove, type SampleStation } from "@/lib/guia-muestra.ts";
import { useLentPass } from "./useLentPass.ts";

export interface SampleMoveProps {
  snapshot: ScanSnapshot;
  /** Qué dio la última lectura en este puesto. */
  last: Verdict["kind"] | null;
  /** Se está abriendo el otro puesto. */
  isOpening: boolean;
  /** Lo último leído todavía no llegó al servidor: si se cierra la pestaña ahora, queda sin anotar. */
  isSaving: boolean;
  clockOffsetMs: number;
  onRead: (qr: string) => void;
  onStation: (station: SampleStation) => void;
  /** Antes de volver a la credencial. */
  onLeave: () => Promise<void> | undefined;
}

export function SampleMove({ snapshot, last, isOpening, isSaving, clockOffsetMs, onRead, onStation, onLeave }: SampleMoveProps) {
  const t = useT();
  const { event, station, gate, sampleStations = [] } = snapshot;
  const { pass, look } = useLentPass(event.id);
  const atGate = station.kind === "gate";
  const following = nextStation(sampleStations, atGate ? null : station.id, pass?.benefits);
  const move = stationMove(last, atGate && following !== null);

  async function read() {
    const lent = await look();
    if (lent) onRead(await lentPayload(lent, gate?.station ?? null, Date.now() + clockOffsetMs));
  }

  async function goBack() {
    if (isSaving || !pass) return;
    await onLeave();
    backToPass(pass);
  }

  if (move === "next" && following) {
    return (
      <Boton grande autoFocus aria-busy={isOpening} onClick={() => !isOpening && onStation(following)}>
        {t("muestra.escaner.sigue", { puesto: following.name || t("escaner.puerta") })}
      </Boton>
    );
  }
  if (move === "back" || move === "refused") {
    return (
      <Boton grande autoFocus aria-busy={isSaving} onClick={() => void goBack()}>
        {t(isSaving ? "muestra.escaner.anotando" : "muestra.escaner.volver")}
      </Boton>
    );
  }
  const again = atGate ? "muestra.escaner.colarse" : "muestra.escaner.pedirOtra";
  // La misma `key` en los dos: al pasar de leer a leer otra vez, quien usa el teclado no pierde el foco.
  return (
    <Boton key="read" grande autoFocus={move === "again" || !atGate} aria-busy={isOpening} onClick={() => void read()}>
      {t(move === "again" ? again : "muestra.escaner.leer")}
    </Boton>
  );
}
