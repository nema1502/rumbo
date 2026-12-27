"use client";
// La pantalla donde se arma un evento: la isla en el medio y, alrededor, lo poco que hay que tocar. Acá se junta todo, y cada
// cosa está en su archivo: qué pasa con cada toque (state.ts), dónde va cada panel (build.css) y cómo se dibuja la isla
// (src/world/World.tsx).
import { useCallback, useEffect, useReducer, useRef, useState, useTransition, type ReactNode, type Ref } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { TEMPLATES } from "@/lib/plantillas.ts";
import { hourOf } from "@/world/plan.ts";
import type { SaveNext } from "@/world/saving.ts";
import { PLACE_IDS, type OptionalPlaceId, type PlaceId, type WorldPlan } from "@/world/types.ts";
import { World } from "@/world/World.tsx";
import { ActionBar } from "./ActionBar.tsx";
import { Compass } from "./Compass.tsx";
import { EventHead } from "./EventHead.tsx";
import { LookButton } from "./LookButton.tsx";
import { Modal } from "./Modal.tsx";
import { NoticeBar } from "./NoticeBar.tsx";
import { PassPreview } from "./PassPreview.tsx";
import { ProblemDialog } from "./ProblemDialog.tsx";
import { Tray } from "./Tray.tsx";
import { OpenCard } from "./cards/OpenCard.tsx";
import { placesSentence } from "./place-text.ts";
import type { QrDrawing } from "./sample-qr.ts";
import { ASKED_BY, type SaveIsland, type SaveProblem } from "./saving.ts";
import { nextSuggestion, openBuild, reduceBuild, type BuildAction, type BuildState, type Notice } from "./state.ts";
import { useFocusCare } from "./useFocusCare.ts";
import { useFreeFrame } from "./useFreeFrame.ts";
import { useLanding } from "./useLanding.ts";
import "./build.css";
import "./cards/cards.css";

/** Lo que no cambia mientras se arma. Lo prepara la página, en el servidor. */
export interface BuildSettings {
  /** Hoy, en ISO: desde acá se proponen las fechas. */
  today: string;
  cities: readonly string[];
  qr: QrDrawing;
  /** Los lugares que este servidor no puede cumplir, y los que ya no se pueden sacar. */
  without: readonly OptionalPlaceId[];
  fixed: readonly OptionalPlaceId[];
  /** Cuánto dura el evento, en milisegundos, o null si no se sabe. */
  lastsMs: number | null;
  /** A dónde se entra con la cuenta y de vuelta acá, o null donde no hay cuentas. */
  signInHref: string | null;
  /** Si en vez de una cuenta sirve la clave de la casa. */
  takesKey: boolean;
}

interface BuildStageProps {
  /** El título, que solo se escucha: recibe el foco cuando se llega desde otra parte de la misma página. */
  title?: Ref<HTMLHeadingElement>;
  initial: WorldPlan;
  /** Algo para decir al abrir: que la isla está como se la dejó, por ejemplo. */
  greeting?: Notice | null;
  /** Algo que ya no se pudo hacer antes de llegar acá. */
  firstProblem?: SaveProblem | null;
  /** Si al abrir los lugares caen de a uno. */
  isShow: boolean;
  settings: BuildSettings;
  /** De vuelta a donde se estaba: a elegir otro tipo de evento, o a la lista de eventos. */
  back: ReactNode;
  save: SaveIsland;
  /** Cada cambio, para que la pestaña lo recuerde. */
  onChange(plan: WorldPlan): void;
}

export function BuildStage(props: BuildStageProps) {
  const { title, initial, greeting = null, firstProblem = null, isShow, settings, back, save, onChange } = props;
  const t = useT();
  const lang = useLang();
  const reduce = (before: BuildState, action: BuildAction) => reduceBuild(before, action, { t, ...settings });
  const [state, dispatch] = useReducer(reduce, initial, (plan) => openBuild(plan, greeting));
  const { plan, card, notice } = state;
  const { template, look, places } = plan;

  const stage = useRef<HTMLDivElement>(null);
  const [hole, frame] = useFreeFrame();
  const landed = useLanding(places, isShow);
  useFocusCare(stage, card, notice);
  useEffect(() => {
    if (plan !== initial) onChange(plan);
  }, [plan, initial, onChange]);

  const [isPassOpen, setPassOpen] = useState(false);
  const [problem, setProblem] = useState(firstProblem);
  const [isSaving, startSaving] = useTransition();
  /** Lo que se quiso hacer: después de escribir la clave se sigue desde ahí. */
  const wanted = useRef<SaveNext>("publish");
  const saveAnd = (next: SaveNext, key?: string) => {
    if (isSaving) return;
    wanted.current = next;
    startSaving(async () => {
      const found = await save(plan, next, key);
      const field = found && ASKED_BY[found.error];
      if (field) dispatch({ type: "askFor", field });
      if (!found) dispatch({ type: "tell", notice: { kind: "saved" } });
      setProblem(field ? null : found);
    });
  };

  const tapPlace = useCallback((id: PlaceId) => dispatch({ type: "tapPlace", id }), []);
  return (
    <div className="build" ref={stage} data-card={card ?? undefined} onKeyDown={(event) => event.key === "Escape" && dispatch({ type: "closeCard" })}>
      <h1 className="oculto-visual" ref={title} tabIndex={-1}>
        {t("mundo.armar.isla", { tipo: t(TEMPLATES[template].nameKey) })}
      </h1>
      <EventHead plan={plan} card={card} back={back} isNameAsked={notice?.kind === "missing" && notice.field === "name"} dispatch={dispatch} />
      <NoticeBar notice={notice} template={template} dispatch={dispatch} />
      <OpenCard state={state} settings={settings} dispatch={dispatch} onSave={saveAnd} />
      <div className="build-hole" ref={hole} />
      <Compass plan={plan} suggestion={nextSuggestion(state, settings)} onAdd={tapPlace} />
      <div className="build-side">
        <PassPreview plan={plan} qr={settings.qr} isTitled />
        <LookButton look={look} isOpen={card === "look"} onOpen={() => dispatch({ type: "openCard", card: "look" })} />
      </div>
      <div className="build-bottom">
        <Tray plan={plan} card={card} without={settings.without} dispatch={dispatch} />
        <ActionBar
          isMoreOpen={card === "more"}
          isSaving={isSaving}
          onMore={() => dispatch({ type: "openCard", card: "more" })}
          onSeePass={() => setPassOpen(true)}
          onPublish={() => saveAnd("publish")}
        />
      </div>
      {/* La isla va última: con el teclado se llega primero a la bandeja, que tiene lo mismo. Se dibuja atrás de todo. */}
      <World
        mode="build"
        name={plan.name}
        city={plan.city}
        look={look}
        capacity={plan.capacity}
        hour={hourOf(plan)}
        places={landed}
        options={plan.options}
        frame={frame}
        selected={PLACE_IDS.find((id) => id === card) ?? null}
        label={t("mundo.armar.dibujo", { evento: plan.name, lugares: placesSentence(t, lang, template, ["gate", ...places]) })}
        onPlace={tapPlace}
      />
      {isPassOpen && (
        <Modal title={t("mundo.armar.pase.titulo")} onClose={() => setPassOpen(false)}>
          <PassPreview plan={plan} qr={settings.qr} />
        </Modal>
      )}
      {problem && (
        <ProblemDialog
          problem={problem}
          settings={settings}
          isSaving={isSaving}
          onKey={(key) => saveAnd(wanted.current, key)}
          onClose={() => setProblem(null)}
        />
      )}
    </div>
  );
}
