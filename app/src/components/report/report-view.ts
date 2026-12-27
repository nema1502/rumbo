// Lo que cuenta el informe para quien auspicia, decidido aparte de cómo se ve: qué tres cosas van con la gente que entró. Los datos los
// junta server/informe/auspicio.ts, y a cuánta gente se dibuja lo dice sponsor/crowd-seats.ts.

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
