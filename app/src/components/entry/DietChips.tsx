"use client";
// Lo que no come, en fichas que se tocan. Si no toca ninguna, come de todo. Lo que falte se escribe.
import { useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { DIET_IDS, DIET_MAX, type Answers, type DietId } from "./questions.ts";
import "./entry.css";

interface DietChipsProps {
  avoids: readonly DietId[];
  avoidsToo: string;
  onChange(part: Pick<Answers, "avoids"> | Pick<Answers, "avoidsToo">): void;
}

export function DietChips({ avoids, avoidsToo, onChange }: DietChipsProps) {
  const t = useT();
  const [isWriting, setWriting] = useState(avoidsToo !== "");
  const tap = (id: DietId) => onChange({ avoids: avoids.includes(id) ? avoids.filter((other) => other !== id) : [...avoids, id] });
  return (
    <div className="ask-chips" role="group" aria-labelledby="pregunta">
      {DIET_IDS.map((id) => (
        <button key={id} type="button" className="chip-big toca" aria-pressed={avoids.includes(id)} onClick={() => tap(id)}>
          {t(`escena.dieta.${id}`)}
        </button>
      ))}
      {isWriting ? (
        <input
          id="dieta"
          name="dieta"
          className="chip-big"
          autoFocus
          autoComplete="off"
          maxLength={DIET_MAX}
          aria-label={t("escena.dieta.otra")}
          placeholder={t("escena.dieta.cual")}
          value={avoidsToo}
          onChange={(event) => onChange({ avoidsToo: event.target.value })}
        />
      ) : (
        <button type="button" className="chip-big toca" onClick={() => setWriting(true)}>
          {t("escena.dieta.otra")}
        </button>
      )}
    </div>
  );
}
