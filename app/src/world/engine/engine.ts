// El motor de una isla en pantalla: junta la isla con la cámara, las manos de quien mira y el reloj. Lo que se le puede
// pedir y lo que avisa está contado en index.ts.
import type { MidnightNotice, OptionalPlaceId, PinTarget, PlaceId, PlaceOptions, Rect, Sight, WorldLook, WorldNews, WorldState } from "../types.ts";
import { displayFont, displayFontReady } from "../display-font.ts";
import { letter } from "../midnight-letters.ts";
import { stillSecond, viewAt, type ShowView } from "../midnight-show.ts";
import { Builder } from "./builder.ts";
import { IslandStage } from "./day-stage.ts";
import { MAX_FIGURES } from "./day/cast.ts";
import { Day } from "./day/day.ts";
import { isUsual, roundCall } from "./day/round.ts";
import type { WorldEngine, WorldEvent, WorldSetup } from "./index.ts";
import { Island } from "./island.ts";
import { dressFor, Logos } from "./kit/dress.ts";
import { angleOf, smoothstep } from "./kit/math.ts";
import { NewYear } from "./midnight/new-year.ts";
import type { WorldTheme } from "./themes/theme.ts";
import { CameraRig } from "./view/camera.ts";
import { momentAt, roughMomentAt } from "./view/daylight.ts";
import { Director } from "./view/director.ts";
import { Labels } from "./view/labels.ts";
import { ASLEEP, QualityWatch } from "./view/quality.ts";
import { railAt, type RailView } from "./view/rail.ts";
import { Screen } from "./view/screen.ts";
import { Touch } from "./view/touch.ts";

/** Un cuadro más largo que esto cuenta como si durara esto: con pasos más grandes, los resortes se descontrolan. */
const MAX_STEP = 0.05;
/** Lo que se adelanta el reloj para que todo quede en su lugar: cinco segundos, más de lo que tarda cualquier caída. */
const SETTLE_STEPS = 100;
/** Lo que tarda la cámara en alcanzar al riel si lo encuentra ya andando, en segundos. */
const CATCH_UP = 3;

export class Engine implements WorldEngine {
  private readonly emit: (event: WorldEvent) => void;
  private readonly building: boolean;
  private readonly island: Island;
  private readonly stage: IslandStage;
  private readonly builder: Builder;
  private readonly rig = new CameraRig();
  private readonly director: Director;
  private readonly screen: Screen;
  private readonly touch: Touch;
  private readonly labels = new Labels();
  private readonly watch: QualityWatch;
  private readonly logos = new Logos(() => this.repaintCloth());
  private worn: { name: string; look: WorldLook };
  private day: Day | null = null;
  private midnight: MidnightNotice | null = null;
  private newYear: NewYear | null = null;
  /** Lo que se está mirando de la medianoche. */
  private showView: ShowView | null = null;
  /** En qué segundo subió la cámara al riel, o null si no va en él. */
  private boarded: number | null = null;
  private opened = false;
  private closed = false;
  /** El reloj de los vaivenes. */
  private time = 0;
  private frames = 0;
  /** Con todo quieto: el cuadro que se pidió, y si hace falta adelantar el reloj antes de dibujarlo. */
  private refreshing = 0;
  private unsettled = false;

  constructor(canvas: HTMLCanvasElement, theme: WorldTheme, setup: WorldSetup, emit: (event: WorldEvent) => void) {
    this.emit = emit;
    this.building = setup.mode === "build";
    this.worn = { name: setup.name, look: setup.look };
    this.island = new Island(theme, this.momentAt(setup.hour), (id) => this.landed(id));
    this.island.still = setup.still;
    this.builder = new Builder(this.island, setup.offering);
    this.director = new Director(this.rig, setup.mode, (place) => emit({ kind: "closeUp", place }));
    this.stage = new IslandStage(this.island, {
      onResults: (plan) => {
        this.director.showResults(plan !== null);
        emit({ kind: "results", options: plan?.options ?? null });
      },
      viewTurn: () => this.rig.turn,
    });
    this.screen = new Screen(canvas, (elapsed) => this.frame(elapsed), () => this.giveUp(false));
    this.touch = new Touch(canvas, this.island, this.rig, {
      onPlace: (id) => this.touchedPlace(id),
      onGround: () => this.touchedGround(),
      onHover: (id) => emit({ kind: "hover", id }),
      onCamera: () => this.refresh(false),
    });
    // En un celular se empieza un escalón más abajo: subir después se notaría.
    const phone = matchMedia("(pointer: coarse)").matches && this.screen.size.width < 900;
    this.watch = new QualityWatch(phone ? 1 : 0);
    this.furnish(setup);
    void displayFontReady().then(() => this.repaintCloth());
  }

  /** Prepara la placa y dibuja el primer cuadro. */
  async start(): Promise<void> {
    this.applyQuality();
    this.resize();
    // Quien abre la pantalla en plena medianoche no ve viajar a la cámara: ya está donde tiene que estar.
    if (this.midnight) {
      this.stepMidnight();
      this.rig.cut();
    }
    this.rig.step(0, false);
    await this.screen.warmUp(this.island.scene, this.rig.camera);
    if (this.closed) return;
    this.rehearseMidnight();
    this.draw();
    if (!this.island.still) this.screen.start();
  }

  // ---------- Lo que se le pide ----------

  setPlaces(places: readonly OptionalPlaceId[]): void {
    this.builder.setPlaces(places);
    // Con el día en marcha, la gente tiene que saber dónde ya no se puede parar.
    if (this.day) this.stage.survey();
    this.refresh();
  }

  setOptions(options: PlaceOptions): void {
    this.island.arrange(options);
    this.refresh();
  }

  dress(name: string, look: WorldLook): void {
    this.worn = { name, look };
    this.repaintCloth();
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
    this.builder.open();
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
        onNews: (news) => this.tell(news),
        onShown: (shown) => this.emit({ kind: "shown", state: shown }),
      });
    }
    this.refresh();
  }

  select(sight: Sight | null): void {
    this.director.select(sight);
    // La bandera está plantada en el rumbo de la marca, y la fuente en el centro: la aguja queda como en el logo.
    const isAside = sight !== null && sight !== "flag" && sight !== "fountain";
    this.island.compass.point(isAside ? angleOf(this.island.site(sight).point) : null);
    this.refresh();
  }

  setFrame(frame: Rect | null): void {
    this.director.setFree(frame);
    this.refresh();
  }

  setPanels(panels: readonly Rect[]): void {
    this.labels.setPanels(panels);
    this.refresh(false);
  }

  celebrate(): void {
    this.stage.party();
    this.refresh();
  }

  setMidnight(notice: MidnightNotice | null): void {
    this.midnight = notice;
    if (notice && !this.newYear) this.prepareMidnight(notice.year);
    if (!notice) this.newYear?.leave();
    if (this.newYear) this.newYear.object.visible = notice !== null;
    if (!notice) {
      this.showView = null;
      this.day?.scatter();
      this.rig.ride(null);
      this.director.watchMidnight(null);
    }
    this.refresh();
  }

  pin(target: PinTarget, element: HTMLElement | null): void {
    const { island, rig, labels } = this;
    if (typeof target === "number") {
      labels.pin(`column-${target}`, element, () => ({ ...rig.project(island.lanterns.columnFoot(target)), visible: true }), "below");
    } else if (target === "year") {
      labels.pin(target, element, () => ({ ...rig.project(this.newYear?.yearTop ?? { x: 0, y: 0, z: 0 }), visible: (this.newYear?.greeting ?? 0) > 0, shine: this.newYear?.greeting }), "alone");
    } else {
      labels.pin(target, element, () => ({ ...rig.project(island.topOf(target)), visible: island.isShown(target) }));
    }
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
    this.labels.resize(width, height);
    this.island.bubbles.scale = this.director.isNarrow ? 1.35 : 1.1;
    this.newYear?.fit(width / height);
    this.refresh();
  }

  close(): void {
    this.closed = true;
    cancelAnimationFrame(this.refreshing);
    this.touch.stop();
    this.island.timeline.clear();
    this.island.dispose();
    this.screen.close(this.island.scene);
  }

  // ---------- El reloj ----------

  private frame(elapsed: number): void {
    const verdict = this.watch.sample(elapsed);
    // Antes de dibujar: al cambiar de nitidez el lienzo queda vacío, y ese cuadro se vería negro.
    if (verdict === "lower") this.applyQuality();
    this.advance(Math.min(MAX_STEP, elapsed), elapsed);
    this.draw();
    if (verdict === "giveUp") this.giveUp(true);
  }

  private advance(dt: number, elapsed: number): void {
    const { still, lighting } = this.island;
    if (!still) this.time += dt;
    this.stepMidnight(elapsed > ASLEEP);
    this.day?.step(dt, elapsed);
    this.island.step({ dt, time: this.time, night: lighting.night, still }, this.rig.viewpoint);
    this.director.step(dt, still, (id) => this.island.site(id).placed);
    this.rig.step(dt, still);
  }

  private draw(): void {
    this.frames++;
    this.island.upload(this.time, this.island.still || this.frames % this.watch.quality.terrainEvery === 0, this.rig.inside);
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
    this.newYear?.setShare(quality.sparks);
  }

  private giveUp(isSlow: boolean): void {
    this.screen.stop();
    this.emit({ kind: "gaveUp", isSlow });
  }

  // ---------- La medianoche de fin de año ----------

  /** Se arma recién cuando se acerca, y la placa la prepara antes de que haga falta: a las doce no puede haber un tirón. */
  private prepareMidnight(year: number): void {
    this.newYear = new NewYear(this.island, letter(year, displayFont), () => this.rig.shake(0.7));
    const { width, height } = this.screen.size;
    this.newYear.fit(width / height);
    this.newYear.setShare(this.watch.quality.sparks);
    this.island.scene.add(this.newYear.object);
    if (this.frames === 0) return;
    void this.screen.warmUp(this.island.scene, this.rig.camera).then(() => this.rehearseMidnight());
  }

  private rehearseMidnight(): void {
    if (!this.newYear || this.closed) return;
    this.newYear.showAll();
    this.screen.rehearse(this.island.scene, this.rig.camera);
    this.stepMidnight();
  }

  /** `wasAsleep`: entre este cuadro y el anterior la pestaña estuvo escondida. */
  private stepMidnight(wasAsleep = false): void {
    if (!this.midnight || !this.newYear) return;
    const now = this.midnight.since();
    const { still } = this.island;
    const since = still ? stillSecond(now) : now;
    const hasPeople = this.island.crowd.people.some(({ role }) => role === "inside" || role === "arriving");
    const { width, height } = this.screen.size;
    const rail = this.board(railAt(since, { aspect: width / height, hasPeople, still }), since);
    // Primero la cámara: en un corte, el año y la luz ya tienen que estar donde la toma nueva los espera.
    this.rig.ride(rail);
    this.newYear.step(since, this.rig.turn, { rail, hasPeople });
    const view = viewAt(since, hasPeople);
    // Un corte adentro de la isla, sin haber bajado: así entra "El día otra vez".
    const isCutIn = rail?.weight === 1 && isUsual(this.showView);
    this.gather(view, this.frames === 0 || isCutIn || wasAsleep);
    this.showView = view;
    this.director.watchMidnight(view, since > -1 && since < 1);
  }

  /**
   * Un ensayo de veinte segundos encuentra la bajada por la mitad. La cámara no salta hasta ahí: la hace entera, y más rápido. Quien abre
   * la pantalla en ese momento sí la encuentra donde va, y adentro de la isla se entra con un corte.
   */
  private board(rail: RailView | null, since: number): RailView | null {
    if (!rail) this.boarded = null;
    else this.boarded ??= this.frames > 0 && !this.island.still && rail.weight > 0.02 && rail.weight < 1 ? since : -Infinity;
    return rail && this.boarded !== null ? { ...rail, weight: rail.weight * smoothstep(0, CATCH_UP, since - this.boarded) } : rail;
  }

  private gather(view: ShowView | null, isUnseen: boolean): void {
    const call = roundCall(this.showView, view, isUnseen);
    if (call === "scatter") this.day?.scatter();
    else if (call) this.day?.gather(call === "atOnce");
  }

  // ---------- Por dentro ----------

  private touchedPlace(id: PlaceId): void {
    // En la pared nadie elige nada: tocar un lugar es mirarlo de cerca un rato.
    if (!this.building) this.director.visit(id);
    this.emit({ kind: "place", id });
    this.refresh();
  }

  private touchedGround(): void {
    if (!this.building) this.director.leave();
    this.emit({ kind: "ground" });
    this.refresh();
  }

  /** Lo que pasó y ya se vio. Al premio se lo mira de cerca: pasa una sola vez. */
  private tell(news: WorldNews): void {
    if (news.kind === "raffleWinner") this.director.visit("raffle");
    this.emit({ kind: "news", news });
  }

  /** Lo del principio: en el primer cuadro ya está cada cosa en su lugar. Lo que se sume después, cae. */
  private furnish(setup: WorldSetup): void {
    this.setOptions(setup.options);
    this.repaintCloth();
    this.setCity(setup.city);
    this.setCapacity(setup.capacity);
    this.setPlaces(setup.places);
    if (!this.building) {
      this.island.places.gate.open(true);
      this.island.bridge.lay(true);
    }
    if (setup.open) this.open();
    if (setup.midnight) this.setMidnight(setup.midnight);
    this.settle();
    if (setup.state) this.receive(setup.state);
  }

  /** El nombre, el color y la bandera: cuando cambian, y otra vez cuando llegan la tipografía o el logo. */
  private repaintCloth(): void {
    if (this.closed) return;
    const { name, look } = this.worn;
    this.island.dress(dressFor(name, look, this.logos.get(look.logoUrl)));
    this.refresh();
  }

  private momentAt(hour: number): number {
    return this.building ? roughMomentAt(hour) : momentAt(hour);
  }

  private landed(id: PlaceId): void {
    this.rig.shake(0.55);
    if (this.building) this.builder.landed(id);
  }
}
