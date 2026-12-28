// Lo que hay que saber para inscribir a alguien, en preguntas: una por pantalla, y solo las que hacen falta.
import type { T } from "../../i18n/index.ts";
import { isEmailShaped } from "../../lib/correo.ts";

export type QuestionId = "name" | "email" | "diet";

export interface Answers {
  name: string;
  email: string;
  /** Lo que no come, en fichas (DIET_IDS), y lo que haya escrito. */
  avoids: readonly DietId[];
  avoidsToo: string;
  /** Acepta que la comunidad que organiza le escriba. Solo si lo toca. */
  contact: boolean;
}

export const DIET_IDS = ["meat", "fish", "dairy", "egg", "gluten", "peanut"] as const;
export type DietId = (typeof DIET_IDS)[number];

/** Lo que entra en la credencial (cleanDiet, en server/evento/inscripcion.ts). */
export const DIET_MAX = 120;


/** El correo que confirmó su cuenta no se vuelve a preguntar, y lo que no come, solo si el evento da de comer. */
export function questionsFor({ hasFood, confirmedEmail }: { hasFood: boolean; confirmedEmail: string | null }): QuestionId[] {
  return ["name", ...(confirmedEmail ? [] : (["email"] as const)), ...(hasFood ? (["diet"] as const) : [])];
}

/** Qué le falta a una respuesta para poder seguir: la clave de su texto, o null si está bien. El servidor vuelve a mirarlo. */
export function problemWith(question: QuestionId, { name, email }: Answers): string | null {
  if (question === "name") return name.trim().length < 2 ? "evento.form.nombreCorto" : null;
  if (question === "email") return isEmailShaped(email.trim()) ? null : "campo.correoInvalido";
  return null;
}

/** Lo que no come, como lo lee quien sirve la comida: "Sin carne ni gluten. Alergia al maní". Vacío si come de todo. */
export function dietText(t: T, { avoids, avoidsToo }: Answers): string {
  const things = DIET_IDS.filter((id) => avoids.includes(id)).map((id) => t(`escena.dieta.${id}`).toLowerCase());
  const chosen = things.length > 0 ? t("escena.dieta.sin", { cosas: things.join(", ") }) : "";
  return [chosen, avoidsToo.trim()].filter(Boolean).join(". ").slice(0, DIET_MAX);
}
