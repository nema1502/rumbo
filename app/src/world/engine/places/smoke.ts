// El vapor de la olla y de la taza: unas bolitas que suben, se corren y se achican.
import { MeshStandardMaterial, SphereGeometry, type InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import { WHITE } from "../kit/palette.ts";

export class Smoke {
  readonly mesh: InstancedMesh;
  private readonly puffs: Copies;
  private readonly count: number;

  constructor(count: number) {
    this.count = count;
    const material = new MeshStandardMaterial({ color: WHITE, roughness: 1, transparent: true, opacity: 0.85 });
    this.puffs = new Copies(new SphereGeometry(0.17, 10, 8), material, count);
    this.mesh = this.puffs.mesh;
  }

  step(time: number): void {
    for (let i = 0; i < this.count; i++) {
      const life = (time * 0.32 + i / this.count) % 1;
      this.puffs.put(i, {
        x: Math.sin(life * 5 + i) * 0.14,
        y: life * 1.25,
        z: Math.cos(life * 4 + i) * 0.08,
        size: Math.sin(Math.min(1, life * 1.12) * Math.PI) * 1.1 + 0.01,
      });
    }
    this.puffs.commit();
  }
}
