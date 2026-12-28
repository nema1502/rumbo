// La plata de un auspicio partida en dos: lo que se pagó y lo que vuelve. Sin hooks.
import { formatAmount, type Lang, type T } from "@/i18n/index.ts";
import type { PoolView } from "@/server/pozo.ts";
import { Usdc } from "./Usdc.tsx";
import "./pool.css";

/** Las palabras de cada parte: en la página pública, las de quien mira; en la de quien auspicia, las de su plata. */
const LABELS = { paid: "pozo.pago", paying: "pozo.pagando", back: "pozo.vuelve", wentBack: "pozo.volvio" };

interface MoneyProps {
  t: T;
  lang: Lang;
  pool: Pick<PoolView, "released" | "pending" | "refund" | "closed">;
  labels?: typeof LABELS;
}

/** Lo que se pagó y lo que vuelve: cada bloque mide lo que vale. Abajo, los números, que entran aunque el bloque sea finito. */
export function Money({ t, lang, pool: { released, pending, refund, closed }, labels = LABELS }: MoneyProps) {
  const parts = [
    { kind: "paid", label: labels.paid, amount: released, isShown: true },
    { kind: "paying", label: labels.paying, amount: pending, isShown: pending > 0 },
    { kind: "back", label: closed ? labels.wentBack : labels.back, amount: refund, isShown: refund > 0 },
  ].filter((part) => part.isShown);
  return (
    <>
      <div className="pool-bar" aria-hidden="true">
        {parts.map(({ kind, amount }) => amount > 0 && <i key={kind} data-part={kind} style={{ flexGrow: amount }} />)}
      </div>
      <dl className="pool-sums">
        {parts.map(({ kind, label, amount }) => (
          <div key={kind} data-part={kind}>
            <dt>{t(label)}</dt>
            <dd>
              <Usdc amount={formatAmount(lang, amount)} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
