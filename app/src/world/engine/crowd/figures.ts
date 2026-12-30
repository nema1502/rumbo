// Dibuja a la gente. Cada pieza (el torso, una mano, una trenza) es una sola malla repetida tantas veces como haga falta:
// trescientas personas son unos veinte dibujos por cuadro.
import { Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type Object3D } from "three";
import type { Materials } from "../kit/materials.ts";
import { distance, type Point3 } from "../kit/math.ts";
import { ORANGE, WHITE } from "../kit/palette.ts";
import { CROWD_LIMIT, type Crowd } from "./crowd.ts";
import { HAIR_PARTS } from "./hair.ts";
import { BODY_PARTS, HEAD_HEIGHT, SHOULDER_HEIGHT, type BodyPart, type GearPart, type PartSpec } from "./parts.ts";
import type { Person } from "./person.ts";
import { gearPoseOf, poseOf, type Pose } from "./pose.ts";
import { BARE_WOOD, BARE_WOOD_DARK, SHOES, type HairStyle } from "./wardrobe.ts";

const SIDES = [-1, 1] as const;

type PartName = BodyPart | HairStyle | GearPart;

/** Desde dónde se mira. */
interface Sighting {
  /** La cámara, si está entre la gente. */
  eye?: Point3 | null;
  /** Si se ve a quienes atienden: cuando se corren los puestos, no. */
  withCrew?: boolean;
}

export class Figures {
  readonly objects: Object3D[];
  private readonly parts = new Map<PartName, Repeated>();
  private readonly gear: readonly GearPart[];
  private hadCrew = true;

  // Se reusan en cada persona: con trescientas, crearlas de nuevo en cada cuadro le daría trabajo de más al navegador.
  private readonly body = new Matrix4();
  private readonly limb = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly angles = new Euler();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();

  /** `gear` es lo que lleva puesto quien está afuera, si en este mundo hace falta. */
  constructor(materials: Materials, gear: readonly PartSpec<GearPart>[]) {
    this.gear = gear.map(({ name }) => name);
    for (const part of [...BODY_PARTS, ...HAIR_PARTS, ...gear]) this.parts.set(part.name, new Repeated(part, materials));
    this.objects = [...this.parts.values()].map((part) => part.mesh);
  }

  draw(crowd: Crowd, time: number, still: boolean, { eye = null, withCrew = true }: Sighting = {}): void {
    // Los colores van por orden de aparición: si cambia quiénes se dibujan, hay que mandarlos de nuevo.
    if (withCrew !== this.hadCrew) crowd.repaint = true;
    this.hadCrew = withCrew;
    for (const part of this.parts.values()) part.begin(crowd.repaint);
    for (const person of crowd.people) {
      if (!withCrew && person.role === "crew") continue;
      const pose = poseOf(person, time, still);
      this.drawPerson(person, eye ? steppingIn(person, pose, eye) : pose);
    }
    for (const part of this.parts.values()) part.end();
    crowd.repaint = false;
  }

  private add(part: PartName, matrix: Matrix4, color = WHITE): void {
    this.parts.get(part)?.add(matrix, color);
  }

  private drawPerson(person: Person, pose: Pose): void {
    const { look, painted } = person;
    const top = painted ? look.top : BARE_WOOD;
    const skin = painted ? look.skin : BARE_WOOD;

    this.placeBody(person, pose, look.girth);
    this.add("torso", this.body, top);
    if (look.skirt) this.add("skirt", this.body, top);
    else this.add("trousers", this.body, painted ? look.bottom : BARE_WOOD);
    if (person.hasPass) this.add("pass", this.body);
    if (painted && look.backpack) this.add("backpack", this.body, look.backpack);
    if (person.carrying) this.add(person.carrying, this.body);
    this.drawArms(pose, top, skin);

    // La cabeza no engorda con el cuerpo.
    this.placeBody(person, pose, 1);
    this.add("head", this.body, skin);
    this.add(look.hair, this.body, painted ? look.hairColor : BARE_WOOD_DARK);
    if (painted && look.glasses) this.add("glasses", this.body);
    if (person.gear > 0) this.drawGear(person);

    this.drawFeet(person, pose);
  }

  private placeBody({ x, z }: Person, pose: Pose, girth: number): void {
    // Lo que se aplasta a lo alto se ensancha a los costados.
    const width = pose.scale * (1.5 - pose.squash * 0.5);
    this.turn.setFromEuler(this.angles.set(pose.lean, pose.heading, pose.roll, "YXZ"));
    this.scale.set(width * girth, pose.scale * Math.max(0.3, pose.squash), width);
    this.body.compose(this.position.set(x, pose.height, z), this.turn, this.scale);
  }

  private drawArms(pose: Pose, sleeve: string, skin: string): void {
    this.scale.setScalar(1);
    pose.arms.forEach(({ swing, spread }, i) => {
      this.turn.setFromEuler(this.angles.set(swing, 0, spread, "XYZ"));
      this.limb.compose(this.position.set(SIDES[i]! * 0.2, SHOULDER_HEIGHT, 0), this.turn, this.scale);
      this.limb.premultiply(this.body);
      this.add("arm", this.limb, sleeve);
      this.add("hand", this.limb, skin);
    });
  }

  private drawGear(person: Person): void {
    const isOn = person.gear === 1;
    if (!isOn) this.placeGear(person);
    for (const part of this.gear) this.add(part, isOn ? this.body : this.limb);
  }

  private placeGear(person: Person): void {
    const { up, forward, size } = gearPoseOf(person);
    // Se achica en su lugar: lo que está en la cabeza se achica hacia la cabeza.
    this.scale.setScalar(size);
    this.limb.compose(this.position.set(0, HEAD_HEIGHT * (1 - size) + up, forward), this.turn.identity(), this.scale);
    this.limb.premultiply(this.body);
  }

  /** Los pies van por su cuenta y no con el cuerpo: uno adelante, otro atrás. */
  private drawFeet(person: Person, pose: Pose): void {
    const { look, painted } = person;
    const sin = Math.sin(pose.heading);
    const cos = Math.cos(pose.heading);
    this.turn.setFromEuler(this.angles.set(0, pose.heading, 0, "YXZ"));
    this.scale.setScalar(pose.scale);
    pose.feet.forEach(({ forward, up }, i) => {
      const aside = SIDES[i]! * 0.1;
      const x = person.x + (aside * cos + forward * sin) * pose.scale;
      const z = person.z + (-aside * sin + forward * cos) * pose.scale;
      const height = person.y + person.lift * 0.92 + pose.hover + up * pose.scale;
      this.limb.compose(this.position.set(x, height, z), this.turn, this.scale);
      this.add("foot", this.limb, painted ? SHOES : BARE_WOOD_DARK);
    });
    if (!look.wheelchair) return;
    this.limb.compose(this.position.set(person.x, person.y + person.lift + pose.hover, person.z), this.turn, this.scale);
    this.add("wheelchair", this.limb, painted ? ORANGE : BARE_WOOD_DARK);
  }
}

/** Más cerca que esto de la cámara, alguien la taparía entera. */
const ELBOW_ROOM = 2.4;

/** Quien pasa al lado de la cámara se achica justo lo que se agrandaría por estar cerca: entra por abajo del cuadro, y no de golpe. */
function steppingIn(person: Person, pose: Pose, eye: Point3): Pose {
  const away = distance(person, eye);
  return away < ELBOW_ROOM ? { ...pose, scale: Math.max(0.0001, (pose.scale * away) / ELBOW_ROOM) } : pose;
}

/** Una pieza, repetida. En cada cuadro se cuentan las que se usan y se dibujan solo esas. */
class Repeated {
  readonly mesh: InstancedMesh;
  private used = 0;
  private repaint = true;

  constructor({ shape, each = 1, castShadow = false, material }: PartSpec<string>, materials: Materials) {
    this.mesh = new InstancedMesh(shape(), material?.() ?? materials.toy, CROWD_LIMIT * each);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, colorOf(WHITE));
  }

  /** Los colores van a la placa solo si cambió alguien: de un cuadro a otro son casi siempre los mismos. */
  begin(repaint: boolean): void {
    this.used = 0;
    this.repaint = repaint;
  }

  add(matrix: Matrix4, color: string): void {
    this.mesh.setMatrixAt(this.used, matrix);
    if (this.repaint) this.mesh.setColorAt(this.used, colorOf(color));
    this.used++;
  }

  end(): void {
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.repaint && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Son unos cuarenta colores para trescientas personas: se convierten una vez. */
const known = new Map<string, Color>();

function colorOf(hex: string): Color {
  const color = known.get(hex) ?? new Color(hex);
  known.set(hex, color);
  return color;
}
