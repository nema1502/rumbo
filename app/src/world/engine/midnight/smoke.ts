// El humo que dejan los fuegos. Queda colgado donde se abrió cada uno, se agranda y se corre con el aire, y los que siguen lo encienden de
// costado: sin él, cada fuego se abre en la nada. Sale del segundo que es, como todo lo de esa noche.
import { Group, Sprite, SpriteMaterial, type Color, type Texture, type Vector3 } from "three";
import { lightOf, luck, type Burst } from "../../midnight-show.ts";
import { Board } from "../kit/board.ts";
import { GLOW } from "../kit/materials.ts";
import { smoothstep, TAU } from "../kit/math.ts";

/** Cuántas nubes hay a la vez, y cuánto tarda en irse una. */
const CLOUDS = 8;
const LASTS = 6.5;
/** Los fuegos más chicos que esto no dejan. */
const SMALLEST = 0.6;
/** Con cuánta luz se la ve si no arde nada, cuánta junta de los fuegos, y lo más clara que puede ser. */
const LIT = { still: 0.018, fires: 0.34, most: 0.26 };

/** Un fuego que ya se abrió, o que se va a abrir: dónde, y hasta dónde llega. */
export interface SmokeSource {
  readonly burst: Burst;
  readonly center: Vector3;
  readonly reach: { value: number };
}

export class Smoke {
  readonly object = new Group();
  private readonly clouds: Sprite[];
  /** Qué parte de las nubes se dibuja: en una máquina lenta, pocas o ninguna. */
  private shown = CLOUDS;

  constructor() {
    const map = cloudTexture();
    this.clouds = Array.from({ length: CLOUDS }, (_, i) => {
      const cloud = new Sprite(new SpriteMaterial({ map, rotation: i * 1.7, ...GLOW }));
      cloud.renderOrder = 1;
      this.object.add(cloud);
      return cloud;
    });
  }

  setShare(share: number): void {
    this.shown = share >= 0.8 ? CLOUDS : share >= 0.6 ? CLOUDS / 2 : 0;
  }

  step(since: number, fires: readonly SmokeSource[], color: Color): void {
    for (const cloud of this.clouds) cloud.visible = false;
    if (this.shown === 0) return;
    const smoky = fires.filter(({ burst }) => burst.size >= SMALLEST);
    smoky.forEach(({ burst, center, reach }, i) => {
      const age = since - burst.at;
      if (i % CLOUDS >= this.shown || age < 0.1 || age > LASTS) return;
      const cloud = this.clouds[i % CLOUDS]!;
      const light = fires.reduce((sum, fire) => sum + lightOf(fire.burst, since) * nearness(center, fire), 0);
      const thick = smoothstep(0.1, 1.3, age) * (1 - smoothstep(LASTS * 0.4, LASTS, age));
      cloud.visible = true;
      cloud.position.set(center.x + 0.4 * age, center.y - 0.16 * age, center.z - 1.5);
      cloud.scale.setScalar(reach.value * (1.7 + 0.2 * age));
      cloud.material.rotation = i * 1.7 + age * 0.03;
      cloud.material.color.copy(color);
      cloud.material.opacity = Math.min(LIT.most, LIT.still + LIT.fires * light) * thick;
    });
  }

  /** Todas, apagadas: es para que la placa las prepare. */
  showAll(): void {
    for (const cloud of this.clouds) cloud.visible = true;
  }
}

/** Cuánto le llega de ese fuego: al que está del otro lado del cielo, casi nada. */
function nearness(center: Vector3, { center: fire, reach }: SmokeSource): number {
  return Math.exp(-center.distanceToSquared(fire) / (reach.value + 5) ** 2);
}

/** Una nube deshilachada, hecha de muchos manchones tirados al azar: siempre la misma. Repartidos parejos se vería un remolino. */
function cloudTexture(): Texture {
  const size = 256;
  return new Board(size, size).draw((context) => {
    for (let i = 0; i < 110; i++) {
      const angle = luck(i + 0.3) * TAU;
      const away = luck(i + 40.7) ** 0.7 * size * 0.36;
      const [x, y] = [size / 2 + Math.cos(angle) * away, size / 2 + Math.sin(angle) * away * 0.75];
      // Cuanto más afuera, más chicos: el borde queda en hilachas.
      const radius = size * (0.03 + 0.13 * luck(i + 90.1)) * (1 - (0.55 * away) / (size * 0.36));
      const puff = context.createRadialGradient(x, y, 0, x, y, radius);
      puff.addColorStop(0, "rgba(255, 255, 255, 0.2)");
      puff.addColorStop(1, "rgba(255, 255, 255, 0)");
      context.fillStyle = puff;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }).texture;
}
