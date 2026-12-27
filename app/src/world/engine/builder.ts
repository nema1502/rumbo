// Armar la isla: qué lugares hay, cuáles faltan y qué se festeja. Cada festejo dice algo que es verdad: la plata del
// auspicio la trae el barco de quien auspicia, los equipos son lo que se vota, y la fuente paga por quien pasó la puerta.
import type { OptionalPlaceId, PlaceId } from "../types.ts";
import type { Island } from "./island.ts";
import { angleOf } from "./kit/math.ts";
import { CONFETTI, CREAM, MINT, YELLOW } from "./kit/palette.ts";
import { GROUND_HEIGHT } from "./layout.ts";
import { COIN_SOURCE } from "./places/fountain.ts";

/** Cuando se arma de una, los lugares caen uno atrás del otro. */
const FIRST_DROP = 0.25;
const DROP_EVERY = 0.17;
/** Las marcas de lo que falta aparecen cuando terminó el movimiento. */
const MARKERS_AFTER = 0.75;

/** Los que se entienden mejor juntos: cuando están los dos, saltan a la vez. */
const PAIRS: readonly (readonly [PlaceId, PlaceId])[] = [
  ["vote", "teams"],
  ["fountain", "gate"],
];
const VISITOR_CHANCE = 0.3;
const COINS_FROM_BOAT = 8;

export class Builder {
  private readonly island: Island;
  /** Se marcan los lugares que faltan: mientras se arma, y hasta que abre la inscripción. */
  private marking: boolean;
  private readonly celebrated = new Set<readonly PlaceId[]>();

  constructor(island: Island, building: boolean) {
    this.island = island;
    this.marking = building;
  }

  /** Deja en la isla la puerta y estos lugares: los que faltan caen y los que sobran se hunden. */
  setPlaces(places: readonly OptionalPlaceId[]): void {
    const { sites, markers, timeline } = this.island;
    const wanted: readonly PlaceId[] = ["gate", ...places];
    const arriving = wanted.map((id) => this.island.site(id)).filter((site) => !site.placed);
    const leaving = sites.filter((site) => site.placed && !wanted.includes(site.id));
    if (arriving.length + leaving.length === 0) return;
    const together = arriving.length > 1;
    arriving.forEach((site, i) => site.place(together ? FIRST_DROP + i * DROP_EVERY : 0));
    for (const site of leaving) site.remove();
    markers.hide((id) => wanted.includes(id));
    timeline.after(MARKERS_AFTER + (together ? arriving.length * DROP_EVERY : 0), () => this.markMissing());
  }

  /** Abrió la inscripción: se abre la puerta, se tiende el puente y quienes esperan se pintan. */
  open(): void {
    const { island } = this;
    const gate = island.site("gate");
    this.marking = false;
    island.markers.hide(() => true);
    island.places.gate.open(true);
    island.bridge.lay(true);
    island.rim.paint();
    gate.nudge(3);
    if (island.still) return;
    const above = { ...gate.point, y: 3.2 };
    island.sparks.burst(above, { colors: CONFETTI, count: 110, force: 7.5, spread: 0.9, paper: true, lasting: 3.2, gravity: 7 });
  }

  /** Un lugar tocó el piso. */
  landed(id: PlaceId): void {
    const { island } = this;
    if (island.still) return;
    if (id === "fountain") this.fillFromBoat();
    for (const pair of PAIRS) if (pair.includes(id)) this.celebrate(pair);
    if (Math.random() > VISITOR_CHANCE) return;
    island.timeline.after(0.4, () => island.visitor.appear(angleOf(island.vessel.object.position)));
  }

  private markMissing(): void {
    if (this.marking) this.island.markers.show((id) => !this.island.site(id).placed);
  }

  private fillFromBoat(): void {
    const { island } = this;
    const to = { ...COIN_SOURCE, y: COIN_SOURCE.y + GROUND_HEIGHT };
    for (let i = 0; i < COINS_FROM_BOAT; i++) {
      island.timeline.after(0.15 + i * 0.13, () => {
        const { x, z } = island.vessel.object.position;
        const onLanded = (): void => island.site("fountain").nudge(0.7);
        island.coins.toss({ from: { x, y: 0.9, z }, to, seconds: 1.2, arc: 5, onLanded });
      });
    }
  }

  /** Una sola vez por par: la segunda ya se sabe. */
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
