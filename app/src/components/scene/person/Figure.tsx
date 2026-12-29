// La figura: una persona de la isla, en grande. Es un muñeco de madera pintado: el cuerpo, la cabeza y la credencial colgada. Va en
// partes con nombre (person-arm-l, person-leg-r) para que la hoja de estilos las pueda mover (person.css).
import { Hair, HairBehind, hairOutline } from "./Hair.tsx";
import { shade, type PersonLook } from "./look.ts";

/** El papel: arriba sobra lugar para un rodete, y los pies van en y = 326. */
export const PAPER = { width: 240, height: 352, above: 14, feet: 326 } as const;

const [WOOD, GRAIN] = ["#E6CFA6", "#D2B585"];
const [INK, SHOES, METAL, CARD] = ["#1C3252", "#22303F", "#C9D0D6", "#FBF6EC"];

const HEAD = "M120 35C153 35 179 60 179 94S152 151 120 151 61 128 61 94 87 35 120 35Z";
const HEAD_DARK = "M141 38C166 48 179 70 179 94 179 128 152 151 120 151 115 151 110 150 106 149 140 143 160 121 160 91 160 69 153 51 141 38Z";
const BODY = "M99 143H141C160 145 172 176 178 231 180 246 158 256 120 256S60 246 62 231C68 176 80 145 99 143Z";
const BODY_DARK = "M133 143H141C160 145 172 176 178 231 180 246 158 256 124 256 152 240 154 184 133 143Z";
const SKIRT = "M68 222C96 232 144 232 172 222L193 284C158 301 82 301 47 284Z";
const SKIRT_DARK = "M146 228 172 222 193 284C178 291 160 295 142 296 152 274 152 250 146 228Z";

type Side = "l" | "r";
const SIDES = [
  { side: "l", leg: 87, arm: 83, out: -1, light: 1 },
  { side: "r", leg: 124, arm: 157, out: 1, light: 0.86 },
] as const satisfies readonly { side: Side; leg: number; arm: number; out: 1 | -1; light: number }[];

const armPath = (x: number, out: number) => `M${x} 170 ${x + out * 23} 212`;
const legPath = (x: number) => `M${x} 243A11 11 0 0 1 ${x + 11} 232H${x + 18}A11 11 0 0 1 ${x + 29} 243V310H${x}Z`;
const shoePath = (x: number) => `M${x - 5} 326C${x - 9} 312 ${x + 3} 302 ${x + 15} 302S${x + 39} 312 ${x + 34} 326Z`;

function Legs({ look, bare }: { look: PersonLook; bare: boolean }) {
  const cloth = bare ? WOOD : look.skirt ? look.skin : look.bottom;
  return SIDES.map(({ side, leg, light }) => (
    <g key={side} className={`person-leg-${side}`}>
      <path d={legPath(leg)} fill={shade(cloth, light)} />
      <path d={shoePath(leg)} fill={shade(bare ? GRAIN : SHOES, light)} />
    </g>
  ));
}

/** Sentada: las rodillas adelante y las dos ruedas a los costados. */
function Wheelchair({ look }: { look: PersonLook }) {
  return (
    <>
      <rect x="66" y="196" width="108" height="66" rx="12" fill={INK} />
      {[48, 192].map((x) => (
        <g key={x} fill="none" stroke="#94A2B0" strokeWidth="3">
          <ellipse cx={x} cy="262" rx="17" ry="62" fill={METAL} stroke={SHOES} strokeWidth="9" />
          <path d={`M${x} 210V314M${x - 12} 262H${x + 12}`} />
        </g>
      ))}
      <path d="M84 318H156" stroke="#94A2B0" strokeWidth="8" strokeLinecap="round" />
      <rect x="86" y="252" width="30" height="58" rx="11" fill={look.bottom} />
      <rect x="124" y="252" width="30" height="58" rx="11" fill={shade(look.bottom, 0.86)} />
      <path d="M82 318C80 306 90 300 101 300S121 306 118 318ZM122 318C120 306 130 300 141 300S161 306 158 318Z" fill={SHOES} />
    </>
  );
}

function Arms({ look, bare }: { look: PersonLook; bare: boolean }) {
  return SIDES.map(({ side, arm, out, light }) => (
    <g key={side} className={`person-arm-${side}`}>
      <path d={armPath(arm, out)} stroke={shade(bare ? WOOD : look.top, light - 0.06)} strokeWidth="29" strokeLinecap="round" />
      <circle cx={arm + out * 27} cy="224" r="14" fill={shade(bare ? WOOD : look.skin, light)} />
    </g>
  ));
}

/** Lo que cuelga del cuello: su credencial, con la cinta del color del evento y la aguja de la marca. */
function Badge() {
  return (
    <>
      <path className="person-ribbon" d="M99 143 120 194 141 143" fill="none" strokeWidth="7" />
      <rect x="92" y="193" width="62" height="54" rx="9" fill="#0F1C2E" opacity=".2" />
      <rect x="89" y="190" width="62" height="54" rx="9" fill={CARD} />
      <circle cx="120" cy="217" r="17" fill="none" stroke={INK} strokeWidth="5" />
      <g transform="translate(120 217) rotate(35)">
        <path d="M0-14 5 0H-5Z" fill="var(--marca-punta)" />
        <path d="M0 14-5 0H5Z" fill={INK} />
      </g>
    </>
  );
}

const Body = ({ look, bare }: { look: PersonLook; bare: boolean }) => (
  <>
    {!bare && look.wheelchair ? <Wheelchair look={look} /> : <Legs look={look} bare={bare} />}
    <Arms look={look} bare={bare} />
    <path d={BODY} fill={bare ? WOOD : look.top} />
    <path d={BODY_DARK} fill={shade(bare ? WOOD : look.top, 0.82)} opacity=".62" />
    {bare && <path d="M78 196C84 214 82 230 76 242M94 168C100 190 98 226 92 250M150 176C146 200 150 226 158 248" fill="none" stroke={GRAIN} strokeWidth="3" strokeLinecap="round" />}
    {!bare && look.skirt && (
      <>
        <path d={SKIRT} fill={look.bottom} />
        <path d={SKIRT_DARK} fill={shade(look.bottom, 0.8)} opacity=".62" />
      </>
    )}
    <Badge />
  </>
);

function Face({ look }: { look: PersonLook }) {
  return (
    <>
      <g fill="#FF8F78" opacity=".45"><ellipse cx="84" cy="114" rx="11" ry="7.5" /><ellipse cx="156" cy="114" rx="11" ry="7.5" /></g>
      <ellipse cx="120" cy="107" rx="7.5" ry="5.5" fill={shade(look.skin, 0.74)} />
      <g className="person-eyes">
        <g fill="#141014"><ellipse cx="99" cy="95" rx="6.6" ry="8.2" /><ellipse cx="141" cy="95" rx="6.6" ry="8.2" /></g>
        <g fill="#fff"><circle cx="96.5" cy="91.5" r="2.5" /><circle cx="138.5" cy="91.5" r="2.5" /></g>
        {look.lashes && <path d="M93 91Q88.5 90 85.5 85M92.4 96Q87.5 96.5 83 93.5M147 91Q151.5 90 154.5 85M147.6 96Q152.5 96.5 157 93.5" fill="none" stroke="#141014" strokeWidth="2.8" strokeLinecap="round" />}
      </g>
      <path className="person-smile" d="M104 119Q120 133 136 119" fill="none" stroke={look.lashes ? "#A8323F" : "#5B2018"} strokeWidth={look.lashes ? 6 : 5} strokeLinecap="round" />
      <path className="person-laugh" d="M100 117H140C139 133 131 141 120 141S101 133 100 117Z" fill="#5B2018" />
    </>
  );
}

const Glasses = () => (
  <g fill="#fff" fillOpacity=".2" stroke="#16202F" strokeWidth="5">
    <circle cx="99" cy="95" r="16" />
    <circle cx="141" cy="95" r="16" />
    <path d="M115 93Q120 90 125 93" fill="none" />
  </g>
);

const Head = ({ look, bare }: { look: PersonLook; bare: boolean }) => (
  <g className="person-head">
    <rect x="106" y="136" width="28" height="18" rx="8" fill={shade(bare ? WOOD : look.skin, 0.8)} />
    {/* El pañuelo y las orejeras del chullo las tapan */}
    {!bare && look.hair !== "headscarf" && look.hair !== "chullo" && <><circle cx="60" cy="99" r="12" fill={look.skin} /><circle cx="180" cy="99" r="12" fill={shade(look.skin, 0.84)} /></>}
    <path d={HEAD} fill={bare ? WOOD : look.skin} />
    <path d={HEAD_DARK} fill={shade(bare ? WOOD : look.skin, 0.8)} opacity=".5" />
    {bare ? (
      <path d="M84 72C92 62 104 58 116 58M78 96C82 76 100 70 118 72M88 116C84 98 100 86 116 88M104 122C98 110 106 102 116 104" fill="none" stroke={GRAIN} strokeWidth="3" strokeLinecap="round" />
    ) : (
      <>
        <Face look={look} />
        <Hair look={look} />
        {look.glasses && <Glasses />}
      </>
    )}
  </g>
);

/** `bare`: sin pintar, de madera. Es un lugar libre, igual que en la isla. */
export function Figure({ look, bare = false }: { look: PersonLook; bare?: boolean }) {
  return (
    <>
      {!bare && <HairBehind look={look} />}
      <Body look={look} bare={bare} />
      <Head look={look} bare={bare} />
    </>
  );
}

/** La silueta de la persona, engordada: una banda de su resplandor. Es el mismo dibujo que la espuma alrededor de la isla. */
export function Outline({ look, reach }: { look: PersonLook; reach: number }) {
  const width = reach * 2;
  return (
    <g strokeWidth={width} strokeLinejoin="round" strokeLinecap="round">
      {look.wheelchair && <path d="M66 196H174V200H192A17 62 0 0 1 192 324H48A17 62 0 0 1 48 200H66Z" />}
      {!look.wheelchair && SIDES.map(({ side, leg }) => <path key={side} className={`person-leg-${side}`} d={legPath(leg) + shoePath(leg)} />)}
      {SIDES.map(({ side, arm, out }) => <path key={side} className={`person-arm-${side}`} d={armPath(arm, out)} strokeWidth={width + 29} />)}
      <path d={BODY} />
      {look.skirt && <path d={SKIRT} />}
      <g className="person-head"><path d={HEAD} /><path d={hairOutline(look)} /></g>
    </g>
  );
}
