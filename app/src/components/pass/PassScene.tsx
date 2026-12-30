"use client";
// La credencial, en una escena. De noche, el QR adentro de la brújula y la isla dormida. Cuando la puerta la lee, amanece: el QR cae
// y es el puente por el que cruza la persona, y el número dice cuántas son con ella. Cada cosa que hace en el evento prende una luz
// del aro. El QR queda siempre a un toque, porque adentro sirve en las mesas.
//
// Acá solo se arma. Qué luces van prendidas y cuál es el botón lo dice day.ts; el orden de la llegada, useArrival.ts; y cómo se ve y
// se mueve cada cosa, pass.css.
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Big } from "@/components/scene/Big.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { NAME_ROOM } from "@/components/scene/big-name.ts";
import { Dial } from "@/components/scene/Dial.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { useBadge } from "@/components/badge/useBadge.ts";
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { useQr } from "@/components/evento/QrRotante.tsx";
import { pathOf, type PassPathData } from "@/components/world/path/stops.ts";
import { usePassDay } from "@/components/world/path/usePassDay.ts";
import { useT } from "@/i18n/client.tsx";
import type { DatosCredencial } from "@/lib/credencial-local.ts";
import { isStaffKind, kindLabelKey } from "@/lib/credential-kinds.ts";
import type { GuideStepId } from "@/lib/guia-muestra.ts";
import { lightCookie } from "@/lib/luz-credencial.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { Icon } from "@/world/icons.tsx";
import { defaultLook } from "@/world/templates.ts";
import type { OptionalPlaceId } from "@/world/types.ts";
import { besideName } from "./beside.ts";
import { doorLight, glowOf, guideLights, justEntered, pathLights, stepToDo } from "./day.ts";
import { FlipButton } from "./FlipButton.tsx";
import type { PosterSource } from "./midnight/PassMidnight.tsx";
import { PassAction } from "./PassAction.tsx";
import { PassFinale } from "./PassFinale.tsx";
import { PassNews } from "./PassNews.tsx";
import { PassPlate } from "./PassPlate.tsx";
import "./pass.css";
import "./pass-wide.css";
import { SponsorCoin } from "./SponsorCoin.tsx";
import { StepsList } from "./StepsList.tsx";
import { useActionFocus } from "./useActionFocus.ts";
import { useArrival } from "./useArrival.ts";
import { useFinale } from "./useFinale.ts";
import { useLights } from "./useLights.ts";
import { useCloseFollow, useLendPass, useSampleTour } from "./useSampleTour.ts";
import { useOwnCharacter } from "./wardrobe/OwnCharacter.tsx";
import { OwnPerson } from "./wardrobe/OwnPerson.tsx";

/** Las doce de fin de año: solo las baja quien está en un evento que cruza el año. Si no llegan a bajar no hay nada, y la credencial sigue igual. */
const Midnight = dynamic(() => import("./midnight/Apart.tsx").then((m) => m.MidnightApart, () => () => null), { ssr: false });

/** Si no se pudo leer la isla del evento, la credencial sale igual, con una isla sin nada más que su puerta. */
const NO_PLACES: readonly OptionalPlaceId[] = [];
const NO_PATH: PassPathData = { look: defaultLook(null), places: NO_PLACES, booths: null, team: null, vote: null, isOver: false };

export interface PassEvent {
  id: string;
  name: string;
  /** La zona horaria: la hora en que entró se dice como en el evento. */
  timezone: string;
  /** Solo si cruza el año nuevo, o si la dirección pide un ensayo (?ensayo=20): con esto salen las doce. */
  newYear?: {
    startsAt: string;
    endsAt: string | null;
    /** La ciudad, y nunca el lugar: en una casa es el domicilio de alguien. */
    place: string;
    rehearsal: string | null;
    /** La hora del servidor cuando armó la página, en milisegundos: la del celular puede estar corrida. */
    now: number;
  };
}

interface PassSceneProps {
  view: DatosCredencial;
  /** Su figura en grande, ya dibujada (GlowPerson). */
  figure: ReactNode;
  event: PassEvent;
  grant: LiveGrant;
  /** La clave del enlace. La copia guardada en el celular no la tiene. */
  accessKey?: string;
  /** Este navegador la dejó de noche, aunque la puerta ya la haya leído: amanece al abrirla. */
  opensAtNight?: boolean;
  /** En el evento de muestra, los pasos que este navegador ya vio prendidos. Sin eso, ninguno es nuevo. */
  litBefore?: readonly string[];
}

export function PassScene({ view, figure, event, grant, accessKey = "", opensAtNight = false, litBefore }: PassSceneProps) {
  const t = useT();
  const { name } = view.person;
  const { id: passId } = view.pass;
  const scene = useRef<HTMLDivElement>(null);
  const dial = useRef<HTMLDivElement>(null);
  const fountain = useRef<HTMLElement>(null);
  const { checkedIn, arrival, visit } = useEstadoCredencial();
  /** La moneda ya estaba. Si el auspicio pagó con la credencial cerrada, cae al abrirla: lo que dibuja el servidor todavía no la tiene. */
  const openedWithVisit = useRef(visit !== undefined && !opensAtNight && (litBefore?.includes("sponsor") ?? true));
  const [isAwake, setAwake] = useState(false);
  useEffect(() => setAwake(true), []);
  const { restaban } = useQr();
  const { look, places = NO_PLACES } = view.path ?? NO_PATH;
  const day = usePassDay(view.path ?? NO_PATH);
  const path = useMemo(() => pathOf(day), [day]);
  const tour = useSampleTour({ passId, accessKey });
  const own = useOwnCharacter();
  const leaveBy = useLendPass(tour !== null, { eventId: event.id, name, character: own?.code, grant, accessKey });
  const leave = (step: GuideStepId) => {
    leaveBy(step);
    if (step === "report") tour?.seeReport();
  };
  useCloseFollow(tour !== null && !tour.isOver, scene);

  const { phase, isUp, hasLanded, isNews, flip, keep } = useArrival({
    checkedIn,
    opensAtNight,
    dial,
    // En un evento de verdad, adentro, el QR se muestra en cada mesa: queda levantado.
    restsUp: tour === null && !day.isOver,
    crosses: () => tour !== null || justEntered(arrival?.at, Date.now()),
  });
  const seen = tour && litBefore ? tour.steps.flatMap(({ id }, i) => (litBefore.includes(id) ? [i] : [])) : undefined;
  const { lights, isCatchingUp } = useLights(tour ? guideLights(tour.steps) : view.path ? pathLights(path) : doorLight(checkedIn), hasLanded, seen);
  const finale = useFinale(Boolean(tour?.isOver) && phase === "inside" && !isCatchingUp);
  const isGlowing = finale.isOpen && !isUp;
  // La insignia tarda unos segundos. En el evento de muestra el final llega solo, así que se pide apenas entró; en uno de verdad, cuando
  // abre la credencial encendida.
  const badge = useBadge({ passId, accessKey, isWanted: checkedIn && (tour !== null || isGlowing), isShown: isGlowing });

  // Se llega desde el botón de la inscripción, que está al pie de otra pantalla: sin esto, la página se abría ya deslizada.
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, []);

  // Con qué luz queda, para la próxima vez que se abra. La copia guardada no tiene esa página.
  const lit = tour?.steps.filter((_, i) => lights[i] === "on").map(({ id }) => id);
  const light = accessKey && (phase === "night" || phase === "inside") ? lightCookie(passId, phase === "inside", lit) : null;
  useEffect(() => {
    if (light) document.cookie = light;
  }, [light]);

  // Las doce taparon la pantalla: al tocarlas vuelve la credencial con su QR a la vista, esté como esté
  const poster: PosterSource = useRef(null);
  const { open: openFinale, close: closeFinale } = finale;
  const showQr = useCallback(() => {
    closeFinale();
    if (!isUp) flip();
    window.scrollTo(0, 0);
  }, [closeFinale, isUp, flip]);

  const beside = useMemo(() => besideName(name), [name]);
  const isNight = phase === "night";
  /** Mientras llega no hay nada que tocar: el botón de lo que sigue aparece cuando ya pisó. */
  const isArriving = checkedIn && !hasLanded;
  const { inside = 0, waiting = 0, place = null } = arrival ?? {};
  /** Quienes ya estaban, sin contarla. */
  const others = place === null ? inside : place - 1;
  const lead = t(place === 1 ? "pase.primera" : "pase.somos");
  /** Su entrada, apenas la red la confirma. */
  const proof = arrival?.txUrl && (
    <a className="pass-proof" href={arrival.txUrl} target="_blank" rel="noopener noreferrer" aria-label={t("pase.enStellar.aria")}>
      <Icon name="check" />
      {t("pase.enStellar")}
    </a>
  );
  const role = isStaffKind(view.kind) ? t(kindLabelKey(view.kind)) : undefined;
  const isAtDoor = tour === null && isNight && !day.isOver;
  /** El auspicio está contando su visita: mientras tanto, la fuente late. */
  const isCounting = hasLanded && tour?.steps.some(({ status }) => status === "counting");

  const step = tour && stepToDo(tour.steps);
  const ballotId = tour === null && checkedIn && day.vote?.progress === "open" ? day.vote.ballotId : undefined;
  // En un evento de verdad, mirando la isla, lo que queda por hacer es mostrarla.
  const canShare = tour === null && accessKey !== "" && !isUp && hasLanded;
  const hasAction = !isArriving && !isGlowing && (step || ballotId || canShare);
  useActionFocus(scene, hasAction ? (step?.id ?? ballotId ?? "share") : null);

  // La isla son cientos de piezas: se arma de nuevo solo si cambió algo de ella, y no con cada paso de la llegada.
  const isle = useMemo(
    () => <FlatMap look={look} places={places} inside={others} waiting={waiting} open={!isNight} />,
    [look, places, others, waiting, isNight],
  );

  return (
    <div ref={scene} id="guia" tabIndex={-1} className="pass" {...beside} data-phase={phase} data-landed={hasLanded || undefined} data-qr={isUp ? "up" : "down"} data-glowing={isGlowing || undefined}>
      <Scene
        tone={isNight ? "night" : "dawn"}
        look={look}
        label={t("evento.credencial.titulo")}
        isle={
          <>
            {isle}
            <i ref={fountain} className="pass-fountain" data-busy={isCounting || undefined} />
          </>
        }
        action={hasAction && <PassAction step={step} table={tour?.table} ballotId={ballotId} onLeave={leave} onShare={canShare ? () => (keep(), openFinale()) : undefined} />}
      >
        <SceneBar event={event.name} aside={isNight && others > 0 && t("pase.adentro", { n: others })} />
        <div ref={dial} className="pass-dial">
          <Dial lights={lights} needle="renew" secondsLeft={restaban ?? undefined} />
        </div>
        <div className="pass-who">
          <BigName {...NAME_ROOM}>
            {name}
          </BigName>
          {isAtDoor && <p className="pass-line over-isle">{t("pase.puerta")}</p>}
          {hasLanded && place !== null && (
            <p className="pass-line over-isle">
              {lead} <b data-dato>{place}</b>
            </p>
          )}
        </div>
        <PassPlate isUp={isUp} />
        {role && <p className="pass-role">{role}</p>}
        {place !== null && !isUp && <Big className="pass-count" value={hasLanded ? place : others} lead={<span className="over-isle">{hasLanded ? lead : t("pase.yaHay")}</span>} foot={hasLanded && proof} />}
        <div className="pass-me">
          <i className="pass-burst" />
          <OwnPerson figure={figure} glow={glowOf(lights)} hasArrived={isNews} isBusy={phase === "dawn" || phase === "crossing"} />
          {visit && phase === "inside" && (isAwake || openedWithVisit.current) && <SponsorCoin visit={visit} isNew={!openedWithVisit.current} fountain={fountain} onLeave={() => leave("sponsor")} />}
        </div>
        <h1 className="pass-tag" data-dato style={{ "--letters": name.length } as CSSProperties}>
          {name}
        </h1>
        {isGlowing && <PassFinale view={view} event={event} day={day} look={look} places={places} others={others} role={role} isComplete={Boolean(tour?.isOver)} accessKey={accessKey} badge={badge} poster={event.newYear && poster} />}
        {(phase === "crossing" || phase === "inside") && <FlipButton isUp={isUp} isReady={phase === "inside"} onFlip={() => (closeFinale(), flip())} />}
        {tour && <StepsList tour={tour} lights={lights} />}
        <PassNews hasArrived={isNews} place={place} isPaid={hasLanded && !openedWithVisit.current} />
      </Scene>
      {event.newYear && (
        <Midnight passId={passId} name={name} character={own ? own.code : (view.person.character ?? null)} event={event} newYear={event.newYear} isSample={tour !== null} isInside={phase === "inside"} entered={inside} poster={poster} onLeave={showQr} />
      )}
    </div>
  );
}
