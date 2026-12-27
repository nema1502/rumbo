// La isla de la portada, viva: tocás un tipo de evento y cae la suya; tocás un lugar y te cuenta qué pasa ahí; y mientras
// nadie toca, la gente cruza el puente de a una y la cuenta sube cuando pasa la puerta. Cada persona es una figura: la que
// espera en el aro es la misma que después está adentro. Al abrir, la isla se presenta sola, una vez.
// El dibujo sale de la app (islas.js e isla.css, que arma app/scripts/isla-portada.mjs), y la caída es solo CSS. Con
// movimiento reducido la isla está entera y quieta, y todo lo demás anda igual. El idioma sigue al lang de <html>.
(() => {
const isla = document.getElementById("isla");
if (!isla || !window.RUMBO_ISLAS) return;

const { RUMBO_ISLAS: ISLAS, RUMBO_LUGARES: CAJAS, RUMBO_CAMINO: CAMINO } = window;
const TEXTOS = {
  es: {
    lugares: "Los lugares de la isla. Se recorren con las flechas",
    llego: "{tipo}: {lugares}. {n} de {cupo} adentro.",
    entro: "Entró una persona. {n} de {cupo} adentro.",
    lleno: "Ya están todos adentro.",
    y: "y",
    hackaton: "Una hackatón de muestra, dibujada como una isla en el espacio. La gente espera alrededor, cruza un puente y entra por la puerta.",
    meetup: "Un meetup de muestra, dibujado como una isla con playa. La gente espera alrededor, cruza un puente y entra por la puerta.",
    taller: "Un taller de muestra, dibujado como una isla con playa. La gente espera alrededor, cruza un puente y entra por la puerta.",
    gate: ["La puerta", "Una lectura y adentro. Tocala y entra alguien."],
    food: ["La comida", "Un almuerzo por persona. Un segundo no pasa."],
    coffee: ["El café", "Lo pone quien auspicia, y ve cuántos se tomaron."],
    shirts: ["Las poleras", "Cada quien retira la suya una vez, y queda anotado."],
    raffle: ["El sorteo", "Participa solo quien de verdad entró."],
    stage: ["El escenario", "Quien habla y quien ayuda también llevan su credencial."],
    vote: ["La votación", "Vota quien entró, una sola vez y en secreto."],
    teams: ["Los equipos", "Armás el tuyo o te sumás con un código."],
    fountain: ["El auspicio", "Paga por cada persona que fue. Lo que sobra vuelve."],
  },
  en: {
    lugares: "The places on the island. Move through them with the arrow keys",
    llego: "{tipo}: {lugares}. {n} of {cupo} inside.",
    entro: "One person came in. {n} of {cupo} inside.",
    lleno: "Everyone is inside.",
    y: "and",
    hackaton: "A sample hackathon, drawn as an island in space. People wait around it, cross a bridge and come in through the gate.",
    meetup: "A sample meetup, drawn as an island with a beach. People wait around it, cross a bridge and come in through the gate.",
    taller: "A sample workshop, drawn as an island with a beach. People wait around it, cross a bridge and come in through the gate.",
    gate: ["The gate", "One scan and they are in. Tap it to let someone in."],
    food: ["The food", "One lunch per person. A second one is refused."],
    coffee: ["The coffee", "The sponsor pays for it, and sees how many were served."],
    shirts: ["The T\u2011shirts", "Everyone picks up theirs once, and it is recorded."],
    raffle: ["The raffle", "Only people who really came in take part."],
    stage: ["The stage", "Speakers and helpers carry a pass too."],
    vote: ["The vote", "Only people who came in can vote: once, and in secret."],
    teams: ["The teams", "Start yours, or join one with a code."],
    fountain: ["The sponsor", "It pays for each person who came. What is left goes back."],
  },
};
const texto = (clave) => TEXTOS[document.documentElement.lang === "en" ? "en" : "es"][clave];
const decir = (clave, huecos) => texto(clave).replace(/\{(\w+)\}/g, (_, nombre) => huecos[nombre]);

const portada = isla.closest(".portada");
const papel = isla.querySelector(".isla-papel");
const hoja = isla.querySelector(".isla-hoja");
const numero = document.getElementById("isla-adentro");
const cupo = document.getElementById("isla-cupo");
const tipos = [...isla.querySelectorAll(".isla-tipos button")];
const quieto = matchMedia("(prefers-reduced-motion: reduce)");

/** Un elemento nuevo, con su clase y sus atributos. */
function crear(etiqueta, clase, atributos = {}) {
  const elemento = document.createElement(etiqueta);
  elemento.className = clase;
  for (const [nombre, valor] of Object.entries(atributos)) elemento.setAttribute(nombre, valor);
  return elemento;
}
const mas = crear("span", "isla-mas", { "aria-hidden": "true" });
mas.textContent = "+1";
const lista = crear("div", "isla-lugares", { role: "toolbar" });
const globo = crear("p", "isla-globo", { "aria-hidden": "true", hidden: "" });
const aviso = crear("p", "oculto-visual", { role: "status" });
papel.append(mas, lista, globo);
isla.append(aviso);

/** Vuelve a correr la animación de una clase. */
function repetir(elemento, clase) {
  elemento.classList.remove(clase);
  void elemento.getBoundingClientRect();
  elemento.classList.add(clase);
}

// La que ya está en la página se guarda tal como llegó, para poder volver a ella.
let dibujo = hoja.querySelector(".isla-dibujo");
ISLAS[dibujo.dataset.tipo] = dibujo.outerHTML;
const piezaDe = (lugar) => dibujo.querySelector(`.isla-lugar[data-lugar="${lugar}"]`);

// ---------- La gente ----------

const VELOCIDAD = 50; // en unidades del dibujo por segundo: el aro entero mide unas 400 de ancho
const CADA = 2300; // cada cuánto sale la próxima, en ms
const APURO = 2.4; // cuántas veces más rápido va quien entra porque tocaste la puerta
const BAJO_EL_CARTEL = CAMINO.puerta - 10;
const PLAZA = CAMINO.puerta - 50; // hasta acá sigue derecho: a los costados están las torres

let adentro = 0;
let esperan = []; // las figuras del aro, primero las que están más cerca del puente
let libres = []; // dónde se para cada quien que entra
let caminatas = new Set();
let reloj = 0;
let aLaVista = false;
let pausado = false;

const hayMovimiento = () => aLaVista && !pausado && !document.hidden && !quieto.matches;
const porCercania = (a, b) => Math.abs(a) - Math.abs(b);

function preparar() {
  adentro = Number(dibujo.dataset.adentro);
  esperan = [...dibujo.querySelectorAll(".isla-espera")].sort((a, b) => porCercania(a.dataset.x, b.dataset.x));
  // Primero se llenan los costados: así nadie camina por encima de quien ya se paró.
  libres = dibujo.dataset.libres.split(",").map((punto) => punto.split(" ").map(Number)).sort((a, b) => porCercania(b[0], a[0]));
  numero.textContent = adentro;
  cupo.textContent = dibujo.dataset.cupo;
}

/** Los puntos del camino hasta la puerta: por el aro hasta el puente, y derecho por el puente. */
function hastaLaPuerta(x, y) {
  const { aro, achata } = CAMINO;
  const angulo = Math.atan2(x, y / achata);
  const pasos = Math.ceil(Math.abs(angulo) / 0.12);
  const curva = Array.from({ length: pasos }, (_, i) => {
    const queda = angulo * (1 - (i + 1) / pasos);
    return [Math.sin(queda) * aro, Math.cos(queda) * aro * achata];
  });
  return [[x, y], ...curva, [0, BAJO_EL_CARTEL]];
}

/** Lo que hay que correr a una figura desde donde nació para que quede en ese punto. */
const correr = ({ dataset }, x, y) => `translate(${(x - dataset.x).toFixed(1)}px, ${(y - dataset.y).toFixed(1)}px)`;

/** Camina por esos puntos, siempre a la misma velocidad. */
async function caminar(persona, puntos, apuro) {
  const hasta = [0];
  for (let i = 1; i < puntos.length; i++) hasta.push(hasta[i - 1] + Math.hypot(puntos[i][0] - puntos[i - 1][0], puntos[i][1] - puntos[i - 1][1]));
  const total = hasta.at(-1);
  const cuadros = puntos.map(([x, y], i) => ({ transform: correr(persona, x, y), offset: hasta[i] / total }));
  const caminata = persona.animate(cuadros, { duration: (total / VELOCIDAD / apuro) * 1000, fill: "forwards" });
  if (!hayMovimiento()) caminata.pause();
  caminatas.add(caminata);
  await caminata.finished;
  caminatas.delete(caminata);
}

/** Entra la próxima persona. Contesta si había alguien esperando. */
function entrar(apuro = 1) {
  const persona = esperan.shift();
  if (!persona) return false;
  const lugar = libres.shift();
  if (quieto.matches) {
    pararse(persona, lugar);
    sumar();
    return true;
  }
  persona.classList.add("anda");
  persona.parentNode.append(persona); // adelante de quienes siguen esperando
  const camino = hastaLaPuerta(Number(persona.dataset.x), Number(persona.dataset.y));
  caminar(persona, camino, apuro)
    .then(() => {
      sumar();
      return caminar(persona, [camino.at(-1), [0, PLAZA], lugar], apuro);
    })
    .then(() => pararse(persona, lugar))
    .catch(() => { /* eligieron otra isla mientras caminaba */ });
  return true;
}

/** Ya llegó: deja la hoja de quienes caminan y queda en la isla, atrás de lo que tiene adelante. */
function pararse(persona, [x, y]) {
  const suelo = dibujo.querySelector(".isla-suelo");
  const parados = [...suelo.children].filter((pieza) => pieza.dataset.y);
  const adelante = parados.find((pieza) => Number(pieza.dataset.y) > y) ?? parados.at(-1).nextSibling;
  for (const caminata of persona.getAnimations()) caminata.cancel();
  persona.setAttribute("class", "isla-persona llego");
  persona.style.transform = correr(persona, x, y);
  persona.dataset.y = y;
  suelo.insertBefore(persona, adelante);
}

function sumar() {
  numero.textContent = ++adentro;
  repetir(numero, "sube");
  repetir(mas, "sube");
  if (faltaPresentar.length && !relojPresentacion) presentar();
}

/** La gente sale de a una mientras la isla se ve, y se queda donde está si no. */
function seguir(espera = CADA) {
  clearTimeout(reloj);
  const anda = hayMovimiento();
  for (const caminata of caminatas) anda ? caminata.play() : caminata.pause();
  if (anda && esperan.length) reloj = setTimeout(() => { entrar(); seguir(); }, espera);
}

// ---------- Los lugares ----------

let contando = null; // el lugar que está contando lo suyo

function ponerLugares() {
  const deIzquierdaADerecha = [...dibujo.querySelectorAll(".isla-lugar")].map((pieza) => pieza.dataset.lugar).sort((a, b) => CAJAS[a][0] - CAJAS[b][0]);
  lista.replaceChildren(...deIzquierdaADerecha.map((lugar) => {
    const boton = crear("button", "", { type: "button", "data-lugar": lugar });
    boton.tabIndex = lugar === "gate" ? 0 : -1;
    ["left", "top", "width", "height"].forEach((lado, i) => { boton.style[lado] = `${CAJAS[lugar][i]}%`; });
    return boton;
  }));
  const [x, y, ancho] = CAJAS.gate;
  mas.style.left = `${x + ancho / 2}%`;
  mas.style.top = `${y}%`;
}

const fraseDe = (lugar) => (lugar === "gate" && !esperan.length ? texto("lleno") : texto(lugar)[1]);

/** El globo de un lugar. Los del fondo cuentan lo suyo por debajo: arriba taparían la cuenta y el título. */
function contar(lugar) {
  const [x, y, ancho, alto] = CAJAS[lugar];
  const vaAbajo = y < 25;
  const nombre = document.createElement("b");
  nombre.textContent = texto(lugar)[0];
  globo.replaceChildren(nombre, fraseDe(lugar));
  globo.classList.toggle("abajo", vaAbajo);
  globo.style.setProperty("--x", `${x + ancho / 2}cqw`);
  globo.style.setProperty("--y", `${vaAbajo ? y + alto : y}%`);
  globo.hidden = false;
  contando = lugar;
}
function callar() {
  globo.hidden = true;
  contando = null;
}
/** El lugar cuenta lo suyo y pega un saltito: así se sabe cuál es. */
function senalar(lugar) {
  contar(lugar);
  repetir(piezaDe(lugar), "salta");
}

// Al abrir, cuando entra la primera persona, el globo pasa por los lugares que nombra la bajada. Una sola vez, y se corta
// apenas alguien toma el mando.
let faltaPresentar = ["gate", "food", "vote", "fountain"];
let relojPresentacion = 0;
function presentar() {
  const lugar = hayMovimiento() && faltaPresentar.shift();
  if (!lugar) return tomarElMando();
  senalar(lugar);
  relojPresentacion = setTimeout(presentar, 3600);
}
/** Se terminó la presentación, o alguien tocó algo y sigue por su cuenta. */
function tomarElMando() {
  clearTimeout(relojPresentacion);
  relojPresentacion = 0;
  faltaPresentar = [];
  callar();
}

const lugarDe = (evento) => evento.target.closest?.(".isla-lugares button")?.dataset.lugar;
lista.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse" || !lugarDe(e)) return;
  tomarElMando();
  senalar(lugarDe(e));
});
papel.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !relojPresentacion) callar(); });
document.addEventListener("pointerdown", (e) => { if (contando && !lugarDe(e)) tomarElMando(); });
lista.addEventListener("click", (e) => {
  const lugar = lugarDe(e);
  if (!lugar) return;
  tomarElMando();
  if (lugar === "gate") aviso.textContent = entrar(APURO) ? decir("entro", { n: cupo.textContent - esperan.length, cupo: cupo.textContent }) : texto("lleno");
  senalar(lugar);
});
// Con el teclado, los lugares son una sola parada del tabulador: adentro se pasa de uno a otro con las flechas.
lista.addEventListener("focusin", (e) => {
  for (const boton of lista.children) boton.tabIndex = boton === e.target ? 0 : -1;
  if (!e.target.matches(":focus-visible")) return;
  tomarElMando();
  senalar(e.target.dataset.lugar);
});
lista.addEventListener("focusout", (e) => { if (!lista.contains(e.relatedTarget)) callar(); });
lista.addEventListener("keydown", (e) => {
  const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (e.key === "Escape") callar();
  if (!paso) return;
  e.preventDefault();
  const botones = [...lista.children];
  botones.at((botones.indexOf(e.target) + paso) % botones.length).focus();
});

// ---------- Elegir otra isla ----------

const CAIDA = 2600; // lo que tarda en estar armada, en ms: recién ahí sale la primera persona

function elegir(tipo) {
  tomarElMando();
  for (const boton of tipos) boton.setAttribute("aria-pressed", String(boton.value === tipo));
  for (const enlace of document.querySelectorAll("a[data-armar]")) enlace.setAttribute("href", `/armar?tipo=${tipo}`);

  for (const caminata of caminatas) caminata.cancel();
  caminatas = new Set();
  const anterior = dibujo;
  hoja.insertAdjacentHTML("beforeend", ISLAS[tipo]);
  dibujo = hoja.lastElementChild;
  portada.dataset.world = dibujo.dataset.world;
  portada.dataset.accent = dibujo.dataset.accent;
  anterior.classList.add("se-va");
  setTimeout(() => anterior.remove(), quieto.matches ? 0 : 400);

  preparar();
  ponerLugares();
  nombrar();
  aviso.textContent = decir("llego", { tipo: tipos.find((boton) => boton.value === tipo).textContent.trim(), lugares: enumerar(), n: adentro, cupo: cupo.textContent });
  seguir(CAIDA);
}

/** Los lugares de la isla en una frase, en el orden en que cayeron. */
function enumerar() {
  const turno = (pieza) => Number(pieza.style.getPropertyValue("--n"));
  const nombres = [...dibujo.querySelectorAll(".isla-lugar")].sort((a, b) => turno(a) - turno(b)).map((pieza) => texto(pieza.dataset.lugar)[0].toLowerCase());
  return `${nombres.slice(0, -1).join(", ")} ${texto("y")} ${nombres.at(-1)}`;
}

/** Todo lo que se lee o se oye, en el idioma de la página. */
function nombrar() {
  hoja.setAttribute("aria-label", texto(dibujo.dataset.tipo));
  lista.setAttribute("aria-label", texto("lugares"));
  for (const boton of lista.children) boton.setAttribute("aria-label", texto(boton.dataset.lugar).join(". "));
  if (contando) contar(contando);
}

isla.querySelector(".isla-tipos").addEventListener("submit", (e) => {
  e.preventDefault();
  elegir(e.submitter.value);
});

// ---------- Cuándo se mueve ----------

preparar();
ponerLugares();
nombrar();
new MutationObserver(nombrar).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
new IntersectionObserver((cambios) => {
  aLaVista = cambios.at(-1).isIntersecting; // si llegan varios juntos, vale el último
  isla.classList.toggle("dormida", !aLaVista);
  seguir();
}, { threshold: 0.25 }).observe(papel);
document.addEventListener("visibilitychange", () => seguir());
document.addEventListener("rumbo:pausa", (e) => { pausado = e.detail; seguir(); });
quieto.addEventListener("change", () => seguir());
})();
