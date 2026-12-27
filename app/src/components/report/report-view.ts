// Lo que cuenta el informe para quien auspicia, decidido aparte de cómo se ve: qué tres cosas van con la gente que entró, y cómo se
// reparten las luces, una por cada persona que se inscribió. Los datos los junta server/informe/auspicio.ts.

// ---------- Las tres cosas ----------

export interface CountedBenefit {
  id: string;
  name: string;
  granted: number;
  redeemed: number;
}

/** benefit: algo que se entregó. paid y returned: la plata del auspicio. stands: visitas. repeats: quisieron repetir y no pasó. */
export type ReportFact = { kind: "benefit"; id: string; name: string; value: number; of: number } | { kind: "paid" | "returned" | "stands" | "repeats"; value: number };

interface FactSources {
  benefits: readonly CountedBenefit[];
  /** El beneficio que abre el informe (headlineBenefit, en server/panel.ts). */
  headlineId: string | null;
  /** Lo que pagó y lo que ya volvió, si el evento tiene un auspicio que paga por persona. */
  paid: number;
  returned: number;
  standVisits: number;
  repeats: number;
}

const MOST_FACTS = 3;
const ORDER: readonly ReportFact["kind"][] = ["benefit", "paid", "returned", "stands", "repeats"];

/**
 * Hasta tres, y ninguna en cero: lo que no pasó no es un dato. Entra una de cada cosa antes de que se repita alguna, y si queda
 * lugar, los otros beneficios. Van siempre en el mismo orden.
 */
export function reportFacts({ benefits, headlineId, paid, returned, standVisits, repeats }: FactSources): ReportFact[] {
  const handed = benefits
    .filter(({ redeemed }) => redeemed > 0)
    .sort((a, b) => Number(b.id === headlineId) - Number(a.id === headlineId) || b.redeemed - a.redeemed)
    .map(({ id, name, redeemed, granted }): ReportFact => ({ kind: "benefit", id, name, value: redeemed, of: granted }));
  const others: ReportFact[] = [
    { kind: "paid", value: paid },
    { kind: "returned", value: returned },
    { kind: "stands", value: standVisits },
    { kind: "repeats", value: repeats },
  ];
  const chosen = [...handed.slice(0, 1), ...others.filter(({ value }) => value > 0), ...handed.slice(1)].slice(0, MOST_FACTS);
  return chosen.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

// ---------- Las luces ----------

/** Con más personas que estas, cada luz vale por varias: más chicas ya no se pueden contar. */
const MOST_LIGHTS = 1200;
/** Cuántas personas vale cada luz. Casi siempre, una. */
export const peoplePerLight = (signedUp: number): number => Math.max(1, Math.ceil(signedUp / MOST_LIGHTS));

/** Las filas van de a cinco, diez, quince: así se cuentan de un vistazo. */
const FIVE = 5;

export interface LightGrid {
  columns: number;
  rows: number;
  /** Cada cuánto va una luz. */
  pitch: number;
  /** Cuántas hay y cuántas están prendidas. */
  total: number;
  lit: number;
}

interface Room {
  width: number;
  height: number;
  /** Lo más separadas que pueden ir: con veinte personas no hace falta llenar la pantalla. */
  most: number;
}

/** Las luces más grandes que entran en ese lugar. Null si no se inscribió nadie. */
export function lightGrid(signedUp: number, cameIn: number, { width, height, most }: Room): LightGrid | null {
  if (signedUp <= 0) return null;
  const each = peoplePerLight(signedUp);
  const total = Math.ceil(signedUp / each);
  // Redondeado, pero sin mentir en las puntas: si vino alguien hay una prendida, y si faltó alguien, una apagada.
  const lit = cameIn <= 0 ? 0 : cameIn >= signedUp ? total : Math.min(total - 1, Math.max(1, Math.round(cameIn / each)));
  for (let columns = FIVE * Math.ceil(width / most / FIVE); ; columns += FIVE) {
    const pitch = width / columns;
    const rows = Math.ceil(total / columns);
    if (rows * pitch <= height) return { columns, rows, pitch, total, lit };
  }
}
