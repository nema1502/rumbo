// La isla entera: junta sus partes en una escena, las hace andar en cada cuadro y las pone de acuerdo. Cuando un lugar
// cae, lo que la rodea se abre en una onda, el piso tiembla, la gente del aro hace la ola y aparece quien atiende.
import { Color, Mesh, MeshBasicMaterial, NormalBlending, Scene, type Object3D } from "three";
import { PLACE_IDS, type PlaceId, type PlaceOptions } from "../types.ts";
import { Bridge, bridgeHeight, isOnBridge } from "./compass/bridge.ts";
import { Compass } from "./compass/compass.ts";
import { EventFlag } from "./compass/event-flag.ts";
import { Garland } from "./compass/garland.ts";
import { Horizon } from "./compass/horizon.ts";
import { Crowd } from "./crowd/crowd.ts";
import { Figures, type Wrap } from "./crowd/figures.ts";
import { createPerson, hop, type Person } from "./crowd/person.ts";
import { Rim } from "./crowd/rim.ts";
import { crewLook } from "./crowd/wardrobe.ts";
import { Bubbles } from "./effects/bubbles.ts";
import { Coins } from "./effects/coins.ts";
import { Sparks } from "./effects/sparks.ts";
import { Terrain } from "./ground/terrain.ts";
import type { Dress } from "./kit/dress.ts";
import { Materials } from "./kit/materials.ts";
import { angleOf, distance, type Point, type Point3 } from "./kit/math.ts";
import { ORANGE } from "./kit/palette.ts";
import type { Tick } from "./kit/tick.ts";
import { Timeline } from "./kit/timeline.ts";
import { Lanterns } from "./lanterns.ts";
import { GROUND_HEIGHT, RIM_HEIGHT, SEA_RADIUS } from "./layout.ts";
import { isRay } from "./places/beam.ts";
import { buildPlaces, type PlaceModels } from "./places/index.ts";
import { Markers } from "./places/markers.ts";
import { Site, type SiteEvents } from "./places/site.ts";
import type { PlantKind, Surroundings, Vessel, Visitor, WorldTheme } from "./themes/theme.ts";
import type { Viewpoint } from "./view/framing.ts";
import { Lighting } from "./view/lighting.ts";
import { Sky } from "./view/sky.ts";

export class Island implements SiteEvents {
  readonly scene = new Scene();
  readonly timeline = new Timeline();
  readonly crowd = new Crowd();
  readonly rim: Rim;
  readonly places: PlaceModels;
  readonly sites: readonly Site[];
  readonly markers: Markers;
  readonly bridge: Bridge;
  readonly compass: Compass;
  readonly horizon: Horizon;
  readonly lighting: Lighting;
  readonly sparks = new Sparks();
  readonly coins = new Coins();
  readonly bubbles = new Bubbles();
  readonly lanterns: Lanterns;
  readonly terrain: Terrain;
  readonly surroundings: Surroundings;
  readonly vessel: Vessel;
  readonly visitor: Visitor;
  /** El color del evento. */
  accent = ORANGE;
  still = false;
  /** Cuánto se festeja que cambió el año, de 0 a 1 (midnight/), y si es el momento de la foto de grupo. */
  joy = 0;
  posing = false;
  /** Nadie se mueve: se espera el trueno. */
  held = false;
  private isCleared = false;

  private readonly theme: WorldTheme;
  readonly materials = new Materials();
  readonly garland: Garland;
  private readonly flag: EventFlag;
  private readonly figures: Figures;
  /** Lo que brilla solo, con su color: las luces del aro, la pantalla del escenario, el letrero de la puerta, un reflejo. */
  private readonly shining: readonly Shining[];
  /** Los haces del observatorio, del faro y de los reflectores. */
  private readonly rays: readonly Pick<Shining, "material" | "color">[];
  private readonly onLanded: (id: PlaceId) => void;

  /** `onLanded` avisa cuando un lugar pega contra el piso. */
  constructor(theme: WorldTheme, moment: number, onLanded: (id: PlaceId) => void) {
    this.theme = theme;
    this.onLanded = onLanded;
    const { outside } = theme;
    this.rim = new Rim(this.crowd, this.timeline, { geared: outside !== null, hover: outside?.hover ?? 0 });
    this.terrain = new Terrain(theme.ground, this.materials.gilt);
    this.surroundings = theme.createSurroundings(this.terrain.uniforms, this.materials);
    this.vessel = theme.createVessel(this.materials);
    this.visitor = theme.createVisitor(this.materials, (at) => this.splash(at, 3));
    this.horizon = new Horizon(
      (city) => theme.createHorizon(city, this.materials),
      () => this.surroundings.ripple(this.horizon.point, 4),
    );
    this.compass = new Compass(this.materials, theme.rim);
    this.garland = new Garland(this.materials);
    this.flag = new EventFlag(this.materials);
    const plank = theme.createPlank(this.materials);
    this.bridge = new Bridge(plank, this.timeline, (z) => this.surroundings.ripple({ x: 0, z }, 1.6));
    this.figures = new Figures(this.materials, outside?.wear ?? []);
    this.lanterns = new Lanterns(theme.createVoteLight());
    this.places = buildPlaces(this.materials, theme.createVotePlace(this.materials));
    const setting = {
      field: this.terrain.field,
      timeline: this.timeline,
      events: this,
      plant: (kind: PlantKind) => theme.createPlant(kind, this.materials),
    };
    this.sites = PLACE_IDS.map((id) => new Site(id, this.places[id], setting));
    this.markers = new Markers((id) => theme.createMarker(id, this.materials));
    const isGate = ({ id }: Site): boolean => id === "gate";
    const objects = (sites: readonly Site[]): Object3D[] => sites.map(({ object }) => object);
    this.shining = [
      ...shiningIn([this.compass.object, ...objects(this.sites.filter(isGate))], this.materials, true),
      ...shiningIn(objects(this.sites.filter((site) => !isGate(site))), this.materials, false),
    ];
    this.rays = raysIn(objects(this.sites));

    const sky = new Sky(theme.light);
    this.lighting = new Lighting(theme.light, moment, (now) => {
      const { mood } = this.lighting;
      sky.light(now, mood);
      this.materials.edge.set(mood?.edge ?? 0, mood?.from ?? { x: 0, y: 1, z: 0 });
      this.surroundings.light(now);
      this.materials.setNight(this.lighting.night);
      this.lanterns.light(this.lighting.night);
      this.terrain.uniforms.uNight.value = this.lighting.night;
    });
    this.lighting.apply();
    this.scene.add(sky.mesh, ...this.everything());
  }

  site(id: PlaceId): Site {
    return this.sites[PLACE_IDS.indexOf(id)]!;
  }

  // ---------- Lo que cambia ----------

  arrange(options: PlaceOptions): void {
    for (const site of this.sites) site.model.arrange(options);
  }

  dress(dress: Dress): void {
    this.accent = dress.accent;
    this.materials.setAccent(dress.accent);
    this.flag.dress(dress);
    this.vessel.dress(dress);
    for (const site of this.sites) site.model.dress(dress);
    // Quienes atienden llevan la gorra del color del evento.
    for (const person of this.crowd.only("crew")) this.crowd.dress(person, { look: { ...person.look, hairColor: dress.accent } });
  }

  /** Lo que la gente que entró lleva encima esa noche, o null. */
  wrap(wrap: Wrap | null): void {
    this.figures.wrap = wrap;
  }

  /** La noche dorada de fin de año: el aro y lo que rodea a la isla se ponen de negro y oro. El puente puede ir de a poco: `bridge`. */
  gild(isGolden: boolean, bridge = isGolden ? 1 : 0): void {
    this.materials.golden.value = bridge;
    this.compass.gild(isGolden);
    this.surroundings.gild(isGolden);
  }

  /** Despeja la plaza de esa noche: se corren los puestos, y quienes atienden. Quedan la gente, la puerta y la fuente. */
  clear(isCleared: boolean): void {
    if (isCleared === this.isCleared) return;
    this.isCleared = isCleared;
    for (const site of this.sites) if (site.id !== "gate" && site.id !== "fountain") site.hidden = isCleared;
  }

  /** Deja a oscuras, de 1 a 0, lo que brilla solo y no se entera de la luz. Y a todo lo demás le saca el color, de 0 a 1. */
  shade(share: number, gilt = 1 - share): void {
    for (const { material, color, opacity, isSign } of this.shining) {
      const left = isSign ? share : share * (1 - 0.8 * gilt);
      if (material.transparent) material.opacity = opacity * left;
      else material.color.copy(color).multiplyScalar(left);
    }
    this.materials.windowShare = share;
    this.materials.gilt.value = gilt;
    // Un haz cruza el cielo por delante del número y del año: se va con el color, y no solo con la luz.
    for (const { material, color } of this.rays) material.color.copy(color).multiplyScalar(share * (1 - gilt));
    this.surroundings.shade(share);
    this.flag.spotlight = share;
  }

  // ---------- Los lugares, al ponerse y al sacarse (SiteEvents) ----------

  rising(site: Site): void {
    this.surroundings.ripple(site.point, 4.5);
    this.spray({ x: site.point.x * 1.08, z: site.point.z * 1.08 }, 16, 5);
  }

  landed(site: Site): void {
    this.burstDust(site, 18, 3.6);
    this.rim.cheer(angleOf(site.point));
    this.bringCrew(site);
    for (const person of this.crowd.people) {
      const close = person.role !== "waiting" && distance(person, site.point) < 6;
      if (close) hop(person, 2.4);
    }
    this.onLanded(site.id);
  }

  leaving(site: Site): void {
    this.burstDust(site, 12, 4);
    this.surroundings.ripple(site.point, 4);
    this.crowd.remove((person) => person.worksAt === site.id);
  }

  /** El punto más alto de un lugar, o de la marca que está en su sitio: ahí va su cartel. */
  topOf(id: PlaceId): Point3 {
    const site = this.site(id);
    const marker = this.markers.find(id);
    return site.placed || !marker ? { ...site.point, y: site.top } : { ...marker.point, y: marker.top };
  }

  isShown(id: PlaceId): boolean {
    return this.site(id).placed || (this.markers.find(id)?.marker.shown ?? false);
  }

  // ---------- Lo que contesta al tocarlo ----------

  touch(id: PlaceId): void {
    this.site(id).poke();
    for (const person of this.crowd.people) if (person.worksAt === id) hop(person, 3.4);
  }

  /** Un ratón pasa por arriba. */
  nudge(id: PlaceId): void {
    if (this.site(id).placed) this.site(id).nudge(1.4);
    else this.markers.find(id)?.marker.hop();
  }

  /** Tocaron entre la isla y el aro. */
  touchAround(at: Point): void {
    const isAround = this.terrain.field.shoreAt(at.x, at.z) < -0.3 && Math.hypot(at.x, at.z) < SEA_RADIUS;
    if (isAround) this.splash(at, 2.2);
  }

  /** Algo cae al agua, o levanta el polvo. */
  splash(at: Point, reach: number): void {
    this.surroundings.ripple(at, reach);
    this.spray(at, 14, 5.2);
  }

  // ---------- El tiempo ----------

  /** Avanza un cuadro. `view` es desde dónde se mira: los faroles de adelante flotan más bajo. */
  step(tick: Tick, view: Viewpoint): void {
    const { dt, time, still } = tick;
    this.timeline.advance(dt);
    this.terrain.uniforms.uTime.value = time;
    for (const site of this.sites) site.step(tick);
    this.compass.step(tick, this.site("fountain").placed);
    this.garland.step(tick);
    this.flag.step(tick);
    this.bridge.step(tick);
    this.surroundings.step(tick, view);
    this.vessel.step(tick);
    this.visitor.step(tick);
    this.horizon.step(tick);
    this.markers.step(tick);
    // Festeja quien entró: en el aro se espera quieto.
    this.rim.step(dt, still || this.joy > 0);
    if (!still) this.crowd.fidgetCrew(dt);
    this.crowd.step(dt, (person) => this.floorUnder(person));
    this.sparks.step(dt, time);
    this.coins.step(dt);
    this.bubbles.step(dt);
    this.lanterns.step(tick, view.turn);
    this.lighting.step(dt);
  }

  /** Deja listo lo que cambió para que la placa lo dibuje. `eye` es la cámara, si está entre la gente. */
  upload(time: number, withTerrain: boolean, eye: Point3 | null): void {
    if (withTerrain) this.terrain.upload();
    this.figures.draw(this.crowd, time, this.still, { eye, withCrew: !this.isCleared });
  }

  dispose(): void {
    this.bubbles.dispose();
    this.terrain.uniforms.uField.value.dispose();
  }

  private everything(): Object3D[] {
    return [
      this.terrain.mesh,
      this.surroundings.object,
      this.vessel.object,
      this.visitor.object,
      this.horizon.object,
      this.compass.object,
      this.garland.object,
      this.flag.object,
      this.bridge.mesh,
      this.markers.object,
      this.sparks.mesh,
      this.coins.mesh,
      ...this.sites.map((site) => site.object),
      ...this.figures.objects,
      ...this.lanterns.objects,
      ...this.bubbles.objects,
      ...this.lighting.objects,
    ];
  }

  private spray(at: Point, count: number, force: number): void {
    if (this.still) return;
    const { spray, sprayGravity } = this.theme.sprinkles;
    this.sparks.burst({ ...at, y: 0.1 }, { colors: spray, count, force, gravity: sprayGravity });
  }

  private burstDust(site: Site, count: number, force: number): void {
    if (this.still) return;
    const at = { ...site.point, y: GROUND_HEIGHT + 0.15 };
    this.sparks.burst(at, { colors: this.theme.sprinkles.dust, count, force, spread: 1.5, rise: 0.55, gravity: 9 });
  }

  private bringCrew(site: Site): void {
    for (const { x, z, heading, above } of site.model.crew) {
      const at = { ...site.toIsland({ x, z }), y: GROUND_HEIGHT, heading: site.facing + heading };
      const person = createPerson("crew", crewLook(this.accent), at);
      person.hasPass = true;
      person.worksAt = site.id;
      person.standsOn = above === undefined ? null : GROUND_HEIGHT + above;
      person.size.jump(0);
      person.size.target = 1;
      this.crowd.add(person);
    }
  }

  private floorUnder(person: Person): number {
    if (person.standsOn !== null) return person.standsOn;
    if (Math.hypot(person.x, person.z) > SEA_RADIUS - 0.15) return RIM_HEIGHT;
    if (isOnBridge(person)) return bridgeHeight(person.z) + 0.06;
    return Math.max(0, this.terrain.heightAt(person.x, person.z));
  }
}

/** Algo que brilla solo, como estaba. */
interface Shining {
  material: MeshBasicMaterial;
  color: Color;
  opacity: number;
  /** El aro y el letrero de la puerta, que ya son de oro. Lo demás se va apagando con los colores: una pantalla azul no es de esa noche. */
  isSign: boolean;
}

/** Las ventanas no: esas se prenden y se apagan con la noche. Ni los faroles, que son luz que se suma, ni los haces, que van aparte. */
function shiningIn(objects: readonly Object3D[], { window }: Materials, isSign: boolean): Shining[] {
  const found = new Set<MeshBasicMaterial>();
  for (const object of objects) {
    object.traverse((part) => {
      const material: unknown = part instanceof Mesh ? part.material : null;
      if (material instanceof MeshBasicMaterial && material !== window && material.blending === NormalBlending) found.add(material);
    });
  }
  return [...found].map((material) => ({ material, color: material.color.clone(), opacity: material.opacity, isSign }));
}

function raysIn(objects: readonly Object3D[]): Pick<Shining, "material" | "color">[] {
  const found: Pick<Shining, "material" | "color">[] = [];
  for (const object of objects) object.traverse((part) => isRay(part) && found.push({ material: part.material, color: part.material.color.clone() }));
  return found;
}
