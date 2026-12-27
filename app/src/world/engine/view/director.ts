// Qué mira la cámara en cada momento. Lo más importante manda: el resultado de la votación, después el lugar elegido,
// después la apertura, y si no hay nada de eso, la isla entera.
import type { PlaceId, Rect, WorldProps } from "../../types.ts";
import { PACE, type CameraRig } from "./camera.ts";
import { buildShot, liveShot, LIVE_TURN, openingShot, placeShot, resultsShot, visitShot, type Room, type Shot } from "./shots.ts";
import { Tour } from "./tour.ts";

/** Más angosta que esto, la pantalla es la de un celular. */
const NARROW = 700;
/** En vivo gira sola, muy despacio. */
const DRIFT = 0.024;
const DRIFT_AFTER = 7;

export class Director {
  private readonly rig: CameraRig;
  private readonly mode: WorldProps["mode"];
  private readonly tour = new Tour();
  private narrow = false;
  private free: Rect | null = null;
  private selected: PlaceId | null = null;
  private opening = false;
  private results = false;

  constructor(rig: CameraRig, mode: WorldProps["mode"]) {
    this.rig = rig;
    this.mode = mode;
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

  select(place: PlaceId | null): void {
    if (place === this.selected) return;
    this.selected = place;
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
    if (!visible) this.tour.rest();
  }

  /** Alguien tocó un lugar en la pantalla en vivo: se lo mira un rato. */
  visit(place: PlaceId): void {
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
    if (this.rig.secondsAlone > DRIFT_AFTER) this.rig.drift(DRIFT * dt);
    const stop = this.tour.next(dt, this.rig.secondsAlone, has);
    if (stop === null) this.rig.show(liveShot(this.room, 0.62 + Math.random() * 0.12), PACE.slow);
    else if (stop) this.rig.show(visitShot(stop, this.rig.turn), PACE.slow);
  }

  private frame(pace = PACE.calm): void {
    this.rig.show(this.shot(), pace);
  }

  private get room(): Room {
    if (this.narrow) return "narrow";
    return this.free ? "framed" : "open";
  }

  private shot(): Shot {
    const { room, rig } = this;
    if (this.results) return resultsShot(room);
    if (this.selected) return placeShot(this.selected, rig.turn);
    if (this.opening) return openingShot(room);
    return this.mode === "build" ? buildShot(room) : liveShot(room, 0.7, LIVE_TURN);
  }
}
