// La baliza de un lugar que todavía no está: flota en el vacío sobre su propia luz y muestra qué se puede poner ahí.
import { CylinderGeometry, Group, type BufferGeometry, type Mesh, type MeshBasicMaterial } from "three";
import { placeIcon } from "../../../places.ts";
import type { PlaceId } from "../../../types.ts";
import type { Materials } from "../../kit/materials.ts";
import { ACCENT, ACCENT_SOFT, CREAM, INK, SLATE, WHITE } from "../../kit/palette.ts";
import { between } from "../../kit/random.ts";
import { cylinder, floating, lathe } from "../../kit/shapes.ts";
import { Spring } from "../../kit/spring.ts";
import type { Tick } from "../../kit/tick.ts";
import { beam } from "../../places/beam.ts";
import { signWith } from "../marker-sign.ts";
import type { Marker } from "../theme.ts";

const pad = (): BufferGeometry[] => [
  lathe([[0, -0.16], [0.36, -0.16], [0.5, -0.02], [0.62, 0.16], [0.56, 0.26], [0.3, 0.32], [0, 0.34]], ACCENT, {}, 26),
  lathe([[0.605, 0.12], [0.655, 0.17], [0.59, 0.27], [0.56, 0.26]], CREAM, {}, 26),
  lathe([[0.3, 0.32], [0.24, 0.4], [0, 0.42]], ACCENT_SOFT, {}, 20),
  cylinder(0.045, 0.045, 0.62, SLATE, { y: 0.38 }, 8),
];

export class Beacon implements Marker {
  readonly object = new Group();
  private readonly light: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly size = new Spring(0, 120, 12);
  private readonly offset = between(0, 9);
  /** Cuánto le queda del saltito. */
  private hopping = 0;

  constructor(place: PlaceId, materials: Materials) {
    this.light = beam(new CylinderGeometry(0.34, 0.62, 1.5, 20, 6, true).translate(0, -0.9, 0), 1.7, "#A9F0FF");
    const sign = signWith(placeIcon(place, "orbit"), { fill: WHITE, border: INK, dashed: true });
    this.object.add(floating(pad(), materials.toy), this.light, sign);
    this.object.visible = false;
  }

  get shown(): boolean {
    return this.size.target === 1;
  }

  show(visible: boolean): void {
    this.size.target = visible ? 1 : 0;
  }

  hop(): void {
    this.hopping = 1;
  }

  step({ dt, time }: Tick): void {
    this.size.step(dt);
    this.hopping = Math.max(0, this.hopping - dt * 1.4);
    this.object.visible = this.size.value > 0.02;
    if (!this.object.visible) return;
    const t = time + this.offset;
    this.object.scale.setScalar(this.size.value);
    this.object.position.y = 0.1 + Math.sin(t * 1.2) * 0.14 + Math.abs(Math.sin(this.hopping * Math.PI * 3)) * this.hopping;
    // Cuando salta, empuja más fuerte.
    this.light.material.opacity = 0.42 + 0.08 * Math.sin(t * 3) + this.hopping * 0.5;
  }
}
