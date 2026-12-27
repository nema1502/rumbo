// Los nombres que propone el evento de muestra. Son inventados y se nota: nadie tiene que escribir el suyo, porque el código de
// la puerta de ese evento es público y con él se ven los nombres.
const FIRST = ["Lía", "Teo", "Mara", "Inti", "Vera", "Nico", "Sami", "Alma", "Bruno", "Kira"];
const LAST = ["Colibrí", "Toborochi", "Jaguar", "Quinua", "Tajibo", "Salar", "Cóndor", "Totora", "Lapacho", "Tucán"];

/** Cuántos hay. */
export const SAMPLE_NAMES = FIRST.length * LAST.length;

/** El nombre número `n`. El que sigue cambia el nombre y el apellido. */
export function sampleName(n: number): string {
  return `${FIRST[n % FIRST.length]} ${LAST[(n + Math.floor(n / FIRST.length)) % LAST.length]}`;
}

/** Un correo que no es de nadie, distinto cada vez: dos personas pueden tocar el mismo nombre. */
export function sampleEmail(name: string, random = crypto.getRandomValues(new Uint32Array(1))[0]!): string {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]+/g, "-");
  return `${plain}-${random.toString(36)}@example.com`;
}
