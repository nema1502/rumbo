// La medianoche en la isla: quién hace qué en cada segundo. El último minuto, el aro es un reloj de sesenta focos que se
// apagan de a uno; en los últimos diez segundos bajan las luces; y a las doce suben los fuegos, se escribe el año, la aguja
// gira hasta el norte y salta la gente que entró. Después queda la noche dorada.
import { Color, Group, Vector3 } from "three";
import type { Lettering } from "../../midnight-letters.ts";
import { cascadeAt, DIGITS_AT, dimAt, flashAt, glowAt, jetsAge, JETS_LAST, joyAt, lightsLeft, needleTurns, PEOPLE, THUMPS, type Burst } from "../../midnight-show.ts";
import { FIREWORKS_SECONDS } from "../../../lib/medianoche.ts";
import type { Island } from "../island.ts";
import { clamp, lerp, polar, radians, smoothstep, TAU, type Point3 } from "../kit/math.ts";
import { fraction } from "../kit/random.ts";
import { GROUND_HEIGHT, RIM_HEIGHT, RIM_RADIUS, SEA_RADIUS } from "../layout.ts";
import { bandsAt, isClearedAt, isHeldAt, shownAt, type RailView } from "../view/rail.ts";
import { LIVE_TURN } from "../view/shots.ts";
import { Bands } from "./bands.ts";
import { Capes } from "./capes.ts";
import { Fireworks, isLone, type SkyRoom } from "./fireworks.ts";
import { Haze } from "./haze.ts";
import { Lamps, type Lamp } from "./lamps.ts";
import { Ray } from "./ray.ts";
import { createStreaks, setShare, streakShape, type Aim, type Streaks } from "./streaks.ts";
import { Year } from "./year.ts";

/** Los focos del aro: uno por segundo del último minuto. */
const RIM_LAMPS = 60;
/** Cuánto tarda la luz en dar la vuelta al aro a las doce, desde el frente y por los dos lados. */
const WAVE_SECONDS = 1.1;
/** Con pantallas más angostas que esto, el cielo es el de un celular. */
const NARROW_ASPECT = 0.95;

const WIDE_SKY: SkyRoom = { half: 21, low: 8.5, high: 18, scale: 1 };
const TALL_SKY: SkyRoom = { half: 9.6, low: 17, high: 31, scale: 0.92 };
/** El cartel del año: a qué altura va su medio, a cuánto del centro, lo que miden sus cifras y lo más ancho que puede ser. */
const WIDE_YEAR = { y: 12, away: 7, height: 7.6, widest: 27 };
const TALL_YEAR = { y: 14, away: 7, height: 7, widest: 22.5 };
/** Mirado desde atrás de la gente va más bajo y más chico, para que queden todas las cabezas abajo. Con la fuente en la plaza, sube. */
const INSIDE_YEAR = { y: 8.3, overFountain: 9, away: 8, height: 5.2, share: 0.7 };
/** Después de los fuegos queda prendido sobre el aro, atrás de la isla. */
const NIGHT_YEAR = { y: 6.6, away: RIM_RADIUS, height: 3.7 };
/** Lo que tarda en ir hasta ahí. */
const SETTLES = { from: FIREWORKS_SECONDS, to: FIREWORKS_SECONDS + 3.5 };

/** Mientras se cuenta la luz sale del número, que está atrás de todo y casi al ras: de ahí las sombras largas. */
const NUMBER_AT: Point3 = { x: 0, y: 10.3, z: -28.2 };
/**
 * Con cuánta luz se miran los fuegos desde afuera, con cuánta queda la isla cuando parece que terminó, y desde cuándo vuelve la de siempre.
 * Hasta ahí es una maqueta de oro sobre negro: `gilt` es cuánto se le va el color, y `stays`, cuánto no vuelve en toda la noche.
 */
const OUTSIDE = { base: 0.26, edge: 0.4, gilt: 0.9, stays: 0.62, dimmed: { base: 0.05, edge: 0.5 }, returns: { from: 38.6, to: 43 } };
/** Cuánto suma cada fuego al contorno: de lejos, menos, o el aro entero se vería de oro macizo. */
const FIRE_EDGE = { outside: 0.5, inside: 1.6 };
/** Mientras la cámara baja, la isla va perdiendo el color, y el puente pasa de su luz al oro: es el camino a la puerta. */
const DESCENT = { fades: { from: -28, to: -13, gilt: 0.92 }, bridge: { from: -26, to: -18 } };
/** Cuánto alumbra el año al lado de un fuego: solo se nota cuando no arde ninguno. */
const YEAR_SHARE = 0.12;
/** Cuando parece que terminó, el año queda en brasa, y el saludo con él. Cuánta luz pierde cada uno. */
const EMBERS = { year: 0.55, greeting: 0.58 };
/** El saludo se va mientras la cámara se aleja. */
const GOODBYE = { from: 39.1, to: 39.9 };
/** El color de la luz del número, y del año. */
const GOLD = new Color("#FFA234");
/** Cuánta luz junta la bruma que hay entre la gente: sin nada, con cada número, con cada fuego y en el fogonazo. */
const HAZE = { still: 0.06, hit: 0.12, fire: 0.52, flash: 0.2 };
/** El piso está mojado desde que baja la cámara y hasta que vuelve la noche. Cuánto refleja el número, un fuego o el año, y qué tan anchos. */
const WET = {
  from: -30, dries: { from: 40, to: 43 },
  number: { light: 1.5, wide: 0.2 }, fire: { light: 2.6, wide: 0.27 }, year: { light: 0.7, wide: 0.36 },
};
/** Los globos de la gente (un tilde, un vaso) son blancos, y con la cámara entre ellos, enormes: no se ven desde que baja hasta que vuelve la noche. */
const NO_BUBBLES = { from: -30, until: SETTLES.to };
/** Para la foto de grupo se deja de saltar un rato antes: en el corte ya están todos con los pies en el piso, y las capas, quietas. */
const SETTLING = 0.9;
/** La guirnalda se apaga de a cuatro focos por número, de atrás hacia nosotros, y vuelve mientras se escribe el año, al revés. */
const GARLAND = { hangs: -24, from: -10, until: -0.6, back: DIGITS_AT[0]!, takes: 2 };

export class NewYear {
  readonly object = new Group();
  private readonly island: Island;
  private readonly fireworks = new Fireworks();
  private readonly year: Year;
  private readonly rim: Lamps;
  private readonly cascade: Streaks;
  private readonly jets = createJets();
  private readonly haze = new Haze();
  private readonly bands = new Bands();
  private readonly capes: Capes;
  private readonly ray = new Ray();
  private readonly garland: Lamps;
  private readonly flow = { value: 0 };
  private showYear = { y: 0, away: 0, height: 1 };
  private aspect = 16 / 9;
  /** De dónde sale la luz, y su color. */
  private readonly source = new Vector3();
  private readonly warm = new Color();

  /** Cuánto se ve el saludo, de 0 a 1. */
  greeting = 1;

  private last = -Infinity;
  private readonly onThump: () => void;

  /** `onThump` avisa de cada golpe: ahí tiembla la cámara. */
  constructor(island: Island, lettering: Lettering, onThump: () => void) {
    this.island = island;
    this.onThump = onThump;
    this.year = new Year(lettering);
    this.rim = new Lamps(rimLamps(), 1.15);
    this.cascade = createCascade(this.flow);
    this.garland = new Lamps(garlandLamps(island.garland.hanging), 0.56);
    this.capes = new Capes(island.materials.edge);
    this.object.add(this.fireworks.object, this.year.object, this.rim.points, this.garland.points, this.cascade, this.jets, this.haze.object, this.bands.mesh, this.capes.mesh, this.ray.mesh);
    island.compass.prepareGolden();
    this.fit(16 / 9);
  }

  /** Reparte el cielo según la forma de la pantalla. */
  fit(aspect: number): void {
    this.aspect = aspect;
    const isTall = aspect < NARROW_ASPECT;
    const room = isTall ? TALL_SKY : { ...WIDE_SKY, half: clamp(WIDE_SKY.half * (aspect / 1.78), 12, 25) };
    this.fireworks.fit(room, launchPad);
    const { y, away, height, widest } = isTall ? TALL_YEAR : { ...WIDE_YEAR, widest: Math.min(WIDE_YEAR.widest, room.half * 1.3) };
    this.showYear = { y, away, height: Math.min(height, widest / this.year.width) };
  }

  /** El año va siempre atrás de la isla y mirando de frente, aunque la cámara se hamaque. Desde el riel tiene su propio lugar. */
  private placeYear(since: number, viewTurn: number, rail: RailView | null): void {
    const { object } = this.year;
    const settled = smoothstep(SETTLES.from, SETTLES.to, since);
    const { x, z } = polar(viewTurn + Math.PI, lerp(this.showYear.away, NIGHT_YEAR.away, settled));
    object.position.set(x, lerp(this.showYear.y, NIGHT_YEAR.y, settled), z);
    object.scale.setScalar(lerp(this.showYear.height, NIGHT_YEAR.height, settled));
    object.rotation.y = viewTurn;
    if (!rail) return;
    const { y, overFountain, away, height, share } = INSIDE_YEAR;
    // Lo que entra a lo ancho ahí atrás: en un celular parado el año se achica hasta caber.
    const room = 2 * Math.tan((rail.lens * Math.PI) / 360) * (rail.eye.z + away) * this.aspect;
    const inside = { x: 0, y: this.island.site("fountain").placed ? overFountain : y, z: -away };
    // Al despegar, primero se aleja la cámara y después crece él: al revés, se saldría de la pantalla.
    const stays = 1 - (1 - rail.weight * rail.among) ** 2;
    object.position.lerp(inside, stays);
    object.scale.setScalar(lerp(object.scale.x, Math.min(height, (room * share) / this.year.width), stays));
    object.rotation.y = lerp(viewTurn, 0, stays);
  }

  /** Cuánta luz queda en la isla, de dónde sale y qué contorno dibuja. Desde el riel, lo que pide cada plano. */
  private light(since: number, rail: RailView | null): void {
    const { fireworks, source, warm } = this;
    const isLit = since >= 0;
    const weight = rail?.weight ?? 0;
    // Entre la gente no hay más luz que la de atrás. Desde el cielo sí se ven las de la isla.
    const within = weight * (rail?.among ?? 0);
    const { share, center, color } = fireworks.light;
    // Los fuegos que arden, y cuando no queda ninguno, el año.
    const written = clamp((since - DIGITS_AT[0]!) / 2, 0, 1) * YEAR_SHARE;
    const all = share + written;
    if (!isLit || all === 0) source.set(NUMBER_AT.x, NUMBER_AT.y, NUMBER_AT.z);
    else source.copy(center).multiplyScalar(share / all).addScaledVector(this.year.object.position, written / all);
    warm.copy(color);
    const back = smoothstep(OUTSIDE.returns.from, OUTSIDE.returns.to, since);
    const dim = dimAt(since);
    // A las doce todavía está a oscuras: a la isla la van prendiendo los fuegos.
    const outside = isLit
      ? { base: lerp(lerp(lerp(0.1, OUTSIDE.base, smoothstep(0, 1.4, since)), OUTSIDE.dimmed.base, dim), 1, back), edge: lerp(OUTSIDE.edge, OUTSIDE.dimmed.edge, dim) * (1 - back) }
      : { base: lerp(0.12, 1, lightsLeft(since)), edge: 0 };
    const hit = rail?.hit ?? 0;
    const inside = rail ? { base: lerp(rail.base, OUTSIDE.dimmed.base, dim) + 0.18 * hit, edge: rail.edge + 1.7 * hit } : outside;
    const glow = glowAt(since);
    const edge = lerp(outside.edge, inside.edge, weight) + lerp(FIRE_EDGE.outside, FIRE_EDGE.inside, within) * glow;
    this.capes.step(since, edge);
    // Lo que brilla solo no se entera de la luz: se baja aparte, después de pasar por abajo del letrero de la puerta.
    const own = 1 - Math.max(within * 0.985 * smoothstep(-11, -10, since), dim * 0.8, isLit ? OUTSIDE.gilt * (1 - back) : 0);
    const { fades } = DESCENT;
    const flash = flashAt(since);
    this.island.lighting.festive({
      gold: isLit ? 1 : 0,
      left: lerp(outside.base, inside.base, weight),
      glow,
      black: smoothstep(-61, -57, since),
      from: source,
      aimed: isLit ? 1 - back : weight,
      warm,
      fill: lerp(1, rail?.fill ?? 1, weight),
      edge,
      lamp: 1 - within,
      own,
      flash,
    });
    this.island.shade(own, Math.max(1 - own, isLit ? OUTSIDE.stays : fades.gilt * smoothstep(fades.from, fades.to, since)));
    // Mientras se cuenta se va apagando con lo demás: en el uno casi no queda.
    const thinner = isLit ? 1 : inside.base / 0.4;
    const veil = (HAZE.still + HAZE.hit * hit) * thinner + HAZE.fire * glow + HAZE.flash * flash;
    this.haze.step(veil * within * smoothstep(-13, -10, since), isLit && share > written ? color.lerp(GOLD, 0.55) : GOLD);
    // Desde el cielo un piso mojado no espeja casi nada.
    this.shine(since, share, isLit ? warm : GOLD, rail?.isAbove ? 0.15 : 1);
    // La lámpara de la puerta es blanca: hasta que vuelve la noche, no va.
    this.island.places.gate.lampSize = isLit ? back : 1 - within;
    // Y nada se mete entre la gente y la luz, ni entre la aguja y quien la mira desde el cielo.
    this.island.vessel.object.visible = since < -10 || (within < 1 && !rail?.isAbove);
    this.island.clear(weight === 1 && isClearedAt(since));
  }

  /** Lo que se estira por el piso mojado: el número mientras se cuenta, y después el fuego que arde, o el año. */
  private shine(since: number, burning: number, color: Color, clear: number): void {
    const { number, fire, year } = WET;
    const amount = smoothstep(WET.from, WET.from + 6, since) * (1 - smoothstep(WET.dries.from, WET.dries.to, since));
    const glow = glowAt(since);
    const written = smoothstep(DIGITS_AT[0]!, DIGITS_AT[0]! + 2, since) * Number(this.year.object.visible);
    const light = since < 0 ? number.light * shownAt(since) : fire.light * glow + year.light * written;
    const wide = since < 0 ? number.wide : lerp(year.wide, fire.wide, burning > 0 ? glow / Math.max(glow + written * 0.3, 0.001) : 0);
    this.island.terrain.wet.set(amount, this.source, color, light * clear, wide);
  }

  /** Si el año está a la vista: desde el cielo, de canto, no. El saludo tampoco. */
  get showsYear(): boolean {
    return this.year.object.visible;
  }

  /** El borde de arriba del cartel del año, en el medio: ahí se apoya el saludo. */
  get yearTop(): Point3 {
    const { position, scale } = this.year.object;
    return { x: position.x, y: position.y + scale.y * 0.6, z: position.z };
  }

  /** Qué parte de las chispas se dibuja, de 0 a 1. */
  setShare(share: number): void {
    this.fireworks.setShare(share);
    this.year.setShare(share);
    setShare(this.cascade.geometry, share);
    setShare(this.jets.geometry, share);
  }

  /** `viewTurn` es desde qué lado se mira, y `rail`, el riel si la cámara va en él. Sin nadie adentro no hay a quién mirar, ni bandas. */
  step(since: number, viewTurn: number, { rail = null, hasPeople = false }: { rail?: RailView | null; hasPeople?: boolean } = {}): void {
    const { compass } = this.island;
    this.placeYear(since, viewTurn, rail);
    this.year.object.visible = !rail?.isAbove;
    this.ray.step(since, rail?.isAbove ?? false);
    this.fireworks.object.rotation.y = lerp(LIVE_TURN, 0, rail ? rail.weight * rail.among : 0);
    this.fireworks.step(since);
    // Mientras arde un fuego los focos ceden, para que él sea lo más claro. Y en el falso final se apagan: en lo negro queda el año solo, en
    // brasa, sin gotear y sin que lo cruce ningún brillo.
    const yields = 1 - 0.35 * glowAt(since);
    const dim = dimAt(since);
    const lamps = yields * (1 - 0.93 * dim);
    this.year.step(since, (0.75 * (1 - smoothstep(9, 30, since)) + 0.05) * (1 - dim), yields * (1 - EMBERS.year * dim), 1 - dim);
    this.greeting = Number(this.showsYear) * (1 - EMBERS.greeting * dim) * (1 - smoothstep(GOODBYE.from, GOODBYE.to, since));
    this.rim.step(since, lamps);
    this.garland.step(since, lamps);
    this.island.garland.bare = since >= GARLAND.hangs;
    this.island.wrap(this.capes);
    this.flow.value = cascadeAt(since);
    this.cascade.visible = this.flow.value > 0;
    this.cascade.material.uniforms.uAge!.value = since;
    const age = jetsAge(since);
    this.jets.visible = age < JETS_LAST;
    this.jets.material.uniforms.uAge!.value = age;
    const isLit = since >= 0;
    this.light(since, rail);
    this.thump(since);
    if (rail && since >= -10 && !isLit) this.turnToTheNumber();
    this.island.gild(isLit, isLit ? 1 : smoothstep(DESCENT.bridge.from, DESCENT.bridge.to, since));
    this.bands.step(hasPeople ? bandsAt(since) : 0, this.aspect);
    compass.hold(isLit ? needleTurns(since) * TAU : null);
    this.island.joy = joyAt(since);
    this.island.posing = hasPeople && since >= PEOPLE.from - SETTLING && since < PEOPLE.until;
    this.island.held = isHeldAt(since);
    this.island.bubbles.hidden = since >= NO_BUBBLES.from && since < NO_BUBBLES.until;
  }

  /** Se enciende el diez y toda la ronda se da vuelta a mirarlo: quedan de espaldas a nosotros, también quienes estaban del otro lado. */
  private turnToTheNumber(): void {
    for (const person of this.island.crowd.only("inside")) {
      if (person.route.length === 0) person.watching = { x: person.lane * 24, z: NUMBER_AT.z * 2 };
    }
  }

  /** Con cada golpe, el trueno o la aguja que se clava, una onda se abre desde la plaza. */
  private thump(since: number): void {
    for (const at of THUMPS) {
      if (this.last < at && since >= at && since < at + 1) {
        this.island.surroundings.ripple({ x: 0, z: 0 }, SEA_RADIUS);
        this.onThump();
      }
    }
    this.last = since;
  }

  /** Deja todo a la vista, pero apagado: a las doce la placa no puede estar viendo nada por primera vez. El próximo paso lo acomoda. */
  showAll(): void {
    this.step(-FIREWORKS_SECONDS * 100, 0);
    this.fireworks.showAll();
    this.year.object.visible = true;
    this.capes.showOne();
    for (const object of [this.cascade, this.jets, this.haze.object, this.bands.mesh, this.ray.mesh]) object.visible = true;
    this.island.gild(true);
  }

  /** Todo vuelve a ser como en cualquier otra noche. */
  leave(): void {
    const { lighting, compass } = this.island;
    lighting.festive(null);
    this.island.wrap(null);
    this.island.shade(1);
    this.island.garland.bare = false;
    this.island.places.gate.lampSize = 1;
    this.island.vessel.object.visible = true;
    this.island.clear(false);
    this.island.terrain.wet.set(0, this.source, GOLD, 0, 1);
    this.island.gild(false);
    compass.hold(null);
    this.island.joy = 0;
    this.island.posing = false;
    this.island.held = false;
    this.island.bubbles.hidden = false;
  }
}

function garlandLamps(hanging: readonly Point3[]): Lamp[] {
  const { hangs, from, until, back, takes } = GARLAND;
  const fromBack = [...hanging].sort((a, b) => a.z - b.z);
  return fromBack.map((bulb, i) => {
    const nearer = i / (fromBack.length - 1);
    return { ...bulb, on: hangs - 0.1, off: lerp(from, until, nearer), again: back + (1 - nearer) * takes };
  });
}

/** De qué lugar del aro sale el último: del fondo, a la izquierda. */
const LONE_FROM = radians(-139);

/** De dónde sale cada cohete: de la plaza y de los costados de la isla, del lado donde se va a abrir. El último, del aro: así no pasa por
 * atrás del año, y se lo ve subir. */
function launchPad(index: number, burst: Burst): Point3 {
  if (isLone(burst)) return { ...polar(LONE_FROM, RIM_RADIUS), y: RIM_HEIGHT };
  const { x } = burst;
  const aside = fraction(index * 0.61803) - 0.5;
  return { x: x * 9 + aside * 2, y: GROUND_HEIGHT + 0.6, z: -2 - 5 * fraction(index * 0.377) };
}

function rimLamps(): Lamp[] {
  return Array.from({ length: RIM_LAMPS }, (_, i) => {
    // Se apagan como corre un reloj, y el último queda en el norte.
    const angle = Math.PI - (i / RIM_LAMPS) * TAU;
    const fromFront = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) / Math.PI;
    return { ...polar(angle, RIM_RADIUS), y: RIM_HEIGHT + 0.42, on: -61.2 + i * 0.018, off: i - 60, again: 0.05 + fromFront * WAVE_SECONDS };
  });
}

const CASCADE_AGE_GLSL = /* glsl */ `
uniform float uFlow;
float ageNow() {
  float lasts = 1.7 + 0.9 * aim.w;
  float turns = uAge / lasts + aim.w * 9.0;
  if (luckOf(floor(turns)) > uFlow) return -1.0;
  return fract(turns) * lasts;
}
`;
/** Salta apenas hacia afuera y cae al vacío, abriéndose. */
const CASCADE_PLACE_GLSL = /* glsl */ `
vec3 placeAt(float age) {
  float out1 = aim.y + (0.3 + 0.9 * luckOf(5.0)) * (1.0 - exp(-1.6 * age));
  float turn = aim.x + (luckOf(2.0) - 0.5) * 0.03 * age;
  float fall = 0.5 * age - 4.6 * (age - (1.0 - exp(-1.1 * age)) / 1.1);
  return vec3(sin(turn) * out1, aim.z + fall, cos(turn) * out1);
}
`;
const CASCADE_SHINE_GLSL = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uGold;
uniform vec3 uEmber;
vec4 shineAt(float age, float back) {
  float life = age / (1.7 + 0.9 * aim.w);
  vec3 color = mix(uHot, uGold, smoothstep(0.0, 0.18, life));
  color = mix(color, uEmber, smoothstep(0.4, 1.0, life + back * 0.3));
  float light = smoothstep(0.0, 0.03, life) * (1.0 - smoothstep(0.55, 1.0, life)) * pow(1.0 - back, 1.3);
  return vec4(color, light * mix(1.0, step(0.35, luckOf(piece + floor(uAge * 20.0))) * 1.4, 0.6));
}
`;

function createCascade(flow: { value: number }): Streaks {
  const drops = Array.from({ length: 1100 }, (_, i): Aim => {
    const angle = fraction(i * 0.61803) * TAU;
    return [angle, RIM_RADIUS + 0.8, RIM_HEIGHT - 0.1, fraction(Math.sin(i * 91.7) * 4375.85)];
  });
  return createStreaks(streakShape(drops, 5), {
    age: CASCADE_AGE_GLSL,
    place: CASCADE_PLACE_GLSL,
    shine: CASCADE_SHINE_GLSL,
    pieces: 5,
    pieceSeconds: 0.06,
    width: 0.11,
    uniforms: { uFlow: flow, uHot: { value: new Color("#FFF4D6") }, uGold: { value: new Color("#FFC04D") }, uEmber: { value: new Color("#D9480F") } },
  });
}

/** Los chorros: de cada uno de estos puntos del aro sale un manojo de chispas para arriba. */
const JETS = 24;
const SPARKS_PER_JET = 15;

const JETS_PLACE_GLSL = /* glsl */ `
vec3 placeAt(float age) {
  float slowed = 1.0 - exp(-1.5 * age);
  float lean = aim.z * slowed * 2.4;
  float aside = (luckOf(4.0) - 0.5) * slowed * 2.2;
  float out1 = ${RIM_RADIUS.toFixed(2)} + lean;
  vec3 at = vec3(sin(aim.x) * out1 + cos(aim.x) * aside, ${(RIM_HEIGHT + 0.1).toFixed(2)}, cos(aim.x) * out1 - sin(aim.x) * aside);
  at.y += aim.y * slowed - 3.1 * (age - slowed / 1.5);
  return at;
}
`;
const JETS_SHINE_GLSL = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uGold;
uniform vec3 uEmber;
vec4 shineAt(float age, float back) {
  float life = age / (${JETS_LAST.toFixed(2)} * mix(0.6, 1.0, aim.w));
  vec3 color = mix(uHot, uGold, smoothstep(0.0, 0.2, life + back * 0.2));
  color = mix(color, uEmber, smoothstep(0.45, 1.0, life + back * 0.3));
  float light = (1.0 - smoothstep(0.55, 1.0, life)) * pow(1.0 - back, 1.3);
  return vec4(color, light * mix(1.0, step(0.3, luckOf(piece + floor(uAge * 22.0))) * 1.3, 0.5));
}
`;

function createJets(): Streaks {
  const sparks = Array.from({ length: JETS * SPARKS_PER_JET }, (_, i): Aim => {
    const luck = (seed: number) => fraction(Math.sin(i * 12.9 + seed * 78.2) * 43758.5);
    return [((i % JETS) / JETS) * TAU + 0.13, 4 + 7 * luck(1), luck(2) - 0.5, luck(3)];
  });
  return createStreaks(streakShape(sparks, 7), {
    age: "float ageNow() { return uAge - 0.35 * aim.w * aim.w; }",
    place: JETS_PLACE_GLSL,
    shine: JETS_SHINE_GLSL,
    pieces: 7,
    pieceSeconds: 0.045,
    width: 0.12,
    uniforms: { uHot: { value: new Color("#FFF4D6") }, uGold: { value: new Color("#FFC04D") }, uEmber: { value: new Color("#D9480F") } },
  });
}
