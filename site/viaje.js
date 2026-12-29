// Lo que pasa en cada escena de la portada cuando llega a la pantalla. Cómo se mueve cada cosa está en viaje.css; acá, cuándo. Cada
// escena pasa una vez y queda quieta. Sin este guion, o con movimiento reducido, ya están todas como quedan al final.
(() => {
if (!("replaceChildren" in document.body)) return; // un navegador de antes de 2020: las escenas quedan como terminan
const quieto = matchMedia("(prefers-reduced-motion: reduce)");
const ancha = matchMedia("(min-width: 900px) and (orientation: landscape)"); // la misma medida que en viaje.css
const espera = (ms) => new Promise((listo) => setTimeout(listo, ms));

/** El centro de algo, y cuánto mide de ancho. */
function medida(elemento) {
  const { x, y, width, height } = elemento.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2, ancho: width };
}

/** Los dibujos de una escena que van en esta pantalla y en este idioma: los otros no se bajan. */
function dibujosDe(escena) {
  const deOtraPantalla = ancha.matches ? ".gente-de-celular" : ".final-pared, .final-qr";
  return [...escena.querySelectorAll("img")].filter((dibujo) => !dibujo.closest(deOtraPantalla) && (!dibujo.lang || dibujo.lang === document.documentElement.lang));
}

// ---------- Echar a andar una escena ----------

/** Sus animaciones, que esperan en pausa en el primer cuadro. Se guardan para poder verla otra vez. */
const animacionesDe = new Map();

/** Van una por una, y no con una clase: así el navegador no vuelve a mirar los estilos de toda la escena justo cuando empieza. */
function andar(escena) {
  const yaPaso = animacionesDe.has(escena);
  if (!yaPaso) animacionesDe.set(escena, escena.getAnimations({ subtree: true }).filter((a) => a.playState === "paused"));
  for (const animacion of animacionesDe.get(escena)) {
    if (yaPaso) animacion.currentTime = 0;
    animacion.play();
  }
}

// ---------- 2. Una lectura ----------

const lectura = document.querySelector(".lectura");
const otraVez = lectura.querySelector(".otra-vez");
const DURA_LA_LECTURA = 5400; // hasta que se terminó de contarla, en ms

// Cuando Lía se enciende, la frase se da vuelta y la cuenta: es el número que quedó en la isla de arriba, más ella.
const CON_VOS = { es: "Con vos ya somos", en: "With you, we’re" };
const conVos = Object.entries(CON_VOS).map(([lang, frase]) => {
  const vuelta = document.createElement("b");
  vuelta.lang = lang;
  vuelta.setAttribute("aria-hidden", "true");
  vuelta.dataset.frase = frase;
  return vuelta;
});
if (!quieto.matches) lectura.querySelector(".escena-texto > p").append(...conVos);

async function leer() {
  const [adentro, cupo] = ["#isla-adentro", ".isla-cupo"].map((donde) => Number(document.querySelector(donde).textContent));
  for (const vuelta of conVos) vuelta.textContent = `${vuelta.dataset.frase} ${Math.min(adentro + 1, cupo)}.`;
  if (!pausa) await lectura.animate([], DURA_LA_LECTURA).finished;
  otraVez.hidden = false;
}
otraVez.addEventListener("click", () => {
  otraVez.hidden = true;
  andar(lectura);
  leer();
  actualizar(lectura);
});

// ---------- 4. Quien auspicia paga por quien fue ----------

/** Cuántas personas hay en cada fila, de adelante para atrás, y cuándo pisa cada una (viaje.css). */
const FILAS = ancha.matches ? [10, 12, 13] : [5, 6, 7, 8, 9];
const PISA_LA_PRIMERA = 540, ENTRE_FILAS = 260;

const numero = document.querySelector(".auspicio-numero b");
if (!quieto.matches) numero.textContent = 0; // todavía no llegó nadie

// Un reloj de la propia escena: si se pausa, la cuenta espera con ella.
async function contarGente(escena) {
  let gente = 0;
  await escena.animate([], PISA_LA_PRIMERA).finished;
  for (const fila of FILAS) {
    numero.textContent = gente += fila;
    await escena.animate([], ENTRE_FILAS).finished;
  }
}

// Quien mira también puede auspiciar, con plata de prueba. Se le pregunta a la app cuando la escena está por asomar: si no lo ofrece, o
// esta copia de la portada no la tiene al lado, no sale nada.
const puerta = document.querySelector(".auspicio-puerta");
const porAuspiciar = new IntersectionObserver(async ([{ isIntersecting }]) => {
  if (!isIntersecting) return;
  porAuspiciar.disconnect();
  const { deal } = await fetch("/api/auspiciar").then((r) => r.json()).catch(() => ({}));
  puerta.hidden = !deal;
}, { rootMargin: "0px 0px 100% 0px" });
porAuspiciar.observe(document.querySelector(".auspicio"));

// ---------- 5. El voto secreto ----------

const voto = document.querySelector(".voto");
const cielo = voto.querySelector(".faroles");
const banderas = voto.querySelector(".banderas");
const YA_SUBIO = { es: "Ya subió. ¿Cuál es el tuyo?", en: "Up it goes. Which one is yours?" };
/** Lo que tarda, en ms, y en qué parte de ese rato el farol nuevo queda en el medio, encendido, antes de irse con los demás. */
const SUBIDA = 4600, SE_ENCIENDE = 0.24, SE_VA = 0.42;

const SITIO = ["--x", "--y", "--z"];
const sitioDe = (farol) => SITIO.map((nombre) => farol.style.getPropertyValue(nombre));
const ponerEn = (farol, sitio) => SITIO.forEach((nombre, i) => farol.style.setProperty(nombre, sitio[i]));
/** Lo que hay que correr y agrandar algo que está en un sitio para que se lo vea en otro. */
const corrido = (visto, esta, agranda = visto.ancho / esta.ancho) => `translate(${visto.x - esta.x}px, ${visto.y - esta.y}px) scale(${agranda})`;

/** El voto se vuelve un farol y sube entre los otros. Mientras, todos cambian de lugar y se le va el color: ni quien votó sabe cuál es. */
function votar(bandera) {
  const mio = document.createElement("i");
  const sube = puedeAndar(voto);
  mio.className = sube ? "recien" : ""; // también controla el cambio de color de ::after
  mio.style.setProperty("--tela", getComputedStyle(bandera).getPropertyValue("--tela"));
  ponerEn(mio, [10 + Math.random() * 80, 20 + Math.random() * 70, 0.9]);
  cielo.append(mio);
  const faroles = [...cielo.querySelectorAll("i")];
  const sitios = faroles.map(sitioDe);
  const salto = 5 + Math.floor(Math.random() * 7);

  // Primero se mide dónde está cada uno, después se los pone donde van a quedar, y recién ahí se los trae de vuelta con el dibujo.
  const antes = faroles.map((farol) => medida(farol === mio ? bandera.querySelector(".tela") : farol));
  faroles.forEach((farol, i) => ponerEn(farol, sitios[(i + salto) % faroles.length]));
  if (sube) {
    const despues = faroles.map(medida);
    const { x, y, ancho } = medida(cielo);
    const [grande, medio] = [2.7, { x, y: y + 10, ancho }];
    faroles.forEach((farol, i) => {
      const quedaba = corrido(antes[i], despues[i]);
      farol.animate(farol === mio
        ? [
          { transform: corrido(antes[i], despues[i], 0.4), opacity: 0, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
          { opacity: 1, offset: 0.06 },
          { transform: corrido(medio, despues[i], grande), offset: SE_ENCIENDE },
          { transform: corrido(medio, despues[i], grande), offset: SE_VA, easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
          { transform: "none" },
        ]
        : [{ transform: quedaba }, { transform: quedaba, offset: SE_VA, easing: "cubic-bezier(0.5, 0, 0.2, 1)" }, { transform: "none" }], SUBIDA);
    });
  }

  for (const boton of banderas.children) boton.disabled = true;
  banderas.dataset.voto = "";
  for (const frase of voto.querySelectorAll('[role="status"] [lang]')) frase.textContent = YA_SUBIO[frase.lang];
  // Lo que se promete se puede ir a mirar
  const mostrar = () => { voto.querySelector(".ver-votacion").hidden = false; };
  if (!sube) mostrar();
  else voto.animate([], SUBIDA).finished.then(mostrar);
}
banderas.addEventListener("click", (e) => {
  const bandera = e.target.closest("button");
  if (bandera) votar(bandera);
});

// ---------- 6. Elegir un mundo ----------

const LLENA = 480; // lo que tarda un cielo en llenar la pantalla, en ms

/** Su cielo crece desde donde se tocó, con el nombre en el medio, mientras llega la página de armar. No la demora: tapa la espera. */
document.querySelector(".cielos").addEventListener("click", (e) => {
  const mundo = e.target.closest("a");
  const abreEnOtroLado = e.ctrlKey || e.metaKey || e.shiftKey || e.button;
  if (!mundo || abreEnOtroLado || quieto.matches || pausa) return;
  const { backgroundColor, color } = getComputedStyle(mundo);
  const ola = document.createElement("div");
  ola.className = "ola";
  ola.setAttribute("aria-hidden", "true");
  ola.textContent = mundo.innerText;
  Object.assign(ola.style, { backgroundColor, color });
  document.body.append(ola);
  const [x, y] = e.detail ? [e.clientX, e.clientY] : [medida(mundo).x, medida(mundo).y]; // con el teclado no hay un punto: sale del medio
  const hasta = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  ola.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${hasta}px at ${x}px ${y}px)`] }, { duration: LLENA, easing: "cubic-bezier(0.32, 0.72, 0, 1)", fill: "both" });
  setTimeout(() => ola.remove(), 8000); // si la otra página nunca llegó, se puede seguir acá
});
// Al volver con "Atrás", el navegador puede mostrar la página tal como quedó
addEventListener("pageshow", (e) => { if (e.persisted) document.querySelector(".ola")?.remove(); });

// ---------- Cuándo pasa cada una ----------

const escenas = [...document.querySelectorAll(".escena")];
const alPasar = { lectura: leer, auspicio: contarGente };
let termina = 0; // cuándo termina lo que se está viendo, en ms desde que abrió la página

/** Pide sus dibujos. Con la red lenta, la escena los espera en su primer cuadro: así nunca se ve un hueco. Pero no para siempre. */
const LA_RED_NO_LLEGA = 2500; // en ms
async function conSusDibujos(escena) {
  escena.classList.add("cerca"); // hasta acá, viaje.css no los mostraba, y lo que no se muestra no se pide
  const dibujos = dibujosDe(escena);
  for (const dibujo of dibujos) dibujo.loading = "eager";
  await Promise.race([Promise.allSettled(dibujos.map((dibujo) => dibujo.decode())), espera(LA_RED_NO_LLEGA)]);
  escena.classList.add("lista"); // aparece lo que en el primer cuadro sería un hueco (viaje.css)
}

const aLaVista = new Set();
const esperando = new Set();
const detenidas = new Map();
let pausa = document.documentElement.classList.contains("pausado");
otraVez.disabled = pausa;
const puedeAndar = (escena) => aLaVista.has(escena) && !pausa && !document.hidden && !quieto.matches;

// Sólo se retoman las que estaban corriendo: ni las ya terminadas ni las que esperan en el primer cuadro.
function actualizar(escena) {
  if (puedeAndar(escena)) {
    for (const animacion of detenidas.get(escena) ?? []) if (animacion.playState === "paused") animacion.play();
    detenidas.delete(escena);
    if (!animacionesDe.has(escena) && !esperando.has(escena)) pasar(escena);
    return;
  }

  // Alguien puede votar mientras todavía se espera la imagen. No hace falta medir las escenas que nunca asomaron.
  if (!animacionesDe.has(escena) && !esperando.has(escena) && !aLaVista.has(escena)) return;
  const animaciones = escena.getAnimations({ subtree: true });
  const enCurso = detenidas.get(escena) ?? new Set();
  for (const animacion of animaciones) {
    if (animacion.playState !== "running") continue;
    animacion.pause();
    enCurso.add(animacion);
  }
  if (enCurso.size) detenidas.set(escena, enCurso);

  // Si ya venía en pausa, que se pueda leer todo (hasta las cifras que aparecen al final).
  if (!animacionesDe.has(escena) && pausa && aLaVista.has(escena) && !quieto.matches) {
    const entrada = animaciones.filter((a) => !enCurso.has(a) && a.playState === "paused");
    animacionesDe.set(escena, entrada);
    for (const animacion of entrada) {
      if (animacion.effect?.getComputedTiming?.().endTime !== Infinity) animacion.finish();
    }
    if (escena === lectura) leer();
    if (escena.classList.contains("auspicio")) numero.textContent = FILAS.reduce((n, fila) => n + fila, 0);
  }
}
const vigia = new IntersectionObserver((cambios) => {
  for (const { target, isIntersecting, intersectionRatio } of cambios) {
    const escena = target.closest(".escena");
    // Arranca con la mitad a la vista: si empezara al asomar el borde, la historia ya habría pasado. La que arrancó sigue mientras se vea algo.
    const empezada = aLaVista.has(escena) || animacionesDe.has(escena);
    if (intersectionRatio >= 0.5 || (isIntersecting && empezada)) {
      aLaVista.add(escena);
      if (!puedeAndar(escena) && !escena.matches(".cerca")) conSusDibujos(escena);
    } else aLaVista.delete(escena);
    actualizar(escena);
  }
}, { threshold: [0, 0.5] }); // también avisa cuando desaparece del todo
document.addEventListener("rumbo:pausa", (e) => {
  pausa = e.detail;
  otraVez.disabled = pausa;
  aLaVista.forEach(actualizar);
});
document.addEventListener("visibilitychange", () => aLaVista.forEach(actualizar));
async function pasar(escena) {
  esperando.add(escena);
  if (!escena.matches(".lista")) await conSusDibujos(escena);
  esperando.delete(escena);
  if (!puedeAndar(escena) || animacionesDe.has(escena)) return;
  termina = performance.now() + (escena === lectura ? DURA_LA_LECTURA : 900);
  andar(escena);
  for (const [nombre, hacer] of Object.entries(alPasar)) if (escena.classList.contains(nombre)) hacer(escena);
}
for (const dibujo of document.querySelectorAll(".lamina, .cielos, .final-isla")) vigia.observe(dibujo);

// La barra del celular toma el color de la escena que toca el borde de arriba: el cielo sigue hasta donde termina la pantalla.
const barra = document.querySelector('meta[name="theme-color"]');
const bordeDeArriba = new IntersectionObserver((cambios) => {
  for (const { target, isIntersecting } of cambios) if (isIntersecting) {
    barra.content = target.dataset.cielo ?? getComputedStyle(target).backgroundColor;
    if (ahorro) prepararDesde(target);
  }
}, { rootMargin: "0px 0px -100% 0px" });
// Y si se baja más rápido de lo que un celular alcanza a pintar, lo que falta se ve del color de la escena que está por asomar.
const porAsomar = new IntersectionObserver((cambios) => {
  for (const { target, isIntersecting } of cambios) if (isIntersecting) document.body.style.backgroundColor = target.dataset.cielo ?? "";
}, { rootMargin: "0px 0px 60% 0px" });
for (const seccion of document.querySelectorAll("main > section")) {
  bordeDeArriba.observe(seccion);
  porAsomar.observe(seccion);
}
// El pie es de noche: en un iPhone, lo que se ve debajo de la página es ese fondo.
porAsomar.observe(document.querySelector(".creditos"));

// ---------- Que al bajar ya estén ----------

// Para que la isla se pinte antes, las demás escenas esperan sin dibujarse (content-visibility, en viaje.css). Cuando ya cayó se arman
// de a una, en los ratos libres: así nada se traba al deslizar, y quien escucha la página las tiene todas.
const ahorro = navigator.connection?.saveData;
// Al volver hacia arriba también se reserva el alto de las que quedan atrás (viaje.css).
function prepararDesde(seccion) {
  const actual = escenas.indexOf(seccion); // -1 en la portada
  escenas.forEach((escena, i) => {
    const cerca = i === actual || i === actual + 1;
    escena.style.contentVisibility = cerca ? "visible" : "auto";
    if (actual >= 0 && cerca && !escena.matches(".cerca")) conSusDibujos(escena);
  });
}
if (ahorro) return;

const LA_ISLA_YA_CAYO = 2800; // en ms
const ratoLibre = (aLoSumo = 1500) => new Promise((listo) => (window.requestIdleCallback ? requestIdleCallback(listo, { timeout: aLoSumo }) : setTimeout(listo, Math.min(aLoSumo, 150))));

/** Un rato libre que no corte lo que se está viendo: el amanecer se pinta cuadro por cuadro, y ahí no hay ninguno. */
async function sinInterrumpir() {
  while (performance.now() < termina) await espera(termina - performance.now());
  await ratoLibre();
}

const yaCayo = new Promise((listo) => addEventListener("load", () => setTimeout(listo, quieto.matches ? 0 : LA_ISLA_YA_CAYO)));
yaCayo.then(async () => {
  for (const escena of escenas) {
    await sinInterrumpir();
    escena.style.contentVisibility = "visible";
  }
});

// Sus dibujos, de a poco. Los de las dos que siguen, apenas cayó la isla: son tres, y el primer deslizamiento no tiene nada que preparar.
// Los de las demás, cuando asoma la anterior: quien no baja, no los baja.
yaCayo.then(async () => {
  for (const escena of escenas.slice(0, 2)) {
    await ratoLibre();
    conSusDibujos(escena);
  }
});
const seAcerca = new IntersectionObserver((cambios) => {
  for (const { target, isIntersecting } of cambios) {
    if (!isIntersecting) continue;
    seAcerca.unobserve(target);
    ratoLibre(300).then(() => conSusDibujos(target));
  }
}, { rootMargin: "80% 0px" });
const empiezaABajar = new Promise((listo) => {
  if (scrollY || location.hash) listo(); // volvió a donde estaba, o vino a algo de más abajo
  for (const senia of ["scroll", "wheel", "touchmove", "keydown"]) addEventListener(senia, listo, { once: true, passive: true });
});
empiezaABajar.then(() => {
  for (const escena of escenas) if (!escena.matches(".cerca")) seAcerca.observe(escena);
});
})();
