// Cómo se reconoce un correo, sin dependencias: lo usan la inscripción (lo que escribe la persona) y lo que
// contesta Pollar sobre una cuenta (src/server/pollar-persona.ts).

export const EMAIL_MAX = 120;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isEmailShaped(value: string): boolean {
  return value.length <= EMAIL_MAX && EMAIL_RE.test(value);
}
