// Las monedas que van de un lado a otro: del barco a la fuente, de la fuente a la alcancía, y lo que sobra, de vuelta.
import { MeshStandardMaterial, Vector3, type InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import { YELLOW } from "../kit/palette.ts";
import { merged, rod } from "../kit/shapes.ts";
import type { Spot3 } from "../view/framing.ts";

const LIMIT = 36;

interface Throw {
  from: Spot3;
  to: Spot3;
  seconds: number;
  /** Cuánto sube el arco. */
  arc: number;
  onLanded?: () => void;
}

interface Flight extends Throw {
  progress: number;
}

export class Coins {
  readonly mesh: InstancedMesh;
  private readonly copies: Copies;
  private readonly flights: (Flight | null)[] = Array.from({ length: LIMIT }, () => null);
  private readonly position = new Vector3();

  constructor() {
    const coin = merged([rod(0.24, 0.08, YELLOW, {}, 18), rod(0.15, 0.1, "#FFE29A", {}, 14)]);
    const gold = new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: YELLOW, emissiveIntensity: 0.18 });
    this.copies = new Copies(coin, gold, LIMIT);
    this.mesh = this.copies.mesh;
    this.mesh.castShadow = true;
  }

  /** Tira una. Si ya hay demasiadas en el aire, da por caída esta: lo que cuenta es que se pagó. */
  toss(flight: Throw): void {
    const free = this.flights.indexOf(null);
    if (free === -1) flight.onLanded?.();
    else this.flights[free] = { ...flight, progress: 0 };
  }

  step(dt: number): void {
    this.flights.forEach((flight, i) => {
      if (!flight) return;
      flight.progress += dt / flight.seconds;
      if (flight.progress >= 1) {
        this.flights[i] = null;
        this.copies.hide(i);
        flight.onLanded?.();
        return;
      }
      const { from, to, progress, arc } = flight;
      this.position.copy(from).lerp(to, progress);
      this.position.y += Math.sin(progress * Math.PI) * arc;
      const { x, y, z } = this.position;
      this.copies.put(i, { x, y, z, rx: progress * 14, ry: 0.6, rz: progress * 5, size: 1.25 });
    });
    this.copies.commit();
  }
}
