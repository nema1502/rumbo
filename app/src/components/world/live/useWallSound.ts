// Prender y callar el sonido de la pared. Suena solo la noche que cruza el año, en un ensayo y en "El día otra vez" de un evento que lo
// cruzó: en los demás no se baja nada, no hay botón y no se escucha ninguna tecla.
//
// El navegador no deja sonar a una página que nadie tocó, así que el primer toque en cualquier parte lo prende. Quien arma la pared ya
// toca «Pantalla completa», y le contesta una copa. Lo que se elige queda en este aparato, menos en un ensayo: se lo calla de noche, para no
// despertar a nadie, y el día de la fiesta la pared arrancaría muda. En un celular arranca callado: ahí suena la pared, y el celular vibra.
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { browserStore } from "@/lib/browser-store.ts";
import { newYearOf, type EventTimes } from "@/lib/medianoche.ts";
import type { Hours, WallPlayer } from "@/world/sound/player.ts";
import { useStill } from "@/world/useWorldEngine.ts";
import type { Scene } from "./scene.ts";
import { isMoment } from "./useMidnight.ts";

/** `none`: acá no suena nada. `waiting`: falta que alguien toque la pantalla. */
export type SoundState = "none" | "waiting" | "on" | "muted";

/** En el día repetido la cuenta aparece a los cinco segundos de las doce. */
const DAY_COUNTS_FROM = -6;
const CHOICE = "rumbo.sonido";
/** A la velocidad a la que están hechos los sonidos (kit.ts): así salen sin tocarse. */
const RATE = 48_000;
/** De acá para abajo es un celular, y arranca callado. */
const WALL_WIDTH = 700;
const MUTE_KEY = "m";
/** Donde una tecla escribe, y donde una tecla es un toque: ahí el navegador ya manda el suyo. */
const WRITES = "input:not([type=range]), textarea, select, [contenteditable]";
const PRESSES = "button, a[href]";

/** La isla en 3D (World.tsx). Sin placa de video es un dibujo, y ahí la cámara no sube. Sin nadie adentro tampoco: va siempre con la gente. */
const DRAWN_BY_ENGINE = ".world[data-engine='on']";

const loadPlayer = () => import("@/world/sound/player.ts");

function startsMuted(): boolean {
  let choice: string | null = null;
  try {
    choice = browserStore()?.getItem(CHOICE) ?? null;
  } catch {
    /* sin memoria, vale lo de siempre */
  }
  return choice ? choice === "off" : window.innerWidth < WALL_WIDTH;
}

/** El sonido de una página: el parlante, quien toca y lo que se eligió. Las pruebas arman el suyo. */
export class SoundSwitch {
  private state: SoundState = "none";
  private readonly listeners = new Set<() => void>();
  private ctx: AudioContext | null = null;
  private player: WallPlayer | null = null;
  /** Lo que se elija ahora se recuerda para la próxima vez. */
  private remembers = true;
  private hours: Hours = { since: () => -Infinity, second: () => -Infinity, isStill: () => false, goesUp: () => false };
  private isRunning = false;
  /** Qué hay que tener listo: lo del día repetido, o lo que falta de la noche. Null: todavía nada. */
  private isDay: boolean | null = null;
  /** Si ahora un toque contesta con la copa: en plena cuenta, no. */
  private answers = true;
  private owesAnswer = false;
  private isLoading = false;

  readonly listen = (tell: () => void): (() => void) => {
    this.listeners.add(tell);
    return () => void this.listeners.delete(tell);
  };
  readonly look = (): SoundState => this.state;

  private set(state: SoundState): void {
    if (state === this.state) return;
    this.state = state;
    for (const tell of this.listeners) tell();
  }

  /** Esta pared puede sonar. Devuelve cómo irse. */
  arrive(hours: Hours, isRehearsal = false): () => void {
    if (!("AudioContext" in window)) return () => {};
    this.hours = hours;
    this.remembers = !isRehearsal;
    if (startsMuted()) this.set("muted");
    else {
      // A veces ya se puede: quien viene de tocar algo en este sitio, ya tocó.
      this.set("waiting");
      this.open();
    }
    // Después de los botones de la página: el del sonido ya hizo lo suyo.
    window.addEventListener("click", this.onClick);
    window.addEventListener("keydown", this.onKey);
    return () => {
      window.removeEventListener("click", this.onClick);
      window.removeEventListener("keydown", this.onKey);
      this.player?.close();
      if (!this.player) void this.ctx?.close().catch(() => undefined);
      [this.ctx, this.player, this.isLoading, this.isDay] = [null, null, false, null];
      this.set("none");
    };
  }

  /** Abre el parlante, y baja quien toca. */
  private open(): AudioContext {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: "playback", sampleRate: RATE });
      this.ctx = ctx;
      ctx.addEventListener("statechange", () => {
        if (ctx === this.ctx && ctx.state === "running" && this.state === "waiting") this.set("on");
      });
    }
    if (!this.player && !this.isLoading) void this.load(this.ctx);
    return this.ctx;
  }

  private async load(ctx: AudioContext): Promise<void> {
    this.isLoading = true;
    const loaded = await loadPlayer().catch(() => null);
    if (ctx !== this.ctx) return;
    this.isLoading = false;
    // Sin señal no se pudo bajar: con el próximo toque se prueba de nuevo.
    if (!loaded) return this.state === "on" ? this.set("waiting") : undefined;
    try {
      this.player = new loaded.WallPlayer(ctx, this.hours);
    } catch {
      // Un navegador al que le falta alguna pieza: la pared queda muda, y con todo lo demás.
      return this.set("none");
    }
    if (this.state === "muted") this.player.mute(true);
    this.prepare();
    this.player.run(this.isRunning);
    if (this.owesAnswer) this.answer();
  }

  /** Alguien tocó: desde acá puede sonar. */
  private touch(): void {
    const ctx = this.open();
    this.set("on");
    void ctx.resume().then(() => {
      if (ctx !== this.ctx) return;
      this.player?.look();
      this.answer();
    }, () => undefined);
  }

  /** La copa que contesta. Si quien toca todavía viene en camino, suena cuando llega. */
  private answer(): void {
    this.owesAnswer = this.answers && !this.player;
    if (this.answers) this.player?.touch();
  }

  private readonly onClick = (): void => {
    if (this.state === "waiting") this.touch();
  };

  private readonly onKey = ({ key, target, ctrlKey, metaKey, altKey, repeat }: KeyboardEvent): void => {
    if (ctrlKey || metaKey || altKey || repeat) return;
    const isOn = (what: string) => target instanceof Element && target.closest(what) !== null;
    if (key.toLowerCase() === MUTE_KEY && !isOn(WRITES)) this.toggle();
    // Escape y Tab no son un toque: el navegador tampoco los cuenta.
    else if (this.state === "waiting" && key !== "Escape" && key !== "Tab" && !isOn(PRESSES)) this.touch();
  };

  readonly toggle = (): void => {
    if (this.state === "none") return;
    const isOn = this.state === "on";
    try {
      if (this.remembers) browserStore()?.setItem(CHOICE, isOn ? "off" : "on");
    } catch {
      /* vale para esta vez */
    }
    if (isOn) {
      this.set("muted");
      this.player?.mute(true);
      return;
    }
    this.touch();
    this.player?.mute(false);
  };

  /** Hay algo para oír, o no: la cuenta empezó, o el día corre. */
  run(isRunning: boolean, answers: boolean): void {
    this.answers = answers;
    this.isRunning = isRunning;
    this.player?.run(isRunning);
  }

  /** Los sonidos se hacen antes de que hagan falta: al entrar al día repetido, o cuando empieza la cuenta. */
  plan(isDay: boolean): void {
    this.isDay = isDay;
    this.prepare();
  }
  private prepare(): void {
    if (this.isDay !== null) this.player?.prepare(this.isDay ? DAY_COUNTS_FROM : this.hours.since());
  }

  /** Alguien movió la línea del día. */
  moved(): void {
    this.player?.look();
  }

  /** En el día repetido entró alguien más: ya son tantos. */
  readonly person = (total: number): void => this.player?.person(total);
}

/** Es uno solo, y lo miran el botón de la barra, el de la esquina y el del reloj. */
const sound = new SoundSwitch();

/** Cómo está el sonido, y cómo se lo cambia. */
export function useSound(): { state: SoundState; toggle(): void } {
  const state = useSyncExternalStore(sound.listen, sound.look, (): SoundState => "none");
  return { state, toggle: sound.toggle };
}

/**
 * Lleva el sonido de la pared. Se llama una sola vez, desde la pantalla (LiveIsland.tsx), y ella avisa cuando entra alguien. `isRehearsal`: la
 * página se abrió para ensayar.
 */
export function useWallSound({ startsAt, endsAt, timezone }: EventTimes, { kind, now, midnight, day }: Scene, isRehearsal: boolean): { person(total: number): void } {
  const crosses = useMemo(() => newYearOf({ startsAt, endsAt, timezone }) !== null, [startsAt, endsAt, timezone]);
  const isHere = crosses || midnight?.isRehearsal === true;
  const isStill = useStill();
  const hasPeople = now.world.entered > 0;
  const latest = useRef({ midnight, day, isStill, hasPeople });
  useEffect(() => {
    latest.current = { midnight, day, isStill, hasPeople };
  });

  useEffect(() => {
    if (!isHere) return;
    const hours: Hours = {
      since: () => latest.current.midnight?.since() ?? -Infinity,
      second: () => latest.current.day?.now() ?? -Infinity,
      isStill: () => latest.current.isStill,
      goesUp: () => latest.current.hasPeople && document.querySelector(DRAWN_BY_ENGINE) !== null,
    };
    return sound.arrive(hours, isRehearsal);
  }, [isHere, isRehearsal]);

  const isDay = kind === "day";
  const isRunning = isDay ? day?.isRunning === true : midnight !== null;
  const isBusy = isDay || (midnight !== null && isMoment(midnight.phase));
  // En el día repetido se los hace al entrar: la cuenta llega recién en el medio.
  const isSoon = isDay || midnight !== null;
  useEffect(() => {
    if (isHere && isSoon) sound.plan(isDay);
  }, [isHere, isSoon, isDay]);
  useEffect(() => sound.run(isHere && isRunning, !isBusy), [isHere, isRunning, isBusy]);
  useEffect(() => sound.moved(), [day?.second, midnight?.phase]);
  return sound;
}
