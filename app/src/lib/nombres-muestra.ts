// Los nombres del evento de muestra. Son inventados y se nota: nadie tiene que escribir el suyo, porque el código de la puerta de ese
// evento es público y con él se ven los nombres.

/**
 * Los personajes que da el dado. El dibujo de cada uno sale de las letras de su nombre (components/aura/person/look.ts), así que están
 * elegidos mirándolo: hay de todo, dos que van seguidos no se parecen, y cada nombre entra en un renglón al lado del dado.
 */
export const CHARACTERS = [
  "Lía Salar", "Tomás Tajibo", "Olga Cóndor", "Hugo Jaguar", "Abril Lapacho", "Rosa Totora", "Zaira Salar",
  "Mateo Jaguar", "Pilar Totora", "Inti Tucán", "Zoe Toborochi", "Yara Cóndor", "Mara Salar", "Nico Quinua",
  "Iker Tucán", "Elsa Tajibo", "Dante Jaguar", "Kira Quinua", "Elio Tucán", "Ciro Salar", "Noa Totora",
  "Ariel Salar", "Sol Lapacho", "Omar Colibrí", "Ada Tajibo", "Alex Lapacho", "Sami Tajibo", "Cris Colibrí",
] as const;

const FIRST = ["Lía", "Teo", "Mara", "Inti", "Vera", "Nico", "Sami", "Alma", "Bruno", "Kira"];
const LAST = ["Colibrí", "Toborochi", "Jaguar", "Quinua", "Tajibo", "Salar", "Cóndor", "Totora", "Lapacho", "Tucán"];

/** Un nombre distinto para cada una de cien personas: con ellos el guion llena el evento (scripts/evento-auspicio.mjs). */
export function sampleName(n: number): string {
  return `${FIRST[n % FIRST.length]} ${LAST[(n + Math.floor(n / FIRST.length)) % LAST.length]}`;
}

/** Un correo que no es de nadie, distinto cada vez: dos personas pueden tocar el mismo nombre. */
export function sampleEmail(name: string, random = crypto.getRandomValues(new Uint32Array(1))[0]!): string {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]+/g, "-");
  return `${plain}-${random.toString(36)}@example.com`;
}
