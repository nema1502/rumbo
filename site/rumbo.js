// Lo que la portada comparte con la app: el idioma, la cuenta y las hojas para leer con tiempo. Cómo se juega la isla está en
// isla.js, y lo que pasa en cada escena, en viaje.js.
const pagina = document.documentElement;

// ---------- El idioma ----------
// Los textos ya están en los dos, y se ve el del lang de <html> (viaje.css). Un atributo no puede estar dos veces: en el HTML va en
// castellano, y al lado, en data-aria-en o data-href-en, lo mismo en inglés.

const DE_LA_PAGINA = {
  es: {
    title: "Armá tu evento jugando. Rumbo maneja el día.",
    description: "Un solo escaneo en la puerta habilita el almuerzo, la polera y un voto secreto, y quien auspicia paga por cada persona que fue. Armarlo y asistir es gratis. Corre en Stellar, hoy en la red de prueba.",
  },
  en: {
    title: "Build your event like a game. Rumbo runs the day.",
    description: "One scan at the door unlocks lunch, the T-shirt and a secret vote, and the sponsor pays for each person who came. Free to build and to attend. It runs on Stellar, on the test network today.",
  },
};

function ponerIdioma(lang) {
  pagina.lang = lang;
  for (const [dato, atributo] of [["aria", "aria-label"], ["href", "href"]]) {
    for (const elemento of document.querySelectorAll(`[data-${dato}-en]`)) {
      elemento.dataset[`${dato}Es`] ??= elemento.getAttribute(atributo);
      elemento.setAttribute(atributo, elemento.dataset[lang === "en" ? `${dato}En` : `${dato}Es`]);
    }
  }
  document.title = DE_LA_PAGINA[lang].title;
  document.querySelector('meta[name="description"]').content = DE_LA_PAGINA[lang].description;
  // La portada también se instala como app, en el idioma en que se está leyendo.
  document.querySelector('link[rel="manifest"]').setAttribute("href", `/instalar/rumbo.${lang}.webmanifest`);
  // Se guarda también la primera vez: así la app abre en el mismo idioma que se estaba leyendo.
  try {
    document.cookie = `rumbo.lang=${lang}; path=/; max-age=31536000; samesite=lax`;
    localStorage.setItem("rumbo.lang", lang);
  } catch { /* sin cookies ni almacenamiento */ }
}

for (const boton of document.querySelectorAll("#idioma, #pie-idioma")) {
  boton.addEventListener("click", (e) => {
    e.preventDefault();
    ponerIdioma(pagina.lang === "en" ? "es" : "en");
  });
}

// ---------- La cuenta ----------

/** Una cookie por su nombre. rumbo.cuenta vale 1 con la sesión abierta: no dice de quién es ni da acceso a nada. */
function cookie(nombre) {
  try {
    return document.cookie.split("; ").find((c) => c.startsWith(`${nombre}=`))?.slice(nombre.length + 1);
  } catch { return undefined; }
}
function ponerCuenta() {
  if (cookie("rumbo.cuenta") !== "1") return;
  const enlace = document.querySelector("[data-cuenta]");
  enlace.href = "/cuenta";
  Object.assign(enlace.dataset, { ariaEs: "Mi cuenta", ariaEn: "My account" });
}

ponerCuenta();
ponerIdioma(pagina.lang);
// Al volver con "Atrás", el navegador puede mostrar la página tal como quedó: se mira de nuevo la sesión y el idioma.
addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  ponerCuenta();
  ponerIdioma(cookie("rumbo.lang") === "en" ? "en" : "es");
});

// ---------- El botón que queda a mano ----------

// Aparece al pasar el de la portada y se va al llegar al final, donde está el otro: el mismo botón dos veces, no.
{
  const aMano = document.querySelector(".a-mano");
  const primero = document.querySelector(".portada [data-armar]");
  const final = document.querySelector(".final");
  let [pasoElPrimero, llegoAlFinal] = [false, false];
  const vigia = new IntersectionObserver((cambios) => {
    for (const { target, isIntersecting, boundingClientRect } of cambios) {
      if (target === primero) pasoElPrimero = !isIntersecting && boundingClientRect.top < 0;
      else llegoAlFinal = isIntersecting;
    }
    const falta = pasoElPrimero && !llegoAlFinal;
    aMano.classList.toggle("visible", falta);
    aMano.tabIndex = falta ? 0 : -1;
    aMano.setAttribute("aria-hidden", String(!falta));
  });
  vigia.observe(primero);
  vigia.observe(final);
}

// ---------- La pausa ----------

// Un solo botón detiene todo lo que se mueve en bucle, en todas las escenas. Con movimiento reducido no hay nada que detener.
{
  const pausa = document.querySelector(".isla-pausa");
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const mostrar = () => { pausa.hidden = quieto.matches; };
  pausa.addEventListener("click", () => {
    const pausado = pagina.classList.toggle("pausado");
    pausa.setAttribute("aria-pressed", String(pausado));
    document.dispatchEvent(new CustomEvent("rumbo:pausa", { detail: pausado }));
  });
  quieto.addEventListener("change", mostrar);
  mostrar();
}

// ---------- Las hojas ----------

// Se abren y se cierran solas (son popover). Acá, solo la que nombra un enlace: rumbo-eventos.vercel.app/#stellar
function abrirHoja() {
  const hoja = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
  if (hoja && hoja.matches(".hoja:not(:popover-open)")) hoja.showPopover();
}
addEventListener("hashchange", abrirHoja);
abrirHoja();
