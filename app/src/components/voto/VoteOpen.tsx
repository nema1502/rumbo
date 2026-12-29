"use client";
// Mientras se vota: tres números y nada más, con un farol en el cielo por cada voto. Por qué no se ve quién va ganando está en el "?".
import type { CSSProperties } from "react";
import { nameSize } from "@/components/scene/big-name.ts";
import { Big } from "@/components/scene/Big.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";
import { VoteSky } from "./VoteSky.tsx";

const QUESTION_ROOM = { width: 350, height: 112, most: 38 };

export function VoteOpen({ ballot }: { ballot: BallotView }) {
  const t = useT();
  const lang = useLang();
  const numbers = [
    ["voto.publica.entraron", ballot.checkedIn],
    ["voto.publica.anotaron", ballot.enrolled],
    ["voto.publica.votaron", ballot.voted],
  ] as const;
  return (
    <>
      <SceneBar
        event={ballot.event.name}
        aside={
          <Why title={t("voto.publica.resultado")}>
            <p>{t("voto.publica.alCerrar")}</p>
            <p>{t("voto.publica.parcial")}</p>
          </Why>
        }
      />
      <i className="vote-dusk" />
      <VoteSky votes={ballot.voted} ballot={null} lit={0} isUp={false} />
      <div className="result-open">
        <h1 style={{ "--title": `${nameSize(ballot.question, QUESTION_ROOM)}px` } as CSSProperties}>{ballot.question}</h1>
        <div className="result-numbers" style={{ "--digits": Math.max(...numbers.map(([, value]) => formatAmount(lang, value).length)) } as CSSProperties}>
          {numbers.map(([label, value]) => (
            <Big key={label} value={value} label={t(label)} />
          ))}
        </div>
      </div>
    </>
  );
}
