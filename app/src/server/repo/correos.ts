// Cómo se guarda un correo y cuándo dos correos son la misma persona. Los datos, la inscripción y la importación de listas
// preguntan acá: si cada uno lo decidiera por su lado, la misma persona quedaría dos veces.

/**
 * El correo como se guarda: en minúsculas, sin espacios de los bordes, en forma NFKC (una "ａ" de ancho completo
 * es una "a") y sin los caracteres de formato invisibles (un espacio de ancho cero pegado al correo).
 */
export function normalizeEmail(email: string): string {
  return email.normalize("NFKC").replace(/\p{Cf}/gu, "").trim().toLowerCase();
}

/**
 * La clave con la que dos correos cuentan como la misma persona. Es el correo normalizado, salvo en Gmail
 * (gmail.com y googlemail.com), donde los puntos del local y lo que sigue a un "+" no cambian el buzón: el local
 * "a.na+rumbo" en googlemail.com y el local "ana" en gmail.com son la misma persona. El correo se guarda como lo escribió.
 */
export function emailKey(email: string): string {
  const clean = normalizeEmail(email);
  const at = clean.lastIndexOf("@");
  if (at < 0) return clean;
  const domain = clean.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return clean;
  const local = (clean.slice(0, at).split("+")[0] ?? "").replace(/\./g, "");
  return `${local}@gmail.com`;
}
