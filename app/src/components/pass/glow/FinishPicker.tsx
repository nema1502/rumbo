"use client";
// Las tres fichas para cambiarle el acabado a la credencial (finish.ts). No dicen nada: cada una es una credencial en chico, ya con el
// suyo, y se tocan. Son botones de radio, así que con el teclado se pasa de una a otra con las flechas.
import type { CSSProperties } from "react";
import { useT } from "@/i18n/client.tsx";
import type { AccentId } from "@/world/types.ts";
import { FINISHES, dressOf, type FinishId } from "./finish.ts";
import "./finish-picker.css";

interface FinishPickerProps {
  /** Con qué nombre se agrupan. Si en la página hay dos juegos de fichas, cada uno lleva el suyo: si no, elegir en uno suelta el otro. */
  group?: string;
  picked: FinishId;
  accent: AccentId;
  hour: number;
  onPick: (finish: FinishId) => void;
}

export function FinishPicker({ group = "glow-finish", picked, accent, hour, onPick }: FinishPickerProps) {
  const t = useT();
  return (
    <fieldset className="glow-finishes" aria-label={t("pase.acabado")}>
      {FINISHES.map((finish) => {
        const { sky } = dressOf(finish, hour, accent);
        return (
          <label key={finish} className="glow-finish" style={{ "--near": sky[3], "--far": sky[2] } as CSSProperties}>
            <input type="radio" name={group} value={finish} checked={finish === picked} aria-label={t(`pase.acabado.${finish}`)} onChange={() => onPick(finish)} />
            <i aria-hidden="true" />
          </label>
        );
      })}
    </fieldset>
  );
}
