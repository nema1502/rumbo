"use client";
// Un dato, escrito en enorme: la letra se achica lo justo para que entre en su renglón. Es un campo común del navegador, así que el
// teclado, el autocompletado y el lector de pantalla son los de siempre.
import type { ComponentPropsWithoutRef, Ref } from "react";
import { nameSize } from "@/components/scene/big-name.ts";
import "./entry.css";

interface BigFieldProps extends Omit<ComponentPropsWithoutRef<"input">, "value" | "onChange" | "style"> {
  id: string;
  value: string;
  /** Lo que se ve mientras está vacío. */
  example: string;
  hasError: boolean;
  field?: Ref<HTMLInputElement>;
  /** Lo más grande que puede ser la letra. */
  most?: number;
  onValue(value: string): void;
}

/** El problema de un dato, escrito debajo (Wrong). */
const PROBLEM_ID = "problema";

export function BigField({ id, value, example, hasError, field, most = 58, onValue, className = "", ...input }: BigFieldProps) {
  const size = nameSize(value || example, { width: 344, height: most * 1.14, most, lines: 1 });
  return (
    <input
      id={id}
      name={id}
      ref={field}
      className={`ask-field ${className}`}
      value={value}
      placeholder={example}
      enterKeyHint="next"
      autoCorrect="off"
      spellCheck={false}
      aria-invalid={hasError || undefined}
      aria-describedby={hasError ? PROBLEM_ID : undefined}
      style={{ fontSize: `max(24px, min(${size}px, ${((size / 390) * 100).toFixed(2)}vw))` }}
      onChange={(event) => onValue(event.target.value)}
      {...input}
    />
  );
}

export function Wrong({ children }: { children: string }) {
  return (
    <p className="ask-wrong" id={PROBLEM_ID} role="alert">
      {children}
    </p>
  );
}

/** Los campos de una persona, con los nombres de siempre: el navegador los completa solo. */
export const PERSON_FIELDS = {
  name: { id: "nombre", type: "text", autoComplete: "name", autoCapitalize: "words", maxLength: 80 },
  email: { id: "correo", type: "email", autoComplete: "email", autoCapitalize: "none", inputMode: "email", maxLength: 120 },
} as const;
