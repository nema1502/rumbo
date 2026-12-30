// Quien toca la partitura de la medianoche en el parlante de la pared. Cada sonido sale agendado con el reloj del sonido, un par de
// segundos antes: así cae en su lugar aunque la pantalla se trabe. Y si alguien pausa el día repetido, o lo lleva para atrás, corta y
// empieza de nuevo desde donde va.
//
// La mesa (Desk) sirve igual para tocar en vivo que para sacar el sonido entero a un archivo: no sabe en cuál de las dos está.
import { decibels, finishNow, makeRoom, RATE, startSound, type Making, type Take } from "./kit.ts";
import { SILENCES, TOUCH, type Sound, type SoundKind } from "./score.ts";

// ---------- La mesa ----------

/** Lo que el compresor del navegador le suma a todo, y no se puede apagar: se lo resta antes. */
const LIFT = 4.4;
/** Nunca sale nada más fuerte que esto. Hasta un poco antes pasa entero, y de ahí se va aplastando: así no revienta ningún parlante. */
const CEILING = decibels(-1);
const STARTS_TO_BEND = decibels(-3.2);
/** Lo que pierde al ir al medio un sonido de un solo canal. */
const MIDDLE = Math.SQRT2;
/** Un soplo que nadie oye: sin él, el cable de la tele se duerme y se come el primer golpe. */
const FLOOR = decibels(-72);

/** Cuánto tarda en cerrarse y en abrirse la compuerta de los silencios. El compresor demora todo seis milésimas: el trueno la encuentra abierta. */
const SHUTS = 0.012;
const OPENS = 0.004;

function ceilingCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(4097);
  const room = CEILING - STARTS_TO_BEND;
  for (let i = 0; i < curve.length; i++) {
    const value = (i / (curve.length - 1)) * 4 - 2;
    const size = Math.abs(value);
    curve[i] = Math.sign(value) * (size <= STARTS_TO_BEND ? size : STARTS_TO_BEND + room * Math.tanh((size - STARTS_TO_BEND) / room));
  }
  return curve;
}

/** Un sonido que está sonando, o por sonar. */
interface Voice {
  source: AudioBufferSourceNode;
  level: GainNode;
}

export class Desk {
  private readonly ctx: BaseAudioContext;
  private readonly bus: GainNode;
  private readonly rooms: Record<"small" | "big", ConvolverNode>;
  private readonly gate: GainNode;
  private readonly volume: GainNode;
  private readonly made = new Map<string, AudioBuffer>();
  /** Los que están a medio hacer. */
  private readonly making = new Map<string, Making>();

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.gate = ctx.createGain();
    this.volume = ctx.createGain();
    const rumble = new BiquadFilterNode(ctx, { type: "highpass", frequency: 45 });
    const before = new GainNode(ctx, { gain: decibels(-LIFT) });
    const press = new DynamicsCompressorNode(ctx, { threshold: -8, ratio: 12, knee: 3, attack: 0.002, release: 0.16 });
    // Entra a la mitad y la curva la devuelve entera: así también dobla lo que se pasa de largo
    const half = new GainNode(ctx, { gain: 0.5 });
    const ceiling = new WaveShaperNode(ctx, { curve: ceilingCurve() });
    this.bus.connect(rumble).connect(before).connect(press).connect(half).connect(ceiling).connect(this.gate).connect(this.volume).connect(ctx.destination);
    this.rooms = { small: this.roomOf("small"), big: this.roomOf("big") };
    this.breathe();
  }

  private roomOf(name: "small" | "big"): ConvolverNode {
    const room = new ConvolverNode(this.ctx, { disableNormalization: true, buffer: this.bufferOf(makeRoom(name)) });
    room.connect(this.bus);
    return room;
  }

  private breathe(): void {
    const buffer = this.ctx.createBuffer(1, RATE * 2, RATE);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * FLOOR;
    const source = new AudioBufferSourceNode(this.ctx, { buffer, loop: true });
    source.connect(this.ctx.destination);
    source.start();
  }

  private bufferOf(take: Take): AudioBuffer {
    const buffer = this.ctx.createBuffer(take.length, take[0]!.length, RATE);
    take.forEach((side, i) => buffer.copyToChannel(side, i));
    return buffer;
  }

  /** Un sonido listo para tocar. Si todavía no estaba, o estaba a medias, lo termina ya. */
  private ready({ kind, turn }: Sound): AudioBuffer {
    const key = `${kind} ${turn}`;
    let buffer = this.made.get(key);
    if (!buffer) {
      buffer = this.bufferOf(finishNow(this.making.get(key) ?? startSound(kind, turn)));
      this.keep(key, buffer);
    }
    return buffer;
  }

  private keep(key: string, buffer: AudioBuffer): void {
    this.made.set(key, buffer);
    this.making.delete(key);
  }

  /** Lo va haciendo durante ese rato, en milésimas. Dice si ya está. */
  prepare({ kind, turn }: Sound, lasts: number): boolean {
    const key = `${kind} ${turn}`;
    if (this.made.has(key)) return true;
    const making = this.making.get(key) ?? startSound(kind, turn);
    this.making.set(key, making);
    for (const from = performance.now(); performance.now() - from < lasts; ) {
      const { done, value } = making.next();
      if (done) return this.keep(key, this.bufferOf(value)), true;
    }
    return false;
  }

  /** Cuánto dura a su velocidad, en segundos. */
  lasts(sound: Sound): number {
    return this.ready(sound).duration / sound.rate;
  }

  /** Lo toca en ese instante del reloj del sonido. `from`: desde qué parte, si ya tendría que haber empezado. */
  play(sound: Sound, when: number, from = 0): Voice {
    const { ctx } = this;
    const buffer = this.ready(sound);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: sound.rate });
    const gain = decibels(sound.gain) * (buffer.numberOfChannels === 1 ? MIDDLE : 1);
    const level = new GainNode(ctx, { gain });
    if (from > 0) {
      level.gain.setValueAtTime(0, when);
      level.gain.linearRampToValueAtTime(gain, when + 0.06);
    }
    const side = new StereoPannerNode(ctx, { pan: sound.pan });
    let last: AudioNode = source;
    if (Number.isFinite(sound.clear)) last = last.connect(new BiquadFilterNode(ctx, { type: "lowpass", frequency: sound.clear, Q: 0.4 }));
    last.connect(level).connect(side).connect(this.bus);
    if (Number.isFinite(sound.room)) {
      const share = (sound.size * Math.PI) / 2;
      for (const [name, part] of [["small", Math.cos(share)], ["big", Math.sin(share)]] as const) {
        if (part > 0.01) side.connect(new GainNode(ctx, { gain: decibels(sound.room) * part })).connect(this.rooms[name]);
      }
    }
    source.start(when, from * sound.rate);
    return { source, level };
  }

  /** Cierra la compuerta en ese instante, o la abre: con ella se corta también la cola de la sala. */
  shut(when: number, lasts = SHUTS): void {
    this.gate.gain.setValueAtTime(1, Math.max(this.ctx.currentTime, when - lasts));
    this.gate.gain.linearRampToValueAtTime(0, Math.max(this.ctx.currentTime + 0.001, when));
  }
  open(when: number): void {
    this.gate.gain.setValueAtTime(0, when);
    this.gate.gain.linearRampToValueAtTime(1, when + OPENS);
  }
  /** La deja abierta o cerrada ya mismo, y olvida lo que tenía agendado. */
  setGate(isOpen: boolean, lasts: number): void {
    const { currentTime } = this.ctx;
    const { gain } = this.gate;
    const now = gain.value;
    gain.cancelScheduledValues(currentTime);
    gain.setValueAtTime(now, currentTime);
    gain.linearRampToValueAtTime(isOpen ? 1 : 0, currentTime + lasts);
  }

  setVolume(share: number, lasts: number): void {
    const { currentTime } = this.ctx;
    const { gain } = this.volume;
    const now = gain.value;
    gain.cancelScheduledValues(currentTime);
    gain.setValueAtTime(now, currentTime);
    gain.linearRampToValueAtTime(share, currentTime + lasts);
  }
}

// ---------- Una partitura, contra un reloj ----------

/** Cada cuánto se mira, y con cuánta anticipación se agenda: si la página se traba un segundo, no se nota. */
const LOOK_MS = 500;
const AHEAD = 2;
/** El reloj de la partitura se puede correr esto sin que sea un salto: se lo sigue de a poco. */
const JUMP = 0.12;
const FOLLOWS = 0.2;
/** Un golpe que ya pasó hace más que esto no se toca: tarde es peor que nunca. */
const TOO_LATE = 0.05;
/** Lo que se retoma por la mitad si se llega tarde: el aire, la cola de una campana. De un golpe corto no queda nada. */
const LONG: ReadonlySet<SoundKind> = new Set(["air", "bell", "boom", "crackle", "hiss"]);
/** Lo que tarda en callarse al pausar o al volver atrás. Si se saltó para adelante, lo que sonaba se apaga más suave. */
const CUTS = 0.03;
const FADES = 0.7;

export interface Track {
  sounds: readonly Sound[];
  /** En qué segundo de la partitura va, en este instante. */
  now(): number;
}

const isHushed = (since: number): boolean => SILENCES.some(({ from, until }) => since >= from && since < until);

/** Sigue una partitura con el reloj que le den. */
class Follower {
  private readonly desk: Desk;
  private readonly track: Track;
  /** Si lleva los dos silencios de la medianoche. */
  private readonly hasSilences: boolean;
  /** En qué instante del reloj del sonido cae el segundo cero. Null: está quieta. */
  private zero: number | null = null;
  /** Hasta qué segundo ya está agendado. */
  private until = -Infinity;
  private seen = -Infinity;
  private voices: (Voice & { ends: number })[] = [];

  constructor(desk: Desk, track: Track, hasSilences: boolean) {
    this.desk = desk;
    this.track = track;
    this.hasSilences = hasSilences;
  }

  /** `heard` es el instante del reloj del sonido que está saliendo ahora por el parlante, y `ready`, desde cuándo se puede agendar. */
  look(heard: number, ready: number, isRunning: boolean): void {
    const since = this.track.now();
    if (!isRunning || !Number.isFinite(since)) {
      if (this.zero !== null) this.stop(ready, CUTS);
      return;
    }
    const zero = heard - since;
    if (this.zero === null) this.start(since, zero);
    else if (Math.abs(zero - this.zero) > JUMP) {
      this.stop(ready, since > this.seen ? FADES : CUTS);
      this.start(since, zero);
    } else this.zero += (zero - this.zero) * FOLLOWS;
    this.seen = since;
    this.schedule(since + AHEAD, ready);
    this.voices = this.voices.filter(({ ends }) => ends > ready);
  }

  private start(since: number, zero: number): void {
    this.zero = zero;
    this.until = -Infinity;
    if (this.hasSilences) this.desk.setGate(!isHushed(since), CUTS);
  }

  /** Corta lo que suena, y lo que estaba por sonar. */
  stop(ready: number, lasts: number): void {
    for (const { source, level } of this.voices) {
      level.gain.cancelScheduledValues(ready);
      level.gain.setTargetAtTime(0, ready, lasts / 4);
      source.stop(ready + lasts);
    }
    this.voices = [];
    this.zero = null;
  }

  private schedule(until: number, ready: number): void {
    const zero = this.zero!;
    const isFresh = this.until === -Infinity;
    for (const sound of this.track.sounds) {
      if (sound.at > until) break;
      if (sound.at <= this.until) continue;
      const when = zero + sound.at;
      const late = ready - when;
      if (late > TOO_LATE && !isFresh) continue;
      const lasts = this.desk.lasts(sound);
      if (late > TOO_LATE && (late > lasts - 0.1 || !LONG.has(sound.kind))) continue;
      const from = late > TOO_LATE ? late : 0;
      this.voices.push({ ...this.desk.play(sound, Math.max(ready, when), from), ends: when + lasts });
    }
    if (this.hasSilences) {
      for (const silence of SILENCES) {
        if (silence.from > this.until && silence.from <= until && zero + silence.from > ready) this.desk.shut(zero + silence.from);
        if (silence.until > this.until && silence.until <= until && zero + silence.until > ready) this.desk.open(zero + silence.until);
      }
    }
    this.until = until;
  }
}

// ---------- En vivo ----------

/** Cuánto tarda en callarse cuando alguien lo pide. */
const MUTES = 0.12;
/** Cuánto trabaja seguido haciendo los sonidos, y cuánto le deja a la pantalla entre una vez y la otra. */
const MAKES_MS = 5;
const RESTS_MS = 10;

/** El instante del reloj del sonido que está saliendo ahora por el parlante: lo que se agenda para ya sale un rato después. */
function heardNow(ctx: AudioContext): number {
  const guess = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  const { contextTime, performanceTime } = ctx.getOutputTimestamp?.() ?? {};
  if (!contextTime || !performanceTime) return guess;
  const exact = contextTime + (performance.now() - performanceTime) / 1000;
  // Algún navegador lo cuenta desde otro lado
  return Math.abs(exact - guess) < 0.3 ? exact : guess;
}

export class WallPlayer {
  private readonly ctx: AudioContext;
  private readonly desk: Desk;
  private followers: Follower[] = [];
  private isRunning = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private making: ReturnType<typeof setTimeout> | undefined;

  /** El contexto lo crea quien recibió el toque: el navegador no deja sonar a una página que nadie tocó. */
  constructor(ctx: AudioContext, isMuted: boolean) {
    this.ctx = ctx;
    this.desk = new Desk(ctx);
    if (isMuted) this.desk.setVolume(0, 0);
  }

  /** La copa que contesta un toque. Es la prueba de volumen: si se oyó, está todo listo. */
  touch(): void {
    this.desk.play(TOUCH, this.ctx.currentTime + 0.01);
  }

  /** Qué partituras tocar. La primera lleva los silencios. Ninguna es quedarse callado. */
  follow(tracks: readonly Track[]): void {
    for (const follower of this.followers) follower.stop(this.ctx.currentTime, CUTS);
    this.followers = tracks.map((track, i) => new Follower(this.desk, track, i === 0));
    clearInterval(this.timer);
    clearTimeout(this.making);
    if (tracks.length === 0) return;
    this.desk.setGate(true, CUTS);
    this.timer = setInterval(() => this.look(), LOOK_MS);
    this.make(tracks);
    this.look();
  }

  /** Corre, o está en pausa. En una pausa se calla también la sala. */
  run(isRunning: boolean): void {
    if (isRunning !== this.isRunning) this.desk.setGate(isRunning, CUTS);
    this.isRunning = isRunning;
    this.look();
  }

  /** Mira la hora y agenda lo que viene. Corre solo cada medio segundo; también conviene llamarlo cuando alguien movió la línea del día. */
  look(): void {
    if (this.followers.length === 0) return;
    // El equipo durmió, o le cambiaron el parlante
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
    const [heard, ready] = [heardNow(this.ctx), this.ctx.currentTime + 0.005];
    for (const follower of this.followers) follower.look(heard, ready, this.isRunning);
  }

  /** Los va haciendo de a pedazos, sin trabar la pantalla: a las doce solo se tocan. Primero lo que viene primero. */
  private make(tracks: readonly Track[]): void {
    const left = tracks.flatMap(({ sounds, now }) => {
      const since = now();
      return [...sounds].sort((a, b) => Number(a.at < since) - Number(b.at < since));
    });
    const next = (): void => {
      while (left.length > 0 && this.desk.prepare(left[0]!, MAKES_MS)) left.shift();
      if (left.length > 0) this.making = setTimeout(next, RESTS_MS);
    };
    this.making = setTimeout(next, 0);
  }

  mute(isMuted: boolean): void {
    this.desk.setVolume(isMuted ? 0 : 1, MUTES);
  }
}
