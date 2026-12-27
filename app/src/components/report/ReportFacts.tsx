// Las tres cosas que van con la gente que entró, cada una con su número, al pie de la foto. Cuáles son lo decide reportFacts
// (report-view.ts). Sin hooks.
import { Usdc } from "@/components/sponsor/Usdc.tsx";
import { formatAmount, type Lang, type T } from "@/i18n/index.ts";
import type { ReportFact } from "./report-view.ts";

/** Cada persona vale 1 en casi todos los auspicios: sin la moneda al lado, lo que se pagó parece más gente. */
const isMoney = ({ kind }: ReportFact): boolean => kind === "paid" || kind === "returned";

export function ReportFacts({ t, lang, facts }: { t: T; lang: Lang; facts: readonly ReportFact[] }) {
  if (facts.length === 0) return null;
  return (
    <ul className="report-facts">
      {facts.map((fact) => (
        <li key={fact.kind === "benefit" ? fact.id : fact.kind}>
          {isMoney(fact) ? <Usdc amount={formatAmount(lang, fact.value)} /> : <b>{formatAmount(lang, fact.value)}</b>}
          <span>
            {fact.kind === "benefit" ? <span data-dato>{fact.name}</span> : t(fact.kind === "repeats" && fact.value === 1 ? "informe.dato.repeat" : `informe.dato.${fact.kind}`)}{" "}
            {fact.kind === "benefit" && <small>{t("informe.dato.parte", { n: Math.round((fact.value / fact.of) * 100) })}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}
