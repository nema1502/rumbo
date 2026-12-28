"use client";
// Inscribirse con la cuenta propia: el nombre y el correo ya vienen de ella, y la credencial queda ahí. Sin sesión, o si la que está
// abierta en este navegador no es la de la sesión, primero hay que entrar (o seguir sin cuenta, si esta entrada lo permite).
import { useEffect, useState } from "react";
import { ConfirmacionPollar } from "@/components/evento/ConfirmacionPollar.tsx";
import { useT } from "@/i18n/client.tsx";
import { loginHref } from "@/lib/cuenta.ts";
import { AlreadyIn } from "./AlreadyIn.tsx";
import { GuestSignUp } from "./GuestSignUp.tsx";
import { eventPath, leave, NOTHING_YET, problemIn } from "./leaving.ts";
import { dietText, questionsFor, type Answers } from "./questions.ts";
import { SignInFirst } from "./SignInFirst.tsx";
import type { SignUpProps } from "./SignUp.tsx";
import { SignUpScene } from "./SignUpScene.tsx";
import { AskWhy, SmallPrint } from "./SmallPrint.tsx";
import { useWalletSignUp, type OpenSession } from "./useWalletSignUp.ts";
import { Turnstile } from "./Turnstile.tsx";
import { WaitingScene } from "./WaitingScene.tsx";

interface AccountSignUpProps extends SignUpProps {
  pollarKey: string;
  session: OpenSession | null;
  allowsGuest: boolean;
}

export function AccountSignUp({ pollarKey, session, allowsGuest, ...signUp }: AccountSignUpProps) {
  const { slug, tone, look, event, isle, asleep, ticket, hasFood, community } = signUp;
  const t = useT();
  const account = useWalletSignUp({ siteKey: signUp.siteKey, pollarKey, session, slug, ticketId: ticket.id, amount: ticket.amount });
  const [answers, setAnswers] = useState<Answers>({ ...NOTHING_YET, name: session?.name ?? "", email: session?.email ?? "" });
  const [isGone, setGone] = useState(false);
  const { result, step } = account;
  // Si algo se cortó en el camino, se vuelve a las preguntas.
  useEffect(() => {
    if (step === null) setGone(false);
  }, [step, result]);

  const back = eventPath(slug);
  const place = { tone, look, event, isle, back };
  const waiting = { look, event, name: answers.name, isle: asleep };
  if (result.existing) return <AlreadyIn {...place} name={answers.name} pass={result.existing} hasAccounts />;
  if (account.isLoading) return <WaitingScene {...waiting} status={t("evento.cuenta.cargando")} />;
  if (!account.hasWallet) {
    const signIn = { href: loginHref(`${back}/inscripcion?entrada=${encodeURIComponent(ticket.id)}`), problem: result.error ?? (session ? t("cuenta.form.otraCuenta") : null) };
    return allowsGuest ? <GuestSignUp {...signUp} signIn={signIn} /> : <SignInFirst {...place} {...signIn} isPaid={ticket.amount !== null} />;
  }
  if (isGone) {
    return (
      <WaitingScene {...waiting} status={step ? t(`evento.cuenta.paso.${step}`) : undefined}>
        {signUp.siteKey && account.retryCheck ? (
          <Turnstile siteKey={signUp.siteKey} answer={account.retryCheck} />
        ) : account.confirmation ? (
          <ConfirmacionPollar pedido={account.confirmation} />
        ) : null}
      </WaitingScene>
    );
  }

  const go = (given: Answers, form: HTMLElement | null, turnstileToken?: string) => {
    setAnswers(given);
    leave(form, () => setGone(true));
    void account.signUp({ turnstileToken, name: given.name, email: given.email, contact: given.contact, diet: dietText(t, given) });
  };
  const why = [
    t(session?.email ? "cuenta.form.correoConfirmado" : "cuenta.form.correoAyuda"),
    t("evento.form.contactoAyuda"),
    ...(ticket.amount === null ? [] : [t("evento.cuenta.pagoNota")]),
    t("evento.cuenta.custodia"),
  ];
  const questions = questionsFor({ hasFood, confirmedEmail: session?.email ?? null });
  return (
    <SignUpScene
      siteKey={signUp.siteKey}
      {...place}
      ticket={ticket.name}
      amount={ticket.amount}
      questions={questions}
      answers={answers}
      problem={problemIn(result)}
      busy={account.isCreating ? t("evento.cuenta.creandoCuenta") : null}
      community={community}
      onGo={go}
      note={(question, given) =>
        question === "name" ? (
          <>
            <span data-dato>{session?.email}</span>
            <button type="button" className="enlace" onClick={() => void account.signOut()}>
              {t("evento.cuenta.salir")}
            </button>
            {/* Si es la única pregunta, lo que hay que explicar va acá */}
            {questions.length === 1 && <AskWhy why={why} />}
          </>
        ) : (
          <SmallPrint question={question} answers={given} why={why} />
        )
      }
    />
  );
}
