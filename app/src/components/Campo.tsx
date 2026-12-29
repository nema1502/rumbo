import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { clases } from "./clases.ts";

interface CampoProps extends Omit<ComponentPropsWithoutRef<"input">, "id"> {
  id: string;
  etiqueta: string;
  ayuda?: string;
  error?: string;
  /** Si se pasa, reemplaza al input (un select o un textarea, por ejemplo). */
  children?: ReactNode;
}

/** Un campo con su etiqueta, su ayuda y su error. El error se anuncia a los lectores de pantalla. */
export function Campo({ id, etiqueta, ayuda, error, children, className, ...inputProps }: CampoProps) {
  const describedBy = clases(ayuda && `${id}-ayuda`, error && `${id}-error`) || undefined;
  return (
    <div className={clases("campo", error && "con-error", className)}>
      <label className="campo-etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      {children ?? <input id={id} aria-describedby={describedBy} aria-invalid={error ? true : undefined} {...inputProps} />}
      {ayuda && (
        <p className="campo-ayuda" id={`${id}-ayuda`}>
          {ayuda}
        </p>
      )}
      {error && (
        <p className="campo-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
