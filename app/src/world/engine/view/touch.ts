// Qué contesta la isla cuando la tocan: un lugar rebota, una persona salta y saluda, lo de alrededor hace una onda. Lo que eso
// significa para la página lo decide el motor.
import type { IconName } from "../../icon-paths.ts";
import type { PlaceId } from "../../types.ts";
import { hop, wave, type Person } from "../crowd/person.ts";
import type { Island } from "../island.ts";
import { INK, WHITE } from "../kit/palette.ts";
import { pick } from "../kit/random.ts";
import type { CameraRig } from "./camera.ts";
import { listenToHands } from "./hands.ts";
import { Picker } from "./picking.ts";

export interface TouchListener {
  onPlace(id: PlaceId): void;
  /** Tocaron la isla, pero ningún lugar. */
  onGround(): void;
  onHover(id: PlaceId | null): void;
  /** Movieron la cámara. */
  onCamera(): void;
}

/** Cada cuánto se mira qué hay abajo del ratón, en milisegundos. */
const HOVER_EVERY = 60;

export class Touch {
  /** Deja de escuchar. */
  readonly stop: () => void;
  private readonly canvas: HTMLCanvasElement;
  private readonly island: Island;
  private readonly picker: Picker;
  private readonly listener: TouchListener;
  private hovered: PlaceId | null = null;
  private hoveredAt = 0;

  constructor(canvas: HTMLCanvasElement, island: Island, rig: CameraRig, listener: TouchListener) {
    this.canvas = canvas;
    this.island = island;
    this.listener = listener;
    this.picker = new Picker(canvas, rig.camera, island);
    this.stop = listenToHands(canvas, {
      drag: (turn, tilt) => {
        rig.drag(turn, tilt);
        listener.onCamera();
      },
      zoom: (factor) => {
        rig.zoom(factor);
        listener.onCamera();
      },
      tap: (x, y) => this.tap(x, y),
      hover: (x, y) => this.hover(x, y),
    });
  }

  private tap(x: number, y: number): void {
    const { place, person, around } = this.picker.at(x, y);
    if (person) this.greet(person);
    if (place) {
      this.island.touch(place);
      this.listener.onPlace(place);
      return;
    }
    if (person) return;
    this.island.touchAround(around);
    this.listener.onGround();
  }

  private hover(x: number, y: number): void {
    const now = performance.now();
    if (now - this.hoveredAt < HOVER_EVERY) return;
    this.hoveredAt = now;
    const place = this.picker.placeAt(x, y);
    if (place === this.hovered) return;
    this.hovered = place;
    this.canvas.style.cursor = place ? "pointer" : "";
    if (place) this.island.nudge(place);
    this.listener.onHover(place);
  }

  private greet(person: Person): void {
    hop(person, 4.2);
    wave(person);
    const icon = pick<IconName>(["heart", "check", "coffee", "chat"]);
    this.island.bubbles.show(person, { icon, background: WHITE, ink: INK, seconds: 1.5 });
  }
}
