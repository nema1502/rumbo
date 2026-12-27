// Qué hay abajo del dedo. Los lugares se buscan con formas simples que los encierran: acertarle a un poste del toldo con el
// pulgar no es un juego.
import { Raycaster, Vector2, type Camera } from "three";
import type { PlaceId } from "../../types.ts";
import type { Person } from "../crowd/person.ts";
import type { Island } from "../island.ts";
import { distance, type Point } from "../kit/math.ts";

export interface Touched {
  /** Un lugar, o la marca de uno que falta. */
  place: PlaceId | null;
  person: Person | null;
  /** Dónde toca el plano del agua, o del polvo. */
  around: Point;
}

/** A la altura del pecho de una persona, y a cuánto del dedo tiene que estar. */
const CHEST = 1.1;
const NEAR_PERSON = 0.42;
/** Si además hay un lugar abajo, la persona gana solo si se la tocó bien. */
const ON_PERSON = 0.28;

export class Picker {
  private readonly ray = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: Camera;
  private readonly island: Island;

  constructor(canvas: HTMLCanvasElement, camera: Camera, island: Island) {
    this.canvas = canvas;
    this.camera = camera;
    this.island = island;
  }

  /** `x` e `y`, en píxeles de la ventana. */
  at(x: number, y: number): Touched {
    const place = this.placeAt(x, y);
    return { place, person: this.personNear(place ? ON_PERSON : NEAR_PERSON), around: this.crossing(0) };
  }

  placeAt(x: number, y: number): PlaceId | null {
    this.aim(x, y);
    const targets = [
      ...this.island.sites.filter((site) => site.placed),
      ...this.island.markers.all.filter(({ marker }) => marker.shown),
    ];
    const [hit] = this.ray.intersectObjects(targets.map(({ touchShape }) => touchShape), false);
    return targets.find(({ touchShape }) => touchShape === hit?.object)?.id ?? null;
  }

  private aim(x: number, y: number): void {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    this.pointer.set(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
    this.ray.setFromCamera(this.pointer, this.camera);
  }

  /** Por dónde pasa el rayo a esa altura. */
  private crossing(height: number): Point {
    const { origin, direction } = this.ray.ray;
    const reach = (height - origin.y) / direction.y;
    return { x: origin.x + direction.x * reach, z: origin.z + direction.z * reach };
  }

  private personNear(reach: number): Person | null {
    const at = this.crossing(CHEST);
    let nearest: Person | null = null;
    let best = reach;
    for (const person of this.island.crowd.people) {
      const away = distance(person, at);
      if (away >= best) continue;
      best = away;
      nearest = person;
    }
    return nearest;
  }
}
