"use client";
// El evento de muestra. Inscribirse es elegir a tu personaje: el nombre viene inventado, el dado da otro, y el botón lleva derecho a la
// credencial. No se escribe nada.
import { startTransition, useActionState, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { jump, tick } from "@/components/aura/camera.ts";
import { Dial } from "@/components/aura/Dial.tsx";
import { Person } from "@/components/aura/Person.tsx";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import { Why } from "@/components/aura/Why.tsx";
import { useLastPass } from "@/components/evento/VolverACredencial.tsx";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { passHref } from "@/lib/credencial-prestada.ts";
import { SAMPLE_NAMES, sampleEmail, sampleName } from "@/lib/nombres-muestra.ts";
import type { WorldLook } from "@/world/types.ts";
import { Dice } from "./Dice.tsx";
import { Headline, type EventHeadline } from "./EventScene.tsx";
import { WaitingScene } from "./WaitingScene.tsx";
import "./entry.css";

export interface SampleTicket {
  id: string;
  name: string;
  /** "Gratis" o "10 USDC de prueba". */
  price: string;
  isFree: boolean;
}

interface SampleSceneProps {
  eventId: string;
  slug: string;
  tone: SceneTone;
  look: WorldLook;
  headline: EventHeadline;
  /** La isla con su gente, y la misma dormida, para la espera. */
  isle: ReactNode;
  asleep: ReactNode;
  tickets: readonly SampleTicket[];
  /** Con qué personaje se empieza: lo elige el servidor, así la página no cambia al terminar de cargar. */
  start: number;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}

export function SampleScene({ eventId, slug, tone, look, headline, isle, asleep, tickets, start, action }: SampleSceneProps) {
  const t = useT();
  const before = useLastPass(eventId);
  const [turn, setTurn] = useState(0);
  const name = sampleName((start + turn) % SAMPLE_NAMES);
  // Sin la entrada con extra elegida va la primera, que es la gratis.
  const extra = tickets.length > 1 ? tickets.find((ticket) => !ticket.isFree) : undefined;
  const [hasExtra, setExtra] = useState(false);
  const ticket = (hasExtra && extra) || tickets[0]!;

  const [isGone, setGone] = useState(false);
  const [state, register, isPending] = useActionState(action, {} as FormState);
  // Si algo falló, se vuelve a la isla con lo que pasó escrito encima del botón.
  useEffect(() => {
    if (state.error) setGone(false);
  }, [state]);

  const enter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending) return;
    const form = new FormData(event.currentTarget);
    form.set("correo", sampleEmail(name));
    tick(14);
    void jump(() => {
      setGone(true);
      scrollTo(0, 0);
    }, event.currentTarget.querySelector(".boton-primario"));
    startTransition(() => register(form));
  };
  const roll = () => {
    tick();
    setTurn(turn + 1);
  };

  if (isGone) return <WaitingScene look={look} event={headline.name} name={name} isle={asleep} />;
  const flip = turn > 0 ? "voltea" : "";
  return (
    <form onSubmit={enter}>
      <input type="hidden" name="evento" value={slug} />
      <input type="hidden" name="entrada" value={ticket.id} />
      <input type="hidden" name="nombre" value={name} />
      <Scene
        className="sample-scene"
        menu
        tone={tone}
        look={look}
        action={
          <>
            {state.error && <Aviso tono="alerta">{state.error}</Aviso>}
            <Boton type="submit" grande>
              {t("aura.muestra.entrar")}
            </Boton>
            <div className="scene-note">
              <span>{t("aura.muestra.verdad")}</span>
              <Why title={t("aura.muestra.porque")}>
                <p>{t("muestra.evento.nombre")}</p>
                <p>{t("muestra.evento.plata")}</p>
              </Why>
            </div>
          </>
        }
      >
        <Headline {...headline} most={62} />
        <div className="sample-stage">
          <div className="sample-isle">{isle}</div>
          <Dial className="podium" />
          <button type="button" className="sample-me" onClick={roll} tabIndex={-1} aria-hidden="true">
            <Person key={turn} className={`me ${flip}`} seed={name} pose={turn > 0 ? "wave" : "stand"} />
          </button>
        </div>
        <div className="sample-who">
          <strong className="my-name" aria-live="polite" data-dato>
            <span key={turn} className={turn > 0 ? "voltea-numero" : undefined}>{name}</span>
          </strong>
          <Dice turn={turn} label={t("aura.muestra.otro")} onRoll={roll} />
        </div>
        {extra && (
          <button type="button" className="extra toca" role="switch" aria-checked={hasExtra} onClick={() => setExtra(!hasExtra)}>
            <i aria-hidden="true" />
            <span>{extra.name}</span>
            <b>{extra.price}</b>
          </button>
        )}
        {before && before.name !== name && (
          <a className="enlace sample-back" href={passHref(before)}>
            {t("aura.muestra.volver", { nombre: before.name })}
          </a>
        )}
      </Scene>
    </form>
  );
}
