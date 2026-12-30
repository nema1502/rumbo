// Lo que se ve lejísimos: las estrellas, las nubes de color, el planeta del evento, que asoma por atrás de la brújula, y
// una luna abajo a la derecha. Están en el mismo sitio que en el dibujo (../../../flat/Surroundings.tsx).
import { Group } from "three";
import type { Materials } from "../../kit/materials.ts";
import { lerp, smoothstep } from "../../kit/math.ts";
import type { Tick } from "../../kit/tick.ts";
import type { Viewpoint } from "../../view/framing.ts";
import { createMoon } from "./moon.ts";
import { createNebulas } from "./nebulas.ts";
import { createPlanet } from "./planet.ts";
import { Stars } from "./stars.ts";

/** Dónde van, dicho desde la isla y mirando desde el frente: a la derecha, arriba y hacia quien mira. */
const PLANET = { x: -15.5, y: -11, z: -36, radius: 4.9 };
const MOON = { x: 24.5, y: -23.5, z: -5, radius: 2.2 };
/** En un celular la pantalla corta a los costados: el planeta se acerca al medio, para que entre. */
const PLANET_X_ON_PHONE = -8;
const PHONE_ASPECT = 0.5;
const SCREEN_ASPECT = 1.1;
/** Qué parte del giro de la cámara se corren. No dan la vuelta con ella: van para un lado y vuelven. */
const DRIFT = 0.13;

export class Backdrop {
  readonly object = new Group();
  private readonly stars = new Stars();
  /** Lo que se corre apenas al girar. */
  private readonly far = new Group();
  private readonly nebulas = createNebulas();
  private readonly planet: Group;

  constructor(materials: Materials) {
    this.planet = createPlanet(materials);
    this.planet.position.set(PLANET.x, PLANET.y, PLANET.z);
    this.planet.scale.setScalar(PLANET.radius);
    const moon = createMoon(MOON.radius, materials.golden);
    moon.position.set(MOON.x, MOON.y, MOON.z);
    this.far.add(this.nebulas, this.planet, moon);
    this.object.add(this.stars.points, this.far);
  }

  /** En la noche dorada de fin de año no hay nubes de color: atrás va el negro. */
  gild(isGolden: boolean): void {
    this.nebulas.visible = !isGolden;
  }

  shade(share: number): void {
    this.stars.share.value = share;
  }

  step(tick: Tick, view: Viewpoint): void {
    this.stars.step(tick, view);
    this.far.rotation.y = view.turn - DRIFT * Math.sin(view.turn);
    this.planet.position.x = lerp(PLANET_X_ON_PHONE, PLANET.x, smoothstep(PHONE_ASPECT, SCREEN_ASPECT, view.aspect));
  }
}
