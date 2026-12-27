"use client";
// Un borrador que ya está guardado, abierto otra vez como isla. Se arma igual que uno nuevo; al guardar viaja con su huella,
// para no pisar lo que haya cambiado otra persona del equipo.
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import type { SaveError } from "@/world/saving.ts";
import type { WorldPlan } from "@/world/types.ts";
import { BuildStage, type BuildSettings } from "./BuildStage.tsx";
import { WakingStage } from "./WakingStage.tsx";
import { problemOf, type SaveIsland } from "./saving.ts";
import type { Notice } from "./state.ts";
import { forgetPlan, recallPlan, rememberPlan } from "./tab-memory.ts";
import { useIsAwake } from "./useIsAwake.ts";

/** Lo que contesta el servidor al guardar un borrador: su huella nueva, o por qué no se pudo. */
type KeptIsland = { ok: true; island: { version: string } } | { ok: false; error: SaveError };
/** La acción que lo guarda. Si se pidió publicar y salió bien no contesta: lleva a la página que sigue. */
export type KeepIsland = (eventId: string, version: string, plan: WorldPlan, publish: boolean) => Promise<KeptIsland>;

interface EditEventProps {
  eventId: string;
  /** La huella del borrador como se abrió. */
  version: string;
  plan: WorldPlan;
  greeting: Notice | null;
  /** Lo que no se pudo guardar al crearlo: el evento está, y se sigue desde acá. */
  error: SaveError | null;
  settings: BuildSettings;
  /** El formulario de siempre, con todos los detalles. */
  formHref: string;
  /** La lista de eventos, para volver, o null si se entró con la clave de este. */
  listHref: string | null;
  keep: KeepIsland;
}

export function EditEvent({ eventId, version: opened, plan, greeting, error, settings, formHref, listHref, keep }: EditEventProps) {
  const t = useT();
  const isAwake = useIsAwake();
  const [version, setVersion] = useState(opened);
  const remember = useCallback((now: WorldPlan) => rememberPlan({ event: eventId, base: version }, now), [eventId, version]);
  if (!isAwake) return <WakingStage look={plan.look} formHref={formHref} />;

  const save: SaveIsland = async (now, next) => {
    try {
      const saved = await keep(eventId, version, now, next === "publish");
      if (!saved.ok) return problemOf(t, saved);
      forgetPlan({ event: eventId, base: version });
      setVersion(saved.island.version);
      if (next === "details") location.assign(formHref);
      return null;
    } catch (failure) {
      // Irse a publicar también llega como un error: ese es de Next.
      unstable_rethrow(failure);
      return problemOf(t, { error: "general" });
    }
  };

  const kept = recallPlan({ event: eventId, base: opened });
  return (
    <BuildStage
      initial={kept ?? plan}
      greeting={kept ? { kind: "restored" } : greeting}
      firstProblem={error && problemOf(t, { error })}
      isShow={!kept}
      settings={settings}
      back={
        listHref && (
          <Link className="build-round" href={listHref} aria-label={t("panel.cuenta.misEventos")} title={t("panel.cuenta.misEventos")}>
            <Icon name="back" />
          </Link>
        )
      }
      save={save}
      onChange={remember}
    />
  );
}
