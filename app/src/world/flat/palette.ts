// Los colores de la isla dibujada, de día y de noche. El motor toma de acá el color de cada evento (ACCENTS).
//
// Con la luz "auto", el dibujo usa las variables de world.css y sigue al tema de la página. Con "day" o "night" lleva los
// colores escritos: para la pantalla en vivo, que sigue la hora del evento, y para la imagen de compartir, que no tiene
// hoja de estilos. La prueba tests/mundo-lugares.test.mjs cuida que los dos lados digan lo mismo.
import type { AccentId, ThemeId, WorldLook } from "../types.ts";

/** De día y de noche. */
type Shade = readonly [day: string, night: string];

/** Lo que es igual en los dos mundos: lo que construyó la gente, y las plantas. */
const SHARED = {
  ink: ["#1c3252", "#0d1b30"],
  cream: ["#fbf6ec", "#cfc8bb"],
  creamShade: ["#e2d5bd", "#a49c8d"],
  wood: ["#c98e5c", "#96694a"],
  woodDark: ["#8f5b3a", "#603f2e"],
  metal: ["#c9d0d6", "#8b98a8"],
  metalDark: ["#94a2b0", "#5f6f83"],
  gold: ["#f5c451", "#f5c451"],
  goldDark: ["#d49a25", "#c98f22"],
  coffee: ["#6b3f2a", "#4a2b1e"],
  water: ["#5ec3cc", "#3a8ca0"],
  waterLight: ["#d9f5f2", "#9fd6de"],
  window: ["#35455a", "#ffd98a"],
  leaf: ["#1f8b70", "#175f52"],
  leafLight: ["#3baa86", "#237a66"],
  bloom: ["#f4a4ac", "#b57183"],
  bloomLight: ["#fbccca", "#d194a0"],
  teal: ["#0f7d6a", "#0d5f54"],
  sky: ["#3e7ca6", "#2f5f86"],
  skin: ["#f0c39c", "#c0987a"],
  bulb: ["#fff3d2", "#ffe9ae"],
  cloud: ["#ffffff", "#24375a"],
  // Quien todavía no llegó, sin pintar
  blank: ["#d9b981", "#8d7b5e"],
  blankLight: ["#f0dcb4", "#b5a27f"],
  tick: ["#fbf6ec", "#c9d3df"],
  point: ["#e8541e", "#ff7a45"],
  plaza: ["#f6ecd6", "#cbbd9d"],
  plazaLine: ["#1c3252", "#1c3252"],
  shadow: ["#0f1c2e", "#030812"],
  // No es un color: es la opacidad de lo que solo se ve de noche (el haz del faro, la guirnalda prendida)
  glow: ["0", "1"],
} satisfies Record<string, Shade>;

/** Lo que cambia de un mundo al otro: lo que rodea a la isla, su orilla y su piso. */
const ISLAND = {
  ring: ["#1c3252", "#2b4468"],
  ringSide: ["#0f1c2e", "#16273f"],
  deep: ["#25788f", "#12304f"],
  deepLight: ["#3492a8", "#1a4266"],
  shallow: ["#7ed0cb", "#2a6b80"],
  shallowLight: ["#a9e2da", "#3f8497"],
  foam: ["#ffffff", "#a9cbd8"],
  shore: ["#efdcb0", "#a99a7c"],
  shoreDark: ["#cfae78", "#7d6f58"],
  ground: ["#74bd8b", "#2f6f5e"],
  groundLight: ["#8dcd9c", "#3a806b"],
  groundDark: ["#4f9c72", "#205248"],
  path: ["#f0dfb8", "#9c8f73"],
} satisfies Record<string, Shade>;

const ORBIT: Record<keyof typeof ISLAND, Shade> = {
  ring: ["#3c5c99", "#2c4778"],
  ringSide: ["#22396b", "#182b52"],
  deep: ["#16264a", "#0a1428"],
  deepLight: ["#22386a", "#12213f"],
  shallow: ["#4b76c4", "#2c4c86"],
  shallowLight: ["#8fb8f0", "#5480bd"],
  foam: ["#ffffff", "#dfe8f5"],
  shore: ["#c9c0dc", "#857fa3"],
  shoreDark: ["#8d83ad", "#565078"],
  ground: ["#5fb6a0", "#2b6c66"],
  groundLight: ["#7ccab2", "#38807a"],
  groundDark: ["#3d8f80", "#1d504e"],
  path: ["#e9e2ee", "#99929f"],
};

const WORLDS: Record<ThemeId, typeof ORBIT> = { island: ISLAND, orbit: ORBIT };

/** El color de un evento: el pleno, su sombra, su luz, lo que se dibuja encima y el fondo de su tapa. */
type AccentShade = "accent" | "accentDark" | "accentLight" | "onAccent" | "tint";

const CREAM_ON_ACCENT: Shade = ["#fff7ec", "#fff1e0"];
const INK_ON_ACCENT: Shade = ["#0f1c2e", "#0f1c2e"];

export const ACCENTS: Record<AccentId, Record<AccentShade, Shade>> = {
  orange: {
    accent: ["#e8541e", "#d6521f"], accentDark: ["#b93e12", "#97340f"], accentLight: ["#ff9265", "#ef8659"],
    onAccent: CREAM_ON_ACCENT, tint: ["#ffe5d7", "#222741"],
  },
  green: {
    accent: ["#12806c", "#11786a"], accentDark: ["#075c50", "#07493f"], accentLight: ["#48d4b9", "#3bbfa6"],
    onAccent: CREAM_ON_ACCENT, tint: ["#d8f2e9", "#163345"],
  },
  blue: {
    accent: ["#2d6cd2", "#2f69c4"], accentDark: ["#1d4d9f", "#173d7e"], accentLight: ["#84b3f7", "#6f9fe4"],
    onAccent: CREAM_ON_ACCENT, tint: ["#dbe9fb", "#162949"],
  },
  violet: {
    accent: ["#7750d0", "#7450c4"], accentDark: ["#5636a4", "#432a83"], accentLight: ["#b79bf3", "#a186e0"],
    onAccent: CREAM_ON_ACCENT, tint: ["#e8e0fa", "#1f2749"],
  },
  pink: {
    accent: ["#d9467f", "#cb4479"], accentDark: ["#a82d5d", "#87244b"], accentLight: ["#f7a0c1", "#e48bae"],
    onAccent: CREAM_ON_ACCENT, tint: ["#fce0ea", "#282645"],
  },
  yellow: {
    accent: ["#f5c451", "#eab63f"], accentDark: ["#cf951c", "#ab7a17"], accentLight: ["#ffe3a0", "#f7d58a"],
    onAccent: INK_ON_ACCENT, tint: ["#ffedbd", "#262e42"],
  },
};

export type FlatColor = keyof typeof SHARED | keyof typeof ISLAND | AccentShade;

/** Con qué luz se dibuja: la del tema de la página, o siempre de día o de noche. Con "eclipse", la de la credencial negra, es de noche
    y además se ven las luces de cada lugar. */
export type FlatLight = "auto" | "day" | "night" | "eclipse";

/** Da el color de cada cosa del dibujo. */
export type Paint = (color: FlatColor) => string;

/** El nombre de un color en world.css: "creamShade" es --w-cream-shade. */
export const cssName = (color: string): string => `--w-${color.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** Todos los colores de una isla, con su día y su noche. */
export function shadesOf({ theme, accent }: Pick<WorldLook, "theme" | "accent">): Record<FlatColor, Shade> {
  return { ...SHARED, ...WORLDS[theme], ...ACCENTS[accent] };
}

/** El aro de la credencial negra: un bisel de obsidiana, con sus marcas de oro. */
const OBSIDIAN: Partial<Record<FlatColor, string>> = { ring: "#0d0c11", ringSide: "#050507", tick: "#f5c451", waterLight: "#c2831d" };
export const obsidian = (c: Paint): Paint => (color) => OBSIDIAN[color] ?? c(color);

/** El puente de luz en la noche dorada de fin de año. */
const GILDED: Partial<Record<FlatColor, string>> = { water: "#c2831d", waterLight: "#ffe9ae" };
export const gilded = (c: Paint): Paint => (color) => GILDED[color] ?? c(color);

export function paintFor(look: Pick<WorldLook, "theme" | "accent">, light: FlatLight): Paint {
  if (light === "auto") return (color) => `var(${cssName(color)})`;
  const shades = shadesOf(look);
  const side = light === "day" ? 0 : 1;
  return (color) => shades[color][side];
}
