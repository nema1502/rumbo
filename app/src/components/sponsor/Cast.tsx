// El elenco de las dos fotos de grupo de quien auspicia: en la página del auspicio cada persona está parada en su moneda
// (PaidCrowd.tsx), y en el informe levanta su credencial encendida (report/NightCrowd.tsx). No se parecen a quienes vinieron, a
// propósito: son un conteo, y el elenco es siempre el mismo.
import { Figure, PAPER } from "@/components/scene/person/Figure.tsx";
import { lookOf, type PersonLook } from "@/components/scene/person/look.ts";
import "@/components/scene/person/person.css";
import { round } from "@/world/flat/view.ts";
import type { Seat } from "./crowd-seats.ts";

/** Las semillas (person/look.ts): elegidas para que haya de todo, y que dos seguidas no se parezcan. */
const CAST = "Renata Beto Bruno Ximena Cris Ada Abi Tomás Duna Yola Kiara Illari Kanti Zoe Memo Quique Sayari Alma Jorge Vilma Sami Víctor Kira Walter".split(" ");
/** El pañuelo y el chullo no le tocan a nadie por su nombre (look.ts). Acá sí hay quien los lleva, porque el elenco es inventado. */
const WEARS: Readonly<Record<string, Partial<PersonLook>>> = {
  Yola: { hair: "headscarf", hairColor: "#086958", under: null, flower: false },
  Memo: { hair: "chullo", hairColor: "#C9543A", under: null },
};
/** Lo que ocupa una persona de brazo a brazo en su papel: en la foto, eso mide un lugar. */
const SHOULDERS = 158;

/** Con estilo y no con un atributo: así, cuando se llena una fila, lo de atrás se corre en vez de saltar. */
export const standAt = ({ x, y }: Seat) => ({ transform: `translate(${round(x)}px, ${round(y)}px)` });

/**
 * Cada persona del elenco, una sola vez: las de la foto son copias, y así cien pesan casi lo mismo que veinte. `seeds`: otro elenco, si se
 * sabe quiénes son.
 */
export const Cast = ({ people, className = "", seeds = CAST }: { people: number; className?: string; seeds?: readonly string[] }) => (
  <defs>
    {seeds.slice(0, people).map((seed, i) => (
      <symbol key={seed} id={`cast-${i}`} className={`cast ${className}`} viewBox={`0 ${-PAPER.above} ${PAPER.width} ${PAPER.height}`}>
        <Figure look={{ ...lookOf(seed), ...WEARS[seed] }} />
      </symbol>
    ))}
  </defs>
);

/** Dónde va en la foto el papel de una persona, para que quede parada en el medio de su lugar. */
export function paperOn(size: number) {
  const scale = size / SHOULDERS;
  return { x: round((-PAPER.width / 2) * scale), y: round(-(PAPER.feet + PAPER.above) * scale), width: round(PAPER.width * scale), height: round(PAPER.height * scale) };
}

interface CastMemberProps {
  seat: Seat;
  /** Cuánto más abajo del borde de atrás de su lugar apoya los pies. */
  drop?: number;
  className?: string;
  /** Entró mientras se miraba. */
  isNew?: boolean;
}

export function CastMember({ seat: { index, size }, drop = 0, className, isNew }: CastMemberProps) {
  const paper = paperOn(size);
  return <use href={`#cast-${index % CAST.length}`} className={className} data-lands={isNew || undefined} {...paper} y={round(paper.y + drop)} />;
}
