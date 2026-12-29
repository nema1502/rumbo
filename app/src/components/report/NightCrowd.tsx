"use client";
// La gente del informe, de noche: cada persona que vino levanta su credencial encendida, y de quien se inscribió y no vino queda el
// contorno. Así se cuenta de un vistazo cuántas vinieron de cuántas, sin ningún dato de nadie. No usa hooks: va al navegador para que
// el dibujo de la gente no viaje dos veces.
import type { CSSProperties } from "react";
import { Outline, PAPER } from "@/components/scene/person/Figure.tsx";
import { lookOf } from "@/components/scene/person/look.ts";
import { Cast, CastMember, paperOn, standAt } from "@/components/sponsor/Cast.tsx";
import { seatPeople, type Figures } from "@/components/sponsor/crowd-seats.ts";
import "@/components/sponsor/crowd.css";
import "./night-crowd.css";

/** El lugar de la foto, en píxeles de un celular de 390. En una pantalla más ancha crece entera. */
const ROOM = { width: 350, height: 300, most: 78 };
/** Cuánto sale la luz del lugar de quien la levanta, en anchos de ese lugar. */
const HAND_OUT = 0.23;
/** El papel de una persona, igual para la que vino, para su luz y para la que no está: van una encima de la otra. */
const paper = `0 ${-PAPER.above} ${PAPER.width} ${PAPER.height}`;
/** Quien no vino no es nadie en particular: siempre la misma silueta. */
const NOBODY = { ...lookOf(""), hair: "short", skirt: false, wheelchair: false } as const;

export function NightCrowd({ crowd: { places, people } }: { crowd: Figures }) {
  // Quien no vino también ocupa un lugar de persona: por eso todos cuentan como gente al armar las filas.
  const { rows, height } = seatPeople(places, places, ROOM);
  // La mano en alto de la última de cada fila sale de su lugar: el papel es más ancho, y ninguna luz se corta.
  const reach = Math.ceil(rows[0]![0]!.size * HAND_OUT);
  const view = `0 ${-Math.ceil(height)} ${ROOM.width + reach} ${Math.ceil(height) + 1}`;
  return (
    <div className="crowd night-crowd" aria-hidden="true">
      <svg className="crowd-picture" viewBox={view}>
        <Cast people={people} className="crowd-raises" />
        <symbol id="crowd-nobody" viewBox={paper}>
          <g className="crowd-nobody">
            <Outline look={NOBODY} reach={7} />
          </g>
          <g className="crowd-nobody" data-inside="">
            <Outline look={NOBODY} reach={2} />
          </g>
        </symbol>
        {/* De atrás para adelante: cada fila tapa los pies de la que tiene detrás. */}
        {rows.flat().reverse().map((seat) => (
          <g key={seat.index} style={standAt(seat)}>
            {seat.index < people ? <CastMember seat={seat} /> : <use href="#crowd-nobody" {...paperOn(seat.size)} />}
          </g>
        ))}
      </svg>
      {/* Las luces, en su propia capa: se encienden por filas, y no hay que volver a pintar a la gente. */}
      <svg className="crowd-lights" viewBox={view}>
        <symbol id="crowd-light" viewBox={paper} overflow="visible">
          <LitPass />
        </symbol>
        {rows.map((row, i) => (
          <g key={i} className="crowd-lights-row" style={{ "--row": i } as CSSProperties}>
            {row
              .filter(({ index }) => index < people)
              .map((seat) => (
                <g key={seat.index} style={standAt(seat)}>
                  <use href="#crowd-light" {...paperOn(seat.size)} />
                </g>
              ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** La credencial en alto, encendida: arriba de la mano, en el hueco que queda entre dos cabezas. Su luz son las bandas del resplandor. */
const LitPass = () => (
  <g transform="translate(200 52)">
    <rect className="light-far" x="-34" y="-41" width="68" height="82" rx="25" />
    <rect className="light-near" x="-26" y="-33" width="52" height="66" rx="17" />
    <rect className="light-pass" x="-18" y="-25" width="36" height="50" rx="9" />
    <circle className="light-ring" r="10" />
    <path className="light-needle" d="M0-8 3.4 0 0 8-3.4 0Z" transform="rotate(35)" />
  </g>
);
