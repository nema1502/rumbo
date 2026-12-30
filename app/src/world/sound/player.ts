// Quien toca la partitura de la medianoche en el parlante de la pared. Cada sonido sale agendado con el reloj del sonido, un par de
// segundos antes: así cae en su lugar aunque la pantalla se trabe. Y si alguien pausa el día repetido, o lo lleva para atrás, corta y
// empieza de nuevo desde donde va.
//
// La mesa (Desk) sirve igual para tocar en vivo que para sacar el sonido entero a un archivo: no sabe en cuál de las dos está.
import { decibels, finishNow, makeRoom, RATE, startSound, type Making, type Take } from "./kit.ts";
import { OPENING_SOUNDS, personSound, SILENCES, soundsOf, TOUCH, type Sound, type SoundKind } from "./score.ts";

// ---------- La mesa ----------

/** Lo que el compresor del navegador le suma a todo, y no se puede apagar: se lo resta antes. Aprieta poco: con más, el trueno es un soplido. */
const LIFT = 1.3;
/** Nunca sale nada más fuerte que esto. Hasta un poco antes pasa entero, y de ahí se va aplastando: así no revienta ningún parlante. */
const CEILING = decibels(-1.4);
const STARTS_TO_BEND = decibels(-4);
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
    const press = new DynamicsCompressorNode(ctx, { threshold: -3, ratio: 4, knee: 3, attack: 0.002, release: 0.16 });
    // Entra a la mitad y la curva la devuelve entera: así también dobla lo que se pasa de largo
    const half = new GainNode(ctx, { gain: 0.5 });
    const ceiling = new WaveShaperNode(ctx, { curve: ceilingCurve() });
    this.bus.connect(rumble).connect(before).connect(press).connect(half).connect(ceiling).connect(this.gate).connect(this.volume).connect(ctx.destination);
    this.rooms = { small: this.roomOf("small"), big: this.roomOf("big") };
    this.breathe();
  }

  private roomOf(name: "small" | "big"): ConvolverNode {
    // Una sala tiene que ir a la velocidad del parlante, y no todos van a la misma: a otra, es apenas más grande o más chica
    const room = new ConvolverNode(this.ctx, { disableNormalization: true, buffer: this.bufferOf(makeRoom(name), this.ctx.sampleRate) });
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

  private bufferOf(take: Take, rate = RATE): AudioBuffer {
    const buffer = this.ctx.createBuffer(take.length, take[0]!.length, rate);
    take.forEach((side, i) => buffer.copyToChannel(side, i));
    return buffer;
  }

  /** Lo más temprano que se puede agendar algo. */
  get soonest(): number {
    return this.ctx.currentTime + 0.005;
  }

  /** Ya está hecho. */
  has({ kind, turn }: Sound): boolean {
    return this.made.has(`${kind} ${turn}`);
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
      if (!done) continue;
      this.keep(key, this.bufferOf(value));
      return true;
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
  shut(when: number): void {
    this.gate.gain.setValueAtTime(1, Math.max(this.ctx.currentTime, when - SHUTS));
    this.gate.gain.linearRampToValueAtTime(0, Math.max(this.ctx.currentTime + 0.001, when));
  }
  open(when: number): void {
    this.gate.gain.setValueAtTime(0, when);
    this.gate.gain.linearRampToValueAtTime(1, when + OPENS);
  }
  /** La deja abierta o cerrada ya mismo, y olvida lo que tenía agendado. */
  setGate(isOpen: boolean, lasts: number): void {
    this.slide(this.gate, isOpen ? 1 : 0, lasts);
  }
  setVolume(share: number, lasts: number): void {
    this.slide(this.volume, share, lasts);
  }

  private slide({ gain }: GainNode, to: number, lasts: number): void {
    const { currentTime } = this.ctx;
    const from = gain.value;
    gain.cancelScheduledValues(currentTime);
    gain.setValueAtTime(from, currentTime);
    gain.linearRampToValueAtTime(to, currentTime + lasts);
  }
}

// ---------- Una partitura, contra un reloj ----------

/** Con cuánta anticipación se agenda: si la página se traba un segundo, no se nota. */
const AHEAD = 2;
/** El reloj de la partitura se puede correr esto sin que sea un salto: se lo sigue de a poco. */
const JUMP = 0.12;
const FOLLOWS = 0.2;
/** Si a esto de sonar todavía no estaba hecho, se lo termina de una vez: es peor trabar un instante la pantalla que no oírlo. */
const LAST_CALL = 0.7;
/** Un golpe que ya pasó hace más que esto no se toca: tarde es peor que nunca. */
const TOO_LATE = 0.05;
/** Lo que se retoma por la mitad si se llega tarde: el aire, la cola de una campana. De un golpe corto no queda nada. */
const LONG: ReadonlySet<SoundKind> = new Set(["air", "bell", "boom", "crackle", "hiss"]);
/** Lo que tarda en callarse al pausar o al volver atrás. Si se saltó para adelante, lo que sonaba se apaga más suave. */
const CUTS = 0.03;
const FADES = 0.7;

/** Una partitura y su reloj: en qué segundo va en este instante, o -Infinity si todavía no empezó. */
interface Track {
  sounds(): readonly Sound[];
  now(): number;
  /** Lleva los dos silencios de la medianoche. */
  hasSilences?: boolean;
}

class Follower {
  private readonly desk: Desk;
  private readonly track: Track;
  /** En qué instante del reloj del sonido cae el segundo cero. Null: está quieta. */
  private zero: number | null = null;
  /** Desde qué segundo se la sigue, y lo que ya se agendó, o ya no llegó. */
  private from = 0;
  private readonly done = new Set<Sound>();
  /** Hasta qué segundo se agendó. */
  private until = -Infinity;
  private seen = -Infinity;
  private voices: (Voice & { ends: number })[] = [];

  constructor(desk: Desk, track: Track) {
    this.desk = desk;
    this.track = track;
  }

  /** `heard` es el instante del reloj del sonido que está saliendo ahora por el parlante. */
  look(heard: number, isRunning: boolean): void {
    const since = this.track.now();
    if (!isRunning) return this.stop(CUTS);
    if (!Number.isFinite(since)) {
      // Alguien llevó el día al principio: el silencio que ya estaba agendado era el de las doce, y ahora caería sobre quien golpea la puerta
      if (this.zero !== null && this.track.hasSilences) this.desk.setGate(true, CUTS);
      return this.stop(CUTS);
    }
    const zero = heard - since;
    if (this.zero !== null && Math.abs(zero - this.zero) > JUMP) this.stop(since > this.seen ? FADES : CUTS);
    if (this.zero === null) this.start(since, zero);
    else this.zero += (zero - this.zero) * FOLLOWS;
    this.seen = since;
    this.schedule(since + AHEAD);
    this.voices = this.voices.filter(({ ends }) => ends > this.desk.soonest);
  }

  private start(since: number, zero: number): void {
    this.zero = zero;
    this.from = since;
    this.done.clear();
    this.until = -Infinity;
    if (this.track.hasSilences) this.desk.setGate(true, CUTS);
  }

  /** Corta lo que suena, y lo que estaba por sonar. */
  private stop(lasts: number): void {
    if (this.zero === null) return;
    const now = this.desk.soonest;
    for (const { source, level } of this.voices) {
      level.gain.cancelScheduledValues(now);
      level.gain.setTargetAtTime(0, now, lasts / 4);
      source.stop(now + lasts);
    }
    this.voices = [];
    this.zero = null;
  }

  private schedule(until: number): void {
    const zero = this.zero!;
    for (const sound of this.track.sounds()) {
      if (sound.at > until) break;
      if (this.done.has(sound)) continue;
      const when = zero + sound.at;
      // Al empezar por la mitad se retoma lo largo que ya venía sonando, apenas esté hecho
      const isOld = sound.at < this.from - TOO_LATE;
      if (isOld && !LONG.has(sound.kind)) {
        this.done.add(sound);
        continue;
      }
      if (!this.desk.has(sound) && (isOld || when - this.desk.soonest > LAST_CALL)) continue;
      this.done.add(sound);
      const lasts = this.desk.lasts(sound);
      const now = this.desk.soonest;
      const late = now - when;
      if (late > (isOld ? lasts - 0.1 : TOO_LATE)) continue;
      this.voices.push({ ...this.desk.play(sound, Math.max(now, when), late > TOO_LATE ? late : 0), ends: when + lasts });
    }
    if (this.track.hasSilences) this.hush(until);
    this.until = until;
  }

  /** Un silencio se agenda entero, con su final: si la página se traba justo ahí, la compuerta se abre igual. Si no, la pared quedaba muda media noche. */
  private hush(until: number): void {
    const zero = this.zero!;
    for (const { from, until: ends } of SILENCES) {
      const isNew = from > this.until && from <= until;
      // Si ya pasó, o le queda tan poco que no se llega a cerrar, se queda abierta
      if (!isNew || zero + ends < this.desk.soonest + 2 * CUTS) continue;
      if (zero + from > this.desk.soonest) this.desk.shut(zero + from);
      else this.desk.setGate(false, CUTS);
      this.desk.open(zero + ends);
    }
  }
}

// ---------- En vivo ----------

/** Cada cuánto se mira qué viene. */
const LOOK_MS = 500;
/** Cuánto tarda en callarse cuando alguien lo pide. El parlante suma unas milésimas más. */
const MUTES = 0.06;
/** Cuánto trabaja seguido haciendo los sonidos, y cuánto le deja a la pantalla entre una vez y la otra. */
const MAKES_MS = 5;
const RESTS_MS = 10;
/** Cuánto después de callarse se suelta el parlante: así la música de la fiesta puede volver a salir por él. */
const SLEEPS_MS = 4000;
/** Cuándo termina todo, un rato después de la última chispa. */
const ENDS = 50;
/** Si entran varias personas juntas, cuánto se separa una de la otra, y cuánta fila se hace como mucho. */
const PERSON_GAP = 0.09;
const LONGEST_LINE = 1.5;

/** El instante del reloj del sonido que está saliendo ahora por el parlante: lo que se agenda para ya sale un rato después. */
function heardNow(ctx: AudioContext): number {
  const guess = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
  const { contextTime, performanceTime } = ctx.getOutputTimestamp?.() ?? {};
  if (!contextTime || !performanceTime) return guess;
  const exact = contextTime + (performance.now() - performanceTime) / 1000;
  // Algún navegador lo cuenta desde otro lado
  return Math.abs(exact - guess) < 0.3 ? exact : guess;
}

/** Lo que la pared le cuenta a quien toca. */
export interface Hours {
  /** Cuántos segundos pasaron desde las doce, o -Infinity si todavía no hay nada que contar. */
  since(): number;
  /** En qué segundo va "El día otra vez", o -Infinity en el vivo. */
  second(): number;
  /** La persona pidió menos movimiento. */
  isStill(): boolean;
  /** Ya entró alguien: la cámara va con la gente, y se oye desde donde se mira. */
  hasPeople(): boolean;
}

export class WallPlayer {
  private readonly ctx: AudioContext;
  private readonly desk: Desk;
  private readonly hours: Hours;
  private readonly followers: readonly Follower[];
  private isRunning = false;
  private isWaking = false;
  private lastPerson = -Infinity;
  private timer: ReturnType<typeof setInterval> | undefined;
  private making: ReturnType<typeof setTimeout> | undefined;
  private sleep: ReturnType<typeof setTimeout> | undefined;

  /** El contexto lo crea quien recibió el toque: el navegador no deja sonar a una página que nadie tocó. */
  constructor(ctx: AudioContext, hours: Hours) {
    this.ctx = ctx;
    this.hours = hours;
    this.desk = new Desk(ctx);
    const midnight: Track = { sounds: () => soundsOf(hours.isStill(), hours.hasPeople()), now: hours.since, hasSilences: true };
    const opening: Track = { sounds: () => (hours.isStill() ? [] : OPENING_SOUNDS), now: hours.second };
    this.followers = [midnight, opening].map((track) => new Follower(this.desk, track));
    this.rest();
  }

  /** La copa que contesta un toque. Es la prueba de volumen: si se oyó, está todo listo. */
  touch(): void {
    this.wake(() => {
      // Al pausar, o al terminar, había quedado cerrada
      if (!this.isRunning) this.desk.setGate(true, 0.002);
      this.desk.play(TOUCH, this.desk.soonest);
    });
    if (!this.isRunning) this.rest();
  }

  /** En el día repetido alguien cruzó la puerta. Desde que empieza la cuenta, ya no se la oye. */
  person(total: number): void {
    if (!this.isRunning || Number.isFinite(this.hours.since()) || this.ctx.state !== "running") return;
    const now = this.desk.soonest;
    const at = Math.max(now, this.lastPerson + PERSON_GAP);
    if (at - now > LONGEST_LINE) return;
    this.lastPerson = at;
    this.desk.play(personSound(total), at);
  }

  /** Corre, o está en pausa. En una pausa se calla también la sala. */
  run(isRunning: boolean): void {
    if (isRunning === this.isRunning) return;
    this.isRunning = isRunning;
    this.desk.setGate(isRunning, CUTS);
    clearInterval(this.timer);
    if (isRunning) this.timer = setInterval(() => this.look(), LOOK_MS);
    this.look();
  }

  /** Mira la hora y agenda lo que viene. Corre solo cada medio segundo; también conviene llamarlo cuando alguien movió la línea del día. */
  look(): void {
    const isOn = this.isRunning && this.hours.since() < ENDS;
    if (!isOn) this.rest();
    // El equipo durmió, o recién se vuelve de una pausa: se agenda cuando el reloj del sonido ya corre
    else if (this.ctx.state !== "running") return this.wake(() => this.look());
    else this.stayAwake();
    const heard = heardNow(this.ctx);
    for (const follower of this.followers) follower.look(heard, isOn);
  }

  private wake(then: () => void): void {
    this.stayAwake();
    if (this.ctx.state === "running") return then();
    // Hasta que alguien toca la pantalla, el navegador lo deja esperando: con pedirlo una vez alcanza
    if (this.isWaking) return;
    this.isWaking = true;
    const done = (): void => void (this.isWaking = false);
    void this.ctx.resume().then(done, done).then(() => this.ctx.state === "running" && then());
  }

  private stayAwake(): void {
    clearTimeout(this.sleep);
    this.sleep = undefined;
  }

  /** En un rato, si nadie pide nada, suelta el parlante. */
  private rest(): void {
    this.sleep ??= setTimeout(() => void this.ctx.suspend().catch(() => undefined), SLEEPS_MS);
  }

  /** Va haciendo lo que suena desde ese segundo, de a pedazos y sin trabar la pantalla: a las doce solo se toca. Primero lo que viene primero. */
  prepare(from: number): void {
    clearTimeout(this.making);
    const left = soundsOf(this.hours.isStill()).filter(({ at }) => at >= from);
    const next = (): void => {
      while (left.length > 0 && this.desk.prepare(left[0]!, MAKES_MS)) left.shift();
      if (left.length > 0) this.making = setTimeout(next, RESTS_MS);
    };
    this.making = setTimeout(next, 0);
  }

  mute(isMuted: boolean): void {
    this.desk.setVolume(isMuted ? 0 : 1, MUTES);
  }

  close(): void {
    clearInterval(this.timer);
    clearTimeout(this.making);
    clearTimeout(this.sleep);
    void this.ctx.close().catch(() => undefined);
  }
}
