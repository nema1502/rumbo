"use client";
// La letra chica de cada pregunta, debajo del botón: una línea corta, y lo que hay que explicar, detrás del "?".
import { Why } from "@/components/aura/Why.tsx";
import { useT } from "@/i18n/client.tsx";
import type { Answers, QuestionId } from "./questions.ts";

export function SmallPrint({ question, answers, why }: { question: QuestionId; answers: Answers; why: readonly string[] }) {
  const t = useT();
  if (question === "name") return null;
  // Si le dio permiso a la comunidad para escribirle, su correo ya no es solo para su credencial.
  const line = question === "diet" ? "aura.dieta.nota" : answers.contact ? null : "aura.soloParaTuCredencial";
  return (
    <>
      {line && <span>{t(line)}</span>}
      <Why title={t("aura.porque")}>
        {why.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </Why>
    </>
  );
}
