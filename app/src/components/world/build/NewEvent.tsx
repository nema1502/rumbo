"use client";
// Armar un evento nuevo: primero qué tipo, y después su isla, en la misma página y sin haber entrado. Hasta que se publica o
// se guarda no hay nada en el servidor: lo que se arma vive en esta pestaña.
import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useT } from "@/i18n/client.tsx";
import { TEMPLATES, type TemplateId } from "@/lib/plantillas.ts";
import type { CreateQuota } from "@/server/organizador.ts";
import { Icon } from "@/world/icons.tsx";
import { proposePlan } from "@/world/plan.ts";
import type { SaveError } from "@/world/saving.ts";
import { TEMPLATE_WORLDS } from "@/world/templates.ts";
import type { WorldPlan } from "@/world/types.ts";
import { BuildStage, type BuildSettings } from "./BuildStage.tsx";
import { ChooseEvent } from "./ChooseEvent.tsx";
import { WakingStage } from "./WakingStage.tsx";
import { buildHref, detailsHref, signInHref, templateIn } from "./address.ts";
import { problemOf, type SaveIsland, type SaveNext } from "./saving.ts";
import { NEW_EVENT, forgetPlan, recallPlan, rememberPlan } from "./tab-memory.ts";
import { useIsAwake } from "./useIsAwake.ts";

/** La acción del servidor que crea el evento con la isla entera. Si sale bien no contesta: lleva a la página que sigue. */
export type CreateIsland = (plan: WorldPlan, next: SaveNext, key?: string) => Promise<{ error: SaveError; quota?: Extract<CreateQuota, { ok: false }> }>;

interface NewEventProps {
  /** El tipo de evento que trae la dirección, o null para elegirlo. */
  template: TemplateId | null;
  /** Lo que esa cuenta suele poner, o nada si es la primera vez. */
  organizer: string;
  settings: Omit<BuildSettings, "lastsMs" | "signInHref" | "fixed"> & { hasAccounts: boolean };
  create: CreateIsland;
}

const HOUR_MS = 3600_000;

export function NewEvent({ template: asked, organizer, settings, create }: NewEventProps) {
  const t = useT();
  const isAwake = useIsAwake();
  const [template, goTo] = useTemplateInAddress(asked);
  const title = useFocusOnChange(template);
  const remember = useCallback((plan: WorldPlan) => rememberPlan(NEW_EVENT, plan), []);
  const kept = isAwake ? recallPlan(NEW_EVENT) : null;

  if (!template) {
    const start = (chosen: TemplateId) => {
      forgetPlan(NEW_EVENT);
      goTo(chosen);
    };
    return <ChooseEvent title={title} kept={kept} onChoose={start} onResume={() => kept && goTo(kept.template)} />;
  }
  if (!isAwake) return <WakingStage look={{ ...TEMPLATE_WORLDS[template].look, logoUrl: null }} formHref={detailsHref(template)} />;

  const save: SaveIsland = async (plan, next, key) => {
    // Si sale bien, la isla ya es un evento y en la pestaña sobra. Si no, sigue ahí para cuando se vuelva de entrar.
    forgetPlan(NEW_EVENT);
    try {
      const refused = await create(plan, next, key);
      remember(plan);
      return problemOf(t, refused);
    } catch (error) {
      // Irse a la página que sigue también llega como un error: ese es de Next.
      unstable_rethrow(error);
      remember(plan);
      return problemOf(t, { error: "general" });
    }
  };

  const { hasAccounts, ...shared } = settings;
  const { days, hours } = TEMPLATES[template];
  const isKept = kept?.template === template;
  return (
    <BuildStage
      key={template}
      title={title}
      initial={isKept ? withOrganizer(kept, organizer) : proposePlan(template, { t, city: settings.cities[0], organizer, today: new Date(settings.today), without: settings.without })}
      greeting={isKept ? { kind: "restored" } : null}
      isShow={!isKept}
      settings={{ ...shared, fixed: [], lastsMs: ((days - 1) * 24 + hours) * HOUR_MS, signInHref: hasAccounts ? signInHref(buildHref(template)) : null }}
      back={
        <button type="button" className="build-round" aria-label={t("mundo.armar.volver")} title={t("mundo.armar.volver")} onClick={() => goTo(null)}>
          <Icon name="back" />
        </button>
      }
      save={save}
      onChange={remember}
    />
  );
}

/** Quien armó su isla sin haber entrado vuelve con su cuenta: ahí ya se sabe quién organiza. */
function withOrganizer(plan: WorldPlan, organizer: string): WorldPlan {
  return plan.organizer ? plan : { ...plan, organizer };
}

/** Al pasar de elegir a armar, o al revés, lo que tenía el foco ya no está: lo recibe el título de lo que se ve ahora. */
function useFocusOnChange(template: TemplateId | null): RefObject<HTMLHeadingElement | null> {
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(template);
  useEffect(() => {
    if (shown.current !== template) title.current?.focus({ preventScroll: true });
    shown.current = template;
  }, [template]);
  return title;
}

/** El tipo elegido va en la dirección: "atrás" vuelve a las seis islas en vez de salir de la página. */
function useTemplateInAddress(asked: TemplateId | null): [TemplateId | null, (next: TemplateId | null) => void] {
  const [template, setTemplate] = useState(asked);
  useEffect(() => {
    const follow = () => setTemplate(templateIn(location.search));
    addEventListener("popstate", follow);
    return () => removeEventListener("popstate", follow);
  }, []);
  const goTo = (next: TemplateId | null) => {
    history.pushState(null, "", buildHref(next));
    setTemplate(next);
  };
  return [template, goTo];
}
