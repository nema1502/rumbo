// Las luces de la isla: el sol o la luna, lo que rebota del cielo y del suelo, y el farol de la plaza que se prende de
// noche. Pasan de una hora a otra de a poco.
import { DirectionalLight, HemisphereLight, PointLight, Vector3, type Object3D } from "three";
import { approach } from "../kit/math.ts";
import type { ThemeLight } from "../themes/theme.ts";
import { colorAt, numberAt } from "./daylight.ts";

/** Hasta dónde llega la sombra: toda la brújula, y nada más. */
const SHADOW_REACH = 22;
const PLAZA_LAMP = { color: "#FFB869", strength: 30, reach: 17, height: 6.2 };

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
    this.onChange(moment);
  }
}

function sunAt({ sunFrom }: ThemeLight, moment: number): Vector3 {
  const axis = (index: 0 | 1 | 2): number => {
    const [dawn, noon, sunset, dusk, night] = sunFrom;
    return numberAt([dawn[index], noon[index], sunset[index], dusk[index], night[index]], moment);
  };
  return new Vector3(axis(0), axis(1), axis(2));
}
