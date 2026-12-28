"use client";
import { useTurnstile } from "./Turnstile.tsx";
// Inscribir a un equipo entero: primero cómo se llama, y después cada quien, con su nombre y su correo. Están parados en fila delante de
// la isla, de madera, y se van pintando. Cada persona sale con su propia credencial.
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import type { TeamFormState } from "@/app/e/[slug]/equipo/actions.ts";
import { tick } from "@/components/aura/camera.ts";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import { orSay } from "./asking.ts";
import { AskHead } from "./AskHead.tsx";
import { BigField, PERSON_FIELDS, Wrong } from "./BigField.tsx";
import { eventPath, leave } from "./leaving.ts";
import { Lineup } from "./Lineup.tsx";
import { AskWhy } from "./SmallPrint.tsx";
import { Stage } from "./Stage.tsx";
import { firstUnready, mateProblem, NOBODY, type Mate } from "./team.ts";
import { TeamDone } from "./TeamDone.tsx";
import { useRoom } from "./useRoom.ts";
import { WaitingScene } from "./WaitingScene.tsx";
import "./entry.css";

interface TeamSignUpProps {
  siteKey: string | null;
  action: (prev: TeamFormState, form: FormData) => Promise<TeamFormState>;
  slug: string;
  tone: SceneTone;
  look: WorldLook;
  event: string;
  isle: ReactNode;
  asleep: ReactNode;
  /** Cuántas personas entran en un equipo. */
  size: number;
}

export function TeamSignUp({ siteKey, action, slug, tone, look, event, isle, asleep, size }: TeamSignUpProps) {
  const t = useT();
  const check = useTurnstile(siteKey);
  const [state, register, isPending] = useActionState<TeamFormState, FormData>(orSay(action, t("evento.error.red")), {});
  const [team, setTeam] = useState("");
  const [mates, setMates] = useState<readonly Mate[]>(() => Array.from({ length: size }, () => NOBODY));
  /** A quién se está anotando. Null: todavía falta el nombre del equipo. */
  const [at, setAt] = useState<number | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isGone, setGone] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useRoom(form);

  useEffect(() => {
    setGone(false);
    // El servidor no aceptó los datos de alguien: se vuelve a esa persona.
    if (state.rowError) {
      setAt(state.rowError.row);
      setWrong(state.rowError.message);
    }
  }, [state]);

  const back = eventPath(slug);
  const place = { tone, look, event, isle };
  if (state.done && !isPending) return <TeamDone {...place} done={state.done} back={back} />;
  if (isGone) return <WaitingScene look={look} event={event} name={team} seed={mates[0]!.name} isle={asleep} status={t("aura.equipo.espera")} />;

  const names = mates.map(({ name }) => name.trim());
  const mate = at === null ? NOBODY : mates[at]!;
  const goTo = (next: number | null) => {
    setAt(next);
    setWrong(null);
  };
  const write = (part: Partial<Mate>) => {
    setMates(mates.map((other, i) => (i === at ? { ...other, ...part } : other)));
    setWrong(null);
  };
  /** Con alguien a medio anotar no se pasa a otra persona: se dice qué falta. */
  const addMate = () => {
    const trouble = mateProblem(mate);
    if (trouble) return setWrong(t(trouble));
    tick();
    goTo(mates.findIndex(({ name }) => name === ""));
  };
  /** La acción del formulario: así también vale lo que se escribió y se tocó antes de que la página despierte (SignUpScene.tsx). */
  const go = (written: FormData) => {
    if (at === null) {
      const named = String(written.get("equipo") ?? "");
      setTeam(named);
      return named.trim().length < 2 ? setWrong(t("kit.equipo.errorNombre")) : goTo(0);
    }
    const unready = firstUnready(mates);
    if (unready !== null) {
      setAt(unready);
      return setWrong(t(mateProblem(mates[unready]!)!));
    }
    if (check.pending) return;
    const data = new FormData();
    const token = check.take();
    if (token) data.set("turnstileToken", token);
    data.set("evento", slug);
    data.set("equipo", team);
    mates.forEach(({ name, email }, i) => (data.set(`nombre${i}`, name), data.set(`correo${i}`, email)));
    tick(14);
    leave(form.current, () => setGone(true));
    register(data);
  };

  return (
    <form ref={form} className="signup" action={go} noValidate>
      <Scene
        className="signup-scene"
        tone={tone}
        look={look}
        label={t("kit.equipo.titulo")}
        action={
          <>
            {state.error && <Aviso tono="alerta">{state.error}</Aviso>}
            {at !== null && check.widget}
            <Boton type="submit">{t(at === null ? "aura.seguir" : "aura.equipo.vamos")}</Boton>
            {at !== null && names.includes("") && (
              <Boton variante="secundario" onClick={addMate}>
                {t("aura.equipo.sumar")}
              </Boton>
            )}
            {at !== null && (
              <div className="scene-note">
                <AskWhy why={[t("aura.equipo.correos")]} />
              </div>
            )}
          </>
        }
      >
        <SceneBar event={event} aside={at === null ? null : <span data-dato>{team}</span>} />
        {at === null ? (
          <div className="ask" key="team">
            <AskHead field="equipo" back={back}>
              {t("aura.equipo.nombre")}
            </AskHead>
            <BigField
              id="equipo"
              value={team}
              example={t("aura.equipo.nombre.ejemplo")}
              hasError={wrong !== null}
              autoComplete="off"
              maxLength={60}
              onValue={(value) => {
                setTeam(value);
                setWrong(null);
              }}
            />
            {wrong && <Wrong>{wrong}</Wrong>}
          </div>
        ) : (
          <div className="ask" key={at}>
            <AskHead field="nombre" back={() => goTo(at === 0 ? null : at - 1)}>
              {t(at === 0 ? "aura.pregunta.name" : "aura.equipo.otra")}
            </AskHead>
            <BigField
              {...PERSON_FIELDS.name}
              autoComplete={at === 0 ? "name" : "off"}
              most={46}
              value={mate.name}
              example={t("kit.equipo.nombrePersona")}
              hasError={wrong !== null}
              onValue={(name) => write({ name })}
            />
            <BigField
              {...PERSON_FIELDS.email}
              autoComplete={at === 0 ? "email" : "off"}
              aria-label={t("kit.equipo.correoPersona")}
              most={30}
              value={mate.email}
              example={t("aura.pregunta.email.ejemplo")}
              hasError={wrong !== null}
              onValue={(email) => write({ email })}
            />
            {wrong && <Wrong>{wrong}</Wrong>}
          </div>
        )}
        <Stage isle={isle}>
          <Lineup names={names} current={at} open={at === null ? -1 : names.filter(Boolean).length} onPick={goTo} />
        </Stage>
      </Scene>
    </form>
  );
}
