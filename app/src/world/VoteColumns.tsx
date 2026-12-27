"use client";
// El cartel de cada columna de faroles cuando cierra la votación: cuántos votos tuvo y qué es. Sale solo con el motor; sin
// él, el resultado está en los paneles de la pantalla.
import type { WorldVote } from "./types.ts";
import { usePinned, type Pin } from "./usePinned.ts";

type Option = NonNullable<WorldVote["results"]>[number];

export function VoteColumns({ options, pin }: { options: readonly Option[]; pin: Pin }) {
  const most = Math.max(...options.map(({ votes }) => votes));
  return (
    <ul className="world-columns">
      {options.map((option, i) => (
        <Column key={option.label} column={i} option={option} winning={option.votes === most} pin={pin} />
      ))}
    </ul>
  );
}

function Column({ column, option, winning, pin }: { column: number; option: Option; winning: boolean; pin: Pin }) {
  const element = usePinned<HTMLLIElement>(pin, column);
  return (
    <li ref={element} data-winning={winning || undefined}>
      <b>{option.votes}</b> {option.label}
    </li>
  );
}
