// Las luces de la isla: el sol o la luna, lo que rebota del cielo y del suelo, y el farol de la plaza que se prende de
// noche. Pasan de una hora a otra de a poco.
import { Color, DirectionalLight, HemisphereLight, PointLight, Vector3, type Object3D } from "three";
import { approach, lerp, type Point3 } from "../kit/math.ts";
import type { ThemeLight } from "../themes/theme.ts";
import { colorAt, numberAt } from "./daylight.ts";

/** Hasta dónde llega la sombra: toda la brújula, y nada más. */
const SHADOW_REACH = 22;
const PLAZA_LAMP = { color: "#FFB869", strength: 30, reach: 17, height: 6.2 };

/** La luz de la noche de fin de año. */
export interface Festive {
  /** Cuánto oro lleva, de 0 a 1. */
  gold: number;
  /** Cuánta queda prendida, de 0 a 1, sin contar la de los fuegos. */
  left: number;
  /** Cuánta le llega de los fuegos, de 0 a 1. */
  glow: number;
  /** Cuánto se fue el cielo al negro, de 0 a 1. */
  black: number;
  /** De dónde sale: del número, de un fuego o del año. Y cuánto le gana ese lugar a la luna, de 0 a 1. */
  from: Point3;
  aimed: number;
  /** El color de lo que está ardiendo: una chispa se enfría, y su luz también. */
  warm: Color;
  /** Qué parte queda de la luz que viene de todos lados, de 0 a 1: con poca, quien está de espaldas a la luz es una silueta. */
  fill: number;
  /** Cuánto se enciende el contorno de lo que está a contraluz. */
  edge: number;
  /** Cuánto queda del farol de la plaza, de 0 a 1: alumbra a la gente desde el medio, y le borraría la silueta. */
  lamp: number;
  /** Cuánto queda de las luces de la isla y de lo que brilla solo, de 0 a 1. */
  own: number;
  /** El fogonazo que enciende el cielo entero, de 0 a 1. */
  flash: number;
}

/** Poca, y toda de oro: así se ve cuando la prenden los fuegos. En la plaza, donde está la gente, hay más. */
const GOLDEN = { sky: new Color("#FFD39A"), ground: new Color("#4A2608"), ambient: 0.34, sun: new Color("#FFC36B"), sunStrength: 0.95, plaza: 1.7 };
/** Lo que alumbran los fuegos: casi todo de un solo lado, que es de donde vienen. Con más rebote, la gente se vería pareja y de frente. */
const FIRES = { sun: 3.4, ambient: 0.22 };
/** A cuánto del centro se pone la luz: la sombra se mide desde ahí. */
const SUN_AWAY = 30;

export class Lighting {
  readonly objects: Object3D[];
  /** Cuánto se prenden las luces: 0 de día, 1 de noche. */
  night = 0;
  private readonly look: ThemeLight;
  private readonly onChange: (moment: number) => void;
  private readonly sun = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly plaza = new PointLight(PLAZA_LAMP.color, 0, PLAZA_LAMP.reach, 1.4);
  private moment: number;
  private goal: number;
  private readonly source = new Vector3();
  /** La de la medianoche de fin de año, o null en cualquier otra hora. */
  mood: Festive | null = null;

  /** `onChange` avisa a lo demás que cambia con la hora: el agua, el cielo, las ventanas. */
  constructor(look: ThemeLight, moment: number, onChange: (moment: number) => void) {
    this.look = look;
    this.onChange = onChange;
    this.moment = moment;
    this.goal = moment;
    this.castShadows();
    this.plaza.position.y = PLAZA_LAMP.height;
    this.objects = [this.sun, this.ambient, this.plaza];
  }

  set(moment: number): void {
    this.goal = moment;
  }

  /** La medianoche de fin de año la va cambiando en cada cuadro. Con null vuelve a ser la de la hora. */
  festive(mood: Festive | null): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.apply();
  }

  setShadowSize(size: number): void {
    const { shadow } = this.sun;
    if (shadow.mapSize.width === size) return;
    shadow.mapSize.set(size, size);
    // three hace uno nuevo, del tamaño que se pidió, cuando no encuentra el anterior.
    shadow.map?.dispose();
    shadow.map = null;
  }

  step(dt: number): void {
    if (this.moment === this.goal) return;
    this.moment += (this.goal - this.moment) * approach(1.6, dt);
    if (Math.abs(this.goal - this.moment) < 0.004) this.moment = this.goal;
    this.apply();
  }

  private castShadows(): void {
    const { sun } = this;
    const edges = { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 4, far: 70 };
    Object.assign(sun.shadow.camera, edges);
    // Sin este margen, cada superficie se hace sombra a sí misma en rayitas.
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.045;
    sun.shadow.radius = 3;
    sun.castShadow = true;
  }

  apply(): void {
    const { look, moment } = this;
    this.night = numberAt(look.night, moment);
    colorAt(look.ambientSky, moment, this.ambient.color);
    colorAt(look.ambientGround, moment, this.ambient.groundColor);
    this.ambient.intensity = numberAt(look.ambientStrength, moment);
    colorAt(look.sun, moment, this.sun.color);
    this.sun.intensity = numberAt(look.sunStrength, moment);
    this.sun.position.copy(sunAt(look, moment));
    this.plaza.intensity = this.night * PLAZA_LAMP.strength;
    if (this.mood) this.celebrate(this.mood);
    this.onChange(moment);
  }

  private celebrate({ gold, left, glow, from, aimed, warm, fill, lamp, own }: Festive): void {
    const { sun, ambient } = this;
    this.night *= left * own;
    this.plaza.intensity *= left * lamp * lerp(1, GOLDEN.plaza, gold);
    ambient.color.lerp(GOLDEN.sky, gold);
    ambient.groundColor.lerp(GOLDEN.ground, gold);
    ambient.intensity = (lerp(ambient.intensity, GOLDEN.ambient, gold) * left + glow * FIRES.ambient) * fill;
    const [usual, fires] = [lerp(sun.intensity, GOLDEN.sunStrength, gold) * left, glow * FIRES.sun];
    sun.color.lerp(GOLDEN.sun, Math.max(gold, aimed));
    if (fires > 0) sun.color.lerp(warm, fires / (usual + fires));
    sun.intensity = usual + fires;
    sun.position.lerp(this.source.copy(from).setLength(SUN_AWAY), aimed);
  }
}

function sunAt({ sunFrom }: ThemeLight, moment: number): Vector3 {
  const axis = (index: 0 | 1 | 2): number => {
    const [dawn, noon, sunset, dusk, night] = sunFrom;
    return numberAt([dawn[index], noon[index], sunset[index], dusk[index], night[index]], moment);
  };
  return new Vector3(axis(0), axis(1), axis(2));
}
