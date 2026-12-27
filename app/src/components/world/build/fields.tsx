"use client";
// Con lo que se elige en una ficha: pastillas para tocar, más y menos, y el calendario o el reloj del propio aparato. Abajo
// son casillas de verdad: con Tab se llega, con las flechas se elige y el lector de pantalla las cuenta.
import { useId, useState, type ChangeEvent, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import type { Range } from "@/world/places.ts";
import { stepped } from "./state.ts";

export interface ChipItem {
  id: string;
  label: ReactNode;
  isOn: boolean;
}

interface ChipsProps {
  legend: string;
  /** El título de la ficha ya hace la pregunta: acá la escucha solo quien usa un lector de pantalla. */
  isTitled?: boolean;
  /** Se elige una sola, o todas las que se quiera. */
  kind: "one" | "many";
  chips: readonly ChipItem[];
  onPick(id: string): void;
  /** Lo que va al final de la misma fila: "Otro día", por ejemplo. */
  children?: ReactNode;
}

export function Chips({ legend, isTitled = false, kind, chips, onPick, children }: ChipsProps) {
  const name = useId();
  return (
    <fieldset className="build-choice">
      <legend className={isTitled ? "oculto-visual" : undefined}>{legend}</legend>
      <div className="build-chips">
        {chips.map(({ id, label, isOn }) => (
          <label className="build-chip" key={id}>
            <input type={kind === "one" ? "radio" : "checkbox"} name={name} checked={isOn} onChange={() => onPick(id)} />
            <span>{label}</span>
          </label>
        ))}
        {children}
      </div>
    </fieldset>
  );
}

interface PickerChipProps {
  type: "date" | "time";
  /** Lo que hace: el lector de pantalla lo dice siempre, aunque la pastilla ya muestre lo elegido. */
  name: string;
  /** Lo que muestra: "Otro día", o el día que se eligió si no es uno de los que se ofrecen. */
  label: string;
  value: string;
  min?: string;
  isOn: boolean;
  onPick(value: string): void;
}

/** Una pastilla que abre el calendario o el reloj del aparato. El campo está ahí, transparente, encima de la palabra. */
export function PickerChip({ type, name, label, value, min, isOn, onPick }: PickerChipProps) {
  const pick = ({ target }: ChangeEvent<HTMLInputElement>) => {
    // Escribiendo con el teclado pasa por fechas a medias, del año 2 o 20: esas no cuentan.
    if (target.value && target.validity.valid) onPick(target.value);
  };
  return (
    <label className="build-chip" data-on={isOn || undefined}>
      <input type={type} aria-label={name} value={value} min={min} onChange={pick} onClick={(event) => event.currentTarget.showPicker?.()} />
      <span>{label}</span>
    </label>
  );
}

interface StepperProps {
  legend: string;
  value: number;
  range: Range;
  onChange(value: number): void;
}

/** Un número con más y menos. También se lo puede tocar y escribir, para quien necesita 47 justos. */
export function Stepper({ legend, value, range, onChange }: StepperProps) {
  const t = useT();
  const id = useId();
  /** Lo que se está escribiendo: a medio camino, "4" todavía no es un número que valga. */
  const [draft, setDraft] = useState<string | null>(null);
  const top = Math.max(range.max, value);
  const type = ({ target }: ChangeEvent<HTMLInputElement>) => {
    setDraft(target.value);
    const next = target.valueAsNumber;
    if (Number.isInteger(next) && next >= range.min && next <= top) onChange(next);
  };
  // En el tope quedan apagados pero no deshabilitados: deshabilitar un botón le saca el foco a quien lo está usando.
  const stepButton = (direction: 1 | -1, isAtLimit: boolean) => (
    <button
      type="button"
      aria-label={t(direction === 1 ? "mundo.armar.mas" : "mundo.armar.menos", { n: range.step })}
      aria-disabled={isAtLimit}
      onClick={() => onChange(stepped(value, range, direction))}
    >
      <Icon name={direction === 1 ? "plus" : "minus"} />
    </button>
  );
  return (
    <div className="build-choice">
      <label htmlFor={id}>{legend}</label>
      <div className="build-stepper">
        {stepButton(-1, value <= range.min)}
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={range.min}
          max={top}
          value={draft ?? value}
          onChange={type}
          onBlur={() => setDraft(null)}
        />
        {stepButton(1, value >= top)}
      </div>
      <span className="oculto-visual" role="status">
        {value}
      </span>
    </div>
  );
}
