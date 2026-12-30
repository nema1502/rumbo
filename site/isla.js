// La isla de la portada, viva: tocás una de las que están a lo lejos y viajás ahí, tocás un lugar y te cuenta qué pasa, y mientras nadie
// toca, la gente entra de a una y la aguja muestra de qué se trata. El dibujo sale de la app (app/scripts/isla-portada.mjs) y la caída es
// solo CSS (viaje.css). Con movimiento reducido está entera y quieta, y todo lo demás anda igual.
(() => {
const pagina = document.documentElement;
if (!("replaceChildren" in pagina)) return; // un navegador de antes de 2020: la isla queda entera y quieta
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
    coffee: ["The coffee", "On the sponsor, who sees the count."],
    shirts: ["The T\u2011shirts", "Everyone picks up theirs once, and it is recorded."],
    raffle: ["The raffle", "Only people who really came in take part."],
    stage: ["The stage", "Speakers and helpers carry a pass too."],
    vote: ["The vote", "Only people who came in can vote: once, and in secret."],
    teams: ["The teams", "Start yours, or join one with a code."],
    fountain: ["The sponsor", "Pays per person who came. The rest goes back."],
  },
};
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
const aguja = crear("span", "aguja", { "aria-hidden": "true", hidden: "" });
aguja.innerHTML = '<svg viewBox="-12 -47 24 49"><path d="M0-45-8.5-23H8.5Z" fill="#fbf6ec"/><path d="M0 0-8.5-23H8.5Z" fill="#e8541e"/></svg>';
papel.append(lista, globo);
isla.append(aviso);
portada.append(aguja);

/** Vuelve a correr la animación de una clase. */
function repetir(elemento, clase) {
  elemento.classList.remove(clase);
  void elemento.getBoundingClientRect();
  elemento.classList.add(clase);
}

// La que ya está en la página se guarda tal como llegó, para poder volver a ella. Las otras (islas.js), recién si alguien se acerca.
let dibujo = hoja.querySelector(".isla-dibujo");
const ISLAS = { [dibujo.dataset.tipo]: dibujo.outerHTML };
let pedido;
const bajarLasOtras = () => (pedido = pedido || new Promise((listo) => {
  const guion = crear("script", "", { src: "islas.js" });
  guion.onload = () => listo(Object.assign(ISLAS, window.RUMBO_ISLAS));
  guion.onerror = () => { pedido = null; listo(); }; // sin señal queda la que está, y se puede volver a probar
  document.head.append(guion);
}));
for (const senia of ["pointerover", "touchstart", "focusin"]) isla.addEventListener(senia, bajarLasOtras, { once: true, passive: true });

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
let pausado = pagina.classList.contains("pausado");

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
  const total = hasta[hasta.length - 1];
  const cuadros = puntos.map(([x, y], i) => ({ transform: correr(persona, x, y), offset: hasta[i] / total }));
  const caminata = persona.animate(cuadros, { duration: (total / VELOCIDAD / apuro) * 1000, fill: "forwards" });
  if (!hayMovimiento()) caminata.pause();
  caminatas.add(caminata);
  await caminata.finished;
  caminatas.delete(caminata);
}

/** Entra la próxima persona. A quien hiciste pasar vos, que va más rápido, le contesta toda la isla. */
function entrar(porVos = false) {
  const persona = esperan.shift();
  if (!persona) return;
  const lugar = libres.shift();
  const apuro = porVos ? APURO : 1;
  if (!seMueve()) {
    pararse(persona, lugar);
    sumar();
    if (porVos) contestar();
    return;
  }
  persona.classList.add("anda");
  persona.parentNode.append(persona); // adelante de quienes siguen esperando
  const camino = hastaLaPuerta(Number(persona.dataset.x), Number(persona.dataset.y));
  caminar(persona, camino, apuro)
    .then(() => {
      persona.classList.add("entro");
      volarHastaLaCuenta(porVos ? 3 * ENTRE_RESPUESTAS - VUELA : 0);
      if (porVos) contestar();
      else pagar();
      return caminar(persona, [camino[camino.length - 1], [0, PLAZA], lugar], apuro);
    })
    .then(() => pararse(persona, lugar))
    .catch(() => { /* eligieron otra isla mientras caminaba */ });
}

/** Ya llegó: deja la hoja de quienes caminan y queda en la isla, atrás de lo que tiene adelante. */
function pararse(persona, [x, y]) {
  const suelo = dibujo.querySelector(".isla-suelo");
  const parados = [...suelo.children].filter((pieza) => pieza.dataset.y);
  const adelante = parados.find((pieza) => Number(pieza.dataset.y) > y) ?? parados[parados.length - 1].nextSibling;
  for (const caminata of persona.getAnimations()) caminata.cancel();
  persona.setAttribute("class", "isla-persona llego");
  persona.style.transform = correr(persona, x, y);
  persona.dataset.y = y;
  suelo.insertBefore(persona, adelante);
}

const VUELA = 780; // lo que tarda la ficha, en ms

/** Una ficha va de la puerta a la cuenta, y la cuenta sube recién cuando llega. Si la isla está contestando, sale al final. */
function volarHastaLaCuenta(espera) {
  const deEsta = dibujo;
  const [x, y, ancho] = cajaDe("gate");
  const ficha = crear("span", "isla-mas", { "aria-hidden": "true" });
  ficha.textContent = "+1";
  ficha.style.left = `${x + ancho / 2}%`;
  ficha.style.top = `${y}%`;
  papel.append(ficha);
  const [desde, hasta] = [ficha.getBoundingClientRect(), numero.getBoundingClientRect()];
  const [dx, dy] = [hasta.x + hasta.width / 2 - desde.x - desde.width / 2, hasta.y + hasta.height / 2 - desde.y - desde.height / 2];
  const [dura, asoma] = [VUELA + espera, VUELA * 0.38];
  const parada = "translate(-50%, -100%)"; // arriba de la puerta
  const vuelo = ficha.animate([
    { transform: `${parada} scale(0.2)`, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" },
    { transform: `${parada} translateY(-14px)`, offset: asoma / dura },
    { transform: `${parada} translateY(-14px)`, offset: (asoma + espera) / dura, easing: "cubic-bezier(0.6, 0, 0.8, 0.4)" },
    { transform: `${parada} translate(${dx + desde.width / 2}px, ${dy + desde.height}px) scale(0.8)` }, // justo sobre el número
  ], dura);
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

const ENTRE_RESPUESTAS = 380, SE_APAGAN = 900; // en ms
let respuestas = []; // los relojes de lo que falta contestar
let relojRespuestas = 0; // el que apaga todo
let contestado = []; // los pedazos de la frase que ya encendió

/** Una entrada hace todo lo que la frase dice, una cosa atrás de la otra: su almuerzo, lo que paga el auspicio y, con la ficha, la cuenta. */
function contestar() {
  const cada = seMueve() ? ENTRE_RESPUESTAS : 0;
  respuestas.push(...PASOS.slice(0, -1).map((cual, i) => setTimeout(() => {
    contestado.push(cual);
    alumbrar();
    if (cual === "food" || cual === "fountain") repetir(piezaDe(lugarDelPaso(cual)), "salta");
    if (cual === "fountain" && seMueve()) pagar();
  }, i * cada)));
  // Si hiciste pasar a varias personas, la frase queda encendida hasta la última
  clearTimeout(relojRespuestas);
  relojRespuestas = setTimeout(callarRespuestas, 3 * cada + SE_APAGAN);
}
function callarRespuestas() {
  for (const suyo of [relojRespuestas, ...respuestas]) clearTimeout(suyo);
  respuestas = [];
  contestado = [];
  alumbrar();
}

function sumar() {
  numero.textContent = ++adentro;
  repetir(numero, "sube");
  if (contando === "gate") {
    yaEntro = true;
    contar("gate");
    callarSolo();
  }
  if (adentro === cupo) setTimeout(festejar, 250);
}

/** La gente sale de a una mientras la isla se ve, y se queda donde está si no. */
function seguir(espera = CADA) {
  clearTimeout(reloj);
  const anda = hayMovimiento();
  portada.classList.toggle("dormida", !anda);
  for (const caminata of caminatas) anda ? caminata.play() : caminata.pause();
  if (anda && esperan.length) reloj = setTimeout(() => { entrar(); seguir(); }, espera);
  if (espera === CAIDA) asentada = performance.now() + CAIDA;
  if (anda) presentarEn(600); // si se había cortado, sigue donde estaba
  else if (!quieto.matches) guardarAguja();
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
  if (lugar !== contando) {
    // Uno nuevo por lugar: si fuera el mismo, para el navegador la página habría pegado un salto.
    const otro = globo.cloneNode();
    globo.replaceWith(otro);
    globo = otro;
  }
  const nombre = document.createElement("b");
  nombre.textContent = titulo;
  globo.replaceChildren(nombre, frase);
  globo.hidden = false;
  contando = lugar;
  alumbrar();
  acomodar();
}

const AIRE = 8, PUNTA = 10; // entre el globo y el borde de la pantalla o un botón, y lo que asoma su punta
const acotar = (minimo, valor, maximo) => Math.max(minimo, Math.min(valor, maximo));

/** Pone el globo al lado de su lugar, entero en la pantalla y sin tapar ningún botón. Si se corre, su punta sigue marcando el lugar. */
function acomodar() {
  const hojaEnPantalla = papel.getBoundingClientRect(); // todo se mide desde su esquina
  const [x, y, ancho, alto] = cajaDe(contando).map((parte, i) => (parte / 100) * (i % 2 ? hojaEnPantalla.height : hojaEnPantalla.width));
  const lado = contando === "gate" ? "costado" : y < hojaEnPantalla.height * 0.35 ? "abajo" : "arriba";
  globo.dataset.lado = lado;
  globo.style.maxWidth = lado === "costado" ? `min(11rem, ${hojaEnPantalla.left + x - PUNTA - AIRE}px)` : "";
  const [w, h] = [globo.offsetWidth, globo.offsetHeight];
  const izquierda = lado === "costado" ? x - PUNTA - w : acotar(AIRE - hojaEnPantalla.left, x + ancho / 2 - w / 2, pagina.clientWidth - hojaEnPantalla.left - AIRE - w);
  const queda = { costado: y + alto * 0.55 - h / 2, abajo: y + alto + 6, arriba: y - PUNTA - h }[lado];
  // Los botones que tiene debajo le ponen piso: las islas a lo lejos y los dos de empezar. Y la cuenta, que es de lo que habla, techo
  const enSuColumna = (r) => r.width && Math.abs(r.x + r.width / 2 - hojaEnPantalla.left - izquierda - w / 2) < (r.width + w) / 2 + AIRE;
  const pisos = [...portada.querySelectorAll(".isla-tipos button, .cta a")].map((boton) => boton.getBoundingClientRect()).filter(enSuColumna).map((r) => r.top - AIRE - h);
  const techos = [cuenta.getBoundingClientRect()].filter(enSuColumna).map((r) => r.bottom);
  const arriba = Math.max(Math.min(queda + hojaEnPantalla.top, ...pisos), ...techos) - hojaEnPantalla.top;
  globo.style.left = `${izquierda}px`;
  globo.style.top = `${arriba}px`;
  globo.style.setProperty("--punta", `${lado === "costado" ? acotar(16, queda + h / 2 - arriba, h - 9) : acotar(20, x + ancho / 2 - izquierda, w - 20)}px`);
}
function callar() {
  clearTimeout(seCalla);
  globo.hidden = true;
  contando = null;
  alumbrar();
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

// ---------- La aguja ----------

// Mientras nadie toque la isla, la aguja de la brújula va adonde pasa cada cosa y enciende lo que la frase dice de ella. Termina
// adentro del botón de probar. Empieza apenas la isla terminó de caer, y sigue donde estaba si se baja la página y se vuelve.
const PASOS = ["gate", "food", "fountain", "stellar", "jugar"];
const CADA_PASO = 1500;
const VUELO = 640; // lo que tarda en llegar, en ms
const probar = portada.querySelector(".jugar");
const sello = portada.querySelector(".sello-stellar");
const linea = portada.querySelector(".portada-linea");
const pedazos = [...portada.querySelectorAll("[data-paso]")];
let paso = 0;
let relojPaso = 0;
let relojInicio = 0;
let asentada = 0; // cuándo termina de caer la isla, en ms desde que abrió la página
let clavada = null; // dónde quedó la aguja: de ahí sale al próximo
let senala = null; // el paso que está señalando

/** Donde no hay fuente, lo que paga quien auspicia es el café. */
const lugarDelPaso = (cual) => (cual === "fountain" && !piezaDe(cual) ? "coffee" : cual);

/** De la frase se enciende lo que señala la aguja, lo que está contando el globo y lo que contestó la isla. */
function alumbrar() {
  for (const pedazo of pedazos) {
    const cual = pedazo.dataset.paso;
    pedazo.classList.toggle("suena", cual === senala || lugarDelPaso(cual) === contando || contestado.includes(cual));
  }
}

/** Dónde se clava en cada paso, desde la esquina de la portada: la punta, para qué lado mira y de qué tamaño. */
function blanco(cual) {
  const base = portada.getBoundingClientRect();
  const { left, right, top, width, height } = ({ stellar: sello, jugar: probar.firstElementChild }[cual] ?? papel).getBoundingClientRect();
  const enElMedio = top + height / 2 - base.top;
  if (cual === "jugar") return { x: left + width * 0.66 - base.left, y: enElMedio, giro: -90, tamanio: 0.35 }; // queda adentro del botón
  if (cual === "stellar") {
    const largo = aguja.firstChild.clientHeight + 24;
    if (left < largo && pagina.clientWidth - right > largo) return { x: right + 10 - base.left, y: enElMedio, giro: 90 };
    return { x: left - 8 - base.left, y: enElMedio, giro: -90, tamanio: acotar(0.5, left / largo, 1) }; // en un celular se achica hasta entrar
  }
  const [x, y, ancho, alto] = cajaDe(lugarDelPaso(cual));
  const enElPapel = (px, py, giro) => ({ x: left + (px / 100) * width - base.left, y: top + (py / 100) * height - base.top, giro });
  // A la puerta la señala desde el costado: arriba está la fuente, y por el medio pasa la gente
  return cual === "gate" ? enElPapel(x - 1, y + alto * 0.55, -90) : enElPapel(x + ancho / 2, y - 1, 0);
}
const enElAire = ({ x, y, giro, tamanio = 1 }) => `translate(${x}px, ${y}px) rotate(${giro}deg) scale(${tamanio})`;

/** Va volando hasta ahí. La primera vez aparece. */
function volar(cual) {
  const va = blanco(cual);
  const sale = clavada ?? (va.giro ? { ...va, x: va.x - 90 } : { ...va, y: va.y - 90 });
  aguja.hidden = false;
  aguja.animate([
    { transform: enElAire(sale), opacity: clavada ? 1 : 0, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
    { transform: enElAire(va), opacity: 1 },
  ], { duration: VUELO, fill: "forwards" });
  clavada = va;
}
function guardarAguja() {
  clearTimeout(relojPaso);
  relojPaso = 0;
  aguja.hidden = true;
  clavada = senala = null;
  alumbrar();
}

function presentarEn(ms) {
  clearTimeout(relojInicio);
  relojInicio = setTimeout(presentar, ms);
}
/** Sin movimiento, la aguja queda clavada en la puerta: es la que invita a tocar. */
function clavarEnLaPuerta() {
  if (!quieto.matches || paso) return;
  aguja.hidden = false;
  aguja.style.transform = enElAire(blanco("gate"));
}
function presentar() {
  if (relojPaso || paso >= PASOS.length || contando || !hayMovimiento()) return;
  const falta = asentada - performance.now();
  if (falta > 0) return presentarEn(falta);
  const cual = PASOS[paso];
  volar(cual);
  // Lo que señala contesta cuando ella llega
  relojPaso = setTimeout(() => {
    senala = cual;
    alumbrar();
    if (cual === "jugar") {
      paso++;
      guardarAguja();
      repetir(probar, "late");
      return;
    }
    if (cual === "stellar") repetir(numero, "sube");
    else repetir(piezaDe(lugarDelPaso(cual)), "salta");
    if (cual === "fountain") pagar();
    relojPaso = setTimeout(() => {
      paso++;
      relojPaso = 0;
      presentar();
    }, CADA_PASO - VUELO);
  }, VUELO * 0.8);
}
/** Alguien tocó un lugar, y sigue por su cuenta. */
function terminarPresentacion() {
  clearTimeout(relojInicio);
  paso = PASOS.length;
  guardarAguja();
  callar();
}

/** El lugar que se tocó: en la isla, o en el pedazo de la frase que habla de él. */
const lugarDe = ({ target }) => target.closest?.(".isla-lugares button")?.dataset.lugar ?? lugarDelPaso(target.closest?.(".portada-linea [data-paso]")?.dataset.paso);
lista.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse" || !lugarDe(e)) return;
  terminarPresentacion();
  senalar(lugarDe(e));
});
papel.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") callar(); });
document.addEventListener("pointerdown", (e) => { if (contando && !lugarDe(e)) callar(); });
for (const donde of [lista, linea]) donde.addEventListener("click", (e) => {
  const lugar = lugarDe(e);
  if (!lugar) return;
  terminarPresentacion();
  if (lugar === "gate") {
    entrar(true);
    aviso.textContent = esperan.length ? decir("entro", { n: cupo - esperan.length, cupo }) : texto("lleno");
  }
  senalar(lugar);
  callarSolo();
});
// Con el teclado, los lugares son una sola parada del tabulador: adentro se pasa de uno a otro con las flechas.
lista.addEventListener("focusin", (e) => {
  for (const boton of lista.children) boton.tabIndex = boton === e.target ? 0 : -1;
  // Si no conoce el selector, falla en vez de decir que no. Es un Safari, y ahí un toque no da el foco: vino con el teclado
  try { if (!e.target.matches(":focus-visible")) return; } catch { /* sigue */ }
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
  botones[(botones.indexOf(e.target) + paso + botones.length) % botones.length].focus();
});

// ---------- Elegir otra isla ----------

const CAIDA = 2600; // lo que tarda en estar armada, en ms: recién ahí sale la primera persona, y empieza la presentación

/** Cambia la isla que se ve, con su cielo, su color, sus lugares y su gente. */
function poner(tipo) {
  callarRespuestas();
  terminarPresentacion();
  for (const caminata of caminatas) caminata.cancel();
  caminatas = new Set();
  for (const suelta of papel.querySelectorAll(".isla-mas, .isla-moneda, .isla-papelito")) suelta.remove();
  yaEntro = false;
  hoja.innerHTML = ISLAS[tipo];
  dibujo = hoja.firstElementChild;
  dibujo.classList.add("cae");
  pagina.dataset.mundo = portada.dataset.world = dibujo.dataset.world;
  portada.dataset.accent = dibujo.dataset.accent;
  barra.content = getComputedStyle(portada).backgroundColor;
  paso = 0;
  preparar();
  contarTandas();
  ponerLugares();
  nombrar();
  seguir(CAIDA);
  clavarEnLaPuerta();
}

/** El cielo nuevo se abre en un círculo desde la isla que se tocó, a lo lejos. */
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
  const tipo = encodeURIComponent(boton.value); // va adentro de direcciones
  const deja = tipos.find((otro) => otro.getAttribute("aria-pressed") === "true");
  if (boton === deja) return;
  for (const otro of tipos) otro.classList.toggle("viaja", otro === boton); // contesta en el acto, aunque la otra todavía se esté bajando
  if (!ISLAS[tipo]) await bajarLasOtras();
  if (!boton.classList.contains("viaja")) return; // mientras tanto eligió otra
  boton.classList.remove("viaja");
  if (!ISLAS[tipo]) return; // no llegó: se puede volver a probar
  const tieneElFoco = document.activeElement === boton;
  abrirDesde(boton, () => {
    // La que se deja queda a lo lejos, en el lugar de la que se tocó
    deja.dataset.lado = boton.dataset.lado;
    delete boton.dataset.lado;
    for (const otro of tipos) otro.setAttribute("aria-pressed", String(otro === boton));
    if (tieneElFoco) deja.focus({ preventScroll: true });
    // Lo elegido viaja con la persona: los botones de armar dicen qué van a armar y llevan ahí, y en las demás escenas está su isla.
    for (const [lugar, cual] of SUS_ISLAS) document.querySelector(lugar).src = `assets/viaje/isla-${tipo}${cual}.svg`;
    for (const enlace of document.querySelectorAll("a[data-armar]")) enlace.setAttribute("href", `/armar?tipo=${tipo}`);
    for (const nombre of document.querySelectorAll("span[data-tipo]")) nombre.textContent = nombreDe(boton, nombre.closest("[lang]").lang).toLowerCase();
    poner(tipo);
    aviso.textContent = decir("llego", { tipo: nombreDe(boton, pagina.lang), lugares: enumerar(), n: adentro, cupo });
  });
}
const nombreDe = (boton, lang) => boton.querySelector(`[lang="${lang}"]`).textContent;

/** Los lugares de la isla en una frase, en el orden en que cayeron. */
function enumerar() {
  const turno = (pieza) => Number(pieza.style.getPropertyValue("--n"));
  const nombres = [...dibujo.querySelectorAll(".isla-lugar")].sort((a, b) => turno(a) - turno(b)).map((pieza) => texto(pieza.dataset.lugar)[0].toLowerCase());
  const ultimo = nombres.pop();
  return `${nombres.join(", ")} ${texto("y")} ${ultimo}`;
}

/** Todo lo que se lee o se oye, en el idioma de la página. */
function nombrar() {
  hoja.setAttribute("aria-label", texto(dibujo.dataset.tipo));
  lista.setAttribute("aria-label", texto("lugares"));
  for (const boton of lista.children) boton.setAttribute("aria-label", texto(boton.dataset.lugar).join(". "));
  if (contando) contar(contando);
}

// Con el toque y no con el envío del formulario, que en un Safari de antes del 15.4 no dice qué botón fue. Con el teclado también es un toque
for (const boton of tipos) boton.addEventListener("click", (e) => {
  e.preventDefault();
  elegir(boton);
});

// ---------- Cuándo se mueve ----------

preparar();
ponerLugares();
nombrar();

new MutationObserver(nombrar).observe(pagina, { attributes: true, attributeFilter: ["lang"] });
document.addEventListener("visibilitychange", () => seguir());
document.addEventListener("rumbo:pausa", (e) => { pausado = e.detail; seguir(); });
if (quieto.addEventListener) quieto.addEventListener("change", () => seguir());
else quieto.addListener(() => seguir()); // un Safari de antes del 14
// Con otra medida, todo cambió de lugar. La barra del navegador, que se esconde al bajar, también avisa, y ahí no se movió nada.
const medidas = () => `${innerWidth} ${portada.clientHeight}`;
let mide = medidas();
let reacomodo = 0;
addEventListener("resize", () => {
  if (mide === medidas()) return;
  mide = medidas();
  callar();
  guardarAguja();
  clearTimeout(reacomodo);
  reacomodo = setTimeout(() => (quieto.matches ? clavarEnLaPuerta() : presentar()), 300);
});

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
  clavarEnLaPuerta();
  new IntersectionObserver((cambios) => {
    aLaVista = cambios[cambios.length - 1].isIntersecting; // si llegan varios juntos, vale el último
    seguir(adentro === Number(dibujo.dataset.adentro) ? CAIDA : CADA);
  }, { threshold: [0, 0.25] }).observe(papel);
}
if (document.readyState === "complete") caer();
else addEventListener("load", caer);
setTimeout(caer, 1500);
})();
