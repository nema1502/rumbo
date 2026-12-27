// Mientras se arma, las marcas de lo que falta: una por lugar que no está puesto, flotando cerca de donde iría.
import { Group, Mesh, SphereGeometry } from "three";
import { PLACES } from "../../places.ts";
import { PLACE_IDS, type PlaceId } from "../../types.ts";
import { polar, radians, type Point } from "../kit/math.ts";
import type { Tick } from "../kit/tick.ts";
import { MARKER_RADIUS } from "../layout.ts";
import type { Marker } from "../themes/theme.ts";

/** La de la fuente va en el medio de la plaza, apoyada en el piso. */
const PLAZA_FLOOR = 0.75;
const TOUCH_RADIUS = 1.25;

export interface PlacedMarker {
  id: PlaceId;
  marker: Marker;
  point: Point;
  /** Lo más alto, para su cartel. */
  top: number;
  touchShape: Mesh;
}

export class Markers {
  readonly object = new Group();
  readonly all: PlacedMarker[];

  constructor(create: (id: PlaceId) => Marker) {
    // La puerta está siempre: no se puede poner porque no se puede sacar.
    this.all = PLACE_IDS.filter((id) => id !== "gate").map((id) => {
      const centered = PLACES[id].distance === 0;
      const point = centered ? { x: 0, z: 0 } : polar(radians(PLACES[id].angle), MARKER_RADIUS);
      const floor = centered ? PLAZA_FLOOR : 0;
      const marker = create(id);
      const holder = new Group();
      holder.position.set(point.x, floor, point.z);
      holder.add(marker.object);
      this.object.add(holder);
      const touchShape = new Mesh(new SphereGeometry(TOUCH_RADIUS, 8, 6));
      touchShape.position.set(point.x, 1 + floor, point.z);
      touchShape.updateMatrixWorld();
      return { id, marker, point, top: floor + 2.3, touchShape };
    });
  }

  show(missing: (id: PlaceId) => boolean): void {
    for (const { id, marker } of this.all) if (missing(id)) marker.show(true);
  }

  hide(gone: (id: PlaceId) => boolean): void {
    for (const { id, marker } of this.all) if (gone(id)) marker.show(false);
  }

  find(id: PlaceId): PlacedMarker | undefined {
    return this.all.find((placed) => placed.id === id);
  }

  step(tick: Tick): void {
    for (const { marker } of this.all) marker.step(tick);
  }
}
