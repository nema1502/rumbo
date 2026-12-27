"use client";
import { useTurnstile } from "./Turnstile.tsx";
// El evento de muestra. Inscribirse es elegir a tu personaje: el nombre viene inventado, el dado da otro, y el botón lleva derecho a la
// credencial. No se escribe nada.
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { tick } from "@/components/aura/camera.ts";
import { Person } from "@/components/aura/Person.tsx";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import { Why } from "@/components/aura/Why.tsx";
import { useLastPass } from "@/components/evento/VolverACredencial.tsx";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { passHref } from "@/lib/credencial-prestada.ts";
import { CHARACTERS, sampleEmail } from "@/lib/nombres-muestra.ts";
import type { WorldLook } from "@/world/types.ts";
import { orSay } from "./asking.ts";
import { Dice } from "./Dice.tsx";
import { Headline, type EventHeadline } from "./EventScene.tsx";
import { leave } from "./leaving.ts";
import { Stage } from "./Stage.tsx";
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
  siteKey: string | null;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
}

export function SampleScene({ siteKey, eventId, slug, tone, look, headline, isle, asleep, tickets, start, action }: SampleSceneProps) {
  const t = useT();
  const check = useTurnstile(siteKey);
  const before = useLastPass(eventId);
  const [turn, setTurn] = useState(0);
  const name = CHARACTERS[(start + turn) % CHARACTERS.length]!;
  // Sin la entrada con extra elegida va la primera, que es la gratis.
  const extra = tickets.length > 1 ? tickets.find((ticket) => !ticket.isFree) : undefined;
  const [hasExtra, setExtra] = useState(false);
  const ticket = (hasExtra && extra) || tickets[0]!;

  const form = useRef<HTMLFormElement>(null);
  const isSent = useRef(false);
  const [isGone, setGone] = useState(false);
  const [state, register] = useActionState<FormState, FormData>(orSay(action, t("evento.error.red")), {});
  // Si algo falló, se vuelve a la isla con lo que pasó escrito encima del botón.
  useEffect(() => {
    if (!state.error) return;
    isSent.current = false;
    setGone(false);
  }, [state]);

  /**
   * Es la acción del formulario, y no un onSubmit: si alguien toca antes de que la página despierte, React guarda el toque y lo repite
   * apenas puede. Si tocó varias veces, vale una.
   */
  const enter = (character: FormData) => {
    if (isSent.current || check.pending) return;
    const token = check.take();
    if (token) character.set("turnstileToken", token);
    isSent.current = true;
    character.set("correo", sampleEmail(name));
    tick(14);
    leave(form.current, () => setGone(true));
    register(character);
  };
  const roll = () => {
    tick();
    setTurn(turn + 1);
  };

  if (isGone) return <WaitingScene look={look} event={headline.name} name={name} isle={asleep} />;
  const flip = turn > 0 ? "voltea" : "";
  return (
    <form ref={form} action={enter}>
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
            {check.widget}
            <Boton type="submit" grande disabled={check.pending}>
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
        <Stage isle={isle}>
          <button type="button" className="stage-who" onClick={roll} tabIndex={-1} aria-hidden="true">
            <Person key={turn} className={`me ${flip}`} seed={name} pose="wave" />
          </button>
        </Stage>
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
