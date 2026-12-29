// Cada cosa que vende un stand, dibujada: parada en su estante, con la luz de la izquierda, como los edificios de la isla
// (world/flat/Buildings.tsx). El color es el de su producto (--paint, en pegatinas.css) y lo demás sale de la paleta del mundo.
// No usa hooks: se arma igual en el servidor y en el navegador.
import type { ReactNode } from "react";
import { cssName, type FlatColor } from "@/world/flat/palette.ts";
import type { ThingId } from "./things.ts";

const c = (color: FlatColor): string => `var(${cssName(color)})`;
const [PAINT, DARK, PAPER, FOLD, INK] = ["var(--paint)", "var(--paint-dark)", c("cream"), c("creamShade"), c("ink")];

/** El lado que no recibe luz. */
const Shade = ({ d }: { d: string }) => <path d={d} fill={c("shadow")} opacity=".15" />;
/** Un brillo, del lado de la luz. */
const Shine = ({ d, width = 4 }: { d: string; width?: number }) => <path d={d} fill="none" stroke="#fff" strokeWidth={width} strokeLinecap="round" opacity=".5" />;
/** Dos ojos y una sonrisa: lo que hace que un sticker sea ese y no otro. */
const Smile = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-8-2v.01M8-2v.01" stroke={INK} strokeWidth="6" strokeLinecap="round" />
    <path d="M-4 4Q0 8.5 4 4" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
  </g>
);

const SHIRT = "M-3 0C-1.5 2 1.5 2 3 0L7 2.4 9.5 7.4 5.8 9V18.5H-5.8V9L-9.5 7.4-7 2.4Z";
const STAR = "M50 21 58.5 39.5 78.5 42 63.8 56 67.5 76 50 66.3 32.5 76 36.2 56 21.5 42 41.5 39.5Z";
const HEART = "M0 11C-13 3-14-3-13.5-7-12.5-13-4-14 0-7 4-14 12.5-13 13.5-7 14-3 13 3 0 11Z";

const DRAWINGS: Record<ThingId, ReactNode> = {
  sticker: (
    <>
      <path d={STAR} fill="#fff" stroke="#fff" strokeWidth="21" strokeLinejoin="round" />
      <path d="M62 86C70 86 78 80 80 71L70 74Z" fill={FOLD} />
      <path d={STAR} fill={PAINT} stroke={PAINT} strokeWidth="8" strokeLinejoin="round" />
      <Smile x={50} y={52} />
    </>
  ),
  print: (
    <>
      <path d="M19 10H81V95H19Z" fill={PAPER} />
      <path d="M26 17H74V79H26Z" fill={PAINT} />
      <circle cx="60" cy="35" r="9" fill={c("gold")} />
      <path d="M26 79V64L42 43 55 61 62 53 74 68V79Z" fill={DARK} />
      <path d="M42 43 48 51.3 43 54 39.5 51 35 52.5Z" fill={PAPER} />
      <path d="M60 87H74" stroke={c("metalDark")} strokeWidth="2.5" strokeLinecap="round" />
      <Shade d="M74 10H81V95H74Z" />
    </>
  ),
  keychain: (
    <>
      <circle cx="50" cy="17" r="11" fill="none" stroke={c("metalDark")} strokeWidth="5" />
      <path d="M50 28V38" stroke={c("metal")} strokeWidth="6" strokeLinecap="round" strokeDasharray=".1 7" />
      {/* Una llamita */}
      <path d="M34 41 37 33 42 40H45L49 33 51 42C54 46 53 52 49 53V60H70C79 60 82 66 82 73V93H72V82H57V93H47V80C40 78 37 71 37 62V54C30 54 28 47 34 41Z" fill={PAINT} />
      <path d="M53 59H70V72H53Z" fill={PAPER} />
      <path d="M53 65.5H70" stroke={c("accent")} strokeWidth="4" />
      <path d="M36 47v.01" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
      <Shade d="M70 60C79 60 82 66 82 73V93H72V82H64V72H70Z" />
    </>
  ),
  pin: (
    <>
      <circle cx="50" cy="58" r="37" fill={DARK} />
      <circle cx="50" cy="56" r="33.5" fill={PAINT} />
      {[0, 60, 120, 180, 240, 300].map((turn) => (
        <ellipse key={turn} cx="50" cy="42" rx="8" ry="11" transform={`rotate(${turn} 50 56)`} fill={PAPER} />
      ))}
      <circle cx="50" cy="56" r="8" fill={c("gold")} />
      <Shine d="M25 44C29 35 36 29 45 27" width={5} />
    </>
  ),
  zine: (
    <>
      <path d="M30 14 86 20V90L30 95Z" fill={FOLD} />
      <path d="M30 14 80 12V88L30 95Z" fill={PAPER} />
      <path d="M18 10 70 14V92L18 95Z" fill={PAINT} />
      <path d="M26 21 61 23.5V36L26 34Z" fill={PAPER} />
      <circle cx="44" cy="60" r="16" fill={DARK} />
      <path d="M44 48 47.5 56.5 56.5 57 49.5 62.8 52 71.5 44 66.5 36 71.5 38.5 62.8 31.5 57 40.5 56.5Z" fill={c("gold")} />
      <path d="M20.5 30v8M20.5 66v8" stroke={c("metal")} strokeWidth="3" strokeLinecap="round" />
      <Shade d="M61 13.3 70 14V92L61 92.6Z" />
    </>
  ),
  postcard: (
    <g transform="rotate(-5 50 64)">
      <path d="M7 35H93V93H7Z" fill={PAPER} />
      <path d="M12 40H51V88H12Z" fill={PAINT} />
      <circle cx="37" cy="54" r="7" fill={c("gold")} />
      <path d="M12 88V76Q22 66 32 76T51 74V88Z" fill={DARK} />
      <path d="M72 41H88V58H72Z" fill={DARK} stroke="#fff" strokeWidth="2.5" strokeDasharray="2 1.6" />
      <path d="M59 68H87M59 76H87M59 84H76" stroke={c("metal")} strokeWidth="3" strokeLinecap="round" />
    </g>
  ),
  shirt: (
    <>
      <path d="M50 4C44 4 44 12 50 12V17" fill="none" stroke={c("metalDark")} strokeWidth="3" strokeLinecap="round" />
      <path d={SHIRT} transform="translate(50 15) scale(4.35)" fill={PAINT} />
      <path d="M43.5 15.5Q50 26 56.5 15.5L63 18Q50 36 37 18Z" fill={DARK} />
      <path d={HEART} transform="translate(50 58) scale(.95)" fill={PAPER} />
      <Shade d="M63 18 80.5 25.5 91.3 47.2 75.2 54V95.5H64C69 72 69 40 63 18Z" />
    </>
  ),
  portrait: (
    <>
      <path d="M14 8H86V95H14Z" fill={PAINT} />
      <path d="M23 17H77V86H23Z" fill={PAPER} />
      <path d="M28 86C28 70 38 64 50 64S72 70 72 86Z" fill={c("teal")} />
      <circle cx="50" cy="46" r="17" fill={c("skin")} />
      <path d="M32 49C28 28 40 23 51 23S73 28 68 49C66 40 60 38 57 34 50 40 40 38 32 49Z" fill={c("coffee")} />
      <path d="M44 48v.01M57 48v.01" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M46 55Q50 58.5 55 55" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <Shade d="M77 8H86V95H14V86H77Z" />
    </>
  ),
  tote: (
    <>
      <path d="M33 45V26C33 6 67 6 67 26V45" fill="none" stroke={DARK} strokeWidth="6" />
      <path d="M18 38H82L87 95H13Z" fill={PAPER} />
      <path d={HEART} transform="translate(50 67) scale(1.45)" fill={PAINT} />
      <Shade d="M69 38H82L87 95H72Z" />
      <path d="M18 38H82L82.6 45H17.4Z" fill={PAINT} />
    </>
  ),
  patch: (
    <>
      <path d="M50 14 88 28V56C88 76 72 89 50 96 28 89 12 76 12 56V28Z" fill={PAINT} />
      <path d="M50 24 79 34.5V56C79 70 67 80 50 86 33 80 21 70 21 56V34.5Z" fill={DARK} stroke={PAPER} strokeWidth="2.8" strokeDasharray="5 3.5" />
      <path d="M27 65 42 45 52 58 58 51 73 65C68 74 60 79 50 82 40 79 32 74 27 65Z" fill={PAPER} />
      <circle cx="61" cy="40" r="6" fill={c("gold")} />
    </>
  ),
  notebook: (
    <>
      <path d="M26 12H84V95H26Z" fill={PAPER} />
      <path d="M22 9H76A5 5 0 0 1 81 14V90A5 5 0 0 1 76 95H22Z" fill={PAINT} />
      <path d="M36 24H62V41H36Z" fill={PAPER} />
      <path d="M41 32.5H57" stroke={DARK} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M70 9V95" stroke={DARK} strokeWidth="5" />
      <path d="M15 20H28M15 34H28M15 48H28M15 62H28M15 76H28M15 88H28" stroke={c("metalDark")} strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  poster: (
    <>
      <path d="M22 13 50 1 78 13" fill="none" stroke={c("metalDark")} strokeWidth="2.5" />
      <path d="M18 14H82V91H18Z" fill={PAINT} />
      <path d="M26 72A24 24 0 0 1 74 72Z" fill={c("gold")} />
      <path d="M50 42V30M31 50 23.5 42M69 50 76.5 42" stroke={PAPER} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M18 72H82V91H18Z" fill={DARK} />
      <path d="M28 81H72" stroke={PAPER} strokeWidth="4" strokeLinecap="round" />
      <path d="M13 9H87V17H13ZM13 88H87V96H13Z" fill={c("wood")} />
      <path d="M13 14H87V17H13ZM13 93H87V96H13Z" fill={c("woodDark")} />
    </>
  ),
  bookmark: (
    <g transform="rotate(7 50 50)">
      <path d="M34 9H66A5 5 0 0 1 71 14V95H29V14A5 5 0 0 1 34 9Z" fill={PAINT} transform="translate(5)" />
      <path d="M55 18C45 2 26 6 27 22" fill="none" stroke={DARK} strokeWidth="4" strokeLinecap="round" />
      <path d="M22 21 32 22 33 42 19 41Z" fill={DARK} />
      <circle cx="55" cy="18" r="4" fill={PAPER} />
      <path d="M40 72 50 54 57 64 62 58 70 72V88H40Z" fill={DARK} />
      <circle cx="55" cy="40" r="8" fill={c("gold")} />
      <Shade d="M68 9H71A5 5 0 0 1 76 14V95H68Z" />
    </g>
  ),
  standee: (
    <>
      <ellipse cx="50" cy="90" rx="36" ry="6" fill={c("metal")} />
      <path d="M22 82H78V90H22Z" fill={c("waterLight")} />
      {/* Un gatito, con el borde transparente del acrílico */}
      <path d="M26 82C22 60 26 52 26 40L24 14 40 26H60L76 14 74 40C74 52 78 60 74 82Z" fill={c("waterLight")} stroke={c("waterLight")} strokeWidth="9" strokeLinejoin="round" opacity=".8" />
      <path d="M26 82C22 60 26 52 26 40L24 14 40 26H60L76 14 74 40C74 52 78 60 74 82Z" fill={PAINT} />
      <path d="M36 82C34 70 38 62 50 62S66 70 64 82Z" fill={PAPER} />
      <path d="M28 20 37 27 28 33ZM72 20 63 27 72 33Z" fill={DARK} />
      <Smile x={50} y={44} />
      <Shine d="M20 40V66" width={3.5} />
    </>
  ),
  tape: (
    <>
      <path d="M52 95H94V82H60Z" fill={DARK} />
      <circle cx="46" cy="56" r="39" fill={PAINT} />
      <circle cx="46" cy="56" r="21" fill={PAPER} />
      <circle cx="46" cy="56" r="15" fill={c("wood")} />
      <path d="M46 56m-15 0a15 15 0 0 1 30 0 17 17 0 0 0-30 0Z" fill={c("woodDark")} />
      <path d="M46 22v7M75.5 39l-6 3.5M75.5 73l-6-3.5M46 90v-7M16.5 73l6-3.5M16.5 39l6 3.5M62 88H86" stroke={PAPER} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  cup: (
    <>
      <path d="M38 27C32 20 44 17 38 8M56 27C50 20 62 17 56 8" fill="none" stroke={c("metal")} strokeWidth="4" strokeLinecap="round" />
      <path d="M72 50C90 46 90 78 70 76" fill="none" stroke={DARK} strokeWidth="8" />
      <path d="M18 40H76V76C76 88 68 95 58 95H36C26 95 18 88 18 76Z" fill={PAINT} />
      <ellipse cx="47" cy="40" rx="29" ry="8" fill={PAPER} />
      <ellipse cx="47" cy="40.5" rx="24" ry="5.5" fill={c("coffee")} />
      <path d={HEART} transform="translate(45 70) scale(.9)" fill={PAPER} />
      <Shade d="M66 45.5C72 44 76 42 76 40V76C76 88 68 95 58 95H54C62 88 66 80 66 70Z" />
    </>
  ),
  drink: (
    <>
      <path d="M56 40 66 5 76 8" fill="none" stroke={DARK} strokeWidth="6" strokeLinejoin="round" />
      <path d="M22 34H78L70 95H30Z" fill={c("waterLight")} />
      <path d="M25 48H75L70 91H30.5Z" fill={PAINT} />
      <path d="M38 58h10v10H38ZM55 66h9v9h-9Z" fill="#fff" opacity=".45" />
      <circle cx="28" cy="33" r="15" fill={c("gold")} />
      <path d="M28 21V45M17.6 27 38.4 39M17.6 39 38.4 27" stroke={PAPER} strokeWidth="2.5" />
      <Shine d="M31 58 34 84" />
    </>
  ),
  food: (
    <>
      <path d="M44 26C38 20 50 16 44 9M60 26C54 20 66 16 60 9" fill="none" stroke={c("metal")} strokeWidth="4" strokeLinecap="round" />
      <path d="M8 78C6 22 94 22 92 78Q50 94 8 78Z" fill={c("goldDark")} />
      <path d="M15 75C16 32 84 32 85 75Q50 86 15 75Z" fill={c("gold")} />
      <path d="M13 60 22 63M20 45 28 51M34 35 38 43M50 31V40M66 35 62 43M80 45 72 51M87 60 78 63" stroke={c("goldDark")} strokeWidth="4" strokeLinecap="round" />
      <path d="M5 78H95L86 95H14Z" fill={PAINT} />
      <Shade d="M72 78H95L86 95H68Z" />
    </>
  ),
  sweet: (
    <>
      <path d="M23 60H77L70 95H30Z" fill={PAINT} />
      <path d="M36 62 39 95M50 62V95M64 62 61 95" stroke={DARK} strokeWidth="3.5" />
      <path d="M18 60C10 48 22 40 30 43 26 32 36 25 44 28 44 18 60 17 60 29 70 26 77 34 71 43 82 41 90 52 82 60Z" fill={PAPER} />
      <path d="M30 43C44 50 58 50 71 43M44 28C50 32 56 32 60 29" fill="none" stroke={FOLD} strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="51" cy="16" r="7.5" fill={c("accent")} />
      <path d="M28 52v.01M44 57v.01M62 54v.01M74 53v.01" stroke={c("gold")} strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  plush: (
    <>
      <circle cx="25" cy="24" r="13" fill={PAINT} /><circle cx="75" cy="24" r="13" fill={PAINT} />
      <circle cx="25" cy="25" r="6.5" fill={DARK} /><circle cx="75" cy="25" r="6.5" fill={DARK} />
      <ellipse cx="50" cy="80" rx="27" ry="16" fill={PAINT} />
      <ellipse cx="50" cy="83" rx="15" ry="12" fill={PAPER} />
      <circle cx="50" cy="44" r="32" fill={PAINT} />
      <ellipse cx="50" cy="53" rx="15" ry="11.5" fill={PAPER} />
      <path d="M36 40v.01M64 40v.01" stroke={INK} strokeWidth="7.5" strokeLinecap="round" />
      <ellipse cx="50" cy="48" rx="5" ry="3.6" fill={INK} />
      <path d="M45 55Q50 60 55 55" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      <ellipse cx="27" cy="92" rx="10" ry="5.5" fill={DARK} /><ellipse cx="73" cy="92" rx="10" ry="5.5" fill={DARK} />
    </>
  ),
  earrings: (
    <>
      <path d="M10 8H90V95H10Z" fill={PAPER} />
      <path d="M81 8H90V95H81Z" fill={FOLD} />
      {[27, 59].map((x) => (
        <g key={x} transform={`translate(${x})`}>
          <path d="M-5 30C-6 16 6 16 5 26V36" fill="none" stroke={c("goldDark")} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="5" cy="40" r="5" fill={c("gold")} />
          <path d="M5 44C16 58 17 66 17 70A12 12 0 0 1-7 70C-7 66-6 58 5 44Z" fill={PAINT} />
          <path d="M5 58V76" stroke={DARK} strokeWidth="3" strokeLinecap="round" />
        </g>
      ))}
    </>
  ),
  cap: (
    <>
      <path d="M12 80C6 30 78 18 82 70L83 78Z" fill={PAINT} />
      <path d="M42 34C38 48 38 64 42 79" fill="none" stroke={DARK} strokeWidth="3" />
      <circle cx="46" cy="33" r="5" fill={DARK} />
      <path d="M40 80C52 68 86 66 97 82 98 87 94 89 90 88 74 84 56 84 40 86Z" fill={DARK} />
      <circle cx="61" cy="57" r="10" fill={PAPER} />
      <path d="M12 76H42V86H16C12 86 11 82 12 76Z" fill={PAINT} />
    </>
  ),
  plant: (
    <>
      <path d="M39 66V30C39 14 61 14 61 30V66Z" fill={c("leafLight")} />
      <path d="M52 66V20C58 20 61 24 61 30V66Z" fill={c("leaf")} />
      <path d="M39 53C24 53 24 44 24 37" fill="none" stroke={c("leafLight")} strokeWidth="10" strokeLinecap="round" />
      <path d="M61 47C75 47 76 38 76 32" fill="none" stroke={c("leaf")} strokeWidth="10" strokeLinecap="round" />
      <circle cx="50" cy="13" r="8" fill={c("bloom")} /><circle cx="50" cy="13" r="3" fill={c("gold")} />
      <path d="M46 34v.01M53 44v.01M45 54v.01" stroke={PAPER} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M27 68H73L67 95H33Z" fill={PAINT} />
      <path d="M22 60H78V72H22Z" fill={PAINT} />
      <path d="M26 72H74L73 76H27Z" fill={DARK} />
      <Shade d="M66 60H78V72H73L67 95H60Z" />
    </>
  ),
  ticket: (
    <g transform="rotate(-9 50 56)">
      <path d="M6 32H94V47A9 9 0 0 0 94 65V80H6V65A9 9 0 0 0 6 47Z" fill={PAINT} />
      <path d="M67 36V76" stroke={PAPER} strokeWidth="3.5" strokeDasharray="5 5" strokeLinecap="round" />
      <path d="M39 38 43.8 49.3 56 50.3 46.7 58.3 49.5 70.2 39 63.8 28.5 70.2 31.3 58.3 22 50.3 34.2 49.3Z" fill={PAPER} />
      <path d="M77 48H86M77 56H86M77 64H86" stroke={DARK} strokeWidth="4" strokeLinecap="round" />
    </g>
  ),
  tag: (
    <g transform="rotate(8 50 50)">
      <path d="M50 22C44 8 60-2 66 6" fill="none" stroke={c("metalDark")} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M50 12 80 38V88A7 7 0 0 1 73 95H27A7 7 0 0 1 20 88V38Z" fill={PAPER} />
      <path d="M50 12 80 38V88A7 7 0 0 1 73 95H64C70 76 70 54 62 33Z" fill={FOLD} />
      <circle cx="50" cy="30" r="5.5" fill={DARK} />
      <path d="M59 53C56 48 41 47 41 55S60 61 60 70 43 78 40 72M50 44V83" fill="none" stroke={DARK} strokeWidth="6" strokeLinecap="round" />
    </g>
  ),
  box: (
    <>
      <path d="M14 46H86V95H14Z" fill={PAINT} />
      <path d="M8 32H92V50H8Z" fill={PAINT} />
      <path d="M14 50H86V55H14Z" fill={DARK} />
      <path d="M42 32H58V95H42Z" fill={PAPER} />
      <path d="M50 32C36 32 24 24 30 15 36 7 48 18 50 32ZM50 32C64 32 76 24 70 15 64 7 52 18 50 32Z" fill={PAPER} stroke={FOLD} strokeWidth="3" />
      <Shade d="M76 32H92V50H86V95H72V50H76Z" />
    </>
  ),
};

interface GoodProps {
  thing: ThingId;
  /** El color de su producto. */
  paint: number;
  className?: string;
}

export function Good({ thing, paint, className = "" }: GoodProps) {
  return (
    <svg className={`good ${className}`} data-paint={paint} viewBox="0 0 100 100" aria-hidden="true">
      {DRAWINGS[thing]}
    </svg>
  );
}
