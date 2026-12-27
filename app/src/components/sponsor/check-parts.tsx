// Las piezas de "Comprobalo vos", para la página del auspicio y para el informe: un enlace que sale de Rumbo, un comando para copiar
// y la lista de lo que queda probado o no. Sin hooks.
import type { ReactNode } from "react";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import type { T } from "@/i18n/index.ts";
import "./check.css";

/** Un enlace que se va a otro lado, y se nota: lleva la flecha. */
export function OutLink({ href, isBig = false, children }: { href: string; isBig?: boolean; children: ReactNode }) {
  return (
    <a className={isBig ? "boton boton-secundario check-out" : "check-out"} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 16 17 7M9 7h8v8" />
      </svg>
    </a>
  );
}

/** Un texto con palabras del registro público, entre acentos graves: van como se ven allá, en letra de máquina. */
export const Coded = ({ children }: { children: string }) => <p>{children.split("`").map((part, i) => (i % 2 === 1 ? <code key={i}>{part}</code> : part))}</p>;

/** Para quien tiene una terminal: la misma pregunta, sin ninguna página en el medio. */
export function Command({ t, text }: { t: T; text: string }) {
  return (
    <div className="check-command">
      <code>{text}</code>
      <BotonCopiar texto={text} etiqueta={t("accion.copiar")} listo={t("panel.puestos.copiado")} />
    </div>
  );
}

/** Lo que prueba y lo que no. La marca acompaña: el título ya lo dice con palabras. */
export function Proofs({ title, items, areTrue = false }: { title: string; items: readonly string[]; areTrue?: boolean }) {
  return (
    <section>
      <h3>{title}</h3>
      <ul className="check-proofs" data-true={areTrue || undefined}>
        {items.map((item) => (
          <li key={item}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={areTrue ? "M6 12.5 10.2 17 18 8" : "M7 12h10"} />
            </svg>
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}
