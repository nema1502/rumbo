// La isla de la portada, viva: tocás un tipo de evento y cae la suya, tocás un lugar y te cuenta qué pasa ahí, y mientras nadie toca,
// la gente cruza el puente de a una. El dibujo sale de la app (islas.js e isla.css, que arma app/scripts/isla-portada.mjs), y la
// caída es solo CSS (viaje.css). Con movimiento reducido está entera y quieta, y todo lo demás anda igual.
(() => {
const isla = document.getElementById("isla");
const TEXTOS = {
  es: {
    lugares: "Los lugares de la isla. Se recorren con las flechas",
    llego: "{tipo}: {lugares}. {n} de {cupo} adentro.",
    entro: "Entró alguien. Ya son {n} de {cupo}.",
    lleno: "¡Están todos!",
    y: "y",
    hackaton: "Una hackatón de muestra, dibujada como una isla en el espacio. La gente espera alrededor, cruza un puente y entra por la puerta.",
    meetup: "Un meetup de muestra, dibujado como una isla con playa. La gente espera alrededor, cruza un puente y entra por la puerta.",
    taller: "Un taller de muestra, dibujado como una isla con playa. La gente espera alrededor, cruza un puente y entra por la puerta.",
    gate: ["La puerta", "Un escaneo y adentro. Tocala y entra alguien."],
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
    entro: "Someone came in. That makes {n} of {cupo}.",
    lleno: "Everyone is in!",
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
const pagina = document.documentElement;
const texto = (clave) => TEXTOS[pagina.lang === "en" ? "en" : "es"][clave];
const decir = (clave, huecos) => texto(clave).replace(/\{(\w+)\}/g, (_, nombre) => huecos[nombre]);

const portada = isla.closest(".portada");
const papel = isla.querySelector(".isla-papel");
const hoja = isla.querySelector(".isla-hoja");
const cuenta = isla.querySelector(".isla-cuenta");
const numero = document.getElementById("isla-adentro");
const tipos = [...isla.querySelectorAll(".isla-tipos button")];
const quieto = matchMedia("(prefers-reduced-motion: reduce)");
const conElDedo = matchMedia("(hover: none)");
const barra = document.querySelector('meta[name="theme-color"]'); // la del navegador, en el celular

/** Un elemento nuevo, con su clase y sus atributos. */
function crear(etiqueta, clase, atributos = {}) {
  const elemento = document.createElement(etiqueta);
  elemento.className = clase;
  for (const [nombre, valor] of Object.entries(atributos)) elemento.setAttribute(nombre, valor);
  return elemento;
}
const lista = crear("div", "isla-lugares", { role: "toolbar" });
let globo = crear("p", "isla-globo", { "aria-hidden": "true", hidden: "" });
const aviso = crear("p", "oculto-visual", { role: "status" });
papel.append(lista, globo);
isla.append(aviso);

/** Vuelve a correr la animación de una clase. */
function repetir(elemento, clase) {
  elemento.classList.remove(clase);
  void elemento.getBoundingClientRect();
  elemento.classList.add(clase);
}

// La que ya está en la página se guarda tal como llegó, para poder volver a ella. Las otras se bajan aparte (islas.js).
let dibujo = hoja.querySelector(".isla-dibujo");
const ISLAS = { [dibujo.dataset.tipo]: dibujo.outerHTML };
let pedido;
const bajarLasOtras = () => (pedido ??= new Promise((listo) => {
  const guion = crear("script", "", { src: "islas.js" });
  guion.onload = () => listo(Object.assign(ISLAS, window.RUMBO_ISLAS));
  guion.onerror = () => { pedido = null; listo(); }; // sin señal queda la que está, y se puede volver a probar
  document.head.append(guion);
}));

// Cada dibujo trae sus medidas: dónde está cada lugar, y por dónde camina la gente.
const piezaDe = (lugar) => dibujo.querySelector(`.isla-lugar[data-lugar="${lugar}"]`);
const cajaDe = (lugar) => piezaDe(lugar).dataset.caja.split(" ").map(Number);
const [ARO, ACHATA, PUERTA] = ["aro", "achata", "puerta"].map((dato) => Number(dibujo.dataset[dato]));

// ---------- La gente ----------

const VELOCIDAD = 50; // en unidades del dibujo por segundo: el aro entero mide unas 400 de ancho
const CADA = 2300; // cada cuánto sale la próxima, en ms
const APURO = 2.4; // cuántas veces más rápido va quien entra porque tocaste la puerta
const BAJO_EL_CARTEL = PUERTA - 10;
const PLAZA = PUERTA - 50; // hasta acá sigue derecho: a los costados están las torres

let adentro = 0;
let cupo = 0;
let esperan = []; // las figuras del aro, primero las que están más cerca del puente
let libres = []; // dónde se para cada quien que entra
let caminatas = new Set();
let reloj = 0;
let aLaVista = false;
let pausado = false;

const seMueve = () => !pausado && !quieto.matches;
const hayMovimiento = () => aLaVista && !document.hidden && seMueve();
const porCercania = (a, b) => Math.abs(a) - Math.abs(b);

const TANDAS = [1150, 1300, 1450]; // cuándo cae cada tanda de quienes ya estaban adentro (viaje.css), en ms

/** El número sube con cada tanda de gente que cae sobre la isla. */
function contarTandas() {
  if (!seMueve()) return;
  const deEsta = dibujo;
  numero.textContent = 0;
  TANDAS.forEach((cuando, i) => setTimeout(() => {
    if (deEsta === dibujo) numero.textContent = Math.round((Number(dibujo.dataset.adentro) * (i + 1)) / TANDAS.length);
  }, cuando));
}

function preparar() {
  adentro = Number(dibujo.dataset.adentro);
  cupo = Number(dibujo.dataset.cupo);
  esperan = [...dibujo.querySelectorAll(".isla-espera")].sort((a, b) => porCercania(a.dataset.x, b.dataset.x));
  // Primero se llenan los costados: así nadie camina por encima de quien ya se paró.
  libres = dibujo.dataset.libres.split(",").map((punto) => punto.split(" ").map(Number)).sort((a, b) => porCercania(b[0], a[0]));
  numero.textContent = adentro;
  for (const lugar of isla.querySelectorAll(".isla-cupo")) lugar.textContent = cupo;
  cuenta.classList.remove("llena");
}

/** Los puntos del camino hasta la puerta: por el aro hasta el puente, y derecho por el puente. */
function hastaLaPuerta(x, y) {
  const angulo = Math.atan2(x, y / ACHATA);
  const pasos = Math.ceil(Math.abs(angulo) / 0.12);
  const curva = Array.from({ length: pasos }, (_, i) => {
    const queda = angulo * (1 - (i + 1) / pasos);
    return [Math.sin(queda) * ARO, Math.cos(queda) * ARO * ACHATA];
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
  if (!seMueve()) {
    pararse(persona, lugar);
    sumar();
    return true;
  }
  persona.classList.add("anda");
  persona.parentNode.append(persona); // adelante de quienes siguen esperando
  const camino = hastaLaPuerta(Number(persona.dataset.x), Number(persona.dataset.y));
  caminar(persona, camino, apuro)
    .then(() => {
      persona.classList.add("entro");
      volarHastaLaCuenta();
      pagar();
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

/** Una ficha va de la puerta a la cuenta, y la cuenta sube recién cuando llega. */
function volarHastaLaCuenta() {
  const deEsta = dibujo;
  const [x, y, ancho] = cajaDe("gate");
  const ficha = crear("span", "isla-mas", { "aria-hidden": "true" });
  ficha.textContent = "+1";
  ficha.style.left = `${x + ancho / 2}%`;
  ficha.style.top = `${y}%`;
  papel.append(ficha);
  const [desde, hasta] = [ficha.getBoundingClientRect(), numero.getBoundingClientRect()];
  const [dx, dy] = [hasta.x + hasta.width / 2 - desde.x - desde.width / 2, hasta.y + hasta.height / 2 - desde.y - desde.height / 2];
  const sale = "translate(-50%, -100%)";
  const vuelo = ficha.animate([
    { transform: `${sale} scale(0.2)`, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" },
    { transform: `${sale} translateY(-14px)`, offset: 0.38, easing: "cubic-bezier(0.6, 0, 0.8, 0.4)" },
    { transform: `${sale} translate(${dx}px, ${dy}px) scale(0.8)` },
  ], 780);
  vuelo.finished.then(() => { if (deEsta === dibujo) sumar(); }).finally(() => ficha.remove());
}

/** Quien auspicia paga por esa persona: salta una moneda de la fuente. */
function pagar() {
  if (!piezaDe("fountain")) return;
  const [x, y, ancho] = cajaDe("fountain");
  const moneda = crear("i", "isla-moneda", { "aria-hidden": "true" });
  moneda.style.left = `${x + ancho / 2}%`;
  moneda.style.top = `${y}%`;
  moneda.addEventListener("animationend", () => moneda.remove());
  papel.append(moneda);
}

function sumar() {
  numero.textContent = ++adentro;
  repetir(numero, "sube");
  if (contando === "gate" && !relojPresentacion) {
    yaEntro = true;
    contar("gate");
    callarSolo();
  }
  if (adentro === cupo) setTimeout(festejar, 250);
  else presentar(); // si se había cortado, sigue donde estaba
}

/** La gente sale de a una mientras la isla se ve, y se queda donde está si no. */
function seguir(espera = CADA) {
  clearTimeout(reloj);
  const anda = hayMovimiento();
  for (const caminata of caminatas) anda ? caminata.play() : caminata.pause();
  if (anda && esperan.length) reloj = setTimeout(() => { entrar(); seguir(); }, espera);
  if (!anda) descansar();
}

// ---------- Cuando entraron todos ----------

const PAPELITOS = 36;
const COLORES = ["#e8541e", "#f5c451", "#12806c", "#84b3f7", "#f7a0c1", "#fbf6ec"];
const FESTEJO = 5200; // lo que dura, en ms, antes de que vuelva a empezar

function festejar() {
  terminarPresentacion();
  aviso.textContent = texto("lleno");
  cuenta.classList.add("llena");
  contar("stage", texto("lleno"), "");
  if (!hayMovimiento()) return;
  dibujo.querySelectorAll(".isla-lugar").forEach((pieza, i) => setTimeout(repetir, i * 90, pieza, "salta"));
  const [x, y, ancho] = cajaDe("stage");
  for (let i = 0; i < PAPELITOS; i++) {
    const papelito = crear("i", "isla-papelito");
    Object.assign(papelito.style, { left: `${x + ancho / 2}%`, top: `${y + 6}%`, background: COLORES[i % COLORES.length] });
    papel.append(papelito);
    const lado = ((i * 137.5) % 100) / 50 - 1; // de -1 a 1, bien repartidos
    const [lejos, alto, giro] = [lado * papel.clientWidth * 0.42, -papel.clientHeight * (0.22 + ((i * 61) % 100) / 420), lado * 900];
    papelito.animate([
      { transform: "none", easing: "cubic-bezier(0.1, 0.7, 0.3, 1)" },
      { transform: `translate(${lejos * 0.7}px, ${alto}px) rotate(${giro / 2}deg)`, offset: 0.3, easing: "cubic-bezier(0.5, 0, 0.8, 0.7)" },
      { transform: `translate(${lejos}px, ${papel.clientHeight * 0.55}px) rotate(${giro}deg)`, opacity: 0 },
    ], { duration: 1900 + (i % 7) * 120, delay: (i % 5) * 60, fill: "both" }).finished.finally(() => papelito.remove());
  }
  // Se va la gente y llega otra: vuelve a caer la misma isla, con los lugares que tenía al principio.
  const deEsta = dibujo;
  setTimeout(() => { if (deEsta === dibujo && hayMovimiento()) poner(dibujo.dataset.tipo); }, FESTEJO);
}

// ---------- Los lugares ----------

let contando = null; // el lugar que está contando lo suyo
let seCalla = 0;

function ponerLugares() {
  const deIzquierdaADerecha = [...dibujo.querySelectorAll(".isla-lugar")].map((pieza) => pieza.dataset.lugar).sort((a, b) => cajaDe(a)[0] - cajaDe(b)[0]);
  lista.replaceChildren(...deIzquierdaADerecha.map((lugar) => {
    const boton = crear("button", "", { type: "button", "data-lugar": lugar });
    boton.tabIndex = lugar === "gate" ? 0 : -1;
    const [x, y, ancho, alto] = cajaDe(lugar);
    // La puerta se toca también en el puente, que es donde está la fila.
    Object.assign(boton.style, { left: `${x}%`, top: `${y}%`, width: `${ancho}%`, height: `${lugar === "gate" ? 91 - y : alto}%` });
    return boton;
  }));
}

/** Lo que dice un lugar. La puerta, cuando pasó quien hiciste entrar, contesta con la cuenta. */
let yaEntro = false;
function fraseDe(lugar) {
  if (lugar !== "gate" || !yaEntro) return texto(lugar)[1];
  return adentro === cupo ? texto("lleno") : decir("entro", { n: adentro, cupo });
}

/** El globo de un lugar. El de la puerta va al costado, para no tapar a quien entra. */
function contar(lugar, titulo = texto(lugar)[0], frase = fraseDe(lugar)) {
  const [x, y, ancho, alto] = cajaDe(lugar);
  const lado = lugar === "gate" ? "costado" : y < 35 ? "abajo" : "arriba";
  if (lugar !== contando) {
    // Uno nuevo por lugar: si fuera el mismo, para el navegador la página habría pegado un salto.
    const otro = globo.cloneNode();
    globo.replaceWith(otro);
    globo = otro;
  }
  const nombre = document.createElement("b");
  nombre.textContent = titulo;
  globo.replaceChildren(nombre, frase);
  globo.dataset.lado = lado;
  globo.style.setProperty("--x", `${lado === "costado" ? x : x + ancho / 2}cqw`);
  globo.style.setProperty("--y", `${{ costado: y + alto * 0.55, abajo: y + alto, arriba: y }[lado]}%`);
  globo.hidden = false;
  contando = lugar;
}
function callar() {
  clearTimeout(seCalla);
  globo.hidden = true;
  contando = null;
}
/** Con el dedo nada avisa que ya se leyó: el globo se va solo. */
function callarSolo() {
  clearTimeout(seCalla);
  if (conElDedo.matches) seCalla = setTimeout(callar, 4000);
}
/** El lugar cuenta lo suyo y pega un saltito: así se sabe cuál es. */
function senalar(lugar) {
  clearTimeout(seCalla);
  contar(lugar);
  repetir(piezaDe(lugar), "salta");
}

// Mientras nadie toque un lugar, el globo recorre lo que pasa en el día. Empieza apenas la isla terminó de caer, y sigue donde estaba
// si se baja la página y se vuelve.
const PRESENTA = ["gate", "food", "fountain", "vote"];
const CADA_GLOBO = 2900;
let falta = [...PRESENTA];
let relojPresentacion = 0;
let relojInicio = 0;

/** La isla está cayendo: cuando termine, empieza a contar. */
function presentarAlCaer() {
  clearTimeout(relojInicio);
  relojInicio = setTimeout(presentar, CAIDA);
}

function presentar() {
  if (relojPresentacion || !hayMovimiento()) return;
  const lugar = falta.find(piezaDe);
  falta = falta.slice(falta.indexOf(lugar) + 1);
  if (!lugar) return;
  senalar(lugar);
  relojPresentacion = setTimeout(() => { relojPresentacion = 0; callar(); presentar(); }, CADA_GLOBO);
}
/** Se dejó de ver: el que estaba contando empieza de nuevo cuando se vuelva. */
function descansar() {
  if (!relojPresentacion) return;
  clearTimeout(relojPresentacion);
  relojPresentacion = 0;
  falta.unshift(contando);
  callar();
}
/** Alguien tocó un lugar, y sigue por su cuenta. */
function terminarPresentacion() {
  clearTimeout(relojPresentacion);
  relojPresentacion = 0;
  falta = [];
  callar();
}

const lugarDe = (evento) => evento.target.closest?.(".isla-lugares button")?.dataset.lugar;
lista.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse" || !lugarDe(e)) return;
  terminarPresentacion();
  senalar(lugarDe(e));
});
papel.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !relojPresentacion) callar(); });
document.addEventListener("pointerdown", (e) => { if (contando && !relojPresentacion && !lugarDe(e)) callar(); });
lista.addEventListener("click", (e) => {
  const lugar = lugarDe(e);
  if (!lugar) return;
  terminarPresentacion();
  if (lugar === "gate") {
    entrar(APURO);
    aviso.textContent = esperan.length ? decir("entro", { n: cupo - esperan.length, cupo }) : texto("lleno");
  }
  senalar(lugar);
  callarSolo();
});
// Con el teclado, los lugares son una sola parada del tabulador: adentro se pasa de uno a otro con las flechas.
lista.addEventListener("focusin", (e) => {
  for (const boton of lista.children) boton.tabIndex = boton === e.target ? 0 : -1;
  if (!e.target.matches(":focus-visible")) return;
  terminarPresentacion();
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

const CAIDA = 2600; // lo que tarda en estar armada, en ms: recién ahí sale la primera persona, y empieza la presentación

/** Cambia la isla que se ve, con su cielo, su color, sus lugares y su gente. */
function poner(tipo) {
  terminarPresentacion();
  for (const caminata of caminatas) caminata.cancel();
  caminatas = new Set();
  for (const suelta of papel.querySelectorAll(".isla-mas, .isla-moneda, .isla-papelito")) suelta.remove();
  yaEntro = false;
  hoja.innerHTML = ISLAS[tipo];
  dibujo = hoja.firstElementChild;
  dibujo.classList.add("cae");
  portada.dataset.world = dibujo.dataset.world;
  portada.dataset.accent = dibujo.dataset.accent;
  barra.content = getComputedStyle(portada).backgroundColor;
  falta = [...PRESENTA];
  preparar();
  contarTandas();
  ponerLugares();
  nombrar();
  seguir(CAIDA);
  presentarAlCaer();
}

/** El cielo nuevo se abre en un círculo desde el botón que se tocó. */
function abrirDesde(boton, cambiar) {
  if (!document.startViewTransition || !hayMovimiento()) return cambiar();
  const { x, y, width, height } = boton.getBoundingClientRect();
  const [cx, cy] = [x + width / 2, y + height / 2];
  pagina.style.setProperty("--ola", `${Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy))}px at ${cx}px ${cy}px`);
  pagina.style.setProperty("--ola-nace", `0px at ${cx}px ${cy}px`);
  pagina.classList.add("cambia-de-mundo");
  document.startViewTransition(cambiar).finished.finally(() => pagina.classList.remove("cambia-de-mundo"));
}

/** Dónde más se la ve: de día cuando se lee la credencial, de noche cuando se vota y, al final, sin armar. */
const SUS_ISLAS = [[".lectura-isla", ""], [".voto-isla", "-noche"], [".final-isla img", "-por-armar"]];

async function elegir(boton) {
  const { value: tipo } = boton;
  for (const otro of tipos) otro.setAttribute("aria-pressed", String(otro === boton));
  // Lo elegido viaja con la persona: los botones de armar dicen qué van a armar y llevan ahí, y en las demás escenas está su isla.
  for (const [lugar, cual] of SUS_ISLAS) document.querySelector(lugar).src = `assets/viaje/isla-${tipo}${cual}.svg`;
  for (const enlace of document.querySelectorAll("a[data-armar]")) enlace.setAttribute("href", `/armar?tipo=${tipo}`);
  for (const nombre of document.querySelectorAll("[data-tipo]:is(span)")) nombre.textContent = nombreDe(boton, nombre.closest("[lang]").lang).toLowerCase();
  if (!ISLAS[tipo]) await bajarLasOtras();
  if (!ISLAS[tipo] || boton.getAttribute("aria-pressed") !== "true") return; // no llegó, o mientras tanto eligió otra
  abrirDesde(boton, () => {
    poner(tipo);
    aviso.textContent = decir("llego", { tipo: nombreDe(boton, pagina.lang), lugares: enumerar(), n: adentro, cupo });
  });
}
const nombreDe = (boton, lang) => boton.querySelector(`[lang="${lang}"]`).textContent;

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
  elegir(e.submitter);
});

// ---------- Cuándo se mueve ----------

preparar();
ponerLugares();
nombrar();
// Sin movimiento no hay presentación: queda abierto el globo de la puerta, que es el que invita a tocar.
if (quieto.matches) contar("gate");

new MutationObserver(nombrar).observe(pagina, { attributes: true, attributeFilter: ["lang"] });
document.addEventListener("visibilitychange", () => seguir());
document.addEventListener("rumbo:pausa", (e) => { pausado = e.detail; seguir(); });
quieto.addEventListener("change", () => seguir());

const cuadro = () => new Promise(requestAnimationFrame);

/**
 * La placa de video prepara cada tipo de degradado la primera vez que lo pinta, y ese rato (hasta dos décimas) no se mueve nada: se
 * trababa el amanecer. Se los hace preparar acá, en siete puntitos y antes de que caiga la isla.
 */
async function prepararLosCielos() {
  const muestras = crear("div", "muestras", { "aria-hidden": "true" });
  for (let i = 0; i < 7; i++) muestras.append(crear("i", ""));
  portada.append(muestras);
  for (let i = 0; i < 4; i++) await cuadro(); // el cuarto cuadro recién sale cuando esos ya se pintaron
  muestras.remove();
}

// La isla cae cuando la página terminó de armarse, así no se ve a saltos. Con una red lenta no espera más.
let cayo = false;
async function caer() {
  if (cayo) return;
  cayo = true;
  if (!quieto.matches) await prepararLosCielos();
  contarTandas();
  dibujo.classList.add("cae");
  presentarAlCaer();
  setTimeout(bajarLasOtras, CAIDA); // para que ya estén cuando se toque un tipo
  new IntersectionObserver((cambios) => {
    aLaVista = cambios.at(-1).isIntersecting; // si llegan varios juntos, vale el último
    isla.classList.toggle("dormida", !aLaVista);
    seguir(adentro === Number(dibujo.dataset.adentro) ? CAIDA : CADA);
  }, { threshold: 0.25 }).observe(papel);
}
if (document.readyState === "complete") caer();
else addEventListener("load", caer);
setTimeout(caer, 1500);
})();
