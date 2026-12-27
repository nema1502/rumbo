"use client";
// El botón grande de la página del evento, cuando lleva a otra pantalla. Contesta en el acto: mientras la otra llega, la aguja busca
// adentro del botón.
import Link, { useLinkStatus } from "next/link";
import "./entry.css";

function Needle() {
  const { pending } = useLinkStatus();
  return pending && <i className="button-needle busca" aria-hidden="true" />;
}

export function MainLink({ href, children }: { href: string; children: string }) {
  return (
    <Link className="boton boton-primario" href={href}>
      <Needle />
      {children}
    </Link>
  );
}
