// Quién tiene cada llave, en tres renglones: quién puso la plata, quién autoriza los celulares que cuentan, y en qué hay que creer todavía.
// Sin hooks.
import type { T } from "@/i18n/index.ts";
import type { KeyHolder } from "./key-holder.ts";
import "./check.css";

const PARTS = ["plata", "autoriza", "creer"] as const;

export function WhoHolds({ t, holder }: { t: T; holder: KeyHolder }) {
  return (
    <section>
      <h3>{t("pozo.llave.titulo")}</h3>
      <dl className="check-keys">
        {PARTS.map((part) => (
          <div key={part} data-part={part}>
            <dt>{t(`pozo.llave.${part}`)}</dt>
            <dd>{t(`pozo.llave.${holder}.${part}`)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
