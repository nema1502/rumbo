"use client";
// La gente por la que paga un auspicio: cada persona, parada en su moneda. Las monedas sin nadie son la plata que todavía espera
// a alguien; cuando el auspicio cierra se van, y quedan los lugares, punteados. No se parecen a quienes vinieron, a propósito: son
// un conteo, y el elenco es siempre el mismo.
import { useState, type CSSProperties } from "react";
import { Figure, PAPER } from "@/components/aura/person/Figure.tsx";
import { lookOf } from "@/components/aura/person/look.ts";
import "@/components/aura/person/person.css";
import { round } from "@/world/flat/view.ts";
import { seatPeople, type Seat } from "./crowd-seats.ts";
import { coinState, type CoinState, type DrawnCrowd } from "./pool-view.ts";
import "./crowd.css";

/** El lugar de la foto, en píxeles de un celular de 390. En una pantalla más ancha crece entera. */
const ROOM = { width: 350, height: 296, most: 78 };
/** Las semillas del elenco (person/look.ts): elegidas para que haya de todo, y que dos seguidas no se parezcan. */
const CAST = "Kanti Bruno Jorge Teo Walter Olga Kiara Víctor Quique Raúl Ivo Vilma Duna Abi Orlando Flor Zara Yola Dino Memo Uma Illari Emi Vera".split(" ");
/** Lo que ocupa una persona de brazo a brazo en su papel: en la foto, eso mide un lugar. */
const SHOULDERS = 158;
/** La moneda, en anchos de un lugar. El canto es más alto en la fila de adelante: ahí va escrito cuánto vale. */
const COIN = { rx: 0.47, ry: 0.17, edge: 0.12, frontEdge: 0.22 };
/** En un lugar más chico que este, el monto escrito en el canto no se lee. */
const READABLE = 44;

interface PaidCrowdProps {
  crowd: DrawnCrowd;
  /** Lo que se paga por cada persona, ya escrito: "1", "0,50". */
  amount: string;
  /** Ya cerró: las monedas que nadie usó volvieron a quien las puso. */
  isClosed: boolean;
}

export function PaidCrowd({ crowd, amount, isClosed }: PaidCrowdProps) {
  const { places, people } = crowd;
  // Se mueve solo lo que pasa mientras se mira: cae quien entra, y si el auspicio cierra, las monedas que sobraron se van.
  const [atFirst] = useState({ people, isClosed });
  const { rows, height } = seatPeople(places, people, ROOM);
  const bottom = (COIN.ry + COIN.frontEdge) * rows[0]![0]!.size + 1;

  const spot = (seat: Seat, isFront: boolean) => {
    const coin = coinState(seat.index, crowd, { isClosed, wasClosed: atFirst.isClosed });
    const isEmpty = coin === "leaves" || coin === "back";
    return (
      <g key={seat.index} className="crowd-seat" style={{ transform: `translate(${round(seat.x)}px, ${round(seat.y)}px)` }}>
        {isEmpty && <ellipse className="crowd-empty" rx={round(seat.size * COIN.rx)} ry={round(seat.size * COIN.ry)} />}
        {coin !== "back" && <Coin size={seat.size} amount={isFront ? amount : null} state={coin} />}
        {seat.index < people && <Standing seat={seat} isNew={seat.index >= atFirst.people} />}
      </g>
    );
  };

  return (
    <svg className="crowd" viewBox={`0 ${-Math.ceil(height)} ${ROOM.width} ${Math.ceil(height + bottom)}`} aria-hidden="true">
      <Cast people={people} />
      {/* De atrás para adelante: cada fila tapa los pies de la que tiene detrás. */}
      {rows
        .map((row, at) => (
          <g key={at} className="crowd-row" style={{ "--row": at } as CSSProperties}>
            {row.map((seat) => spot(seat, at === 0))}
          </g>
        ))
        .reverse()}
    </svg>
  );
}

/** Cada persona del elenco, una sola vez: las de la foto son copias, y así cien pesan casi lo mismo que veinte. */
const Cast = ({ people }: { people: number }) => (
  <defs>
    {CAST.slice(0, people).map((seed, i) => (
      <symbol key={seed} id={`crowd-${i}`} viewBox={`0 ${-PAPER.above} ${PAPER.width} ${PAPER.height}`}>
        <Figure look={lookOf(seed)} />
      </symbol>
    ))}
  </defs>
);

function Standing({ seat: { index, size }, isNew }: { seat: Seat; isNew: boolean }) {
  const scale = size / SHOULDERS;
  return (
    <use
      href={`#crowd-${index % CAST.length}`}
      className="crowd-person"
      data-lands={isNew || undefined}
      x={round((-PAPER.width / 2) * scale)}
      y={round(size * COIN.ry * 0.35 - (PAPER.feet + PAPER.above) * scale)}
      width={round(PAPER.width * scale)}
      height={round(PAPER.height * scale)}
    />
  );
}

/** `amount` va solo en la fila de adelante: en las otras el canto casi no se ve. */
function Coin({ size, amount, state }: { size: number; amount: string | null; state: CoinState }) {
  const [rx, ry] = [round(size * COIN.rx), round(size * COIN.ry)];
  const edge = round(size * (amount === null ? COIN.edge : COIN.frontEdge));
  return (
    <g className="crowd-coin" data-state={state}>
      <path className="crowd-edge" d={`M${-rx} 0V${edge}A${rx} ${ry} 0 0 0 ${rx} ${edge}V0Z`} />
      <ellipse className="crowd-face" rx={rx} ry={ry} />
      <ellipse className="crowd-rim" rx={round(rx * 0.8)} ry={round(ry * 0.77)} strokeWidth={Math.max(0.6, round(size * 0.022))} />
      {amount !== null && size >= READABLE && (
        <text className="crowd-amount" y={round(ry + edge * 0.6)} fontSize={round(edge * 0.98)}>
          {amount}
        </text>
      )}
    </g>
  );
}
