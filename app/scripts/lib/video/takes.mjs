// Lo que se filma para el video: la app de verdad, tocada de verdad, contra la red de prueba. Cada toma se graba sola y queda en su
// carpeta, con sus cuadros y un take.json que dice a qué hora pasó cada cosa. Las horas van en el reloj de las páginas, que durante
// las animaciones corre más despacio (chrome.mjs); al lado queda anotado cuánto fue de verdad.
//
// Si una pantalla no dice lo que tiene que decir, la toma se corta con un error: acá no se arma ningún resultado.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeT } from "../../../src/i18n/index.ts";
import { TEMPLATE_WORLDS } from "../../../src/world/templates.ts";
import { APP_DIR } from "../env.mjs";
import { sleep } from "../browser.mjs";
import { pack } from "./ffmpeg.mjs";

/** Quién va en el video, de los personajes que da el dado del evento de muestra. Con un nombre corto, que en la puerta va gigante, y con capa y sombrero de saó, que al encenderse la credencial son la figura con más presencia. */
const GUESTS = ["Zoe Cóndor"];
/** El taller que se repitió con nombres inventados: su auspicio, su informe, cuánta gente entró, y cuánto volvió a quien auspicia. */
const WORKSHOP = {
  pool: "/pozo/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3/1",
  report: "/informe/pYadz0kjGebYgRSBYLTSpw",
  people: 35,
  back: 14,
};

const PHONE = { width: 390, height: 844, isPhone: true };
/** Lo que va de borde a borde, con la forma del cuadro: el de la portada y el parado de las redes. */
const WIDE = { width: 1440, height: 810 };
const TALL = { width: 390, height: 693, isPhone: true };
/** Cuánto se atrasa el reloj mientras algo se mueve: con dos celulares, y con la isla en tres dimensiones. */
const SLOW = 3;
const SLOW_WORLD = 4;
/** Con el reloj casi parado, una página termina de cargar y lo que se mueve al abrirla todavía no empezó: se lo filma entero. */
const FROZEN = 400;

const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
const text = (selector) => `(${find(selector)}?.textContent ?? "").replace(/\\s+/g, " ").trim()`;
const inSight = (selector) =>
  `(() => { const box = ${find(selector)}?.getBoundingClientRect(); return Boolean(box) && box.width > 0 && box.top < innerHeight && box.bottom > 0; })()`;

/** Un botón, por lo que dice: algunos llevan un dibujo, y su texto es para el lector de pantalla. */
const labelled = (selector, said) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((button) => (button.getAttribute("aria-label") ?? button.textContent).trim() === ${JSON.stringify(said)})`;

/** Lo que nunca puede quedar en un cuadro: un correo, un enlace con su clave, una clave de la red o el código de un puesto. */
const PRIVATE = [/[\w.+-]+@[\w-]+\.\w+/, /[?&]k=/, /\bS[A-Z2-7]{55}\b/, /\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/];
export const privateIn = (said) => PRIVATE.map((pattern) => pattern.exec(said)?.[0]).find(Boolean) ?? null;

/** El fondo y la tinta de algo. Corre en la página. */
export function paintOf(selector) {
  const { backgroundColor, color } = getComputedStyle(document.querySelector(selector));
  return { back: backgroundColor, ink: color };
}

/** Una toma mientras se graba: sus cuadros, sus horas y lo que se leyó en pantalla. */
export class Shoot {
  constructor({ chrome, base, lang, sample, wall, cast, folder }) {
    Object.assign(this, { chrome, base, lang, sample, wall, cast, folder });
    this.t = makeT(lang);
    this.marks = {};
    this.facts = {};
    this.reels = {};
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
  }

  /** Prende la cámara en esas páginas. */
  async roll(...pages) {
    await Promise.all(pages.map((page) => page.film(join(this.folder, page.name))));
  }

  async cut(...pages) {
    for (const page of pages) this.reels[page.name] = { view: page.view, times: await page.cut(), taps: page.taps, pointer: page.pointer };
  }

  mark(name) {
    this.marks[name] = this.chrome.now();
  }

  /** Anota la hora en que eso pasa. */
  async markWhen(name, page, expression, what, ms) {
    const value = await page.until(expression, what, ms);
    this.mark(name);
    return value;
  }

  /** Que la pantalla diga exactamente eso. */
  async says(page, selector, expected) {
    const said = await page.eval(text(selector));
    if (said !== expected) throw new Error(`${page.name}: ${selector} tenía que decir «${expected}» y dice «${said}»`);
  }

  /**
   * Que en ese rato la imagen se mueva y no falten cuadros. Va en lo que hace al video: el amanecer, la moneda, el farol, la isla que se
   * arma, la credencial que se enciende. Un cuadro igual al anterior no cuenta. `most` es el hueco más largo que se aguanta.
   */
  isSmooth(name, from, to, most = 420) {
    const moves = [from];
    let before = null;
    this.reels[name].times.forEach((time, i) => {
      if (time < from || time > to) return;
      const picture = readFileSync(join(this.folder, name, `${i}.jpg`));
      if (!before?.equals(picture)) moves.push(time);
      before = picture;
    });
    const gaps = [...moves, to].map((time, i, all) => time - (all[i - 1] ?? time)).sort((a, b) => a - b);
    const [usual, longest] = [gaps[gaps.length >> 1], gaps.at(-1)];
    if (moves.length < 4 || usual > 42 || longest > most) throw new Error(`${name}: la imagen se traba (cambia cada ${Math.round(usual)} ms, y hay un hueco de ${Math.round(longest)}). Hay que grabarla de nuevo, con menos cosas abiertas`);
  }

  /** De qué color es algo, y lo que va escrito encima: en el montaje, el fondo sigue a la pantalla. */
  async paint(name, page, selector) {
    this.facts.colors = { ...this.facts.colors, [name]: await page.call(paintOf, selector) };
  }

  /** Que en la pantalla no haya nada privado. */
  async isClean(page) {
    const seen = await page.eval(`document.body.innerText + " " + [...document.querySelectorAll("input, textarea")].map((field) => field.value).join(" ")`);
    const found = privateIn(seen);
    if (found) throw new Error(`${page.name}: en la pantalla se lee algo privado (${found.slice(0, 6)}...)`);
  }

  /** Lo último es el take.json: sin él, una toma que se cortó a la mitad no cuenta como hecha. */
  async save() {
    const { marks, facts, reels, lang } = this;
    for (const name of Object.keys(reels)) await pack(this.folder, name);
    const clock = this.chrome?.turns ?? [];
    writeFileSync(join(this.folder, "take.json"), JSON.stringify({ lang, marks, facts, clock, reels }));
  }
}

// ---------- Armar el evento ----------

/** De qué color es la isla, en qué mundo está y cómo se llama: el dado le cambia todo. */
const ISLAND = `(({ accent, world }, name) => ({ accent, world, name }))(document.querySelector(".world .flat").dataset, document.querySelector(".build-name textarea").value)`;
/** Cuánto se espera después de cada tirada: lo que se la va a mirar, y un poco más. */
const ROLL_MS = 780;

/** Tira el dado. Devuelve la isla que salió y a qué hora se lo tocó. */
async function roll({ chrome }, page) {
  await page.tap("#build-dice");
  const { t } = page.taps.at(-1);
  await chrome.hold(ROLL_MS);
  return { t, ...(await page.eval(ISLAND)) };
}

/** `rolls`: cuántas veces se tira el dado en el video. */
async function build(shoot, { view, name, rolls }) {
  const { chrome, base, lang, t } = shoot;
  const page = await chrome.page(name, view);
  const world = find('.world[data-engine="on"]');
  const hackathon = '.choose a[href*="=hackaton"]';
  // La isla en tres dimensiones se baja una vez antes: esa espera no es de la escena.
  await chrome.slow(SLOW_WORLD);
  await page.go(`${base}/armar?plantilla=hackaton&lang=${lang}`);
  await page.until(world, "la isla en tres dimensiones", 60_000);
  await page.go(`${base}/armar?lang=${lang}`);
  await page.until(`document.querySelectorAll('.choose a[href*="plantilla="]').length === 6`, "las seis islas para elegir");
  await shoot.says(page, ".choose h1", t("mundo.armar.que"));
  // Que las seis terminen de salir de la brújula
  await chrome.hold(1500);
  // Dónde está la isla de la hackatón: en el montaje, la del principio termina siendo esa.
  shoot.facts.card = await page.box(`${hackathon} svg.flat`);

  await shoot.roll(page);
  await chrome.hold(900);
  await page.tap(hackathon);
  await shoot.markWhen("opened", page, find(".build .build-go"), "la isla para armar");
  shoot.facts.hole = await page.box(".build-hole");
  await shoot.markWhen("world", page, world, "la isla en tres dimensiones", 60_000);
  const { places } = TEMPLATE_WORLDS.hackaton;
  await page.until(`document.querySelectorAll(".build-piece[data-placed]").length === ${places.length + 1}`, "la puerta y todos los lugares de una hackatón");
  // Los lugares llegan volando y caen de a uno: es lo que hay que ver entero.
  await chrome.hold(3700);
  shoot.mark("placed");
  const islands = [await page.eval(ISLAND)];
  while (islands.length < rolls) islands.push(await roll(shoot, page));
  // La última tirada cambia también de mundo, que sale una de cada tres veces: si sale otra cosa, se deshace y se tira de nuevo.
  for (let tries = 1; ; tries++) {
    const island = await roll(shoot, page);
    if (island.world !== islands.at(-1).world || tries === 12) {
      islands.push(island);
      break;
    }
    await page.tap(".build-notice button");
    await chrome.hold(ROLL_MS / 2);
  }
  shoot.facts.rolls = islands.slice(1);
  await chrome.hold(1500);
  await shoot.isClean(page);
  // Se aprieta y no se suelta: se ve hundirse, y no se publica nada.
  await shoot.says(page, ".build-go", t("mundo.armar.publicar"));
  await page.tap(".build-go", { release: false });
  await chrome.hold(700);
  await shoot.cut(page);
  shoot.isSmooth(name, shoot.marks.world, shoot.marks.placed);
  await chrome.slow(1);
  await page.close();
}

// ---------- La puerta, y el auspicio que cuenta ----------

/** Alguien se inscribe en el evento de muestra. Queda con su credencial abierta, de noche. */
async function signUp({ chrome, base, lang, sample, cast }) {
  const guest = await chrome.page("guest", PHONE);
  await guest.go(`${base}/e/${sample}?lang=${lang}`);
  await guest.until(inSight(".sample-scene .scene-action .boton"), "la página del evento de muestra");
  cast.name = await guest.eval(`(async () => {
    for (let turn = 0; turn < 100; turn++) {
      const name = ${text(".my-name")};
      if (${JSON.stringify(GUESTS)}.includes(name)) return name;
      ${find(".dice")}.click();
      await new Promise((done) => setTimeout(done, 30));
    }
    return null;
  })()`);
  if (!cast.name) throw new Error(`el dado no da a ${GUESTS.join(" ni a ")}: hay que elegir a otra persona en GUESTS`);
  await guest.tap(".sample-scene .scene-action .boton-primario");
  await guest.until(`${find(".pass .pass-qr svg")} && ${find(".pass")}.dataset.phase === "night"`, "la credencial, de noche", 90_000);
  await sleep(900);
  return guest;
}

/** El celular de la puerta, con la credencial en la mira. */
async function openGate({ chrome }, guest) {
  const link = await guest.until(`${find(".pass .scene-action a.boton")}?.href`, "el botón para abrir la puerta");
  const gate = await chrome.page("gate", PHONE);
  await gate.go(link);
  await gate.until(inSight(".esc-muestra .esc-accion button"), "la puerta abierta, con la credencial en la mira", 60_000);
  await sleep(700);
  return gate;
}

const VERDICT_BUTTON = ".esc-veredicto .esc-accion button";

/** Lee la credencial y comprueba lo que dice la pantalla entera. Devuelve cuántas personas hay adentro. */
async function read(shoot, gate, button, kind, title) {
  await gate.tap(button);
  await gate.until(find(`.esc-veredicto-${kind}`), `el veredicto (${kind})`, 20_000);
  await shoot.says(gate, ".esc-veredicto-titulo", shoot.t(title));
  await shoot.says(gate, ".esc-veredicto-nombre", shoot.cast.name);
  return Number(await gate.eval(text(".esc-veredicto .esc-cuenta b")));
}

/** Retira su polera en la mesa, sin filmarlo: es lo que hace falta para que el botón ofrezca votar. */
async function pickUp(shoot, gate) {
  await gate.until(`!${find(VERDICT_BUTTON)}?.matches('[aria-busy="true"]')`, "que se anote la entrada");
  await gate.tap(VERDICT_BUTTON);
  await gate.until(`!${find(".esc-veredicto")} && ${inSight(".esc-muestra .esc-accion button")}`, "la mesa");
  await read(shoot, gate, ".esc-muestra .esc-accion button", "ok", "escaner.canjeado");
  await gate.until(`!${find(VERDICT_BUTTON)}?.matches('[aria-busy="true"]')`, "que se anote el retiro");
}

/** Lo que sabe el servidor de esa credencial: devuelve cómo preguntarle algo de su guía o de su llegada, desde cualquier página. */
async function asking(guest) {
  const pass = await guest.eval(`(() => {
    const { pathname, searchParams } = new URL(location.href);
    return "/api/pase/" + pathname.split("/").at(-1) + "?k=" + encodeURIComponent(searchParams.get("k")) + "&fuente=base&guia=1";
  })()`);
  return (what) => `fetch(${JSON.stringify(pass)}).then((answer) => answer.json()).then(({ guide, arrival }) => ${what})`;
}

const phaseIs = (phase) => `${find(".pass")}?.dataset.phase === "${phase}"`;

async function gate(shoot) {
  const { chrome, base, cast, t } = shoot;
  const guest = await signUp(shoot);
  const door = await openGate(shoot, guest);
  // La página de quien auspicia: ahí el número sube cuando la puerta contó a esta persona.
  const known = await asking(guest);
  const poolPath = await door.eval(known("guide?.sponsor?.path ?? null"));
  if (!poolPath) throw new Error("el evento de muestra no tiene un auspicio abierto");
  const pool = await chrome.page("pool", PHONE);
  await pool.go(base + poolPath);
  const total = text(".pool-count .big-number .oculto-visual");
  const counted = Number(await pool.until(total, "la gente contada"));
  // Esa página se pone al día sola mientras se la mira. Se la mira recién cuando le toca su cuadro, para ver subir el número.
  await pool.eval(`void Object.defineProperty(document, "hidden", { configurable: true, get: () => true })`);
  await Promise.all([guest, door, pool].map((page) => shoot.isClean(page)));

  // La credencial pregunta cada cinco segundos. Si pregunta justo entre que la puerta la leyó y que quedó anotada, amanece sin
  // saber todavía cuántas personas son: se la deja preguntar recién cuando está todo.
  await guest.block("*/api/pase/*");
  await shoot.roll(guest, door);
  await chrome.slow(SLOW);
  await chrome.hold(1000);
  shoot.mark("scan");
  shoot.facts.inside = await read(shoot, door, ".esc-muestra .esc-accion button", "ok", "escaner.entro");
  shoot.mark("green");
  await shoot.paint("yes", door, ".esc-veredicto");
  await shoot.markWhen("saved", door, known("arrival?.place"), "que la entrada quede anotada", 60_000);
  await guest.block();
  await shoot.markWhen("dawn", guest, `!(${phaseIs("night")})`, "que amanezca", 60_000);
  // Desde acá, dos celulares firman y un contrato paga. Tarda menos de un minuto, y cae cuando cae.
  const coin = shoot.markWhen("coin", guest, text(".pass-coin b"), "la moneda del auspicio", 150_000);
  await shoot.markWhen("crossing", guest, phaseIs("crossing"), "que caiga el puente");
  await shoot.markWhen("landed", guest, `${find(".pass")}?.dataset.landed`, "que pise del otro lado");
  await shoot.markWhen("inside", guest, phaseIs("inside"), "que quede adentro");
  await shoot.says(guest, ".pass-tag", cast.name);
  await chrome.hold(500);
  shoot.facts.place = Number(await guest.eval(text(".pass-count .big-number .oculto-visual")));
  await shoot.says(guest, ".pass-count .big-lead", t("pase.somos"));
  await chrome.hold(1700);

  shoot.mark("again");
  await read(shoot, door, VERDICT_BUTTON, "already", "escaner.yaEntro");
  shoot.mark("amber");
  await shoot.paint("again", door, ".esc-veredicto");
  // El cielo del amanecer, en aros: de adentro hacia afuera
  shoot.facts.rings = await guest.eval(`((sky) => [1, 2, 3, 4, 5].map((ring) => sky.getPropertyValue("--ring-" + ring).trim()))(getComputedStyle(${find(".pass .scene")}))`);
  await chrome.hold(2400);
  await shoot.cut(door);

  shoot.facts.coin = await coin;
  await chrome.hold(1800);
  await shoot.roll(pool);
  await pool.eval("delete document.hidden");
  await shoot.markWhen("counted", pool, `Number(${total}) > ${counted}`, "que quien auspicia vea una persona más", 90_000);
  await chrome.hold(3000);
  shoot.facts.counted = Number(await pool.eval(total));
  await shoot.cut(guest, pool);
  shoot.isSmooth("guest", shoot.marks.dawn + 200, shoot.marks.landed + 200);
  shoot.isSmooth("guest", shoot.marks.coin + 450, shoot.marks.coin + 950);
  await chrome.slow(1);
  await pickUp(shoot, door);
  await Promise.all([pool.close(), door.close()]);
  cast.guest = guest;
}

/** Alguien que ya entró y retiró lo suyo, sin filmarlo: para grabar el voto solo, sin repetir la puerta. */
async function alreadyInside(shoot) {
  const guest = await signUp(shoot);
  const door = await openGate(shoot, guest);
  await read(shoot, door, ".esc-muestra .esc-accion button", "ok", "escaner.entro");
  await read(shoot, door, VERDICT_BUTTON, "already", "escaner.yaEntro");
  await pickUp(shoot, door);
  await door.close();
  await guest.until(phaseIs("inside"), "que quede adentro", 60_000);
  return guest;
}

// ---------- El voto ----------

const PASS_BUTTON = ".pass .scene-action .boton";
const offers = (said) => `${text(PASS_BUTTON)} === ${JSON.stringify(said)}`;
/** La votación llegó, y ya se puede elegir. */
const CHOOSING = `${find('.vote[data-view="choose"]')} && Math.abs(${find(".vote")}.getBoundingClientRect().top) < 40`;
/** El voto contó, o hubo un problema. La prueba se arma en ese celular y un contrato la comprueba: tarda. */
const COUNTED = `${find('.vote[data-view="up"]')} || ${find(".vote-problem")}`;
const COUNTING_MS = 200_000;

async function vote(shoot) {
  const { chrome, cast, t } = shoot;
  const guest = cast.guest ?? (await alreadyInside(shoot));
  cast.guest = null;
  guest.taps = [];
  await guest.until(offers(t("pase.boton.vote")), "que el botón ofrezca votar", 60_000);
  await sleep(600);
  await shoot.roll(guest);
  await chrome.slow(SLOW);
  await guest.tap(PASS_BUTTON);
  await shoot.markWhen("asked", guest, CHOOSING, "la votación en pantalla");
  shoot.facts.rings = await guest.eval(`getComputedStyle(${find(".vote-dusk")}).backgroundImage.match(/rgb[^)]*\\)/g).filter((color, i, all) => color !== all[i - 1])`);
  await chrome.hold(1300);
  await guest.tap(".vote .vote-flag:nth-of-type(2)");
  shoot.mark("flag");
  shoot.facts.choice = await guest.until(text(".vote-flag:has(:checked) .vote-cloth"), "la bandera elegida");
  await chrome.hold(900);
  await shoot.says(guest, ".vote .scene-action .boton", t("voto.tarjeta.votar"));
  await guest.tap(".vote .scene-action .boton-primario");
  shoot.mark("cast");
  await guest.until(find('.vote[data-view="lantern"]'), "el farol en la mano");
  await chrome.hold(2200);
  // En el montaje esta espera lleva su cartel. El reloj sigue atrasado: el farol sube apenas el voto cuenta, y hay que tener todos sus
  // cuadros.
  await guest.until(COUNTED, "que el voto cuente", COUNTING_MS);
  shoot.mark("up");
  await shoot.says(guest, ".vote-up strong", t("voto.tarjeta.listo"));
  await chrome.hold(4600);
  await shoot.isClean(guest);
  await shoot.cut(guest);
  shoot.isSmooth("guest", shoot.marks.cast + 100, shoot.marks.cast + 1500);
  shoot.isSmooth("guest", shoot.marks.up + 100, shoot.marks.up + 3000);
  await chrome.slow(1);
  // Queda abierta, con el voto hecho: le falta la medalla
  cast.guest = guest;
}

/** Lo que tarda en pasar de la credencial a la votación, o de vuelta. Mientras cambia la luz, un toque no llega a ningún lado. */
const CROSSING_MS = 1500;

/** Alguien que ya entró vota, sin filmarlo: para grabar la medalla sola. */
async function voteUnseen(guest) {
  await guest.tap(PASS_BUTTON);
  await guest.until(CHOOSING, "la votación en pantalla");
  await sleep(CROSSING_MS);
  await guest.tap(".vote .vote-flag:nth-of-type(2)");
  await guest.until(text(".vote-flag:has(:checked) .vote-cloth"), "la bandera elegida");
  await sleep(600);
  await guest.tap(".vote .scene-action .boton-primario");
  await guest.until(COUNTED, "que el voto cuente", COUNTING_MS);
}

// ---------- La medalla ----------

/** Lo que se espera a que la red anote la insignia. Se pide sola apenas la persona entró, así que casi siempre ya está. */
const BADGE_MS = 180_000;
/** Cada cuánto se le pregunta algo al servidor. De seguido, Vercel frena a todos, y la insignia se deja pedir pocas veces. */
const [ASK_MS, ASK_BADGE_MS] = [3_000, 10_000];

/** La credencial pide su insignia, como la pide la app. Repetirlo da la misma. */
const ASK_BADGE = `(async () => {
  const { pathname, searchParams } = new URL(location.href);
  const answer = await fetch("/api/pase/" + pathname.split("/").at(-1) + "/insignia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k: searchParams.get("k") }) });
  return { status: answer.status, ...(await answer.json().catch(() => ({}))) };
})()`;

/** Cae recién cuando la red la tiene: se la espera antes de encender la credencial, y así cae a su tiempo. */
async function awaitBadge(guest) {
  const start = Date.now();
  for (;;) {
    const { status, state, error } = await guest.eval(ASK_BADGE).catch(() => ({ status: 0 }));
    if (state === "ready") return;
    if ([403, 404, 409].includes(status)) throw new Error(`a esta credencial no le dan su insignia (${status} ${error ?? ""}): ¿está publicada, y con la insignia prendida?`);
    if (Date.now() - start > BADGE_MS) throw new Error(`la insignia no llegó en ${BADGE_MS / 1000} s (lo último: ${status} ${error ?? state ?? "sin respuesta"}). La red de prueba está lenta: más tarde, el mismo comando`);
    await sleep(ASK_BADGE_MS);
  }
}

/** Los colores de un cielo de la app, de afuera hacia adentro. Corre en la página. */
export function skyOf(selector) {
  const style = getComputedStyle(document.querySelector(selector));
  return [0, 1, 2, 3, 4].map((i) => style.getPropertyValue(`--sky-${i}`).trim()).filter(Boolean);
}

/** Lo último del recorrido: ve el informe y, al volver, la credencial se enciende y le cae la medalla. */
async function badge(shoot) {
  const { chrome, cast, t } = shoot;
  const title = t("insignia.ventana.titulo");
  if (title === "insignia.ventana.titulo") throw new Error("esta copia todavía no tiene los textos de la insignia: hay que traer main antes de grabarla");
  const guest = cast.guest ?? (await alreadyInside(shoot));
  cast.guest = null;
  const [toVote, toReport] = [offers(t("pase.boton.vote")), offers(t("pase.boton.report"))];
  await guest.until(`${toVote} || ${toReport}`, "que el botón ofrezca lo que sigue", 60_000);
  if (await guest.eval(toVote)) await voteUnseen(guest);
  if (await guest.eval(`Boolean(${find('.vote[data-view="up"]')})`)) {
    await sleep(600);
    await shoot.says(guest, ".vote .scene-action .boton", t("muestra.escaner.volver"));
    await guest.tap(".vote .scene-action .boton");
  }
  await guest.until(`Math.abs(${find(".pass")}.getBoundingClientRect().top) < 40 && ${toReport}`, "la credencial otra vez, con el informe por ver", 60_000);
  await sleep(CROSSING_MS);

  // Se enciende cuando está todo hecho, y el auspicio paga solo: se lo espera acá, y no con la cámara prendida
  const known = await asking(guest);
  const isPaid = known("!guide?.sponsor || guide.sponsor.place !== null || guide.sponsor.closed !== null");
  for (const start = Date.now(); !(await guest.eval(isPaid).catch(() => false)); await sleep(ASK_MS)) {
    if (Date.now() - start > BADGE_MS) throw new Error(`el auspicio no contó a esta persona en ${BADGE_MS / 1000} s`);
  }
  await awaitBadge(guest);

  const report = await guest.leaveBy(PASS_BUTTON, "el informe");
  if (!new URL(report.url).pathname.startsWith("/informe/")) throw new Error(`en vez del informe se abrió ${new URL(report.url).pathname}`);
  await sleep(1200);
  // Al volver, los toques de antes ya no son de esta toma
  guest.taps = [];
  guest.pointer = [];
  await shoot.roll(guest);
  await chrome.slow(SLOW_WORLD);
  await report.back();
  await shoot.markWhen("lit", guest, find(".glow[data-lit]"), "que la credencial se encienda", 90_000);
  await shoot.markWhen("falls", guest, find(".seal-show"), "que caiga la medalla", 90_000);
  await shoot.markWhen("hit", guest, `${find(".seal-flash")}?.getAnimations().length > 0`, "que la medalla pegue");
  shoot.facts.medal = await guest.box(".seal-big");
  await guest.until(find(".seal-medal[data-down]"), "que la medalla quede en su esquina");
  shoot.facts.sky = await guest.call(skyOf, ".glow");
  shoot.facts.place = Number(await guest.eval(text(".glow-number")));
  const name = await guest.eval(`[...document.querySelectorAll(".glow-name span")].map((line) => line.textContent.trim()).join(" ")`);
  if (name !== cast.name) throw new Error(`la credencial encendida tenía que decir «${cast.name}» y dice «${name}»`);
  // En el montaje la medalla sale del celular: es este mismo dibujo, con el número de esta persona
  shoot.facts.drawing = await guest.eval(`${find(".seal-medal .medal")}.outerHTML`);
  await shoot.isClean(guest);
  await shoot.cut(guest);
  await chrome.slow(1);

  // Su ventana no se filma: de ahí salen el cielo que va atrás de la medalla, y la prueba de que todo lo que dice el video es así
  await guest.tap(".seal-medal");
  await guest.until(find(".badge-window[open]"), "la ventana de la medalla");
  shoot.facts.deep = await guest.call(skyOf, ".badge-window");
  if (shoot.facts.deep.length < 3) throw new Error("la ventana de la medalla no dice de qué color es su cielo");
  await shoot.says(guest, ".badge-head h2", title);
  await shoot.says(guest, ".badge-earned", t("insignia.ventana.ganada"));
  const engraved = await guest.eval(`${find(".coin-front")}.getAttribute("aria-label")`);
  if (engraved !== t("insignia.medalla", { numero: shoot.facts.place })) throw new Error(`la medalla no es la de la persona ${shoot.facts.place}: dice «${engraved}»`);
  if (!(await guest.eval(`${find(".badge-check a")}.href.includes("stellar")`))) throw new Error("la medalla no dice dónde se la comprueba en Stellar");

  // La caída la dibuja el montaje. De la película son la luz que se prende, y la credencial que cede con el golpe
  const { lit, hit } = shoot.marks;
  shoot.isSmooth("guest", lit + 60, lit + 600);
  shoot.isSmooth("guest", hit + 80, hit + 400, 200);
  await guest.close();
}

// ---------- El taller repetido ----------

/**
 * La gente del taller, dos veces: parada en las monedas de quien auspicia, y de noche, en el informe, con su credencial encendida. Lo
 * primero es una foto, porque ese auspicio ya cerró y no se mueve nada. En el informe las luces se prenden al abrirlo.
 */
async function crowd(shoot) {
  const { chrome, base, lang, t } = shoot;
  shoot.facts = { people: WORKSHOP.people, back: WORKSHOP.back, truth: {} };
  for (const [suffix, view] of [["", WIDE], ["-phone", PHONE]]) {
    const pool = await chrome.page(`pool${suffix}`, view);
    await pool.go(`${base}${WORKSHOP.pool}?lang=${lang}`);
    await pool.until(inSight(".crowd"), "la gente del taller");
    await shoot.says(pool, ".pool-count .big-number .oculto-visual", String(WORKSHOP.people));
    await shoot.says(pool, ".pool-count .big-label", t("pozo.contadas"));
    const sums = await pool.eval(`[...document.querySelectorAll(".pool-sums > div")].map((part) => part.querySelector("dt").textContent + " " + parseInt(part.querySelector("dd b").textContent)).join(", ")`);
    const expected = `${t("pozo.pago")} ${WORKSHOP.people}, ${t("pozo.volvio")} ${WORKSHOP.back}`;
    if (sums !== expected) throw new Error(`el taller tenía que decir «${expected}» y dice «${sums}»`);
    await shoot.isClean(pool);
    await sleep(700);
    // Dónde dice que la gente es inventada y la plata, de prueba: en el montaje se lo ve en grande
    shoot.facts.truth[pool.name] = await pool.box(".truth .scene-note");
    await pool.shot(join(shoot.folder, `${pool.name}.png`), 3);
    await pool.close();

    const report = await chrome.page(`report${suffix}`, view);
    await chrome.slow(FROZEN);
    await report.go(`${base}${WORKSHOP.report}?lang=${lang}`);
    await report.until(inSight(".report .big-number"), "el informe del taller");
    await shoot.says(report, ".report .big-number .oculto-visual", String(WORKSHOP.people));
    await shoot.isClean(report);
    await shoot.roll(report);
    await chrome.slow(SLOW);
    shoot.mark(report.name);
    await chrome.hold(2600);
    shoot.facts.truth[report.name] = await report.box(".truth .scene-note");
    await shoot.cut(report);
    await chrome.slow(1);
    await report.close();
  }
}

// ---------- La pared ----------

/** Más alta que lo que se ve en el video: abajo queda la línea del día, que en el montaje no entra. */
const WALL = { width: 1440, height: 940 };
/** Entre dos cuadros de lo que después se ve muy acelerado alcanza con este rato. */
const LOOSE_FRAMES = 110;
/** Dónde está lo que hay que encuadrar, que es el hueco de la isla, y dónde las fichas, que no tienen que quedar cortadas. */
const LAYOUT = `(() => {
  const boxes = (selector) => [...document.querySelectorAll(selector)].map((element) => element.getBoundingClientRect()).filter(({ width }) => width > 0).map(({ x, y, width, height }) => ({ x, y, width, height }));
  return { hole: boxes(".live-hole")[0], panels: boxes(".live-card, .live-player") };
})()`;

async function wall(shoot) {
  const { chrome, base, lang, t } = shoot;
  const page = await chrome.page("wall", WALL);
  await page.go(`${base}/vivo/${shoot.wall}?dia=1&lang=${lang}`);
  const button = (id) => labelled(".live-player button", t(`mundo.vivo.dia.${id}`));
  await page.until(button("doors"), `el día otra vez de ${shoot.wall}, con gente que entró`, 60_000);
  const world = find('.world[data-engine="on"]');
  await page.until(world, "la isla en tres dimensiones", 60_000);
  await shoot.isClean(page);
  shoot.facts.during = await page.eval(LAYOUT);
  await page.eval(`${button("doors")}.click()`);
  await sleep(200);
  await shoot.roll(page);
  await chrome.slow(SLOW_WORLD);
  shoot.mark("doors");
  await chrome.hold(3400);
  // El resto del día va a su paso, que ya es un día en un minuto. En el montaje se acelera, y lleva su cartel.
  const runsUntil = async (expression, what) => {
    await chrome.slow(1);
    page.reel.closest = LOOSE_FRAMES;
    await page.until(expression, what, 90_000);
    page.reel.closest = undefined;
  };
  const [columns, isOver] = [find(".world-columns"), button("deNuevo")];
  await runsUntil(`${columns} || ${isOver}`, "que cierre la votación o termine el día");
  // Cuando cierra la votación, los votos se acomodan en columnas en el cielo. Tardan unos ocho segundos: también se ve acelerado,
  // pero menos, y por eso el reloj se atrasa solo a la mitad.
  if (await page.eval(`Boolean(${columns})`)) {
    shoot.mark("columns");
    await chrome.slow(2);
    await chrome.hold(8000);
    shoot.mark("lined");
    await runsUntil(isOver, "que termine el día");
  }
  shoot.mark("over");
  await chrome.slow(SLOW_WORLD);
  await chrome.hold(4600);
  if (!(await page.eval(`Boolean(${world})`))) throw new Error("la máquina no llegó a dibujar la isla en tres dimensiones: hay que grabarla con menos cosas abiertas");
  await shoot.isClean(page);
  shoot.facts.over = await page.eval(LAYOUT);
  await shoot.cut(page);
  await chrome.slow(1);
  Object.assign(shoot.facts, { event: shoot.wall, entered: Number(await page.eval(text(".live-total strong"))) });
  await page.close();
}

// ---------- La carrera, en la terminal ----------

/** Corre pnpm race de verdad y anota a qué hora salió cada línea. */
async function race(shoot) {
  const start = Date.now();
  const lines = [];
  const child = spawn("pnpm --silent race", { cwd: APP_DIR, shell: true, stdio: ["ignore", "pipe", "pipe"] });
  let rest = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (chunk) => {
      const parts = (rest + chunk).split(/\r?\n/);
      rest = parts.pop();
      for (const line of parts) lines.push({ t: Date.now() - start, line });
    });
  }
  const code = await new Promise((done) => child.on("close", done));
  const said = lines.map(({ line }) => line).join("\n");
  if (code !== 0) throw new Error(`pnpm race salió con ${code}: ${said.slice(-400)}`);
  if (!/ACCEPTED/.test(said) || !/REFUSED, AlreadyCheckedIn/.test(said) || !/ALL AS EXPECTED/.test(said)) throw new Error(`pnpm race no dijo lo que tenía que decir: ${said}`);
  shoot.facts = { lines, took: Date.now() - start };
}

/**
 * Las tomas. `density` son los píxeles por punto: lo ancho no necesita el doble, y así la máquina llega. `after` es la que deja lista
 * a la persona que sigue: si se graban juntas van en el mismo navegador, y si no, la toma se arregla sola.
 */
export const TAKES = {
  build: { film: (shoot) => build(shoot, { view: WIDE, name: "build", rolls: 3 }), density: 1.5 },
  gate: { film: gate, density: 2 },
  vote: { film: vote, density: 2, after: "gate" },
  badge: { film: badge, density: 2, after: "vote" },
  crowd: { film: crowd, density: 2 },
  wall: { film: wall, density: 1.5 },
  race: { film: race, isShared: true },
  "build-phone": { film: (shoot) => build(shoot, { view: TALL, name: "build-phone", rolls: 2 }), density: 3 },
};
