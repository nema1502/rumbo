// De las preguntas a la espera: lo que comparten las dos formas de inscribirse.
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { jump } from "@/components/scene/camera.ts";
import type { Answers } from "./questions.ts";
import type { SignUpProblem } from "./SignUpScene.tsx";

export const NOTHING_YET: Answers = { name: "", email: "", avoids: [], avoidsToo: "", contact: false };

export const eventPath = (slug: string): string => `/e/${encodeURIComponent(slug)}`;

/** La noche sale del botón del formulario, y la persona salta a su brújula. */
export function leave(form: HTMLElement | null, change: () => void): void {
  void jump(() => {
    change();
    scrollTo(0, 0);
  }, form?.querySelector(".boton-primario") ?? null);
}

/** Qué dato no aceptó el servidor, si fue uno; si no, lo que falló en general. */
export function problemIn({ fields, error }: FormState): SignUpProblem | null {
  if (fields?.name) return { question: "name", text: fields.name };
  if (fields?.email) return { question: "email", text: fields.email };
  return error ? { text: error } : null;
}
