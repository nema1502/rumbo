"use client";
// Inscribirse sin cuenta: contesta, y su credencial queda en una de prueba que guarda el servidor. Con `signIn`, debajo de la primera
// pregunta se puede entrar con la propia.
import Link from "next/link";
import { startTransition, useActionState, useEffect, useState } from "react";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { useT } from "@/i18n/client.tsx";
import { AlreadyIn } from "./AlreadyIn.tsx";
import { orSay } from "./asking.ts";
import { eventPath, leave, NOTHING_YET, problemIn } from "./leaving.ts";
import { dietText, questionsFor, type Answers } from "./questions.ts";
import type { SignUpProps } from "./SignUp.tsx";
import { SignUpScene } from "./SignUpScene.tsx";
import { SmallPrint } from "./SmallPrint.tsx";
import { WaitingScene } from "./WaitingScene.tsx";

interface GuestSignUpProps extends SignUpProps {
  signIn?: { href: string; problem: string | null };
}

export function GuestSignUp({ siteKey, mailEnabled, action, slug, tone, look, event, isle, asleep, ticket, hasFood, community, signIn }: GuestSignUpProps) {
  const t = useT();
  const [state, register, isPending] = useActionState<FormState, FormData>(orSay(action, t("evento.error.red")), {});
  const [answers, setAnswers] = useState<Answers>(NOTHING_YET);
  const [isGone, setGone] = useState(false);
  // Cualquier respuesta que no sea irse a la credencial vuelve a las preguntas.
  useEffect(() => setGone(false), [state]);

  const back = eventPath(slug);
  const place = { tone, look, event, isle, back };
  if (state.existing && !isPending) return <AlreadyIn {...place} name={answers.name} pass={state.existing} hasAccounts={Boolean(signIn)} />;
  if (isGone) return <WaitingScene look={look} event={event} name={answers.name} isle={asleep} />;

  const go = (given: Answers, asked: HTMLElement | null, turnstileToken?: string) => {
    const form = new FormData();
    if (turnstileToken) form.set("turnstileToken", turnstileToken);
    const fields = { evento: slug, entrada: ticket.id, nombre: given.name, correo: given.email, dieta: dietText(t, given), ...(given.contact ? { contacto: "si" } : {}) };
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    setAnswers(given);
    leave(asked, () => setGone(true));
    startTransition(() => register(form));
  };
  const guestNote = mailEnabled ? "cuenta.form.sinCuentaConCorreo" : "cuenta.form.sinCuentaNota";
  const why = [
    t(signIn ? "cuenta.form.correoAyuda" : "evento.form.correoAyuda"),
    t("evento.form.contactoAyuda"),
    ...(ticket.amount === null ? [] : [t("evento.form.pagoNota")]),
    t(signIn ? guestNote : "cuenta.modoPrueba"),
  ];
  return (
    <SignUpScene
      siteKey={siteKey}
      {...place}
      ticket={ticket.name}
      amount={ticket.amount}
      questions={questionsFor({ hasFood, confirmedEmail: null })}
      answers={answers}
      problem={problemIn(state) ?? (signIn?.problem ? { text: signIn.problem } : null)}
      community={community}
      onGo={go}
      note={(question, given) =>
        question === "name" && signIn ? (
          <Link className="enlace" href={signIn.href}>
            {t("escena.conMiCuenta")}
          </Link>
        ) : (
          <SmallPrint question={question} answers={given} why={why} />
        )
      }
    />
  );
}
