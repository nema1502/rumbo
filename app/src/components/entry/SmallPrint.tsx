"use client";
// La letra chica de cada pregunta, debajo del botón: una línea corta, y lo que hay que explicar, detrás del "?".
import { Why } from "@/components/scene/Why.tsx";
import { useT } from "@/i18n/client.tsx";
import type { Answers, QuestionId } from "./questions.ts";

/** Por qué se pide cada cosa, y a dónde van los datos. En otra pestaña: lo que ya se contestó no se pierde. */
export function AskWhy({ why }: { why: readonly string[] }) {
  const t = useT();
  return (
    <Why title={t("escena.porque")}>
      {why.map((text) => (
        <p key={text}>{text}</p>
      ))}
      <a className="enlace" href="/privacidad" target="_blank" rel="noopener">
        {t("nav.privacidad")}
      </a>
    </Why>
  );
}

export function SmallPrint({ question, answers, why }: { question: QuestionId; answers: Answers; why: readonly string[] }) {
  const t = useT();
  if (question === "name") return null;
  // Si le dio permiso a la comunidad para escribirle, su correo ya no es solo para su credencial.
  const line = question === "diet" ? "escena.dieta.nota" : answers.contact ? null : "escena.soloParaTuCredencial";
  return (
    <>
      {line && <span>{t(line)}</span>}
      <AskWhy why={why} />
    </>
  );
}
