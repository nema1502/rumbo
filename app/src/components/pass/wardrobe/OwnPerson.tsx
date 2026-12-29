"use client";
// La persona, que se toca para vestirla. Donde no se puede cambiar es la de siempre, y no se toca.
import type { ComponentProps } from "react";
import { Person } from "@/components/scene/Person.tsx";
import { useT } from "@/i18n/client.tsx";
import { useOwnCharacter } from "./OwnCharacter.tsx";
import "./own-person.css";

/** Una percha: ahí se cambia la ropa. */
export const Hanger = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.6 6.4A2.4 2.4 0 1 1 12 8.8v1.9M12 10.7 3.6 16.4c-1.1.8-.6 2.4.7 2.4h15.4c1.3 0 1.8-1.6.7-2.4z" />
  </svg>
);

interface OwnPersonProps extends ComponentProps<typeof Person> {
  /** Mientras cruza el puente todavía no se la toca. */
  isBusy?: boolean;
}

/** La otra puerta al ropero, escrita: para quien no se imagina que a la persona se la puede tocar. */
export function DressButton({ className }: { className?: string }) {
  const t = useT();
  const own = useOwnCharacter();
  if (!own) return null;
  return (
    <button type="button" className={className} aria-haspopup="dialog" onPointerEnter={own.warm} onFocus={own.warm} onClick={() => own.open(document.querySelector(".own-person") ?? document.body)}>
      {t("personaje.abrir")}
    </button>
  );
}

/** `code`: el que trae la página, para donde no se puede cambiar. */
export function OwnPerson({ className = "", isBusy = false, code: brought, pose, ...person }: OwnPersonProps) {
  const t = useT();
  const own = useOwnCharacter();
  if (!own) return <Person className={className} code={brought} pose={pose} {...person} />;
  const { code, isFresh, open, warm } = own;
  return (
    <button type="button" className={`own-person ${className}`} data-fresh={isFresh || undefined} disabled={isBusy} aria-label={t("personaje.abrir")} aria-haspopup="dialog" onPointerEnter={warm} onFocus={warm} onClick={(event) => open(event.currentTarget)}>
      <Person code={code} pose={isFresh ? "wave" : pose} {...person} />
      <i className="own-mark">
        <Hanger />
      </i>
    </button>
  );
}
