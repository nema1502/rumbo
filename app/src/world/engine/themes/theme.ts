// Qué cambia entre un mundo y otro. La brújula, los lugares y la gente son los mismos en todos; de acá sale lo demás: la
// luz, el suelo, lo que rodea la isla, por dónde se entra, quién da vueltas por el aro, qué se ve a lo lejos y qué sube
// con cada voto. Para sumar un mundo se escribe uno de estos y se lo anota en index.ts.
import type { BufferGeometry, Material, Object3D } from "three";
import type { PlaceId, ThemeId } from "../../types.ts";
import type { GearPart, PartSpec } from "../crowd/parts.ts";
import type { GroundLook } from "../ground/terrain.ts";
import type { WorldUniforms } from "../ground/glsl.ts";
import type { Dress } from "../kit/dress.ts";
import type { Materials } from "../kit/materials.ts";
import type { Point, Point3 } from "../kit/math.ts";
import type { Tick } from "../kit/tick.ts";
import type { VotePlace } from "../places/vote.ts";
import type { ByMoment } from "../view/daylight.ts";
import type { Viewpoint } from "../view/framing.ts";

export interface ThemeLight {
  /**
   * El resplandor que se pinta sobre el cielo de la página: su color atrás de la isla, el de los bordes de la pantalla y
   * cuánto lo tapa, de 0 a 1. Con 0 no va ninguno, y se ve el cielo de la página (FlatSky).
   */
  skyCenter: ByMoment<string>;
  skyEdge: ByMoment<string>;
  skyGlow: ByMoment<number>;
  /** La luz que viene de todos lados: la de arriba, la que rebota del suelo y cuánta hay. */
  ambientSky: ByMoment<string>;
  ambientGround: ByMoment<string>;
  ambientStrength: ByMoment<number>;
  /** El sol, o la luna: su color, su fuerza y desde dónde alumbra. */
  sun: ByMoment<string>;
  sunStrength: ByMoment<number>;
  sunFrom: ByMoment<readonly [x: number, y: number, z: number]>;
  /** Cuánto se prenden las luces de la isla. */
  night: ByMoment<number>;
}

/** Algo del mundo que se ve y se mueve solo. */
export interface Moving {
  readonly object: Object3D;
  step(tick: Tick): void;
}

/** Lo que rodea la isla. En la de playa, el mar; en la que flota, el espacio. */
export interface Surroundings {
  readonly object: Object3D;
  /** `view` es desde dónde se mira: lo que está muy lejos se corre apenas al girar. */
  step(tick: Tick, view: Viewpoint): void;
  /** Una onda que se abre desde ese punto, hasta `reach`. */
  ripple(at: Point, reach: number): void;
  /** Los colores de esa hora. */
  light(moment: number): void;
  /** La noche dorada de fin de año: lo que rodea a la isla se pinta de negro y oro, o vuelve a lo suyo. */
  gild(isGolden: boolean): void;
  /** Cuánto queda de lo que brilla solo en el cielo, de 0 a 1: con la cámara entre la gente es negro, y es del número y de los fuegos. */
  shade(share: number): void;
}

/** Lo que anda por el aro: trae la plata de quien auspicia y se lleva lo que sobra. En la isla, el barco. */
export interface Vessel extends Moving {
  /** De ahí salen las monedas, y ahí vuelven. */
  readonly hold: Point3;
  dress(dress: Dress): void;
}

/** Lo que aparece cada tanto para festejar. En la isla, el bufeo. */
export interface Visitor extends Moving {
  /** Aparece, si no está ya a la vista. `away` es el ángulo que tiene que esquivar. */
  appear(away: number): void;
}

/** La marca de un lugar que todavía no se puso, con su dibujo mirando siempre a la cámara. En la isla, una boya. */
export interface Marker extends Moving {
  readonly shown: boolean;
  show(visible: boolean): void;
  /** Un saltito, cuando se le pasa por arriba. */
  hop(): void;
}

/** Lo que puede crecer alrededor de un lugar. */
export type PlantKind = "palm" | "yellowTree" | "pinkTree" | "bush" | "rock";

/** Lo que salta alrededor cuando algo cae (en la isla, gotas) y al pegar en el piso (polvo). */
export interface Sprinkles {
  spray: readonly string[];
  dust: readonly string[];
  /** Con cuánta fuerza vuelve a caer lo de alrededor. En el espacio, casi nada. */
  sprayGravity: number;
}

/** El aro de la brújula. */
export interface RimLook {
  color: string;
  /** Una línea en cada borde y ventanitas en las paredes, para que se recorte contra la noche. Null si no lleva luces. */
  lights: { edge: string; windows: string } | null;
}

/** Una tabla del puente: ocupa el ancho del paso y se repite hasta la puerta. Con un material transparente, es de luz. */
export interface Plank {
  shape: BufferGeometry;
  material: Material;
  /** Si sigue la curva del puente, pegada a la de al lado. Las de madera van derechas, y quedan como escalones. */
  curved: boolean;
}

/** Cómo está quien todavía no entró, si afuera no se está igual que adentro: lo que lleva de más y cuánto flota. */
export interface OutsideLook {
  wear: readonly PartSpec<GearPart>[];
  hover: number;
}

/** Lo que sube por cada voto. En la isla, un farol. */
export interface VoteLight {
  shape: BufferGeometry;
  /** Su brillo: el color y el tamaño. */
  glow: { color: string; size: number };
  /** Entre qué distancias del centro se quedan, y a qué altura los de adelante, que no tienen que tapar la isla. */
  sky: { near: number; far: number; low: number };
  /** Un farol es igual de todos lados. Una estrella tiene frente, y mira siempre a la cámara. */
  hasFront: boolean;
}

export interface WorldTheme {
  id: ThemeId;
  light: ThemeLight;
  ground: GroundLook;
  rim: RimLook;
  sprinkles: Sprinkles;
  /** Null: quien espera en el aro está como quien ya entró. */
  outside: OutsideLook | null;
  /** `uniforms` trae la grilla de la isla: lo que la rodea puede seguir su orilla mientras crece. */
  createSurroundings(uniforms: WorldUniforms, materials: Materials): Surroundings;
  createVessel(materials: Materials): Vessel;
  createVisitor(materials: Materials, onSplash: (at: Point) => void): Visitor;
  /** Lo que se ve a lo lejos, según la ciudad del evento (city.ts). */
  createHorizon(city: string, materials: Materials): Object3D;
  createMarker(place: PlaceId, materials: Materials): Marker;
  createPlant(kind: PlantKind, materials: Materials): Object3D;
  createPlank(materials: Materials): Plank;
  /** El edificio donde se vota: un faro, un observatorio. */
  createVotePlace(materials: Materials): VotePlace;
  createVoteLight(): VoteLight;
}
