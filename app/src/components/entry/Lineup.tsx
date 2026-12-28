"use client";
// El equipo, parado en fila delante de la isla: quienes ya tienen nombre, pintados, y los lugares libres, de madera. Se toca a uno para
// escribir sus datos.
import { Person } from "@/components/scene/Person.tsx";
import { useT } from "@/i18n/client.tsx";
import "./entry.css";

interface LineupProps {
  names: readonly string[];
  /** A quién se está anotando, o null. */
  current: number | null;
  /** Hasta quién se puede tocar: los lugares se llenan en orden. */
  open: number;
  /** Ya están todos: saludan. */
  isDone?: boolean;
  onPick?(index: number): void;
}

export function Lineup({ names, current, open, isDone = false, onPick }: LineupProps) {
  const t = useT();
  return (
    <div className="stage-who lineup">
      {names.map((name, i) => {
        const person = <Person key={name.length} className="painted" seed={name} bare={name === ""} pose={isDone && name !== "" ? "wave" : "stand"} />;
        const label = name || t("kit.equipo.integrante", { n: i + 1 });
        return onPick ? (
          <button key={i} type="button" className="toca" aria-label={label} aria-current={i === current || undefined} disabled={i > open} onClick={() => onPick(i)}>
            {person}
          </button>
        ) : (
          <span key={i}>{person}</span>
        );
      })}
    </div>
  );
}
