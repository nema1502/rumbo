// Una escena: todo lo que la pantalla necesita para mostrar un momento del evento. La arman el vivo (useLiveNow.tsx) y "El día
// otra vez" (useReplayedDay.tsx), y LiveIsland.tsx no sabe de cuál viene: al pasar de una a otra la isla sigue siendo la misma,
// sin volver a armarse.
import type { ReactNode } from "react";
import type { ReplayFrame } from "@/world/replay.ts";
import type { MidnightNow } from "./useMidnight.ts";
import type { Player } from "./usePlayer.ts";

export interface Scene {
  kind: "live" | "day";
  /** Ya está todo contado: el evento terminó, o la línea del día llegó al final. Ahí va cómo salió. */
  isFinished: boolean;
  /** Los totales y los canjes de ese momento. */
  now: ReplayFrame;
  /** Qué hora era, en milisegundos: mueve la luz del día. */
  clock: number;
  /** La misma hora, como se lee. */
  time: string;
  /** Lo primero que se dice en voz alta. Al cambiar, la cinta empieza de nuevo. */
  intro: string;
  /** Lo que dice la cinta mientras no pasa nada, si hay algo para decir. */
  idle: string | null;
  /** Al lado de la hora: en vivo, o sin señal. */
  status: ReactNode;
  /** Sin señal: todo queda quieto y se dice por qué. */
  notice: ReactNode;
  /** Los botones, o la línea del día. */
  controls: ReactNode;
  /** La medianoche de fin de año, si el evento la cruza y ya hay algo para mostrar. */
  midnight: MidnightNow | null;
  /** El reloj del día repetido. Null en el vivo. */
  day: Player | null;
}
