// Lo que se festeja mientras se arma. Cada cosa dice algo que es verdad: la plata del auspicio la trae el barco de quien
// auspicia, los equipos son lo que se vota, la puerta cuenta a las personas por las que paga la fuente.
import type { PlaceId } from "../types.ts";
import type { Island } from "./island.ts";
import { angleOf } from "./kit/math.ts";
import { CONFETTI, CREAM, MINT, YELLOW } from "./kit/palette.ts";
import { GROUND_HEIGHT } from "./layout.ts";
import { COIN_SOURCE } from "./places/fountain.ts";

/** Los que se entienden mejor juntos: se vota entre los equipos, y la fuente paga por quien pasó la puerta. */
const PAIRS: readonly (readonly [PlaceId, PlaceId])[] = [
  ["vote", "teams"],
  ["fountain", "gate"],
];
const DOLPHIN_CHANCE = 0.3;
const COINS_FROM_BOAT = 8;

export class BuildShow {
  private readonly island: Island;
  private readonly celebrated = new Set<readonly PlaceId[]>();

  constructor(island: Island) {
    this.island = island;
  }

  /** Un lugar tocó el piso. */
  landed(id: PlaceId): void {
    const { island } = this;
    if (island.still) return;
    if (id === "fountain") this.fillFromBoat();
    for (const pair of PAIRS) if (pair.includes(id)) this.celebrate(pair);
    if (Math.random() < DOLPHIN_CHANCE) {
      island.timeline.after(0.4, () => island.visitor.appear(angleOf(island.vessel.object.position)));
    }
  }

  /** Abrió la inscripción: se abre la puerta, se tiende el puente y quienes esperan se pintan. */
  open(): void {
    const { island } = this;
    const gate = island.site("gate");
    island.places.gate.open(true);
    island.bridge.lay(true);
    island.rim.paint();
    gate.nudge(3);
    if (island.still) return;
    const above = { x: 0, y: 3.2, z: gate.point.z };
    island.sparks.burst(above, { colors: CONFETTI, count: 110, force: 7.5, spread: 0.9, paper: true, lasting: 3.2, gravity: 7 });
  }

  private fillFromBoat(): void {
    const { island } = this;
    for (let i = 0; i < COINS_FROM_BOAT; i++) {
      island.timeline.after(0.15 + i * 0.13, () => {
        const { x, z } = island.vessel.object.position;
        const to = { ...COIN_SOURCE, y: COIN_SOURCE.y + GROUND_HEIGHT };
        const onLanded = () => island.site("fountain").nudge(0.7);
        island.coins.toss({ from: { x, y: 0.9, z }, to, seconds: 1.2, arc: 5, onLanded });
      });
    }
  }

  /** Cuando están los dos, saltan a la vez. Una sola vez por par: la segunda ya se sabe. */
  private celebrate(pair: readonly [PlaceId, PlaceId]): void {
    const { island } = this;
    const sites = pair.map((id) => island.site(id));
    if (this.celebrated.has(pair) || !sites.every((site) => site.placed)) return;
    this.celebrated.add(pair);
    island.timeline.after(1.1, () => {
      for (const site of sites) {
        site.nudge(3);
        island.sparks.burst({ ...site.point, y: site.top }, { colors: [MINT, YELLOW, CREAM], count: 12, force: 4 });
      }
    });
  }
}
