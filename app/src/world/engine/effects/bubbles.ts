// Las burbujas que salen sobre la cabeza de alguien: un tilde al entrar, un vaso al retirar su café.
import { Sprite, SpriteMaterial, type Object3D, type Texture } from "three";
import { roundBox } from "../../../lib/round-box.ts";
import { ICONS, type IconName } from "../../icon-paths.ts";
import { Board, strokeIcon } from "../kit/board.ts";
import type { Person } from "../crowd/person.ts";

const LIMIT = 16;
/** Cuánto mide en la isla. En una pantalla angosta se dibujan más grandes, para que se lean. */
const SIZE = 0.92;

export interface BubbleLook {
  icon: IconName;
  background: string;
  ink: string;
  seconds: number;
}

interface Bubble {
  sprite: Sprite;
  person: Person | null;
  seconds: number;
  /** De 0 a 1: qué parte de su vida lleva. */
  life: number;
}

export class Bubbles {
  readonly objects: Object3D[];
  /** Cuánto más grandes que lo normal. */
  scale = 1;
  private readonly bubbles: Bubble[];
  private readonly drawings = new Map<string, Texture>();

  constructor() {
    this.bubbles = Array.from({ length: LIMIT }, () => {
      const sprite = new Sprite(new SpriteMaterial({ depthTest: false, depthWrite: false }));
      sprite.center.set(0.5, 0);
      sprite.renderOrder = 10;
      sprite.visible = false;
      return { sprite, person: null, seconds: 1, life: 0 };
    });
    this.objects = this.bubbles.map(({ sprite }) => sprite);
  }

  /** Con todas ocupadas no sale ninguna: es un adorno, el número ya subió. */
  show(person: Person, look: BubbleLook): void {
    const bubble = this.bubbles.find((other) => !other.person);
    if (!bubble) return;
    bubble.sprite.material.map = this.drawingOf(look);
    bubble.sprite.material.needsUpdate = true;
    Object.assign(bubble, { person, seconds: look.seconds, life: 0 });
  }

  /** Se van todas de golpe. */
  clear(): void {
    for (const bubble of this.bubbles) {
      bubble.person = null;
      bubble.sprite.visible = false;
    }
  }

  step(dt: number): void {
    for (const bubble of this.bubbles) {
      if (!bubble.person) continue;
      bubble.life += dt / bubble.seconds;
      if (bubble.life >= 1) bubble.person = null;
      else this.place(bubble, bubble.person);
      bubble.sprite.visible = bubble.person !== null;
    }
  }

  /** Las texturas no cuelgan de ningún objeto cuando la burbuja está vacía: se sueltan aparte. */
  dispose(): void {
    for (const texture of this.drawings.values()) texture.dispose();
  }

  private place({ sprite, life }: Bubble, person: Person): void {
    const size = SIZE * this.scale * popIn(Math.min(1, life * 6)) * Math.min(1, (1 - life) / 0.12);
    sprite.scale.set(size, size * 1.125, 1);
    const head = person.y + person.lift + person.hover + (1.12 + 0.3 * person.gear) * person.look.height;
    sprite.position.set(person.x, head + life * 0.25, person.z);
  }

  private drawingOf({ icon, background, ink }: BubbleLook): Texture {
    const key = [icon, background, ink].join();
    const known = this.drawings.get(key);
    if (known) return known;
    const board = new Board(128, 144).draw((context) => {
      context.shadowColor = "rgba(15, 28, 46, 0.35)";
      context.shadowBlur = 8;
      context.shadowOffsetY = 3;
      context.fillStyle = background;
      context.beginPath();
      roundBox(context, 12, 10, 104, 100, 38);
      context.fill();
      // La puntita
      context.beginPath();
      context.moveTo(50, 106);
      context.lineTo(64, 130);
      context.lineTo(78, 106);
      context.fill();
      context.shadowColor = "transparent";
      strokeIcon(context, ICONS[icon], 64, 60, 68, ink);
    });
    this.drawings.set(key, board.texture);
    return board.texture;
  }
}

/** Aparece pasándose un poco de su tamaño. */
const popIn = (k: number): number => 1 - (1 - k) ** 3 * Math.cos(k * 7);
