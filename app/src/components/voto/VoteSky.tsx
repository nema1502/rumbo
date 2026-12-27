"use client";
// El cielo de la votación: un farol por cada voto contado y, cuando esta persona vota, el suyo. Su papeleta se dobla, se vuelve
// farol y se va encendiendo mientras el celular la sella y la manda. Recién cuando la red la muestra contada sube con los demás, y
// desde ahí no se sabe cuál es.
import type { CSSProperties } from "react";
import { FarLantern, Lantern } from "./Lantern.tsx";
import { lanternAt, lanternSky } from "./lantern-sky.ts";
import { clothOf } from "./VoteFlags.tsx";

interface VoteSkyProps {
  /** Los votos que ya se contaron, sin este. */
  votes: number;
  /** Lo que se eligió, para verlo doblarse. Null si votó antes de abrir esta página: su farol ya está entre los otros. */
  ballot: { option: number; label: string } | null;
  lit: 0 | 1 | 2 | 3 | 4;
  /** Ya cuenta: sube. */
  isUp: boolean;
}

const placed = ({ x, y, scale }: ReturnType<typeof lanternAt>, order: number) => ({ "--x": x.toFixed(2), "--y": y.toFixed(2), "--far": scale.toFixed(2), "--turn": order % 24 }) as CSSProperties;

export function VoteSky({ votes, ballot, lit, isUp }: VoteSkyProps) {
  return (
    <div className="vote-sky" aria-hidden="true">
      {lanternSky(votes).map((lantern, i) => (
        <i key={i} className="vote-far" style={placed(lantern, i)}>
          <FarLantern />
        </i>
      ))}
      {ballot && (
        <div className="vote-own" data-up={isUp || undefined} style={{ ...clothOf(ballot.option), ...placed(lanternAt(votes, votes + 1), 0) }}>
          <div className="vote-own-sways">
            <Lantern lit={lit} />
          </div>
          {/* La papeleta en dos mitades, para que la de arriba se doble sobre la de abajo y lo elegido quede adentro. */}
          <div className="vote-paper">
            <span className="vote-paper-low">
              <b>{ballot.label}</b>
            </span>
            <span className="vote-paper-top">
              <span className="vote-paper-front">
                <b>{ballot.label}</b>
              </span>
              <i className="vote-paper-back" />
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
