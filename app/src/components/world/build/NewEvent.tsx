"use client";
// Armar un evento nuevo: primero qué tipo, y después su isla, en la misma página y sin haber entrado. Hasta que se publica o
// se guarda no hay nada en el servidor: lo que se arma vive en esta pestaña, una isla por tipo de evento.
import { unstable_rethrow } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { TEMPLATES, TEMPLATE_IDS, type TemplateId } from "@/lib/plantillas.ts";
import { DEFAULT_TIME_ZONE } from "@/lib/zona.ts";
import type { QuotaReached } from "@/server/kit/crear-evento.ts";
import { Icon } from "@/world/icons.tsx";
import { proposePlan } from "@/world/plan.ts";
import type { SaveError, SaveNext } from "@/world/saving.ts";
import { TEMPLATE_WORLDS, defaultLook } from "@/world/templates.ts";
import type { WorldPlan } from "@/world/types.ts";
import { BuildStage, type BuildSettings } from "./BuildStage.tsx";
import { ChooseEvent } from "./ChooseEvent.tsx";
import { WakingStage } from "./WakingStage.tsx";
import { newFormHref, newIslandHref, signInHref, templateIn } from "./address.ts";
import { zoneOf } from "./cities.ts";
import { problemOf, type SaveIsland } from "./saving.ts";
import { inLanguage } from "./state.ts";
import { forgetPlan, newEventSlot, recallPlan, rememberPlan } from "./tab-memory.ts";
import { useIsAwake } from "./useIsAwake.ts";

/** La acción del servidor que crea el evento con la isla entera. Si sale bien no contesta: lleva a la página que sigue. */
export type CreateIsland = (plan: WorldPlan, next: SaveNext, key?: string) => Promise<{ error: SaveError; quota?: QuotaReached }>;

interface NewEventProps {
  /** El tipo de evento que trae la dirección, o null para elegirlo. */
  template: TemplateId | null;
  /** Lo que esa cuenta suele poner, o nada si es la primera vez. */
  organizer: string;
  settings: Omit<BuildSettings, "lastsMs" | "signInHref" | "fixed"> & { hasAccounts: boolean };
  create: CreateIsland;
}

const HOUR_MS = 3600_000;

/** La hora de cada ciudad, contando con que quien arma suele estar en ella. */
const zoneFor = (city: string): string => zoneOf(city, Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE);

export function NewEvent({ template: asked, ...rest }: NewEventProps) {
  const t = useT();
  const isAwake = useIsAwake();
  const [template, goTo] = useTemplateInAddress(asked);
  const title = useFocusOnChange(template);
  if (!template) return <ChooseEvent title={title} kept={isAwake ? keptIslands() : {}} without={rest.settings.without} onChoose={goTo} />;
  if (!isAwake) {
    const plan = { hour: TEMPLATE_WORLDS[template].hour, look: defaultLook(template) };
    return <WakingStage name={t(TEMPLATES[template].nameKey)} plan={plan} retryHref={newIslandHref(template)} formHref={newFormHref(template)} />;
  }
  // Una isla por tipo: al pasar de uno a otro se empieza de nuevo, con lo suyo.
  return <NewIsland key={template} template={template} title={title} onBack={() => goTo(null)} {...rest} />;
}

interface NewIslandProps extends Omit<NewEventProps, "template"> {
  template: TemplateId;
  title: RefObject<HTMLHeadingElement | null>;
  onBack(): void;
}

function NewIsland({ template, organizer, settings, create, title, onBack }: NewIslandProps) {
  const t = useT();
  const lang = useLang();
  const slot = useMemo(() => newEventSlot(template), [template]);
  const remember = useCallback((plan: WorldPlan) => rememberPlan(slot, plan), [slot]);
  const { hasAccounts, ...shared } = settings;
  const { cities, today, without } = settings;
  // Se decide al abrir: lo que se guarda después es de esta misma isla.
  const [start] = useState(() => {
    const [city] = cities;
    const fresh = proposePlan(template, { t, city, timezone: zoneFor(city), organizer, today: new Date(today), without });
    const kept = recallPlan(slot);
    return { fresh, plan: kept ? withOrganizer(inLanguage(kept, lang), organizer) : fresh, isKept: kept !== null };
  });

  const save: SaveIsland = async (plan, next, key) => {
    // Si sale bien, la isla ya es un evento y en la pestaña sobra. Si no, sigue ahí para cuando se vuelva de entrar.
    forgetPlan(slot);
    try {
      const refused = await create(plan, next, key);
      remember(plan);
      return problemOf(t, refused);
    } catch (failure) {
      // Irse a la página que sigue también llega como un error: ese es de Next.
      unstable_rethrow(failure);
      remember(plan);
      return problemOf(t, { error: "general" });
    }
  };

  const { days, hours } = TEMPLATES[template];
  return (
    <BuildStage
      title={title}
      initial={start.plan}
      greeting={start.isKept ? { kind: "restored", undo: start.fresh } : null}
      isShow={!start.isKept}
      settings={{ ...shared, fixed: [], lastsMs: ((days - 1) * 24 + hours) * HOUR_MS, signInHref: hasAccounts ? signInHref(newIslandHref(template)) : null }}
      zoneFor={zoneFor}
      back={
        <button type="button" className="build-round" aria-label={t("mundo.armar.volver")} title={t("mundo.armar.volver")} onClick={onBack}>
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

/** Las que quedaron a medio armar en esta pestaña. */
function keptIslands(): Partial<Record<TemplateId, WorldPlan>> {
  return Object.fromEntries(TEMPLATE_IDS.flatMap((id) => {
    const plan = recallPlan(newEventSlot(id));
    return plan ? [[id, plan]] : [];
  }));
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
    // Al volver con "atrás" desde otra página, el navegador muestra la que guardó el servidor, que no sabe qué se había elegido:
    // manda la dirección. Sin esto se veían las seis islas y parecía que la propia se había perdido.
    follow();
    addEventListener("popstate", follow);
    return () => removeEventListener("popstate", follow);
  }, []);
  const goTo = (next: TemplateId | null) => {
    history.pushState(null, "", newIslandHref(next));
    setTemplate(next);
  };
  return [template, goTo];
}
