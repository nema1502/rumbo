"use client";
// Un dato que se escribe en grande, en la escena misma: sin caja, con el cursor y la línea de la marca. La letra se achica sola
// para que entre entero. Es un campo común: el teclado, el autocompletado y el lector de pantalla son los de siempre.
import type { ComponentPropsWithoutRef } from "react";
import { nameSize } from "@/components/aura/big-name.ts";

interface BigFieldProps extends Omit<ComponentPropsWithoutRef<"input">, "onChange"> {
  id: string;
  value: string;
  placeholder: string;
  /** Lo que salió mal con lo que se escribió. */
  error?: string;
  onValue(value: string): void;
}

/** El lugar que tiene, en píxeles de un celular de 390. Menos de 22 ya no se lee. */
const ROOM = { width: 330, height: 80, most: 60 };
const SMALLEST = 22;

export function BigField({ id, value, placeholder, error, onValue, ...input }: BigFieldProps) {
  const size = Math.max(SMALLEST, nameSize(value.trim() || placeholder, ROOM));
  return (
    <div className="big-field" data-wrong={error ? "" : undefined}>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="none"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        style={{ fontSize: size }}
        onChange={(event) => onValue(event.target.value)}
        {...input}
      />
      {error && (
        <p id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
