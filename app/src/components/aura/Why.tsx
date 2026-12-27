"use client";
// El "?" redondo: lo que hace falta explicar, guardado. Cerrado no ocupa lugar; al tocarlo sube una hoja con la explicación.
import type { ReactNode } from "react";
import { Pop } from "./Pop.tsx";

export function Why({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Pop className="why" label={title} icon={<span aria-hidden="true">?</span>}>
      <strong className="why-title">{title}</strong>
      <div className="why-text">{children}</div>
    </Pop>
  );
}
