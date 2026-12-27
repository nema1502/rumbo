"use client";
// La votación en la pantalla: mientras está abierta, cuántos votos van y nada más; al cerrar, el resultado de más a menos.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { WorldVote } from "@/world/types.ts";

/** Las opciones que se leen de lejos. En una hackatón puede haber treinta equipos. */
const SHOWN_OPTIONS = 5;

export function VoteCard({ vote }: { vote: WorldVote }) {
  const t = useT();
  const lang = useLang();
  const count = (n: number) => formatAmount(lang, n);
  if (vote.status === "ready") return null;
  return (
    <section className="live-card live-vote" aria-labelledby="live-vote">
      <h2 id="live-vote">{t("mundo.vivo.voto")}</h2>
      {vote.results ? (
        <>
          <p>{t("mundo.vivo.voto.resultado", { n: count(vote.voted) })}</p>
          <Results results={vote.results} />
        </>
      ) : (
        <>
          <p>{t("mundo.vivo.voto.abierta")}</p>
          <p className="live-votes">{vote.voted > 0 ? t("mundo.vivo.voto.van", { n: count(vote.voted) }) : t("mundo.vivo.voto.primeros")}</p>
          <p className="live-note">{t("mundo.vivo.voto.secreto")}</p>
        </>
      )}
    </section>
  );
}

function Results({ results }: { results: NonNullable<WorldVote["results"]> }) {
  const t = useT();
  const lang = useLang();
  const sorted = [...results].sort((a, b) => b.votes - a.votes);
  const most = sorted[0]?.votes ?? 0;
  const more = sorted.length - SHOWN_OPTIONS;
  return (
    <>
      <ol>
        {sorted.slice(0, SHOWN_OPTIONS).map(({ label, votes }) => (
          <li key={label} data-winning={(votes > 0 && votes === most) || undefined}>
            <span>{label}</span> <b>{formatAmount(lang, votes)}</b>
            <span className="live-bar" aria-hidden="true">
              <i style={{ width: `${most > 0 ? (votes / most) * 100 : 0}%` }} />
            </span>
          </li>
        ))}
      </ol>
      {more > 0 && <p className="live-note">{t("mundo.vivo.voto.mas", { n: more })}</p>}
    </>
  );
}
