// Las luces de la isla: el sol o la luna, lo que rebota del cielo y del suelo, y el farol de la plaza que se prende de
// noche. Pasan de una hora a otra de a poco.
import { Color, DirectionalLight, HemisphereLight, PointLight, Vector3, type Object3D } from "three";
import { approach, lerp } from "../kit/math.ts";
import type { ThemeLight } from "../themes/theme.ts";
import { colorAt, numberAt } from "./daylight.ts";

/** Hasta dónde llega la sombra: toda la brújula, y nada más. */
const SHADOW_REACH = 22;
const PLAZA_LAMP = { color: "#FFB869", strength: 30, reach: 17, height: 6.2 };

/** La luz de la noche de fin de año. */
export interface Festive {
  /** Cuánto oro lleva, de 0 a 1. */
  gold: number;
  /** Cuánta queda prendida, de 0 a 1: antes de las doce se va apagando. */
  left: number;
  /** Cuánta le llega de los fuegos, de 0 a 1. */
  glow: number;
  /** Cuánto se fue el cielo al negro, de 0 a 1. */
  black: number;
}

/** Poca, y toda de oro: así se ve cuando la prenden los fuegos. En la plaza, donde está la gente, hay más. */
const GOLDEN = { sky: new Color("#FFD39A"), ground: new Color("#4A2608"), ambient: 0.34, sun: new Color("#FFC36B"), sunStrength: 0.95, plaza: 1.7 };

export class Lighting {
  readonly objects: Object3D[];
  /** Cuánto oro lleva la luz, cuánta le llega de los fuegos y cuánto se fue el cielo al negro. */
  gold = 0;
  glow = 0;
  black = 0;
  /** Cuánto se prenden las luces: 0 de día, 1 de noche. */
  night = 0;
  private readonly look: ThemeLight;
  private readonly onChange: (moment: number) => void;
  private readonly sun = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly plaza = new PointLight(PLAZA_LAMP.color, 0, PLAZA_LAMP.reach, 1.4);
  private moment: number;
  private goal: number;
  private mood: Festive | null = null;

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
    this.celebrate();
    this.plaza.intensity = this.night * PLAZA_LAMP.strength * lerp(1, GOLDEN.plaza, this.gold);
    this.onChange(moment);
  }

  private celebrate(): void {
    const { gold, left, glow, black } = this.mood ?? { gold: 0, left: 1, glow: 0, black: 0 };
    this.gold = gold;
    this.glow = glow;
    this.black = black;
    if (!this.mood) return;
    this.night *= left;
    this.ambient.color.lerp(GOLDEN.sky, gold);
    this.ambient.groundColor.lerp(GOLDEN.ground, gold);
    this.ambient.intensity = lerp(this.ambient.intensity, GOLDEN.ambient, gold) * left + glow * 0.9;
    this.sun.color.lerp(GOLDEN.sun, gold);
    this.sun.intensity = lerp(this.sun.intensity, GOLDEN.sunStrength, gold) * left + glow * 2;
  }
}

function sunAt({ sunFrom }: ThemeLight, moment: number): Vector3 {
  const axis = (index: 0 | 1 | 2): number => {
    const [dawn, noon, sunset, dusk, night] = sunFrom;
    return numberAt([dawn[index], noon[index], sunset[index], dusk[index], night[index]], moment);
  };
  return new Vector3(axis(0), axis(1), axis(2));
}
