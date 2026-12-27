// El motor de una isla en pantalla: junta la isla con la cámara, las manos de quien mira y el reloj. Lo que se le puede
// pedir y lo que avisa está contado en index.ts.
import type { IconName } from "../icon-paths.ts";
import type { OptionalPlaceId, PlaceId, PlaceOptions, Rect, WorldLook, WorldState } from "../types.ts";
import { BuildShow } from "./build-show.ts";
import { hop, wave, type Person } from "./crowd/person.ts";
import { IslandStage } from "./day-stage.ts";
import { MAX_FIGURES } from "./day/cast.ts";
import { Day } from "./day/day.ts";
import type { WorldEngine, WorldEvent, WorldSetup } from "./index.ts";
import { Island } from "./island.ts";
import { dressFor, loadLogo } from "./kit/dress.ts";
import { INK, WHITE } from "./kit/palette.ts";
import { pick } from "./kit/random.ts";
import type { WorldTheme } from "./themes/theme.ts";
import { CameraRig } from "./view/camera.ts";
import { momentAt, roughMomentAt } from "./view/daylight.ts";
import { Director } from "./view/director.ts";
import { listenToHands } from "./view/hands.ts";
import { Labels, type Anchor } from "./view/labels.ts";
import { Picker } from "./view/picking.ts";
import { QualityWatch } from "./view/quality.ts";
import { Screen } from "./view/screen.ts";

/** Un cuadro más largo que esto cuenta como si durara esto: con pasos más grandes, los resortes se descontrolan. */
const MAX_STEP = 0.05;
/** Lo que se adelanta el reloj para que todo quede en su lugar: cinco segundos, más de lo que tarda cualquier caída. */
const SETTLE_STEPS = 100;
/** Cuando se arma de una, los lugares caen uno atrás del otro. */
const FIRST_DROP = 0.25;
const DROP_EVERY = 0.17;
/** Las marcas de lo que falta aparecen cuando terminó el movimiento. */
const MARKERS_AFTER = 0.75;
/** Cada cuánto se mira qué hay abajo del ratón, en milisegundos. */
const HOVER_EVERY = 60;

export class Engine implements WorldEngine {
  private readonly emit: (event: WorldEvent) => void;
  private readonly building: boolean;
  private readonly island: Island;
  private readonly stage: IslandStage;
  private readonly show: BuildShow;
  private readonly rig = new CameraRig();
  private readonly director: Director;
  private readonly screen: Screen;
  private readonly picker: Picker;
  private readonly labels = new Labels();
  private readonly watch: QualityWatch;
  private readonly forgetHands: () => void;
  private day: Day | null = null;
  private opened = false;
  private closed = false;
  /** El reloj de los vaivenes. */
  private time = 0;
  private frames = 0;
  private hovered: PlaceId | null = null;
  private hoveredAt = 0;
  /** Con todo quieto: el cuadro que se pidió, y si hace falta adelantar el reloj antes de dibujarlo. */
  private refreshing = 0;
  private unsettled = false;

  constructor(canvas: HTMLCanvasElement, theme: WorldTheme, setup: WorldSetup, emit: (event: WorldEvent) => void) {
    this.emit = emit;
    this.building = setup.mode === "build";
    this.island = new Island(theme, this.momentAt(setup.hour), (id) => this.landed(id));
    this.island.still = setup.still;
    this.show = new BuildShow(this.island);
    this.director = new Director(this.rig, setup.mode);
    this.stage = new IslandStage(this.island, {
      onResults: (plan) => {
        this.director.showResults(plan !== null);
        emit({ kind: "results", options: plan?.options ?? null });
      },
      viewTurn: () => this.rig.turn,
    });
    this.screen = new Screen(canvas, (elapsed) => this.frame(elapsed), () => this.giveUp());
    this.picker = new Picker(canvas, this.rig.camera, this.island);
    // En un celular se empieza un escalón más abajo: subir después se notaría.
    const phone = matchMedia("(pointer: coarse)").matches && this.screen.size.width < 900;
    this.watch = new QualityWatch(phone ? 1 : 0);
    this.forgetHands = listenToHands(canvas, {
      drag: (turn, tilt) => this.moveCamera(() => this.rig.drag(turn, tilt)),
      zoom: (factor) => this.moveCamera(() => this.rig.zoom(factor)),
      tap: (x, y) => this.tap(x, y),
      hover: (x, y) => this.hover(x, y),
    });
    this.furnish(setup);
  }

  /** Prepara la placa y dibuja el primer cuadro. */
  async start(): Promise<void> {
    this.applyQuality();
    this.resize();
    this.rig.step(0, false);
    await this.screen.warmUp(this.island.scene, this.rig.camera);
    if (this.closed) return;
    this.draw();
    if (!this.island.still) this.screen.start();
  }

  // ---------- Lo que se le pide ----------

  setPlaces(places: readonly OptionalPlaceId[]): void {
    const wanted: readonly PlaceId[] = ["gate", ...places];
    const arriving = wanted.map((id) => this.island.site(id)).filter((site) => !site.placed);
    const together = arriving.length > 1;
    arriving.forEach((site, i) => site.place(together ? FIRST_DROP + i * DROP_EVERY : 0));
    for (const site of this.island.sites) if (!wanted.includes(site.id)) site.remove();
    this.hideMarkers();
    this.island.timeline.after(together ? arriving.length * DROP_EVERY + MARKERS_AFTER : MARKERS_AFTER, () => this.showMarkers());
    if (this.day) this.stage.survey();
    this.refresh();
  }

  setOptions(options: PlaceOptions): void {
    this.island.arrange(options);
    this.refresh();
  }

  dress(name: string, look: WorldLook): void {
    this.island.dress(dressFor(name, look, null));
    this.refresh();
    if (look.logoUrl) void this.wearLogo(name, look, look.logoUrl);
  }

  setCity(city: string): void {
    this.island.horizon.show(city);
    this.refresh();
  }

  setCapacity(capacity: number): void {
    if (!this.building) return;
    this.island.rim.fill(Math.min(capacity, MAX_FIGURES), this.opened);
    this.refresh();
  }

  setHour(hour: number): void {
    this.island.lighting.set(this.momentAt(hour));
    this.refresh();
  }

  open(): void {
    // En vivo ya abrió: la puerta y el puente están puestos desde el primer cuadro.
    if (this.opened || !this.building) return;
    this.opened = true;
    this.hideMarkers();
    this.show.open();
    this.rig.shake(0.5);
    this.director.open();
    this.refresh();
  }

  receive(state: WorldState): void {
    if (this.day) {
      this.day.receive(state);
    } else {
      this.stage.survey();
      this.day = new Day(this.stage, state, {
        onNews: (news) => this.emit({ kind: "news", news }),
        onShown: (shown) => this.emit({ kind: "shown", state: shown }),
      });
    }
    this.refresh();
  }

  select(place: PlaceId | null): void {
    this.director.select(place);
    this.island.compass.point(place && place !== "fountain" ? Math.atan2(this.island.site(place).point.x, this.island.site(place).point.z) : null);
    this.refresh();
  }

  setFrame(frame: Rect | null): void {
    this.director.setFree(frame);
    this.refresh();
  }

  pin(target: PlaceId | number, element: HTMLElement | null): void {
    if (typeof target === "number") this.labels.pin(`column-${target}`, element, () => this.columnAnchor(target), true);
    else this.labels.pin(target, element, () => this.placeAnchor(target));
    this.refresh();
  }

  setStill(still: boolean): void {
    if (still === this.island.still) return;
    this.island.still = still;
    if (still) this.screen.stop();
    else this.screen.start();
    this.refresh();
  }

  resize(): void {
    this.screen.fit();
    const { width, height } = this.screen.size;
    this.director.resize(width, height);
    this.island.bubbles.scale = this.director.isNarrow ? 1.35 : 1.1;
    this.refresh();
  }

  close(): void {
    this.closed = true;
    cancelAnimationFrame(this.refreshing);
    this.forgetHands();
    this.island.timeline.clear();
    this.island.dispose();
    this.screen.close(this.island.scene);
  }

  // ---------- El reloj ----------

  private frame(elapsed: number): void {
    this.advance(Math.min(MAX_STEP, elapsed), elapsed);
    this.draw();
    const verdict = this.watch.sample(elapsed);
    if (verdict === "lower") this.applyQuality();
    if (verdict === "giveUp") this.giveUp();
  }

  private advance(dt: number, elapsed: number): void {
    const { still, lighting } = this.island;
    if (!still) this.time += dt;
    this.day?.step(dt, elapsed);
    this.island.step({ dt, time: this.time, night: lighting.night, still }, this.rig.turn);
    this.director.step(dt, still, (id) => this.island.site(id).placed);
    this.rig.step(dt, still);
  }

  private draw(): void {
    this.frames++;
    this.island.upload(this.time, this.island.still || this.frames % this.watch.quality.terrainEvery === 0);
    this.labels.step(this.island.still);
    this.screen.render(this.island.scene, this.rig.camera);
  }

  /** Adelanta el reloj sin dibujar, hasta que lo que caía, crecía o giraba quede en su lugar. */
  private settle(): void {
    for (let i = 0; i < SETTLE_STEPS; i++) this.advance(MAX_STEP, MAX_STEP);
  }

  /** Con todo quieto el reloj no corre: los cambios se juntan y se dibujan una sola vez, ya terminados. */
  private refresh(changed = true): void {
    if (!this.island.still || this.closed) return;
    this.unsettled ||= changed;
    if (this.refreshing !== 0) return;
    this.refreshing = requestAnimationFrame(() => {
      this.refreshing = 0;
      if (this.unsettled) this.settle();
      this.unsettled = false;
      this.rig.step(0, true);
      this.draw();
    });
  }

  private applyQuality(): void {
    const { quality } = this.watch;
    this.screen.setQuality(quality);
    this.island.lighting.setShadowSize(quality.shadowSize);
  }

  private giveUp(): void {
    this.screen.stop();
    this.emit({ kind: "gaveUp" });
  }

  // ---------- Las manos ----------

  private moveCamera(move: () => void): void {
    move();
    this.refresh(false);
  }

  private tap(x: number, y: number): void {
    const { place, person, water } = this.picker.at(x, y);
    if (person) this.greet(person);
    if (place) {
      this.island.touch(place);
      if (!this.building) this.director.visit(place);
      this.emit({ kind: "place", id: place });
    } else if (!person) {
      this.island.touchWater(water);
      if (!this.building) this.director.leave();
      this.emit({ kind: "ground" });
    }
    this.refresh();
  }

  private hover(x: number, y: number): void {
    const now = performance.now();
    if (now - this.hoveredAt < HOVER_EVERY) return;
    this.hoveredAt = now;
    const place = this.picker.placeAt(x, y);
    if (place === this.hovered) return;
    this.hovered = place;
    if (place) this.island.nudge(place);
    this.emit({ kind: "hover", id: place });
  }

  /** Tocar a alguien también contesta. */
  private greet(person: Person): void {
    hop(person, 4.2);
    wave(person);
    const icon = pick<IconName>(["heart", "check", "coffee", "chat"]);
    this.island.bubbles.show(person, { icon, background: WHITE, ink: INK, seconds: 1.5 });
  }

  // ---------- Por dentro ----------

  /** Lo del principio. En vivo, o con todo quieto, en el primer cuadro ya está cada cosa en su lugar. */
  private furnish(setup: WorldSetup): void {
    this.setOptions(setup.options);
    this.dress(setup.name, setup.look);
    this.setCity(setup.city);
    this.setCapacity(setup.capacity);
    this.setPlaces(setup.places);
    if (!this.building) {
      this.island.places.gate.open(true);
      this.island.bridge.lay(true);
    }
    if (setup.open) this.open();
    if (!this.building || setup.still) this.settle();
    if (setup.state) this.receive(setup.state);
  }

  private momentAt(hour: number): number {
    return this.building ? roughMomentAt(hour) : momentAt(hour);
  }

  private landed(id: PlaceId): void {
    this.rig.shake(0.55);
    if (this.building) this.show.landed(id);
  }

  /** Lo que ya está puesto, o lo que se abrió, no tiene marca. */
  private hideMarkers(): void {
    this.island.markers.hide((id) => this.opened || !this.building || this.island.site(id).placed);
  }

  private showMarkers(): void {
    if (this.building && !this.opened) this.island.markers.show((id) => !this.island.site(id).placed);
  }

  private async wearLogo(name: string, look: WorldLook, url: string): Promise<void> {
    const logo = await loadLogo(url);
    if (!logo || this.closed) return;
    this.island.dress(dressFor(name, look, logo));
    this.refresh();
  }

  private placeAnchor(id: PlaceId): Anchor {
    const site = this.island.site(id);
    const marker = this.island.markers.find(id);
    if (site.placed || !marker) return { ...this.rig.project(site.point.x, site.top, site.point.z), visible: site.placed };
    return { ...this.rig.project(marker.point.x, marker.top, marker.point.z), visible: marker.marker.shown };
  }

  private columnAnchor(column: number): Anchor {
    const { x, y, z } = this.island.lanterns.columnFoot(column);
    return { ...this.rig.project(x, y, z), visible: true };
  }
}
