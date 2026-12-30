// La bruma tibia que queda entre quienes están adelante y quienes están atrás. Se enciende con la luz que viene de atrás, y separa a
// los unos de los otros: sin ella, una silueta negra sobre otra silueta negra no se ve.
import { Group, Sprite, SpriteMaterial, type Color } from "three";
import { Board } from "../kit/board.ts";
import { GLOW } from "../kit/materials.ts";

/** Dónde flota cada capa, qué tan grande es y cuánta luz junta. La primera pasa por el medio de la plaza. */
const LAYERS = [
  { z: -0.6, y: 1.5, width: 19, height: 5.2, light: 0.5 },
  { z: -4.6, y: 2.2, width: 30, height: 9, light: 0.62 },
  { z: -12, y: 3.4, width: 58, height: 17, light: 0.75 },
];

export class Haze {
  readonly object = new Group();
  private readonly layers: { sprite: Sprite; light: number }[];

  constructor() {
    const map = new Board(128, 128).draw((context) => {
      const cloud = context.createRadialGradient(64, 64, 0, 64, 64, 64);
      cloud.addColorStop(0, "rgba(255, 255, 255, 0.9)");
      cloud.addColorStop(0.3, "rgba(255, 255, 255, 0.55)");
      cloud.addColorStop(0.65, "rgba(255, 255, 255, 0.16)");
      cloud.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = cloud;
      context.fillRect(0, 0, 128, 128);
    }).texture;
    this.layers = LAYERS.map(({ z, y, width, height, light }) => {
      const sprite = new Sprite(new SpriteMaterial({ map, ...GLOW }));
      sprite.position.set(0, y, z);
      sprite.scale.set(width, height, 1);
      sprite.renderOrder = 3;
      this.object.add(sprite);
      return { sprite, light };
    });
  }

  /** `amount` es cuánta luz la atraviesa, de 0 a 1, y `color`, el de lo que arde atrás. */
  step(amount: number, color: Color): void {
    this.object.visible = amount > 0.004;
    for (const { sprite, light } of this.layers) {
      sprite.material.color.copy(color);
      sprite.material.opacity = amount * light;
    }
  }
}
