"use client";
// La pantalla donde se arma un evento: la isla en el medio y, alrededor, lo poco que hay que tocar. Acá se junta todo, y cada
// cosa está en su archivo: qué pasa con cada toque (state.ts), dónde va cada panel (build.css) y cómo se dibuja la isla
// (src/world/World.tsx).
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, useTransition, type ReactNode, type Ref } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { TEMPLATES } from "@/lib/plantillas.ts";
import { hourOf } from "@/world/plan.ts";
import type { SaveNext } from "@/world/saving.ts";
import { PLACE_IDS, type OptionalPlaceId, type PlaceId, type Sight, type WorldPlan } from "@/world/types.ts";
import { World, panelLight } from "@/world/World.tsx";
import { ActionBar } from "./ActionBar.tsx";
import { useBackToClose } from "./back-stack.ts";
import { Compass } from "./Compass.tsx";
import { EventHead } from "./EventHead.tsx";
import { LookButton, PassButton } from "./LookButton.tsx";
import { Modal } from "./Modal.tsx";
import { NoticeBar } from "./NoticeBar.tsx";
import { Tray } from "./Tray.tsx";
import { OpenCard } from "./cards/OpenCard.tsx";
import { placesSentence } from "./place-text.ts";
import type { QrDrawing } from "./sample-qr.ts";
import { ASKED_BY, type SaveIsland, type SaveProblem } from "./saving.ts";
import { nextSuggestion, openBuild, reduceBuild, type BuildAction, type BuildRules, type BuildState, type CardId, type Notice } from "./state.ts";
import { useFocusCare } from "./useFocusCare.ts";
import { useFreeFrame } from "./useFreeFrame.ts";
import { useLanding } from "./useLanding.ts";
import "./build.css";
import "./cards/cards.css";

const PassPreview = lazy(() => import("./PassPreview.tsx").then(({ PassPreview }) => ({ default: PassPreview })));
const ProblemDialog = lazy(() => import("./ProblemDialog.tsx").then(({ ProblemDialog }) => ({ default: ProblemDialog })));

/** Al cambiar de diálogo, el nuevo tiene que recordar el botón original, no la cruz del que se va. */
function WaitingDialog({ onClose }: { onClose(): void }) {
  const t = useT();
  const opener = useRef<Element | null>(null);
  useLayoutEffect(() => {
    opener.current ??= document.activeElement;
  }, []);
  // Recién al desmontarse el diálogo deja de bloquear el foco del resto de la página.
  useEffect(() => {
    const button = opener.current;
    return () => {
      if (button instanceof HTMLElement) button.focus({ preventScroll: true });
    };
  }, []);
  return (
    <Modal title={t("mundo.armar.unMomento")} onClose={onClose}>
      <progress aria-label={t("mundo.armar.unMomento")} />
    </Modal>
  );
}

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
  /** Si se ofrece escribir la clave de la casa. */
  takesKey: boolean;
}

interface BuildStageProps extends Pick<BuildRules, "zoneFor"> {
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

/** Qué se mira de cerca con cada ficha abierta: su lugar, o la bandera mientras se la elige. */
function sightOf(card: CardId | null): Sight | null {
  if (card === "look") return "flag";
  return PLACE_IDS.find((id) => id === card) ?? null;
}

export function BuildStage(props: BuildStageProps) {
  const { title, initial, greeting = null, firstProblem = null, isShow, settings, zoneFor, back, save, onChange } = props;
  const t = useT();
  const lang = useLang();
  const reduce = (before: BuildState, action: BuildAction) => reduceBuild(before, action, { t, zoneFor, ...settings });
  const [state, dispatch] = useReducer(reduce, initial, (plan) => openBuild(plan, greeting));
  const { plan, card, notice } = state;
  const { template, look, places } = plan;

  const stage = useRef<HTMLDivElement>(null);
  const [hole, frame] = useFreeFrame();
  const [isSettled, setSettled] = useState(false);
  const landed = useLanding(places, isShow, isSettled);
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
      if (!found) dispatch({ type: "saved" });
      setProblem(field ? null : found);
    });
  };

  const closeCard = () => dispatch({ type: "closeCard" });
  const closeWindow = () => {
    setPassOpen(false);
    setProblem(null);
  };
  useBackToClose(card !== null, closeCard);
  useBackToClose(isPassOpen || problem !== null, closeWindow);

  const tapPlace = useCallback((id: PlaceId) => dispatch({ type: "tapPlace", id }), []);
  const light = panelLight(look.theme, hourOf(plan));
  const passButton = <PassButton look={look} qr={settings.qr} onOpen={() => setPassOpen(true)} />;
  return (
    <div
      className="build"
      ref={stage}
      data-light={light}
      data-page-light={light}
      data-card={card ?? undefined}
      onKeyDown={(event) => event.key === "Escape" && closeCard()}
    >
      <h1 className="oculto-visual" ref={title} tabIndex={-1}>
        {t("mundo.armar.isla", { tipo: t(TEMPLATES[template].nameKey) })}
      </h1>
      <EventHead plan={plan} card={card} back={back} isNameAsked={notice?.kind === "missing" && notice.field === "name"} dispatch={dispatch} />
      <OpenCard state={state} settings={settings} dispatch={dispatch} onSave={saveAnd} />
      <div className="build-hole" ref={hole} />
      <Compass plan={plan} suggestion={nextSuggestion(state, settings)} onAdd={tapPlace} />
      <div className="build-side">
        {passButton}
        <LookButton look={look} isOpen={card === "look"} onOpen={() => dispatch({ type: "openCard", card: "look" })} />
      </div>
      <NoticeBar notice={notice} template={template} dispatch={dispatch} />
      <div className="build-bottom">
        <Tray plan={plan} card={card} without={settings.without} dispatch={dispatch} />
        <ActionBar isMoreOpen={card === "more"} isSaving={isSaving} onMore={() => dispatch({ type: "openCard", card: "more" })} onPublish={() => saveAnd("publish")}>
          {passButton}
        </ActionBar>
      </div>
      {/* La isla va última: con el teclado se llega primero a la bandeja, que tiene lo mismo. Se dibuja atrás de todo. */}
      <World
        mode="build"
        name={plan.name}
        template={template}
        city={plan.city}
        look={look}
        capacity={plan.capacity}
        hour={hourOf(plan)}
        places={landed}
        options={plan.options}
        frame={frame}
        selected={sightOf(card)}
        label={t("mundo.armar.dibujo", { evento: plan.name, lugares: placesSentence(t, lang, template, ["gate", ...places]) })}
        onPlace={tapPlace}
        onSettled={() => setSettled(true)}
      />
      {isPassOpen && (
        <Modal title={t("mundo.armar.pase.titulo")} onClose={closeWindow} isBare>
          <Suspense fallback={<progress aria-label={t("mundo.armar.unMomento")} />}>
            <PassPreview plan={plan} qr={settings.qr} />
          </Suspense>
        </Modal>
      )}
      {problem && (
        <Suspense fallback={<WaitingDialog onClose={closeWindow} />}>
          <ProblemDialog problem={problem} settings={settings} isSaving={isSaving} onKey={(key) => saveAnd(wanted.current, key)} onClose={closeWindow} />
        </Suspense>
      )}
    </div>
  );
}
