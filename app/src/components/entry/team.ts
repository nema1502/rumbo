// Las cuentas de la inscripción de un equipo: quiénes ya están completos, y qué le falta a cada quien.
import { isEmailShaped } from "../../lib/correo.ts";

export interface Mate {
  name: string;
  email: string;
}
export const NOBODY: Mate = { name: "", email: "" };

const isEmpty = ({ name, email }: Mate): boolean => name.trim() === "" && email.trim() === "";

/** La clave de lo que está mal en los datos de una persona, o null si se puede seguir. El servidor vuelve a mirarlo. */
export function mateProblem({ name, email }: Mate): "evento.form.nombreCorto" | "campo.correoInvalido" | null {
  if (name.trim().length < 2) return "evento.form.nombreCorto";
  return isEmailShaped(email.trim()) ? null : "campo.correoInvalido";
}

/** El primero que le falta algo, sin contar los lugares vacíos. Con todos vacíos es el primero: un equipo tiene al menos a alguien. */
export function firstUnready(mates: readonly Mate[]): number | null {
  if (mates.every(isEmpty)) return 0;
  const at = mates.findIndex((mate) => !isEmpty(mate) && mateProblem(mate) !== null);
  return at < 0 ? null : at;
}
