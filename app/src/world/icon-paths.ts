// Los dibujos de línea, en una caja de 24 por 24. Van como datos y no como componentes porque también los usa el motor,
// que los pinta en sus burbujas y en la bandera. Para mostrarlos en una pantalla, <Icon> en icons.tsx.
import type { EmblemId, PlaceId } from "./types.ts";

const PLACE_ICONS: Record<PlaceId, string> = {
  gate: "M5 21V11a7 7 0 0 1 14 0v10M3 21h18M14.5 14v1.5",
  food: "M7 3v6a2.5 2.5 0 0 0 5 0V3M9.5 3v18M18 21v-7h-3c0-5 1-9 3-11z",
  coffee: "M4 9h12v5.5a5.5 5.5 0 0 1-5.5 5.5h-1A5.5 5.5 0 0 1 4 14.5zM16 10.5h1.5a2.7 2.7 0 0 1 0 5.4H15.6M8 3v2.5M12 3v2.5",
  shirts: "M8.5 4 3 7l2 4.5 2.5-1V20h9v-9.5l2.5 1L21 7l-5.5-3a3.5 3.5 0 0 1-7 0z",
  booths: "M4.5 12v8h15v-8M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z",
  raffle: "M5 12v8h14v-8M3.5 8h17v4h-17zM12 8v12M12 8C10 3 5.5 4 7.5 8M12 8c2-5 6.5-4 4.5 0",
  stage: "M12 3a3 3 0 0 1 3 3v4.5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4M8.5 21h7",
  vote: "M8 21 9.5 10h5L16 21M6 21h12M9 10V6.5L12 4l3 2.5V10M3 6l3 1M21 6l-3 1M8.8 15.5h6.4",
  teams: "M5 16V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5V16M2.5 19h19l-1.5-3H4z",
  fountain: "M4 15h16c0 3.5-3 6-8 6s-8-2.5-8-6zM12 15V7M12 7c0-3-5-3.5-6 .5M12 7c0-3 5-3.5 6 .5M9 11.5h.01M15 11.5h.01",
};

/** Lo que va en la bandera mientras no hay un logo propio. */
const EMBLEM_ICONS: Record<EmblemId, string> = {
  compass: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM16 8l-2.4 5.6L8 16l2.4-5.6z",
  code: "M8.5 8 4 12l4.5 4M15.5 8 20 12l-4.5 4M13.5 5l-3 14",
  chat: "M4 5h11v8H9l-3.5 3V13H4zM18 9h2v8h-1.5v3L15 17h-4",
  tools: "M14.5 6a4 4 0 0 1 5-1L17 7.5 18.5 9 21 6.5a4 4 0 0 1-5.5 5L8 19a2 2 0 0 1-3-3l7.5-7.5a4 4 0 0 1 2-2.5z",
  megaphone: "M4 10v4h3l6 4V6L7 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z",
  star: "M12 3l2.4 5.3 5.8.6-4.3 3.9 1.2 5.7L12 15.6l-5.1 2.9 1.2-5.7L3.8 8.9l5.8-.6z",
  heart: "M12 20C6.5 15.8 3.5 12.6 3.5 9a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2c0 3.6-3 6.8-8.5 11z",
};

/** Los de los botones y los avisos. */
const SCREEN_ICONS = {
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 2.5-6.5 6.5-6.5s6.5 2.5 6.5 6.5M16 4.5a3.5 3.5 0 0 1 0 6M18 14c2.3.8 3.5 3 3.5 6",
  calendar: "M4 6h16v14H4zM4 10.5h16M8 3.5V8M16 3.5V8",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2",
  pin: "M12 21c4.5-5 7-8.2 7-11a7 7 0 0 0-14 0c0 2.8 2.5 6 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z",
  dusk: "M3 18h18M7 18a5 5 0 0 1 10 0M12 5v4M9.5 7 12 4.5 14.5 7M4.5 12.5l1.5 1M19.5 12.5l-1.5 1M7 21h10",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  pass: "M6 3h12v18H6zM10 6h4M9.5 10h5v5h-5zM9.5 18h5",
  fullscreen: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  check: "M5 12.5 10 17.5 19 7",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  back: "M14.5 5.5 8 12l6.5 6.5",
  next: "M9.5 5.5 16 12l-6.5 6.5",
  alert: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V13M12 16.5h.01",
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM14.5 9.5c-.5-1-1.4-1.5-2.5-1.5-3 0-3 3.7 0 4s3 4 0 4c-1.1 0-2-.5-2.5-1.5M12 6.5V8M12 16v1.5",
  play: "M8 5l11 7-11 7z",
  pause: "M8.5 5v14M15.5 5v14",
  sound: "M4 9.3v5.4h3.4l4.8 4V5.3l-4.8 4zM15.4 9a4.4 4.4 0 0 1 0 6M17.9 6.4a8.2 8.2 0 0 1 0 11.2",
  muted: "M4 9.3v5.4h3.4l4.8 4V5.3l-4.8 4zM15.8 9.6l4.8 4.8M20.6 9.6l-4.8 4.8",
  replay: "M20 11a8 8 0 0 0-14.5-3.5L4 9M4 4.5V9h4.5M4 13a8 8 0 0 0 14.5 3.5L20 15M20 19.5V15h-4.5",
  undo: "M4.5 9.5h10a5 5 0 0 1 0 10H9M8.5 5.5l-4 4 4 4",
  signal: "M4 10a12 12 0 0 1 16 0M7 13.5a7.5 7.5 0 0 1 10 0M10 17a3 3 0 0 1 4 0M12 20h.01",
  noSignal: "M4 10a12 12 0 0 1 4-2.6M12 7c3 0 5.8 1 8 3M7 13.5a7.5 7.5 0 0 1 3-1.7M10 17a3 3 0 0 1 4 0M12 20h.01M4 4l16 16",
  figures: "M4 20h16M6.5 16v-4M12 16V6M17.5 16V9.5",
  share: "M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8",
  wallet: "M4 6.8v10.4a2.3 2.3 0 0 0 2.3 2.3H20V9H6.3A2.2 2.2 0 0 1 4 6.8a2.3 2.3 0 0 1 2.3-2.3H17.5V9M20 12.5h-3.5a1.75 1.75 0 0 0 0 3.5H20",
  copy: "M9 8h11v12H9zM15 8V4H4v12h5",
  link: "M10 14a4 4 0 0 0 6 .4l2.6-2.6a4 4 0 0 0-5.7-5.7L11.7 7.3M14 10a4 4 0 0 0-6-.4l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.2-1.2",
  whatsapp: "M5 15.9 3.7 20.3 8 19a8.3 8.3 0 1 0-3-3.1zM9.6 8.2c-.6.4-.9 1-.8 1.8.4 2.9 2.4 4.9 5.3 5.3.8.1 1.4-.2 1.8-.8M9.6 8.2l1 1.7M15.9 14.5l-1.7-1",
  flag: "M6 21V4M6 5c4-2.5 7 2.5 12 0v9c-5 2.5-8-2.5-12 0",
  palette: "M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-4 3.5h-1.5a1.8 1.8 0 0 0-1.2 3.2C15 19.5 14 21 12 21zM7.5 12h.01M10 8h.01M14.5 8h.01",
  paper: "M7 9V3.5h10V9M7 17H4V9h16v8h-3M7 14h10v6.5H7z",
  pencil: "M4 20l1-4.5L16.5 4a1.8 1.8 0 0 1 2.6 0l.9.9a1.8 1.8 0 0 1 0 2.6L8.5 19zM14.5 6l3.5 3.5",
  erase: "M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12.5 9.5l5 5m0-5l-5 5",
  picture: "M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 5M15.5 9h.01",
  map: "M9 4 3.5 6.5V20L9 17.5l6 2.5 5.5-2.5V4L15 6.5zM9 4v13.5M15 6.5V20",
  island: "M3 18c2-1.2 4-1.2 6 0s4 1.2 6 0 4-1.2 6 0M5.5 15c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5M12 10V5M12 5c-1-2-3.5-2-4.5-.5M12 5c1-2 3.5-2 4.5-.5",
  observatory: "M5 15.5V21M19 15.5V21M3 21h18M3.5 15.5h17M5 15.5a7 7 0 0 1 8.5-6.8M19 15.5a7 7 0 0 0-1.2-4M12.6 11.6 16.8 4l3 1.7-4.2 7.5",
  orbit: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM7.8 13.7C4.8 15.6 2.9 17.4 3.4 18.3c.8 1.4 6-.4 11.6-3.7s9.5-7 8.7-8.4c-.5-.9-3-.4-6.3 1",
} as const;

export type ScreenIconName = keyof typeof SCREEN_ICONS;
export type IconName = PlaceId | EmblemId | ScreenIconName;

export const ICONS: Record<IconName, string> = { ...PLACE_ICONS, ...EMBLEM_ICONS, ...SCREEN_ICONS };
