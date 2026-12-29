"use client";
// Lo de arriba del escáner: el puesto, grande, y un solo botón con todo lo demás (lo que falta mandar, escribir el código, cerrar el
// puesto). Con todo al día ahí no hay nada para leer: quien atiende tiene una fila adelante.
import type { MouseEvent, ReactNode } from "react";
import { MenuIcon } from "@/components/scene/MenuIcon.tsx";
import { Pop } from "@/components/scene/Pop.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { Chip, type EstadoChip } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { QueueCounts } from "@/lib/cola.ts";
import { Icon } from "@/world/icons.tsx";

interface Props {
  event: string;
  station: string;
  /** Para encontrar este celular en el panel. Null en el recorrido de muestra, que no tiene ninguno que sacar. */
  scannerId: string | null;
  /** La escena ya lo dice en grande: arriba queda solo para el lector de pantalla. */
  isStationSaid?: boolean;
  place: string | null;
  counts: QueueCounts;
  isOffline: boolean;
  isSyncing: boolean;
  /** Las letras de este celular, si espera que lo autoricen a contar gente para el auspicio. */
  letters: string | null;
  /** Lo autoriza quien auspicia, y no quien organiza. */
  isSponsorDeciding?: boolean;
  /** Lo que va adentro del botón redondo. */
  children: ReactNode;
}

/** Lo que se toca cambia la pantalla: el menú se guarda solo, y quien usa el teclado queda en su botón. */
function closeAfterTap({ target, currentTarget }: MouseEvent<HTMLElement>): void {
  if (!(target as Element).closest("button")) return;
  const menu = currentTarget.closest("details");
  menu?.removeAttribute("open");
  menu?.querySelector("summary")?.focus();
}

export function ScanTop({ event, station, scannerId, isStationSaid = false, place, counts, isOffline, isSyncing, letters, isSponsorDeciding = false, children }: Props) {
  const t = useT();
  const status = statusOf({ counts, isOffline, isSyncing });
  const said = status.map(({ key, n }) => ({ key, text: t(key, { n }) }));
  const toReview = counts.duplicate + counts.rejected;
  const mark = (
    <>
      {isOffline && <Icon name="noSignal" />}
      {counts.pending > 0 && <b data-dato>{counts.pending}</b>}
      {toReview > 0 && (
        <b className="esc-menu-revisar" data-dato>
          {toReview}
        </b>
      )}
      <MenuIcon />
    </>
  );
  return (
    <header className="esc-cabecera">
      <SceneBar
        event={event}
        aside={
          <span className="esc-barra">
            {scannerId && (
              <span className="esc-celular">
                <span>{t("escaner.celular")}</span>
                <span data-dato>{scannerId.slice(0, 8)}</span>
              </span>
            )}
            <Pop className="esc-menu" label={[t("escaner.menu"), ...said.map(({ text }) => text)].join(". ")} icon={mark}>
              <div className="fila esc-chips">
                {status.map(({ key, look }, i) => (
                  <Chip key={key} estado={look}>
                    {said[i]?.text}
                  </Chip>
                ))}
              </div>
              <div className="esc-menu-acciones" onClick={closeAfterTap}>
                {children}
              </div>
            </Pop>
          </span>
        }
      />
      <h1 className={isStationSaid ? "oculto-visual" : "esc-puesto-titulo"}>{station}</h1>
      {place && !isStationSaid && (
        <p className="esc-puesto-lugar" data-dato>
          {place}
        </p>
      )}
      {letters && (
        <div className="esc-letras">
          <span>{t("escaner.autorizar")}</span> <b data-dato>{letters}</b>
          <Why title={t("escaner.autorizar")}>{t(isSponsorDeciding ? "escaner.esperaAQuienAuspicia" : "escaner.esperaAutorizacion", { letras: letters })}</Why>
        </div>
      )}
      {/* Con el menú cerrado, el lector de pantalla se entera igual de lo que cambia. */}
      <p className="oculto-visual" role="status">
        {said.map(({ text }) => text).join(". ")}
      </p>
    </header>
  );
}

interface Status {
  key: string;
  n: number;
  look: EstadoChip;
}

/** Cómo va lo que registró este celular, en palabras. */
function statusOf({ counts: { pending, duplicate, rejected }, isOffline, isSyncing }: Pick<Props, "counts" | "isOffline" | "isSyncing">): Status[] {
  const some = (n: number, one: string, many: string, look: EstadoChip): Status[] => (n > 0 ? [{ key: n === 1 ? one : many, n, look }] : []);
  return [
    ...(isOffline ? [{ key: "estado.sinConexion", n: 0, look: "alerta" as const }] : []),
    ...some(pending, "escaner.pendiente1", "escaner.pendientes", "pendiente"),
    ...(pending === 0 && !isOffline ? [{ key: "escaner.alDia", n: 0, look: "listo" as const }] : []),
    ...some(duplicate, "escaner.doble1", "escaner.dobles", "ganado"),
    ...some(rejected, "escaner.rechazado1", "escaner.rechazados", "alerta"),
    ...(isSyncing ? [{ key: "escaner.sincronizando", n: 0, look: "neutro" as const }] : []),
  ];
}
