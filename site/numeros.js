// La página pública con los números de cada evento. Los datos salen de datos/numeros.json, que arma
// app/scripts/pagina-publica.mjs; acá solo se dibujan, siempre como texto (nada de innerHTML con los datos).
// Idioma y tema como en la landing: ?lang=en o ?lang=es, ?theme=dark o ?theme=light, y se recuerdan.

const DATOS = "datos/numeros.json";

const EN = {
  "titulo": "What happened at each event",
  "bajada": "Passes, check-ins and redemptions from events run with Rumbo. Each number comes with some of its transactions: open them on stellar.expert and count for yourself. Only events whose community agreed to show them are here.",
  "total.eventos": "Events",
  "total.credenciales": "Passes",
  "total.entradas": "Check-ins",
  "total.canjes": "Redemptions",
  "cargando": "Loading the numbers…",
  "nota.prueba": "These events ran on the Stellar test network. When that network resets, their links stop opening on stellar.expert; the numbers stay here and in each event's report.",
  "sello.hecho": "Built on",
  "pie.hecho": "From Bolivia. Open source, MIT licensed.",
  "pie.inicio": "What Rumbo is",
  "pie.codigo": "Code",
  "pie.idioma": "Castellano",
  "aria.inicio": "Rumbo, home",
  "aria.tema": "Switch theme",
  "aria.enlaces": "Links",
};

// Lo que dibuja el script, en los dos idiomas.
const T = {
  es: {
    vacio: "Rumbo todavía no operó ningún evento real. Cuando una comunidad haga el suyo y acepte mostrarlo, va a aparecer acá.",
    error: "No se pudieron cargar los números. Probá de nuevo en un rato.",
    credenciales: "Credenciales",
    entradas: "Entradas",
    canjes: "Canjes",
    tx: "Transacción en stellar.expert",
    sinTx: "Sin transacciones para mostrar",
    contratos: "Contratos:",
    corte: (fecha) => `Números al ${fecha}.`,
    titulo: "Rumbo: los números de cada evento",
  },
  en: {
    vacio: "Rumbo has not run a real event yet. When a community holds one and agrees to show it, it will appear here.",
    error: "The numbers could not be loaded. Try again in a while.",
    credenciales: "Passes",
    entradas: "Check-ins",
    canjes: "Redemptions",
    tx: "Transaction on stellar.expert",
    sinTx: "No transactions to show",
    contratos: "Contracts:",
    corte: (fecha) => `Numbers as of ${fecha}.`,
    titulo: "Rumbo: the numbers of each event",
  },
};

// Una cookie por su nombre, o null. La página y la app viven en el mismo dominio y comparten el idioma
// en rumbo.lang.
function cookie(nombre) {
  try {
    const par = document.cookie.split("; ").find((c) => c.startsWith(nombre + "="));
    return par ? par.slice(nombre.length + 1) : null;
  } catch { return null; }
}

const ES = {};
const ES_ARIA = {};
let datos = null;
let fallo = false;

function idioma() {
  return document.documentElement.lang === "en" ? "en" : "es";
}

function guardarCastellano() {
  for (const el of document.querySelectorAll("[data-i18n]")) ES[el.getAttribute("data-i18n")] = el.textContent;
  for (const el of document.querySelectorAll("[data-i18n-aria]")) ES_ARIA[el.getAttribute("data-i18n-aria")] = el.getAttribute("aria-label");
}

function aplicarIdioma(lang) {
  const dic = lang === "en" ? EN : ES;
  for (const el of document.querySelectorAll("[data-i18n]")) {
    const v = dic[el.getAttribute("data-i18n")];
    if (v !== undefined) el.textContent = v;
  }
  for (const el of document.querySelectorAll("[data-i18n-aria]")) {
    const k = el.getAttribute("data-i18n-aria");
    const v = lang === "en" ? EN[k] : ES_ARIA[k];
    if (v) el.setAttribute("aria-label", v);
  }
  document.documentElement.lang = lang;
  document.title = T[lang].titulo;
  const boton = document.getElementById("idioma");
  boton.textContent = lang === "en" ? "ES" : "EN";
  boton.setAttribute("aria-label", lang === "en" ? "Cambiar a castellano" : "Switch to English");
  document.getElementById("pie-idioma").setAttribute("href", lang === "en" ? "?lang=es" : "?lang=en");
  // Siempre, también en la primera carga: así la app abre en el mismo idioma que se estaba leyendo.
  try { document.cookie = `rumbo.lang=${lang}; path=/; max-age=31536000; samesite=lax`; } catch { /* sin cookies */ }
  try { localStorage.setItem("rumbo.lang", lang); } catch { /* sin almacenamiento */ }
  dibujar();
}

function aplicarTema(tema) {
  document.documentElement.setAttribute("data-theme", tema);
}

// Se guarda solo lo que alguien eligió, como en la landing.
function guardarTema(tema) {
  try { localStorage.setItem("rumbo.theme", tema); } catch { /* sin almacenamiento */ }
}

function leer(nombre, guardado, porDefecto) {
  const q = new URLSearchParams(location.search).get(nombre);
  if (q) return q;
  try { const v = localStorage.getItem(guardado); if (v) return v; } catch { /* sin almacenamiento */ }
  return porDefecto();
}

// El idioma, en orden: ?lang, la cookie que comparte con la app, lo guardado en este navegador y el del navegador.
// Lo que no sea es o en se saltea.
function idiomaInicial() {
  const valido = (v) => (v === "es" || v === "en" ? v : null);
  let guardado = null;
  try { guardado = localStorage.getItem("rumbo.lang"); } catch { /* sin almacenamiento */ }
  return valido(new URLSearchParams(location.search).get("lang"))
    || valido(cookie("rumbo.lang"))
    || valido(guardado)
    || ((navigator.language || "es").toLowerCase().startsWith("es") ? "es" : "en");
}

const numero = (n) => new Intl.NumberFormat(idioma() === "en" ? "en-US" : "es-BO").format(n);

function fecha(iso, timeZone) {
  try {
    return new Intl.DateTimeFormat(idioma() === "en" ? "en-US" : "es-BO", { day: "numeric", month: "long", year: "numeric", timeZone: timeZone || undefined }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

// Solo enlaces https: lo demás no se enlaza.
function enlace(url, texto, etiqueta) {
  let ok = false;
  try { ok = new URL(url).protocol === "https:"; } catch { /* enlace raro */ }
  const a = document.createElement(ok ? "a" : "span");
  if (ok) {
    a.href = url;
    a.rel = "noopener";
    a.target = "_blank";
  }
  a.textContent = texto;
  if (etiqueta) a.setAttribute("aria-label", etiqueta);
  return a;
}

const corto = (hash) => (hash.length > 12 ? `${hash.slice(0, 6)}…${hash.slice(-4)}` : hash);

function cifra(nombre, valor) {
  const t = T[idioma()];
  const li = document.createElement("li");
  li.className = "numeros-cifra";
  const n = document.createElement("strong");
  n.textContent = numero(valor?.count ?? 0);
  const label = document.createElement("span");
  label.textContent = nombre;
  li.append(n, label);
  const txs = Array.isArray(valor?.txs) ? valor.txs : [];
  const lista = document.createElement("ul");
  lista.className = "numeros-txs";
  if (txs.length === 0) {
    const vacio = document.createElement("li");
    vacio.className = "numeros-sin-tx";
    vacio.textContent = t.sinTx;
    lista.append(vacio);
  }
  for (const tx of txs) {
    const item = document.createElement("li");
    item.append(enlace(tx.url, corto(String(tx.hash)), `${t.tx}: ${tx.hash}`));
    lista.append(item);
  }
  li.append(lista);
  return li;
}

// La foto o el video del día: rutas del sitio o https, lo mismo que deja pasar el script.
function medio(figura, media) {
  const src = media?.src;
  if (!src || !(/^https:\/\//.test(src) || /^[A-Za-z0-9_][A-Za-z0-9_\-./]*$/.test(src))) return;
  const alt = media.alt?.[idioma()] || "";
  let el;
  if (media.kind === "video") {
    el = document.createElement("video");
    el.controls = true;
    el.preload = "none";
    el.playsInline = true;
    if (media.poster) el.poster = media.poster;
    el.setAttribute("aria-label", alt);
    el.src = src;
  } else {
    el = document.createElement("img");
    el.loading = "lazy";
    el.decoding = "async";
    el.alt = alt;
    el.src = src;
  }
  figura.append(el);
  figura.hidden = false;
}

function dibujar() {
  const estado = document.getElementById("estado");
  const t = T[idioma()];
  if (fallo) {
    estado.textContent = t.error;
    estado.hidden = false;
    return;
  }
  if (!datos) return;
  const eventos = Array.isArray(datos.events) ? datos.events : [];

  const totales = document.getElementById("totales");
  for (const dd of totales.querySelectorAll("[data-total]")) dd.textContent = numero(datos.totals?.[dd.dataset.total] ?? 0);
  totales.hidden = eventos.length === 0;

  estado.textContent = t.vacio;
  estado.hidden = eventos.length > 0;

  const plantilla = document.getElementById("plantilla-evento");
  const lista = document.getElementById("eventos");
  lista.replaceChildren();
  for (const ev of eventos) {
    const nodo = plantilla.content.firstElementChild.cloneNode(true);
    medio(nodo.querySelector(".numeros-medio"), ev.media);
    nodo.querySelector(".numeros-comunidad").textContent = ev.community || "";
    nodo.querySelector(".numeros-nombre").textContent = ev.name || ev.slug || "";
    nodo.querySelector(".numeros-cuando").textContent = [fecha(ev.startsAt, ev.timezone), ev.place].filter(Boolean).join(", ");
    nodo.querySelector(".numeros-cifras").append(cifra(t.credenciales, ev.issued), cifra(t.entradas, ev.checkedIn), cifra(t.canjes, ev.redeemed));
    const contratos = nodo.querySelector(".numeros-contratos");
    const cs = Array.isArray(ev.contracts) ? ev.contracts : [];
    if (cs.length === 0) contratos.remove();
    else {
      contratos.append(`${t.contratos} `);
      cs.forEach((c, i) => {
        if (i > 0) contratos.append(", ");
        contratos.append(enlace(c.url, corto(String(c.id))));
      });
    }
    lista.append(nodo);
  }

  document.getElementById("nota-prueba").hidden = !eventos.some((e) => e.network === "testnet");
  const corte = document.getElementById("corte");
  corte.hidden = !datos.generatedAt || eventos.length === 0;
  if (datos.generatedAt) corte.textContent = t.corte(fecha(datos.generatedAt));
}

guardarCastellano();
aplicarTema(leer("theme", "rumbo.theme", () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark" ? "dark" : "light");
if (new URLSearchParams(location.search).get("theme")) guardarTema(document.documentElement.getAttribute("data-theme"));
aplicarIdioma(idiomaInicial());

document.getElementById("idioma").addEventListener("click", () => aplicarIdioma(idioma() === "en" ? "es" : "en"));
document.getElementById("pie-idioma").addEventListener("click", (e) => {
  e.preventDefault();
  aplicarIdioma(idioma() === "en" ? "es" : "en");
});
document.getElementById("tema").addEventListener("click", () => {
  aplicarTema(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
  guardarTema(document.documentElement.getAttribute("data-theme"));
});

fetch(DATOS, { cache: "no-cache" })
  .then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  })
  .then((d) => { datos = d; })
  .catch(() => { fallo = true; })
  .finally(dibujar);
