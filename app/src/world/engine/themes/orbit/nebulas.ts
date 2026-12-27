// Las nubes de color del fondo: cuatro manchones muy suaves, lejos, que le sacan lo plano a la noche.
import { Group, Sprite, SpriteMaterial, type Texture } from "three";
import { Board } from "../../kit/board.ts";
import { GLOW } from "../../kit/materials.ts";
import { fraction } from "../../kit/random.ts";

/** Dónde va cada una, dicho desde la isla y mirando desde el frente, cuánto mide y de qué color es. */
const CLOUDS = [
  { x: -30, y: -20, z: -46, size: 62, color: "#6B4BE0", strength: 0.36 },
  { x: 34, y: -14, z: -40, size: 58, color: "#2B7FD6", strength: 0.3 },
  { x: 8, y: -46, z: -12, size: 60, color: "#8A3FB8", strength: 0.26 },
  { x: -36, y: -44, z: 4, size: 50, color: "#2C62D0", strength: 0.24 },
];
const PIXELS = 256;
const PUFFS = 46;

export function createNebulas(): Group {
  const clouds = new Group();
  const cloud = cloudTexture();
  CLOUDS.forEach(({ x, y, z, size, color, strength }, i) => {
    const sprite = new Sprite(new SpriteMaterial({ map: cloud, color, opacity: strength, rotation: i * 1.7, ...GLOW }));
    sprite.position.set(x, y, z);
    sprite.scale.set(size, size * 0.8, 1);
    sprite.renderOrder = -1;
    clouds.add(sprite);
  });
  return clouds;
}

/** Una nube hecha de muchas bolitas borrosas, más juntas en el medio. Siempre la misma. */
function cloudTexture(): Texture {
  const board = new Board(PIXELS, PIXELS).draw((context) => {
    for (let i = 0; i < PUFFS; i++) {
      const angle = i * 2.39996;
      const away = Math.sqrt(i / PUFFS) * PIXELS * 0.3 * (0.7 + 0.5 * fraction(i * 0.754));
      const x = PIXELS / 2 + Math.cos(angle) * away;
      const y = PIXELS / 2 + Math.sin(angle) * away * 0.7;
      const radius = PIXELS * (0.08 + 0.12 * fraction(i * 0.317));
      const puff = context.createRadialGradient(x, y, 0, x, y, radius);
      puff.addColorStop(0, "rgba(255, 255, 255, 0.15)");
      puff.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = puff;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  });
  return board.texture;
}
