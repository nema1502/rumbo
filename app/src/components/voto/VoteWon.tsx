"use client";
// Ya cerró: quién ganó, tan grande como entre, bajo la luz del faro. Las demás van abajo con lo suyo, sin barras: con el número al
// lado del nombre alcanza.
import { BigName } from "@/components/aura/BigName.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { byVotes, votesOf, winners } from "@/lib/voto/resultado.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";

/** "votos", según cuántos sean y si hay más de una ganadora. */
function votesKey(votes: number, isTie: boolean): string {
  if (isTie) return votes === 1 ? "voto.publica.cadaUna1" : "voto.publica.cadaUna";
  return votes === 1 ? "voto.publica.voto1" : "voto.publica.votos";
}

/** El lugar de quien ganó, en un celular de 390. Si empatan, se lo reparten. */
const ROOM = { width: 350, height: 236, most: 112 };

export function VoteWon({ ballot: { event, question, options, voted, checkedIn } }: { ballot: BallotView }) {
  const t = useT();
  const lang = useLang();
  const number = (n: number) => formatAmount(lang, n);
  const won = winners(options);
  const rest = byVotes(options).filter((option) => !won.includes(option));
  const votes = won[0] ? votesOf(won[0]) : 0;
  return (
    <>
      <SceneBar event={event.name} aside={won.length > 1 && t("voto.publica.empate")} />
      <i className="result-beam" />
      <div className="result-won">
        <p className="result-question">{question}</p>
        {won.length === 0 ? (
          <h1 className="result-none">{t("voto.publica.sinVotos")}</h1>
        ) : (
          <h1>
            {won.map(({ label }) => (
              <BigName key={label} as="strong" {...ROOM} height={ROOM.height / won.length}>
                {label}
              </BigName>
            ))}
          </h1>
        )}
        {votes > 0 && (
          <p className="result-votes">
            <b data-dato>{number(votes)}</b> {t(votesKey(votes, won.length > 1))}
          </p>
        )}
        {rest.length > 0 && (
          <ol className="result-rest" aria-label={t("voto.publica.titulo")} data-dato>
            {rest.map((option) => (
              <li key={option.label}>
                <span>{option.label}</span> <b>{number(votesOf(option))}</b>
              </li>
            ))}
          </ol>
        )}
        <p className="result-people">{t("voto.publica.votaronDe", { n: number(voted), total: number(checkedIn) })}</p>
      </div>
    </>
  );
}
