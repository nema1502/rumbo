"use client";
// Quien llega, por el puente y con su celular en la mano, adentro de la mira. Leerla es un toque: verde entero, y su lugar queda para
// quien sigue. Es la misma persona y el mismo QR que en la puerta de cualquier evento.
import { useMemo } from "react";
import { Person } from "@/components/scene/Person.tsx";
import { Aim } from "@/components/escaner/Aim.tsx";
import { renderQrSvg } from "@/lib/qr-svg.ts";

export interface Guest {
  person: number;
  name: string;
}

/** `code`: lo que muestra su celular ahora. Vacío mientras se arma. */
export function Arriving({ guest: { name }, code, isNext }: { guest: Guest; code: string; isNext: boolean }) {
  const qr = useMemo(() => (code ? renderQrSvg(code, { cellSize: 4, margin: 2 }) : ""), [code]);
  return (
    <div className="game-guest" data-next={isNext || undefined}>
      <div className="game-guest-walks">
        <Person seed={name} />
      </div>
      <div className="game-phone" data-ready={qr !== "" || undefined} aria-hidden="true">
        <div dangerouslySetInnerHTML={{ __html: qr }} />
      </div>
      <Aim />
    </div>
  );
}

/** Ya se la leyó: se prende y sigue de largo, hacia el evento. */
export function Entering({ guest: { name } }: { guest: Guest }) {
  return (
    <div className="game-guest" data-leaving aria-hidden="true">
      <div className="game-guest-walks">
        <Person seed={name} pose="wave" glow={3} />
      </div>
      <Aim />
    </div>
  );
}
