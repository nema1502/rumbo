// Lo que va en la cabeza de cada persona: el pelo, o el sombrero, el pañuelo o el chullo. La luz viene de la izquierda, como en
// los edificios de la isla (world/flat/Buildings.tsx).
import type { ReactNode } from "react";
import { shade, strawOf, type HairStyle, type PersonLook } from "./look.ts";

const [CREAM, GOLD] = ["#FBF6EC", "#F5C451"];

type Behind = "long" | "ear" | "headscarf";
/** Lo que cuelga atrás de la cabeza. */
const BEHIND: Readonly<Record<Behind, string>> = {
  long: "M59 84C42 140 48 178 66 192H174C192 178 198 140 181 84Z",
  ear: "M60 74C46 100 46 126 60 143H180C194 126 194 100 180 74Z",
  headscarf: "M57 86C44 150 56 190 86 200H154C184 190 196 150 183 86Z",
};
const isBehind = (hair: string | undefined): hair is Behind => hair !== undefined && hair in BEHIND;
export function HairBehind({ look: { hair, hairColor, under } }: { look: PersonLook }) {
  const [falls, color] = under ? [under.cut, under.color] : [hair, hairColor];
  return isBehind(falls) ? <path d={BEHIND[falls]} fill={shade(color, 0.78)} /> : null;
}

/** El contorno de cada peinado, en una sola línea: con esto se arma el resplandor, que es la silueta engordada. */
const HAIR_OUTLINE: Readonly<Record<HairStyle, string>> = {
  curls: "M52 90C40 60 56 20 120 8 184 20 200 60 190 90Z",
  long: "M59 84C42 140 48 178 66 192H174C192 178 198 140 183 112 194 54 162 24 120 24S46 54 59 84Z",
  bun: "M59 98C54 52 78 30 101 24A20 20 0 1 1 139 24C162 30 186 52 181 98Z",
  braids: "M59 100C54 52 82 26 120 26S186 52 181 100L196 150 188 196H176L172 120H68L64 196H52L44 150Z",
  hat: "M36 60C36 50 60 48 80 47 78 18 92 6 120 6S162 18 160 47C180 48 204 50 204 60 204 72 166 75 120 75S36 72 36 60Z",
  headscarf: "M52 104C48 52 78 21 120 21S192 52 188 104C196 150 184 190 154 200H86C56 190 44 150 52 104Z",
  chullo: "M57 78C54 44 86 24 108 12A12 12 0 0 1 132 12C156 24 186 44 183 78L189 132C189 143 178 146 173 137L156 100H84L67 137C62 146 51 143 51 132Z",
  short: "M59 102C52 54 80 25 122 25S188 54 181 102Z",
};
/** El suyo: el de lo que lleva en la cabeza y el del pelo que asoma abajo. */
export const hairOutline = ({ hair, under }: PersonLook): string => HAIR_OUTLINE[hair] + (!under ? "" : under.cut === "ear" ? BEHIND.ear : HAIR_OUTLINE[under.cut]);

/** El brillo del pelo: una pincelada del lado de la luz. */
const Shine = ({ d, color }: { d: string; color: string }) => <path d={d} fill="none" stroke={shade(color, 1.22)} strokeWidth="7" strokeLinecap="round" opacity=".5" />;
/** El lado que no recibe luz. */
const Shadow = ({ d, color }: { d: string; color: string }) => <path d={d} fill={shade(color, 0.78)} opacity=".6" />;

/** Rulos: un montón de círculos, cada uno con su lugar y su tamaño. */
const Curls = ({ at, ...paint }: { at: readonly (readonly [x: number, y: number, r: number])[]; fill: string; opacity?: number }) => (
  <g {...paint}>
    {at.map(([x, y, r]) => (
      <circle key={`${x} ${y}`} cx={x} cy={y} r={r} />
    ))}
  </g>
);

/** El pañuelo, con el hueco de la cara. */
const HEADSCARF = "M120 21C162 21 192 52 188 104 184 146 158 170 120 170S56 146 52 104C48 52 78 21 120 21Z";
const FACE_HOLE = "M120 53C92 53 74 72 74 99S94 148 120 148 166 126 166 99 148 53 120 53Z";

/** Las dos trenzas, con su gomita dorada. */
const Braids = ({ color }: { color: string }) =>
  [58, 182].map((x) => (
    <g key={x} fill={x > 120 ? shade(color, 0.78) : color}>
      <circle cx={x} cy="122" r="13" /><circle cx={x} cy="142" r="13" /><circle cx={x} cy="161" r="12" /><circle cx={x} cy="190" r="9" />
      <rect x={x - 8} y="171" width="16" height="9" rx="4" fill={GOLD} />
    </g>
  ));

const LOCKS = {
  short: "M66 64C59 82 59 98 62 112 70 104 75 88 80 70ZM174 64C181 82 181 98 178 112 170 104 165 88 160 70Z",
  long: "M66 62C50 92 50 124 60 146 72 134 80 100 82 68ZM174 62C190 92 190 124 180 146 168 134 160 100 158 68Z",
} as const;
/** El pelo que asoma debajo de un sombrero o de un gorro, por delante. */
const Under = ({ look: { hair, under, brim } }: { look: PersonLook }) => (
  <>
    {(under || hair === "hat") && <path d={under && under.cut !== "braids" ? LOCKS.long : LOCKS.short} fill={under?.color ?? brim ?? "#3E2718"} />}
    {under?.cut === "braids" && <Braids color={under.color} />}
  </>
);

/** Una flor de toborochi. */
const Flower = () => (
  <g fill="#FF9CC6">
    {[0, 72, 144, 216, 288].map((turn) => <ellipse key={turn} cx="70" cy="57" rx="6.5" ry="9" transform={`rotate(${turn} 70 66)`} />)}
    <circle cx="70" cy="66" r="4.5" fill="#FFF0BF" />
  </g>
);
/** Los aros dorados. */
const Hoops = () => <path d="M50 122A8 8 0 1 0 66 122 8 8 0 1 0 50 122M174 122A8 8 0 1 0 190 122 8 8 0 1 0 174 122" fill="none" stroke={GOLD} strokeWidth="4.5" />;

const STYLES: Record<HairStyle, (color: string, dark: string) => ReactNode> = {
  short: (color) => (
    <>
      <path d="M59 102C52 54 80 25 122 25S188 54 181 102C178 86 172 76 160 68 140 78 112 78 92 64 76 74 66 86 59 102Z" fill={color} />
      <Shadow d="M150 30C178 42 188 68 181 102 178 86 172 76 160 68 162 54 158 42 150 30Z" color={color} />
      <Shine d="M78 58C84 46 94 39 106 36" color={color} />
    </>
  ),
  curls: (color, dark) => (
    <>
      <Curls fill={dark} at={[[172, 84, 20], [164, 58, 23], [64, 86, 19]]} />
      <Curls fill={color} at={[[73, 60, 23], [94, 39, 24], [122, 31, 25], [148, 42, 23], [100, 58, 18], [138, 58, 18], [119, 54, 18]]} />
      <Curls fill={shade(color, 1.22)} opacity={0.5} at={[[86, 36, 7], [114, 22, 7], [66, 55, 6]]} />
    </>
  ),
  long: (color) => (
    <>
      <path d="M57 112C46 54 78 24 120 24S194 54 183 112C180 84 164 64 137 54 116 68 78 72 57 112Z" fill={color} />
      <Shadow d="M137 54C130 44 128 34 130 25 172 30 192 60 183 112 180 84 164 64 137 54Z" color={color} />
      <Shine d="M78 58C86 44 98 37 110 35" color={color} />
    </>
  ),
  bun: (color, dark) => (
    <>
      <circle cx="120" cy="17" r="20" fill={dark} />
      <path d="M59 98C54 52 82 27 120 27S186 52 181 98C172 72 150 58 120 58S68 72 59 98Z" fill={color} />
      <Shine d="M80 60C88 48 100 42 112 40" color={color} />
    </>
  ),
  braids: (color) => (
    <>
      <path d="M59 100C54 52 82 26 120 26S186 52 181 100C174 74 150 60 122 44 92 60 66 74 59 100Z" fill={color} />
      <Braids color={color} />
      <Shine d="M80 58C88 46 98 40 108 38" color={color} />
    </>
  ),
  hat: (color, dark) => {
    const straw = strawOf(color);
    return (
      <>
        <path d="M80 58C76 22 92 6 120 6S164 22 160 58Z" fill={straw} />
        <Shadow d="M136 8C154 14 163 30 160 58H140C146 40 144 22 136 8Z" color={straw} />
        <ellipse cx="120" cy="60" rx="84" ry="15" fill={straw} />
        <path d="M36 60C36 68 74 75 120 75S204 68 204 60C204 66 166 70 120 70S36 66 36 60Z" fill={shade(straw, 0.78)} />
        <path d="M79 42C100 50 140 50 161 42L160 58C140 64 100 64 80 58Z" fill={straw === color ? dark : color} />
      </>
    );
  },
  headscarf: (color) => (
    <>
      <path fillRule="evenodd" d={HEADSCARF + FACE_HOLE} fill={color} />
      <Shadow d="M150 26C178 38 191 66 188 104 184 146 158 170 124 170 156 160 178 134 178 98 178 66 168 42 150 26Z" color={color} />
      <Shine d="M74 62C82 48 94 40 108 36" color={color} />
    </>
  ),
  chullo: (color) => (
    <>
      <path d="M57 78 51 132C51 143 62 146 67 137L84 100ZM183 78 189 132C189 143 178 146 173 137L156 100Z" fill={color} />
      <path d="M57 88C52 46 84 26 104 16 112 12 128 12 136 16 156 26 188 46 183 88 150 74 90 74 57 88Z" fill={color} />
      <circle cx="120" cy="11" r="12" fill={GOLD} />
      <path d="M58 84C90 70 150 70 182 84" fill="none" stroke={GOLD} strokeWidth="6" />
      <path d="M68 66 80 56 92 63 104 52 120 60 136 52 148 63 160 56 172 66" fill="none" stroke={CREAM} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
    </>
  ),
};

export const Hair = ({ look }: { look: PersonLook }) => (
  <>
    <Under look={look} />
    {STYLES[look.hair](look.hairColor, shade(look.hairColor, 0.78))}
    {look.hoops && look.hair !== "headscarf" && <Hoops />}
    {look.flower && look.hair !== "headscarf" && <Flower />}
  </>
);
