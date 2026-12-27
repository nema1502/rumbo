// Lo que pasa en cada escena de la portada cuando llega a la pantalla. Cómo se mueve cada cosa está en viaje.css; acá, cuándo. Cada
// escena pasa una vez y queda quieta. Sin este guion, o con movimiento reducido, ya están todas como quedan al final.
(() => {
const quieto = matchMedia("(prefers-reduced-motion: reduce)");
const espera = (ms) => new Promise((listo) => setTimeout(listo, ms));

// ---------- 2. Una lectura ----------

const lectura = document.querySelector(".lectura");
const otraVez = lectura.querySelector(".otra-vez");
const DURA_LA_LECTURA = 4300; // hasta que Lía ya saludó, en ms

async function mostrarOtraVez() {
  await espera(DURA_LA_LECTURA);
  otraVez.hidden = false;
}
otraVez.addEventListener("click", () => {
  otraVez.hidden = true;
  lectura.classList.add("otra");
  void lectura.offsetWidth; // la escena vuelve a su primer cuadro antes de arrancar
  lectura.classList.remove("otra");
  mostrarOtraVez();
});

// ---------- 4. Quien auspicia paga por quien fue ----------

/** Cuántas personas hay en cada fila, de adelante para atrás, y cuándo pisa cada una (viaje.css). */
const FILAS = [5, 6, 8, 9, 7];
const PISA_LA_PRIMERA = 540, ENTRE_FILAS = 260;

const numero = document.querySelector(".auspicio-numero b");
if (!quieto.matches) numero.textContent = 0; // todavía no llegó nadie

async function contarGente() {
  let gente = 0;
  await espera(PISA_LA_PRIMERA);
  for (const fila of FILAS) {
    numero.textContent = gente += fila;
    await espera(ENTRE_FILAS);
  }
}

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
const medida = (elemento) => {
  const { x, y, width, height } = elemento.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2, ancho: width };
};
/** Lo que hay que correr y agrandar algo que está en un sitio para que se lo vea en otro. */
const corrido = (visto, esta, agranda = visto.ancho / esta.ancho) => `translate(${visto.x - esta.x}px, ${visto.y - esta.y}px) scale(${agranda})`;

/** El voto se vuelve un farol y sube entre los otros. Mientras, todos cambian de lugar: ni quien votó sabe cuál quedó siendo el suyo. */
function votar(bandera) {
  const mio = document.createElement("i");
  ponerEn(mio, [10 + Math.random() * 80, 20 + Math.random() * 70, 0.9]);
  cielo.append(mio);
  const faroles = [...cielo.querySelectorAll("i")];
  const sitios = faroles.map(sitioDe);
  const salto = 5 + Math.floor(Math.random() * 7);

  // Primero se mide dónde está cada uno, después se los pone donde van a quedar, y recién ahí se los trae de vuelta con el dibujo.
  const antes = faroles.map((farol) => medida(farol === mio ? bandera : farol));
  faroles.forEach((farol, i) => {
    for (const animacion of farol.getAnimations()) animacion.cancel();
    ponerEn(farol, sitios[(i + salto) % faroles.length]);
  });
  if (!quieto.matches) {
    const despues = faroles.map(medida);
    const { x, y, ancho } = medida(cielo);
    const [grande, medio] = [2.7, { x, y: y - 10, ancho }];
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
}
banderas.addEventListener("click", (e) => {
  const bandera = e.target.closest("button");
  if (bandera) votar(bandera);
});

// ---------- Cuándo pasa cada una ----------

const escenas = [...document.querySelectorAll(".escena")];
const alPasar = { lectura: mostrarOtraVez, auspicio: contarGente };
let termina = 0; // cuándo termina lo que se está viendo, en ms desde que abrió la página

const vigia = new IntersectionObserver((cambios) => {
  for (const { target, isIntersecting } of cambios) {
    if (!isIntersecting) continue;
    vigia.unobserve(target);
    const escena = target.closest(".escena");
    escena.classList.add("pasa");
    termina = performance.now() + (escena === lectura ? DURA_LA_LECTURA : 900);
    if (quieto.matches) continue;
    for (const [nombre, hacer] of Object.entries(alPasar)) if (escena.classList.contains(nombre)) hacer(escena);
  }
}, { threshold: 0.5 });
for (const dibujo of document.querySelectorAll(".lamina, .archipielago, .final-isla")) vigia.observe(dibujo);

// La barra del celular toma el color de la escena que toca el borde de arriba: el cielo sigue hasta donde termina la pantalla.
const barra = document.querySelector('meta[name="theme-color"]');
const bordeDeArriba = new IntersectionObserver((cambios) => {
  for (const { target, isIntersecting } of cambios) if (isIntersecting) barra.content = target.dataset.cielo ?? getComputedStyle(target).backgroundColor;
}, { rootMargin: "0px 0px -100% 0px" });
for (const seccion of document.querySelectorAll("main > section")) bordeDeArriba.observe(seccion);

// ---------- Que al bajar ya estén ----------

// Para que la isla se pinte antes, las demás escenas no se dibujan todavía (content-visibility, en viaje.css). Cuando ya cayó se
// arman de a una, con sus dibujos, en los ratos libres: así nada se traba al deslizar, y quien escucha la página las tiene todas.
// Si alguien baja más rápido, cada una se arma sola al acercarse.
const LA_ISLA_YA_CAYO = 2800; // en ms
const ratoLibre = () => new Promise((listo) => (window.requestIdleCallback ? requestIdleCallback(listo, { timeout: 1500 }) : setTimeout(listo, 150)));

/** Un rato libre que no corte lo que se está viendo: el amanecer se pinta cuadro por cuadro, y ahí no hay ninguno. */
async function sinInterrumpir() {
  while (performance.now() < termina) await espera(termina - performance.now());
  await ratoLibre();
}

addEventListener("load", async () => {
  if (!quieto.matches) await espera(LA_ISLA_YA_CAYO);
  for (const escena of escenas) {
    await sinInterrumpir();
    escena.style.contentVisibility = "visible";
    for (const dibujo of escena.querySelectorAll('img[loading="lazy"]')) {
      await sinInterrumpir();
      dibujo.loading = "eager";
    }
  }
});
})();
