"use client";
// La gente por la que paga un auspicio: cada persona, parada en su moneda. Las monedas sin nadie son la plata que todavía espera
// a alguien; cuando el auspicio cierra se van, y quedan los lugares, punteados.
import { useState } from "react";
import { round } from "@/world/flat/view.ts";
import { Cast, CastMember, standAt } from "./Cast.tsx";
import { seatPeople, type Room } from "./crowd-seats.ts";
import { coinState, type CoinState, type DrawnCrowd } from "./pool-view.ts";
import "./crowd.css";

/** El lugar de la foto, en píxeles de un celular de 390. En una pantalla más ancha crece entera. */
const ROOM: Room = { width: 350, height: 296, most: 78 };
/** La moneda, en anchos de un lugar. El canto es más alto en la fila de adelante: ahí va escrito cuánto vale. */
const COIN = { rx: 0.47, ry: 0.17, edge: 0.12, frontEdge: 0.22 };
/** En un lugar más chico que este, el monto escrito en el canto no se lee. */
const READABLE = 44;
/** Cuando hay más monedas que las que se ven, en cuántas filas se van perdiendo las últimas. */
const FADING = 4;

interface PaidCrowdProps {
  crowd: DrawnCrowd;
  /** Lo que se paga por cada persona, ya escrito: "1", "0,50". */
  amount: string;
  /** Ya cerró: las monedas que nadie usó volvieron a quien las puso. */
  isClosed: boolean;
  /** Otro lugar para la foto: la portada la muestra también a lo ancho. */
  room?: Room;
  /** Quiénes son, si se sabe: en el juego de /auspiciar, la gente que se leyó recién. */
  seeds?: readonly string[];
}

export function PaidCrowd({ crowd, amount, isClosed, room = ROOM, seeds }: PaidCrowdProps) {
  const { places, people } = crowd;
  // Se mueve solo lo que pasa mientras se mira: cae quien entra, y si el auspicio cierra, las monedas que sobraron se van.
  const [atFirst] = useState({ people, isClosed });
  const { rows, height } = seatPeople(places, people, room);
  const bottom = (COIN.ry + COIN.frontEdge) * rows[0]![0]!.size + 1;
  const paper = `0 ${-Math.ceil(height)} ${room.width} ${Math.ceil(height + bottom)}`;
  // De atrás para adelante: cada fila tapa los pies de la que tiene detrás.
  const spots = rows
    .flatMap((row, at) =>
      row.map((seat) => ({
        seat,
        // Solo en la fila de adelante: en las otras el canto casi no se ve.
        price: at === 0 ? amount : null,
        opacity: crowd.goesOn && seat.index >= people && rows.length - at < FADING ? (rows.length - at) / FADING : undefined,
        coin: coinState(seat.index, crowd, { isClosed, wasClosed: atFirst.isClosed }),
      })),
    )
    .reverse();
  const leaving = spots.filter(({ coin }) => coin === "leaves");

  return (
    <div className="crowd" aria-hidden="true">
      {/* Las que se van, en su propia capa y detrás de la gente: se pintan una vez, y después solo se mueven. */}
      {leaving.length > 0 && (
        <svg className="crowd-leaving" viewBox={paper}>
          {leaving.map(({ seat, price, opacity }) => (
            <g key={seat.index} style={standAt(seat)} opacity={opacity}>
              <Coin size={seat.size} price={price} state="still" />
            </g>
          ))}
        </svg>
      )}
      <svg className="crowd-picture" viewBox={paper}>
        <Cast people={people} {...(seeds && { seeds })} />
        {spots.map(({ seat, price, coin, opacity }) => (
          <g key={seat.index} className="crowd-seat" style={standAt(seat)} opacity={opacity}>
            {coin === "leaves" || coin === "back" ? (
              <ellipse className="crowd-empty" rx={round(seat.size * COIN.rx)} ry={round(seat.size * COIN.ry)} />
            ) : (
              <Coin size={seat.size} price={price} state={coin} />
            )}
            {seat.index < people && <CastMember seat={seat} drop={seat.size * COIN.ry * 0.35} className="crowd-person" isNew={seat.index >= atFirst.people} />}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** `price`: lo que vale, escrito en el canto, que entonces es más alto. Null si no va escrito. */
function Coin({ size, price, state }: { size: number; price: string | null; state: CoinState }) {
  const [rx, ry] = [round(size * COIN.rx), round(size * COIN.ry)];
  const edge = round(size * (price === null ? COIN.edge : COIN.frontEdge));
  return (
    <g className="crowd-coin" data-state={state}>
      <path className="crowd-edge" d={`M${-rx} 0V${edge}A${rx} ${ry} 0 0 0 ${rx} ${edge}V0Z`} />
      <ellipse className="crowd-face" rx={rx} ry={ry} />
      <ellipse className="crowd-rim" rx={round(rx * 0.8)} ry={round(ry * 0.77)} strokeWidth={Math.max(0.6, round(size * 0.022))} />
      {price !== null && size >= READABLE && (
        <text className="crowd-amount" y={round(ry + edge * 0.6)} fontSize={round(edge * 0.98)}>
          {price}
        </text>
      )}
    </g>
  );
}
