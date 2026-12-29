"use client";
// Un borrador que ya está guardado, abierto otra vez como isla. Se arma igual que uno nuevo; al guardar viaja con su huella,
// para no pisar lo que haya cambiado otra persona del equipo.
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useCallback, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import { hourOf, nextDateLike } from "@/world/plan.ts";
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
  /** Su fecha ya pasó: así no se puede publicar, y se propone la que sigue. */
  isPast: boolean;
  greeting: Notice | null;
  /** Lo que no se pudo guardar al crearlo: el evento está, y se sigue desde acá. */
  error: SaveError | null;
  settings: BuildSettings;
  /** Este borrador, como isla, y el formulario de siempre, con todos los detalles. */
  href: string;
  formHref: string;
  /** La lista de eventos, para volver, o null si se entró con la clave de este. */
  listHref: string | null;
  keep: KeepIsland;
}

export function EditEvent(props: EditEventProps) {
  const { plan, href, formHref } = props;
  return useIsAwake() ? <DraftIsland {...props} /> : <WakingStage name={plan.name} plan={{ look: plan.look, hour: hourOf(plan) }} retryHref={href} formHref={formHref} />;
}

function DraftIsland({ eventId, version: opened, plan, isPast, greeting, error, settings, formHref, listHref, keep }: EditEventProps) {
  const t = useT();
  const [version, setVersion] = useState(opened);
  const remember = useCallback((now: WorldPlan) => rememberPlan({ event: eventId, base: version }, now), [eventId, version]);
  // Se decide al abrir: lo que se guarda después es de esta misma isla.
  const [start] = useState((): { plan: WorldPlan; greeting: Notice | null; isKept: boolean } => {
    const kept = recallPlan({ event: eventId, base: opened });
    if (kept) return { plan: kept, greeting: { kind: "restored" }, isKept: true };
    if (!isPast) return { plan, greeting, isKept: false };
    const startsAtLocal = nextDateLike(plan.startsAtLocal, new Date(settings.today));
    return { plan: { ...plan, startsAtLocal }, greeting: { kind: "missing", field: "date" }, isKept: false };
  });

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

  return (
    <BuildStage
      initial={start.plan}
      greeting={start.greeting}
      firstProblem={error && problemOf(t, { error })}
      isShow={!start.isKept}
      settings={settings}
      // La zona de un evento guardado ya no cambia.
      zoneFor={null}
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
