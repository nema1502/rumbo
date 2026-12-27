// El bolillero: unas bolas que caen, rebotan contra el vidrio y se empujan entre ellas mientras gira. No sortea nada, es
// de adorno: el ganador lo anota quien organiza, y Rumbo lo muestra.
import { Color, MeshStandardMaterial, SphereGeometry, Vector3, type InstancedMesh } from "three";
import { Copies } from "../kit/copies.ts";
import { CREAM, MINT, ORANGE, SLATE, YELLOW } from "../kit/palette.ts";
import { between } from "../kit/random.ts";

const BALLS = 16;
const BALL_RADIUS = 0.17;
/** Hasta dónde llega el centro de una bola sin salirse del vidrio. */
const ROOM = 0.76;
const GRAVITY = 7;
const COLORS = [ORANGE, YELLOW, MINT, CREAM, SLATE, "#FF9265"] as const;

interface Ball {
  position: Vector3;
  velocity: Vector3;
}

export class Drum {
  readonly mesh: InstancedMesh;
  private readonly copies = new Copies(new SphereGeometry(BALL_RADIUS, 12, 9), new MeshStandardMaterial({ roughness: 0.35 }), BALLS);
  private readonly balls: Ball[];
  private readonly outward = new Vector3();

  constructor() {
    this.mesh = this.copies.mesh;
    this.balls = Array.from({ length: BALLS }, (_, i) => {
      this.copies.tint(i, new Color(COLORS[i % COLORS.length]));
      return {
        position: new Vector3(between(-0.5, 0.5), between(-0.6, 0.2), between(-0.5, 0.5)),
        velocity: new Vector3(),
      };
    });
  }

  /** `spin` es a qué velocidad gira la manija. */
  step(dt: number, spin: number): void {
    for (const ball of this.balls) {
      this.stir(ball, dt, spin * 0.9);
      this.keepInside(ball);
    }
    this.separate();
    this.balls.forEach(({ position }, i) => this.copies.put(i, position));
    this.copies.commit();
  }

  /** El vidrio, al girar, las levanta por atrás y las tira por adelante. */
  private stir({ position, velocity }: Ball, dt: number, spin: number): void {
    const pull = spin * spin * 0.22;
    velocity.x += between(-1, 1) * spin * dt;
    velocity.y += (position.z * pull + (position.z > 0.2 ? spin * 1.9 : 0) - GRAVITY) * dt;
    velocity.z += (-position.y * pull + (position.y < 0 ? spin * 1.6 : 0)) * dt;
    velocity.multiplyScalar(1 - 0.6 * dt);
    position.addScaledVector(velocity, dt);
  }

  private keepInside({ position, velocity }: Ball): void {
    const away = position.length();
    if (away <= ROOM) return;
    position.multiplyScalar(ROOM / away);
    this.outward.copy(position).normalize();
    const hit = velocity.dot(this.outward);
    if (hit > 0) velocity.addScaledVector(this.outward, -1.45 * hit);
  }

  private separate(): void {
    const touching = BALL_RADIUS * 2;
    for (let i = 0; i < BALLS; i++) {
      for (let j = i + 1; j < BALLS; j++) {
        const a = this.balls[i]!.position;
        const b = this.balls[j]!.position;
        this.outward.subVectors(b, a);
        const apart = this.outward.length();
        if (apart >= touching || apart < 0.001) continue;
        const push = (touching - apart) / apart / 2;
        a.addScaledVector(this.outward, -push);
        b.addScaledVector(this.outward, push);
      }
    }
  }
}
