"use client";
// Ya cerró: quién ganó, tan grande como entre, bajo la luz del faro. Las demás van abajo con lo suyo, sin barras: con el número al
// lado del nombre alcanza.
import type { Ref } from "react";
import { BigName } from "@/components/scene/BigName.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { isSecret } from "@/lib/voto/mezcla.ts";
import { byVotes, votesOf, winners } from "@/lib/voto/resultado.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";

/** "votos", según cuántos sean y si hay más de una ganadora. */
function votesKey(votes: number, isTie: boolean): string {
  if (isTie) return votes === 1 ? "voto.publica.cadaUna1" : "voto.publica.cadaUna";
  return votes === 1 ? "voto.publica.voto1" : "voto.publica.votos";
}

/** El lugar de quien ganó, en un celular de 390. Si empatan, se lo reparten. */
const ROOM = { width: 350, height: 236, most: 112 };

interface VoteWonProps {
  ballot: BallotView;
  /** Adentro de la credencial, que ya tiene su título: para llevar ahí a quien usa el teclado, si cerró mientras votaba. */
  title?: Ref<HTMLHeadingElement>;
}

export function VoteWon({ ballot: { event, question, options, voted, checkedIn }, title }: VoteWonProps) {
  const t = useT();
  const lang = useLang();
  const number = (n: number) => formatAmount(lang, n);
  const won = winners(options);
  const rest = byVotes(options).filter((option) => !won.includes(option));
  const votes = won[0] ? votesOf(won[0]) : 0;
  const Title = title ? "h2" : "h1";
  return (
    <>
      <SceneBar event={event.name} aside={won.length > 1 && t("voto.publica.empate")} />
      <i className="result-beam" />
      <div className="result-won">
        <p className="result-question">{question}</p>
        {won.length === 0 ? (
          <Title ref={title} tabIndex={-1} className="result-none a-la-vista">
            {t("voto.publica.sinVotos")}
          </Title>
        ) : (
          <Title ref={title} tabIndex={-1} className="a-la-vista">
            {won.map(({ label }) => (
              <BigName key={label} as="strong" {...ROOM} height={ROOM.height / won.length}>
                {label}
              </BigName>
            ))}
          </Title>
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
        <p className="result-people">
          {t("voto.publica.votaronDe", { n: number(voted), total: number(checkedIn) })} {isSecret(voted, options) && t("voto.publica.nadieSabe")}
        </p>
      </div>
    </>
  );
}
