// La credencial del final, quieta: el cielo de su hora, la rosa de oro, la aguja, el aro del color del evento y las luces
// (GlowFrame), y el fondo de la credencial (GlowGround). Es lo primero que se ve, y lo que queda si el celular no puede con la luz de
// la placa (glow.ts), que pinta lo mismo en movimiento. Los tres acabados tienen la misma forma. No usa hooks.
import { ACCENTS } from "@/world/flat/palette.ts";
import type { AccentId } from "@/world/types.ts";
import type { Glow } from "../day.ts";
import type { Dress } from "./finish.ts";
import { CARD, HOOP, NEEDLE } from "./layout.ts";

/** A cuánto del borde de la credencial llega cada aro del cielo, de afuera hacia adentro. */
const REACH = [150, 92, 52, 18] as const;
const POINTS = 32;
/** Cada cuánto va una luz. */
const BULB_EVERY = 29;
const PAPER = `${-CARD.width / 2} ${-CARD.height / 2} ${CARD.width} ${CARD.height}`;

/** El borde de la credencial, corrido hacia afuera. */
function outline(by: number) {
  const [width, height] = [CARD.width + 2 * by, CARD.height + 2 * by];
  return { x: -width / 2, y: -height / 2, width, height, rx: CARD.round + by };
}

/** A cuánto está el aro en esa dirección: sobre un costado recto o, cerca de la esquina, un poco más adentro. */
function rimAt(turn: number): number {
  const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
  return Math.min((CARD.width / 2 + 24) / Math.max(sin, 1e-4), (CARD.height / 2 + 24) / Math.max(cos, 1e-4), Math.hypot(CARD.width / 2, CARD.height / 2) + 8);
}

const at = (turn: number, far: number) => `${(Math.sin(turn) * far).toFixed(1)} ${(-Math.cos(turn) * far).toFixed(1)}`;

// ---------- Los metales, sin la placa ----------

/** Un espejo quieto: bandas de luz y de sombra en diagonal, que cruzan todo lo que es de ese metal. Va una sola vez por dibujo. */
function Metal({ id, tones, dark }: { id: string; tones: readonly string[]; dark: string }) {
  const stops = [[0, tones[1]], [0.18, tones[2]], [0.34, tones[1]], [0.42, tones[0]], [0.5, tones[1]], [0.72, dark], [0.9, tones[2]], [1, tones[1]]] as const;
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-180" y1="-200" x2="0" y2="-60" spreadMethod="repeat">
      {stops.map(([offset, color]) => <stop key={offset} offset={offset} stopColor={color} />)}
    </linearGradient>
  );
}

/** Lo que es casi negro en cada metal. */
const DEEP = { black: "#1c1206", color: "#c2831d", chrome: "#3b4568" } as const;

/** Un punto del cielo de la negra: el mismo resplandor que pinta la placa (aglow, en light.glsl.ts). */
function aglow(sky: Dress["sky"], t: number): string {
  const step = Math.min(3.999, Math.max(0, t) * 4);
  const [from, to] = [sky[Math.floor(step)]!, sky[Math.floor(step) + 1]!];
  return `color-mix(in srgb, ${to} ${((step % 1) * 100).toFixed(0)}%, ${from})`;
}
/** Hasta dónde llega ese resplandor, y en cuántos pasos: tantos que no se cuentan. */
const [HALO, STEPS] = [210, 40];

function Sky({ dress: { finish, sky } }: { dress: Dress }) {
  if (finish !== "black") return REACH.map((reach, i) => <rect key={reach} {...outline(reach)} fill={sky[i + 1]} />);
  return Array.from({ length: STEPS }, (_, i) => {
    const reach = HALO * (1 - i / STEPS) ** 1.5;
    return <rect key={i} {...outline(reach)} fill={aglow(sky, 0.78 * Math.exp(-reach / 36) + 0.34 * Math.exp(-reach / 120) - 0.34 * Math.exp(-HALO / 120))} />;
  });
}

/** Las puntas de la rosa, cada una en dos caras: una que mira a la luz y otra que no. En la negra, los ocho rumbos son de oro y los demás, de obsidiana. */
function Rose({ dress: { finish, sky, metal } }: { dress: Dress }) {
  const half = Math.PI / POINTS;
  return Array.from({ length: POINTS }, (_, i) => {
    const turn = (i / POINTS) * 2 * Math.PI;
    const tall = i % 8 === 0 ? 74 : i % 4 === 0 ? 62 : i % 2 === 0 ? 44 : 27;
    const tip = at(turn, rimAt(turn) + tall);
    const isStone = finish === "black" && i % 4 !== 0;
    return [-1, 1].map((side) => {
      const facesLight = Math.cos(turn + (side * Math.PI) / 2 + 0.6) > 0;
      const face = `M${tip}L${at(turn + side * half, rimAt(turn + side * half) - 10)}L${at(turn, rimAt(turn) - 10)}Z`;
      if (isStone) return <path key={`${i} ${side}`} d={face} fill={facesLight ? "#1b1a21" : "#050507"} stroke={sky[3]} strokeWidth={facesLight ? 0.9 : 0.35} strokeLinejoin="round" />;
      if (finish === "color") return <path key={`${i} ${side}`} d={face} fill={metal[facesLight ? 1 : 2]} />;
      return <path key={`${i} ${side}`} d={face} fill={facesLight ? "url(#glow-metal)" : finish === "black" ? "#3a2509" : metal[2]} />;
    });
  });
}

/** El aro del color del evento. En la negra es laca, y el color se le ve alrededor de cada luz; en la de cromo, acero con un filo de ese color. */
function Hoop({ accent, dress: { finish } }: { accent: AccentId; dress: Dress }) {
  const { accentDark, accent: full, accentLight } = ACCENTS[accent];
  const hoop = { ...outline(HOOP), fill: "none" };
  const rims = { black: "url(#glow-metal)", color: accentDark[0], chrome: accentLight[0] }[finish];
  return (
    <>
      {finish === "black" && <rect {...outline(1.5)} fill="none" stroke="#0a0709" strokeWidth="18" />}
      <rect {...hoop} stroke={rims} strokeWidth="17" />
      <rect {...hoop} stroke={{ black: "#0b0a0c", color: full[0], chrome: "#5a6690" }[finish]} strokeWidth={finish === "color" ? 12 : 14.4} />
      {finish === "chrome" && <rect {...outline(HOOP + 2)} fill="none" stroke="#dfe5f6" strokeWidth="5" />}
    </>
  );
}

/** Cada luz: del halo al centro, qué tan ancha y qué tan llena. En la negra alumbra de verdad, y el halo se apaga de a poco. */
const HALOS = {
  black: [[44, 0.05], [34, 0.07], [26, 0.1], [19, 0.2], [14, 0.6]],
  color: [[23, 0.34], [14, 0.85]],
  chrome: [[11.4, 1]],
} as const;

export function GlowFrame({ accent, dress, glow }: { accent: AccentId; dress: Dress; glow: Glow }) {
  const [, picked, toured, voted, both] = glow;
  const { finish, metal, sky } = dress;
  const shades = ACCENTS[accent];
  const hoop = outline(HOOP);
  const around = 2 * (hoop.width + hoop.height - 4 * hoop.rx) + 2 * Math.PI * hoop.rx;
  const every = around / Math.round(around / BULB_EVERY);
  /** Lejos de la luz, en la negra, el dorado sobre negro se pondría verdoso: ahí es ámbar. */
  const haloOf = (i: number) => (finish === "chrome" ? DEEP.chrome : finish === "black" && i < 4 ? "#ff9a3c" : metal[finish === "color" && i === 0 ? 0 : 1]);
  const bulbs = { ...hoop, fill: "none", strokeLinecap: "round" as const, strokeDasharray: `0 ${every.toFixed(2)}` };
  return (
    <svg className="glow-frame" viewBox={PAPER} aria-hidden="true">
      <Metal id="glow-metal" tones={metal} dark={DEEP[finish]} />
      <Sky dress={dress} />
      {both > 0 && <Rose dress={dress} />}
      {voted > 0 && (
        <g transform={`rotate(${NEEDLE.turn})`}>
          <path d={`M0 ${-NEEDLE.length} ${NEEDLE.width} 0H${-NEEDLE.width}Z`} fill="var(--marca-punta)" />
          <path d={`M0 ${NEEDLE.length} ${NEEDLE.width} 0H${-NEEDLE.width}Z`} fill="#1c3252" />
        </g>
      )}
      {picked > 0 && <Hoop accent={accent} dress={dress} />}
      {finish === "black" && <rect {...outline(1.6)} fill="none" stroke={sky[3]} strokeWidth="3.2" opacity=".6" />}
      {toured > 0 && (
        // Se prenden de abajo hacia arriba, tantas como lo que hizo.
        <g style={{ clipPath: `inset(${Math.round((1 - toured) * 100)}% -5% -5% -5%)` }}>
          {finish === "black" && picked > 0 && <rect {...bulbs} stroke={shades.accent[0]} strokeWidth="14" opacity=".8" />}
          {HALOS[finish].map(([wide, full], i) => (
            <rect key={wide} {...bulbs} stroke={haloOf(i)} strokeWidth={wide} opacity={full} />
          ))}
          <rect {...bulbs} stroke="#fffae6" strokeWidth="8.6" />
        </g>
      )}
    </svg>
  );
}

// ---------- El fondo ----------

/** Las casillas del dial que en ese momento miran a la lámpara: en la laca, solo esas tienen color. */
const [CELL, RING] = [Math.PI / 36, 38];
const RAINBOW = ["#ff7a45", "#facc5c", "#4dd9ba", "#5cadf5", "#a687f5", "#fa8cbf"] as const;
/** Donde se escribe, arriba de todo, el cromo se calla: hasta qué altura, contada desde el centro de la credencial, y cuánto queda. */
const [WORDS_END, QUIET] = [-184, 0.2];

function Holo({ both, dress: { lamp, middle } }: { both: number; dress: Dress }) {
  /** Desde dónde le llega la luz, en radianes. */
  const from = Math.atan2(lamp[0], -lamp[1]);
  return Array.from({ length: 4 * 17 }, (_, i) => {
    const [ring, turn] = [Math.floor(i / 17), from + ((i % 17) - 8) * CELL];
    // El mismo desorden siempre, como el de la placa
    const grain = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const [near, far] = [middle.rings + (ring - 1) * RING + 1, middle.rings + ring * RING];
    const strength = Math.cos((((i % 17) - 8) / 9) * (Math.PI / 2)) * (0.25 + 0.75 * grain) * (0.5 + 0.12 * ring) * (middle.y - Math.cos(turn) * (near + RING / 2) < WORDS_END ? QUIET : 1);
    return (
      <path
        key={i} fill={RAINBOW[Math.floor(grain * 3 + ring + (i % 17) / 6) % 6]} opacity={(strength * (0.6 + 0.4 * both)).toFixed(2)}
        d={`M${at(turn, near)}A${near} ${near} 0 0 1 ${at(turn + CELL * 0.92, near)}L${at(turn + CELL * 0.92, far)}A${far} ${far} 0 0 0 ${at(turn, far)}Z`}
      />
    );
  });
}

export function GlowGround({ dress, glow }: { dress: Dress; glow: Glow }) {
  const { finish, ground, metal, sky, middle } = dress;
  const [arrived, , , , both] = glow;
  const lip = both > 0 ? 4.4 : 1.6;
  return (
    <svg className="glow-ground" viewBox={PAPER} aria-hidden="true">
      <radialGradient id="glow-lacquer" gradientUnits="userSpaceOnUse" cx="0" cy={middle.number} r="300">
        <stop offset="0" stopColor={ground[0]} />
        <stop offset="1" stopColor={ground[1]} />
      </radialGradient>
      <clipPath id="glow-card-edge">
        <rect {...outline(0)} />
      </clipPath>
      <rect {...outline(0)} fill="url(#glow-lacquer)" />
      {finish === "black" && (
        <g clipPath="url(#glow-card-edge)">
          <g transform={`translate(0 ${middle.y})`}>
            {arrived > 0 && <Holo both={both} dress={dress} />}
            {[0, 1, 2, 3].map((i) => <circle key={i} r={middle.rings + i * RING} fill="none" stroke={metal[2]} strokeWidth=".8" opacity=".5" />)}
            {arrived > 0 && (
              <>
                <radialGradient id="glow-corona">
                  {[[0.74, 0.95], [0.78, 0.5], [0.86, 0.16], [1, 0]].map(([offset, opacity]) => <stop key={offset} offset={offset} stopColor={sky[3]} stopOpacity={opacity} />)}
                </radialGradient>
                <circle r={middle.disc / 0.74} fill="url(#glow-corona)" />
              </>
            )}
            <circle r={middle.disc} fill="#020203" stroke={arrived > 0 ? sky[4] : metal[2]} strokeWidth="1.8" />
          </g>
        </g>
      )}
      {finish === "chrome" && (
        <>
          <linearGradient id="glow-pearl" x1="0" y1="0" x2="1" y2="1">
            {["#ffd9e4", "#fff3d9", "#d8f7ea", "#d6e6ff", "#e8dcff", "#ffdcea"].map((color, i) => <stop key={color} offset={i / 5} stopColor={color} />)}
          </linearGradient>
          <rect {...outline(0)} fill="url(#glow-pearl)" opacity=".85" />
        </>
      )}
      {finish !== "color" && (
        <>
          <Metal id="glow-lip" tones={metal} dark={DEEP[finish]} />
          <rect {...outline(-lip / 2)} fill="none" stroke="url(#glow-lip)" strokeWidth={lip} />
        </>
      )}
    </svg>
  );
}
