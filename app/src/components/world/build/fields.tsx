"use client";
// Con lo que se elige en una ficha: pastillas para tocar, más y menos, una barra, y el calendario o el reloj del propio aparato.
// Abajo son casillas de verdad: con Tab se llega, con las flechas se elige y el lector de pantalla las cuenta.
import { useEffect, useId, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from "react";
import { useT } from "@/i18n/client.tsx";
import { Icon } from "@/world/icons.tsx";
import type { Range } from "@/world/places.ts";
import { stepped } from "./state.ts";

export interface ChipItem {
  id: string;
  label: ReactNode;
  /** Lo que escucha quien usa un lector de pantalla, si a la vista va un dibujo o un número solo. */
  name?: string;
  isOn: boolean;
}

interface ChipsProps {
  /** La pregunta. Si las respuestas ya la dicen, la escucha solo quien usa un lector de pantalla. */
  legend: string;
  isLegendShown?: boolean;
  /** Se elige una sola, o todas las que se quiera. */
  kind: "one" | "many";
  chips: readonly ChipItem[];
  onPick(id: string): void;
  /** Lo que va al final de la misma fila: "Otro día", por ejemplo. */
  children?: ReactNode;
}

export function Chips({ legend, isLegendShown = false, kind, chips, onPick, children }: ChipsProps) {
  const group = useId();
  return (
    <fieldset className="build-choice">
      <legend className={isLegendShown ? undefined : "oculto-visual"}>{legend}</legend>
      <div className="build-chips">
        {chips.map(({ id, label, name, isOn }) => (
          <label className="build-chip" key={id}>
            <input type={kind === "one" ? "radio" : "checkbox"} name={group} aria-label={name} checked={isOn} onChange={() => onPick(id)} />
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
  /** Lo que muestra: "Otro", o el día que se eligió si no es uno de los que se ofrecen. */
  label: ReactNode;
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

/** Con el botón apretado sigue solo, cada vez más rápido. */
const HOLD = { firstMs: 380, slowestMs: 130, fastestMs: 34, speedUp: 0.88 };

function useHold(step: () => void) {
  const latest = useRef(step);
  useEffect(() => {
    latest.current = step;
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const start = () => {
    let wait = HOLD.slowestMs;
    const again = () => {
      latest.current();
      wait = Math.max(HOLD.fastestMs, wait * HOLD.speedUp);
      timer.current = setTimeout(again, wait);
    };
    stop();
    timer.current = setTimeout(again, HOLD.firstMs);
  };
  return { onPointerDown: start, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop };
}

interface StepperProps {
  /** Qué se cuenta. A la vista ya lo dice el título de la ficha. */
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
  /** Se escribió más de lo que entra: queda en el tope, y se dice cuál es. */
  const [isOverTop, setOverTop] = useState(false);
  const type = ({ target }: ChangeEvent<HTMLInputElement>) => {
    setDraft(target.value);
    const next = target.valueAsNumber;
    setOverTop(next > top);
    if (Number.isInteger(next) && next >= range.min) onChange(Math.min(next, top));
  };
  const change = (direction: 1 | -1) => {
    setOverTop(false);
    onChange(stepped(value, range, direction));
  };
  return (
    <div className="build-choice">
      <label className="oculto-visual" htmlFor={id}>
        {legend}
      </label>
      <div className="build-stepper">
        <StepButton direction={-1} by={range.step} isAtLimit={value <= range.min} onStep={() => change(-1)} />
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
        <StepButton direction={1} by={range.step} isAtLimit={value >= top} onStep={() => change(1)} />
      </div>
      <p className="build-top" role="status">
        {isOverTop && t("mundo.armar.gente.tope", { n: top })}
      </p>
      <span className="oculto-visual" role="status">
        {value}
      </span>
    </div>
  );
}

interface StepButtonProps {
  direction: 1 | -1;
  by: number;
  isAtLimit: boolean;
  onStep(): void;
}

// En el tope quedan apagados pero no deshabilitados: deshabilitar un botón le saca el foco a quien lo está usando.
function StepButton({ direction, by, isAtLimit, onStep }: StepButtonProps) {
  const t = useT();
  const hold = useHold(onStep);
  return (
    <button type="button" aria-label={t(direction === 1 ? "mundo.armar.mas" : "mundo.armar.menos", { n: by })} aria-disabled={isAtLimit} onClick={onStep} {...hold}>
      <Icon name={direction === 1 ? "plus" : "minus"} />
    </button>
  );
}

interface SliderProps {
  legend: string;
  /** Las paradas, de menor a mayor, y en cuál está. */
  stops: readonly number[];
  at: number;
  onChange(value: number): void;
}

/** Una barra para arrastrar con el pulgar. */
export function Slider({ legend, stops, at, onChange }: SliderProps) {
  const last = stops.length - 1;
  return (
    <input
      className="build-slider"
      type="range"
      min={0}
      max={last}
      value={at}
      aria-label={legend}
      aria-valuetext={String(stops[at])}
      style={{ "--full": `${(at / last) * 100}%` } as CSSProperties}
      onChange={({ target }) => onChange(stops[target.valueAsNumber]!)}
    />
  );
}
