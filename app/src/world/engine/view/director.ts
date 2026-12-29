// Qué mira la cámara en cada momento. Lo más importante manda: el resultado de la votación, después el lugar elegido,
// después la apertura, y si no hay nada de eso, la isla entera.
import type { PlaceId, Rect, Sight, WorldProps } from "../../types.ts";
import type { ShowView } from "../../midnight-show.ts";
import { PACE, type CameraRig } from "./camera.ts";
import {
  buildShot, cascadeShot, countdownShot, flagShot, goldenShot, liveShot, LIVE_TURN, midnightShot, openingShot, peopleShot, placeShot, resultsShot, visitShot,
  type Room, type Shot,
} from "./shots.ts";
import { Tour } from "./tour.ts";

/** Más angosta que esto, la pantalla es la de un celular. Y desde cuántas veces su ancho, sobra alto. */
const NARROW = 700;
const TALL = 0.98;
/** En vivo se hamaca sola, muy despacio, para los dos lados de la primera toma: el puente queda siempre a la vista. */
const SWAY = { reach: 0.32, speed: 0.11 };
const SWAY_AFTER = 7;

/** Las tomas de la medianoche de fin de año. La noche dorada no está: es la de siempre, con lugar para el año. */
const MIDNIGHT_SHOTS = { sky: midnightShot, plaza: countdownShot, people: peopleShot, cascade: cascadeShot };
/** Con cuánta calma se llega a cada una. */
const MIDNIGHT_PACE = { sky: PACE.slow, plaza: PACE.slowest, people: PACE.calm, cascade: PACE.slowest, night: PACE.slow };

export class Director {
  private readonly rig: CameraRig;
  private readonly mode: WorldProps["mode"];
  private readonly onCloseUp: (place: PlaceId | null) => void;
  private readonly tour = new Tour();
  private narrow = false;
  private free: Rect | null = null;
  private selected: Sight | null = null;
  private opening = false;
  private results = false;
  private midnight: ShowView | null = null;
  /** En qué punto del vaivén va, y cuánto lleva corrido. */
  private swayTime = 0;
  private swung = 0;

  /** `onCloseUp` avisa cuando el paseo se acerca a un lugar, y con null cuando vuelve a la isla entera. */
  constructor(rig: CameraRig, mode: WorldProps["mode"], onCloseUp: (place: PlaceId | null) => void) {
    this.rig = rig;
    this.mode = mode;
    this.onCloseUp = onCloseUp;
  }

  get isNarrow(): boolean {
    return this.narrow;
  }

  resize(width: number, height: number): void {
    this.narrow = width < NARROW;
    this.rig.resize(width, height);
    this.frame();
  }

  /** El hueco que dejan los paneles, o null si la isla tiene toda la pantalla. */
  setFree(free: Rect | null): void {
    this.free = free;
    this.rig.setFree(free);
    this.frame();
  }

  select(sight: Sight | null): void {
    if (sight === this.selected) return;
    this.selected = sight;
    this.frame();
  }

  /** Abrió la inscripción: la cámara baja a la puerta. */
  open(): void {
    this.opening = true;
    this.frame();
  }

  showResults(visible: boolean): void {
    if (visible === this.results) return;
    this.results = visible;
    this.frame(PACE.slow);
    this.onCloseUp(null);
    if (!visible) this.tour.rest();
  }

  /** Hasta que terminan los fuegos, la medianoche manda sobre todo lo demás. Con `isCut` no hay viaje: la cámara ya está ahí. */
  watchMidnight(view: ShowView | null, isCut = false): void {
    if (view === this.midnight) return;
    // Si no venía de otra de estas tomas, la de los últimos diez está lejos: despacio no se llegaría.
    const isFar = !this.isTaken && view === "plaza";
    this.midnight = view;
    if (this.isTaken) this.onCloseUp(null);
    else this.tour.rest();
    this.frame(view && !isFar ? MIDNIGHT_PACE[view] : PACE.slow);
    if (isCut) this.rig.cut();
  }

  /** La cámara es de la cuenta y de los fuegos. */
  private get isTaken(): boolean {
    return this.midnight !== null && this.midnight !== "night";
  }

  /** Alguien tocó un lugar en la pantalla en vivo: se lo mira un rato. */
  visit(place: PlaceId): void {
    if (this.isTaken) return;
    this.tour.visit();
    this.rig.show(visitShot(place, this.rig.turn));
  }

  /** Tocaron en cualquier otro lado: vuelve a la isla entera. */
  leave(): void {
    if (this.mode === "live") this.tour.rest();
    this.frame();
  }

  step(dt: number, still: boolean, has: (place: PlaceId) => boolean): void {
    if (this.mode === "build" || still || this.results || this.selected) return;
    if (this.rig.secondsAlone > SWAY_AFTER) this.sway(dt);
    if (this.isTaken) return;
    const stop = this.tour.next(dt, this.rig.secondsAlone, has);
    if (stop === undefined) return;
    this.onCloseUp(stop);
    if (stop) this.rig.show(visitShot(stop, this.rig.turn), PACE.slow);
    else this.rig.show(this.wide(Math.random() * 0.12, LIVE_TURN + this.swung), PACE.slow);
  }

  /** La isla entera en vivo. `higher`: cuánto más de arriba se la mira. */
  private wide(higher: number, turn: number): Shot {
    return this.midnight === "night" ? goldenShot(this.room, 0.56 + higher, turn) : liveShot(this.room, 0.62 + higher, turn);
  }

  private sway(dt: number): void {
    this.swayTime += dt * SWAY.speed;
    const now = Math.sin(this.swayTime) * SWAY.reach;
    this.rig.drift(now - this.swung);
    this.swung = now;
  }

  private frame(pace = PACE.calm): void {
    this.rig.show(this.shot(), pace);
  }

  private get room(): Room {
    const { free } = this;
    if (this.narrow) return free && free.height > free.width * TALL ? "tall" : "narrow";
    return free ? "framed" : "open";
  }

  private shot(): Shot {
    const { room, rig } = this;
    if (this.midnight && this.midnight !== "night") return MIDNIGHT_SHOTS[this.midnight](room);
    if (this.results) return resultsShot(room);
    if (this.selected === "flag") return flagShot(room);
    if (this.selected) return placeShot(this.selected, rig.turn);
    if (this.opening) return openingShot(room);
    return this.mode === "build" ? buildShot(room) : this.wide(0.08, LIVE_TURN);
  }
}
