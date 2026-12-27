"use client";
// Las cifras, para quien organiza: cada cosa que se entrega con cuántas van y cuántas faltan, y cómo va la ruta de stands. Nunca
// muestra correos: el ranking usa el nombre de pila o el alias que cada persona eligió.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { LiveState } from "@/server/vivo.ts";

/** Las filas del ranking que se miran de un vistazo. */
const MAX_FILAS = 5;

export function Cifras({ state }: { state: LiveState }) {
  const t = useT();
  const { capacity, issued, entered, benefits, route } = state;
  return (
    <>
      <ul className="viv-cifras">
        <Cifra nombre={t("vivo.entraron")} valor={entered} total={capacity ?? issued} />
        {/* Una por cada canje que no es premio, con el nombre que le puso quien organiza. */}
        {benefits.map(({ id, name, delivered, granted }) => (
          <Cifra key={id} nombre={name} esDato valor={delivered} total={granted} />
        ))}
      </ul>
      {route.enabled && <Ruta route={route} />}
    </>
  );
}

function Cifra({ nombre, esDato, valor, total }: { nombre: string; esDato?: boolean; valor: number; total: number }) {
  const lang = useLang();
  const porcentaje = total > 0 ? Math.min(100, (valor / total) * 100) : 0;
  return (
    <li className="viv-cifra">
      <span className="viv-cifra-nombre" data-dato={esDato}>
        {nombre}
      </span>
      <b key={valor}>{formatAmount(lang, valor)}</b>
      <small>/ {formatAmount(lang, total)}</small>
      <span className="viv-barra" aria-hidden="true">
        <i style={{ width: `${porcentaje}%` }} />
      </span>
    </li>
  );
}

function Ruta({ route }: { route: LiveState["route"] }) {
  const t = useT();
  const meta = route.target ?? route.standCount;
  return (
    <section className="viv-ruta" aria-labelledby="viv-ruta">
      <h3 id="viv-ruta">
        {t("vivo.ruta.titulo")} <small>{t("vivo.ruta.completaron", { n: route.completed })}</small>
      </h3>
      <ol className="viv-ranking">
        {route.ranking.slice(0, MAX_FILAS).map((row) => (
          <li key={row.rank} data-completa={row.completed || undefined}>
            <b>{row.rank}</b>
            <span data-dato>{row.label ?? t("vivo.anonimo")}</span>
            <span className="viv-avance" role="img" aria-label={t("vivo.ruta.avance", { n: Math.min(row.visited, meta), meta })}>
              {Array.from({ length: meta }, (_, i) => (
                <i key={i} data-visto={i < row.visited || undefined} />
              ))}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
