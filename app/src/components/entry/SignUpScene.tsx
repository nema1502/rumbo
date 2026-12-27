"use client";
import { useTurnstile } from "./Turnstile.tsx";
// Inscribirse a un evento, sin formulario: una pregunta por pantalla, en letra enorme. La persona espera de madera, sin pintar, y con
// cada letra de su nombre se pinta una pieza: al terminar, es quien se va a ver en la credencial.
//
// Acá solo se pregunta. Qué se hace con las respuestas lo dice quien la usa: inscribir sin cuenta (GuestSignUp.tsx) o con la propia
// (AccountSignUp.tsx).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { tick } from "@/components/aura/camera.ts";
import { Person } from "@/components/aura/Person.tsx";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import { AskHead } from "./AskHead.tsx";
import { BigField, PERSON_FIELDS, Wrong } from "./BigField.tsx";
import { DietChips } from "./DietChips.tsx";
import { PriceSticker } from "./PriceSticker.tsx";
import { problemWith, type Answers, type QuestionId } from "./questions.ts";
import { Stage } from "./Stage.tsx";
import { useRoom } from "./useRoom.ts";
import "./entry.css";

export interface SignUpProblem {
  /** La pregunta que hay que volver a contestar. Sin ella es algo general, y se dice encima del botón. */
  question?: QuestionId;
  text: string;
}

interface SignUpSceneProps {
  siteKey: string | null;
  tone: SceneTone;
  look: WorldLook;
  event: string;
  /** Qué entrada es, si el evento tiene más de una. */
  ticket: string | null;
  /** Cuánto cuesta, ya escrito. Null: es gratis. */
  amount: string | null;
  isle: ReactNode;
  questions: readonly QuestionId[];
  /** Lo que ya se sabe: lo que contestó antes de que algo fallara, o lo que dice su cuenta. */
  answers: Answers;
  problem: SignUpProblem | null;
  /** Quien organiza, para el permiso de escribirle. */
  community: string;
  /** A dónde se vuelve desde la primera pregunta. */
  back: string;
  /** Todavía no se puede terminar, y por qué. */
  busy?: string | null;
  /** Lo que va debajo del botón en cada pregunta, chico. */
  note(question: QuestionId, answers: Answers): ReactNode;
  onGo(answers: Answers, form: HTMLElement | null, turnstileToken?: string): void;
}

/** Si algo falló al final se vuelve a la última, y si el servidor no aceptó un dato, a ese. */
function firstQuestion(questions: readonly QuestionId[], { name }: Answers, problem: SignUpProblem | null): number {
  if (problem?.question) return Math.max(0, questions.indexOf(problem.question));
  return problem && name ? questions.length - 1 : 0;
}

export function SignUpScene({ siteKey, tone, look, event, ticket, amount, isle, questions, answers: known, problem, community, back, busy, note, onGo }: SignUpSceneProps) {
  const t = useT();
  const check = useTurnstile(siteKey);
  const [answers, setAnswers] = useState(known);
  const [at, setAt] = useState(() => firstQuestion(questions, known, problem));
  const [wrong, setWrong] = useState<string | null>(problem?.question ? problem.text : null);
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useRoom(form);

  const question = questions[at]!;
  const isLast = at === questions.length - 1;
  // El permiso para escribirle va al lado de su correo. Si el correo ya lo confirmó su cuenta, al final.
  const asksContact = question === "email" || (isLast && !questions.includes("email"));
  const change = (part: Partial<Answers>) => {
    setAnswers({ ...answers, ...part });
    setWrong(null);
  };

  // En la computadora el cursor ya está puesto. En un celular, el teclado se abre recién cuando la persona toca.
  useEffect(() => {
    if (matchMedia("(hover: hover)").matches) field.current?.focus({ preventScroll: true });
  }, []);

  /**
   * Es la acción del formulario, y no un onSubmit: si alguien escribe y toca antes de que la página despierte, React guarda el toque, con
   * lo escrito, y lo repite apenas puede. Como en una acción los cambios esperan su turno, los que se tienen que ver ya van con flushSync.
   */
  const go = (written: FormData) => {
    if (isLast && check.pending) return;
    const given = question === "diet" ? answers : { ...answers, [question]: String(written.get(PERSON_FIELDS[question].id) ?? "") };
    const trouble = problemWith(question, given);
    flushSync(() => {
      setAnswers(given);
      setWrong(trouble && t(trouble));
      if (!trouble && !isLast) setAt(at + 1);
    });
    if (!trouble) tick(isLast ? 14 : undefined);
    if (!trouble && isLast) {
      field.current?.blur();
      flushSync(() => onGo(given, form.current, check.take()));
    } else if (field.current) {
      // El foco pasa en el mismo toque: si no, el iPhone cierra el teclado y hay que volver a abrirlo.
      field.current.focus();
    } else {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  };

  const name = answers.name.trim();
  return (
    <form ref={form} className="signup" action={go} noValidate>
      <Scene
        className="signup-scene"
        tone={tone}
        look={look}
        label={t(amount === null ? "evento.form.tituloGratis" : "evento.form.tituloPago")}
        action={
          <>
            {problem && !problem.question && <Aviso tono="alerta">{problem.text}</Aviso>}
            {isLast && check.widget}
            <div className="signup-go">
              {isLast && <PriceSticker t={t} amount={amount} />}
              <Boton type="submit" disabled={(Boolean(busy) || check.pending) && isLast}>
                {t(isLast ? (amount === null ? "aura.voy" : "aura.pagar") : "aura.seguir")}
              </Boton>
            </div>
            <div className="scene-note" role={busy ? "status" : undefined}>
              {busy && isLast ? busy : note(question, answers)}
            </div>
          </>
        }
      >
        <SceneBar event={event} aside={ticket} />
        <div className="ask" key={question}>
          <AskHead field={question === "diet" ? undefined : PERSON_FIELDS[question].id} back={at === 0 ? back : () => setAt(at - 1)}>
            {t(`aura.pregunta.${question}`)}
          </AskHead>
          {question === "diet" ? (
            <DietChips avoids={answers.avoids} avoidsToo={answers.avoidsToo} onChange={change} />
          ) : (
            <BigField
              {...PERSON_FIELDS[question]}
              field={field}
              value={answers[question]}
              example={t(`aura.pregunta.${question}.ejemplo`)}
              hasError={wrong !== null}
              onValue={(value) => change({ [question]: value })}
            />
          )}
          {wrong && <Wrong>{wrong}</Wrong>}
          {asksContact && (
            <button type="button" className="extra toca" role="switch" aria-checked={answers.contact} onClick={() => change({ contact: !answers.contact })}>
              <i aria-hidden="true" />
              <span>{t("aura.contacto", { comunidad: community })}</span>
            </button>
          )}
        </div>
        <Stage isle={isle}>
          <div className="stage-who">
            <Person key={name.length} className="me painted" seed={name} bare={name === ""} pose={at > 0 ? "wave" : "stand"} />
          </div>
        </Stage>
      </Scene>
    </form>
  );
}
