// Lo que se le pregunta a cada página desde adentro. Son funciones de verdad, así Node les revisa la sintaxis, pero corren en el
// Safari del teléfono: viajan como texto y no ven nada de este archivo.

/** La llamada a una de estas funciones, como texto para mandar al navegador. */
export const enPagina = (funcion, ...datos) => `(${funcion})(${datos.map((dato) => JSON.stringify(dato) ?? "undefined").join(",")})`;

/** Anota los errores de la página y cada toque que recibe. Se puede llamar las veces que haga falta: se instala una sola. */
export function vigila() {
  if (window.__vigia) return false;
  const vigia = (window.__vigia = { errores: [], toques: [] });
  const anota = (que) => vigia.errores.push(String(que).replace(/\s+/g, " ").slice(0, 300));
  addEventListener("error", (e) => anota(e.message ? `${e.message} (${e.filename}:${e.lineno}:${e.colno})` : `no cargó ${e.target?.src || e.target?.href || e.target?.tagName}`), true);
  addEventListener("unhandledrejection", (e) => anota(`promesa sin atender: ${e.reason?.stack || e.reason}`));
  for (const nivel of ["error", "warn"]) {
    const antes = console[nivel];
    console[nivel] = (...dichos) => {
      anota(`console.${nivel}: ${dichos.map(String).join(" ")}`);
      antes.apply(console, dichos);
    };
  }
  addEventListener("pointerdown", (e) => vigia.toques.push({ t: Date.now(), x: Math.round(e.clientX), y: Math.round(e.clientY), en: e.target?.outerHTML?.slice(0, 70) }), { capture: true, passive: true });
  return true;
}

/** Dónde está el medio de algo, y si un dedo llega. Null si todavía no está, o si no se puede tocar. */
export function punto(selector, acerca) {
  const cosa = document.querySelector(selector);
  if (!cosa || cosa.disabled || cosa.getAttribute("aria-disabled") === "true") return null;
  const medir = () => {
    const { left, top, width, height, bottom } = cosa.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2, width, height, bottom };
  };
  const afuera = ({ x, y }) => y < 0 || y > innerHeight || x < 0 || x > innerWidth;
  let caja = medir();
  if (!caja.width || !caja.height) return null;
  const fuera = afuera(caja);
  if (fuera && acerca) {
    cosa.scrollIntoView({ block: "center", behavior: "instant" });
    caja = medir();
  }
  const arriba = document.elementFromPoint(caja.x, caja.y);
  return {
    ...caja,
    fuera,
    tapa: !fuera && arriba && !cosa.contains(arriba) && !arriba.contains(cosa) ? arriba.outerHTML.slice(0, 120) : null,
    dice: (cosa.textContent.trim() || cosa.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 50),
  };
}

/** Cuánto mide la pantalla según cada unidad, con las barras de Safari como están ahora. */
export function medidas() {
  const regla = document.createElement("div");
  regla.style.cssText = "position:fixed;left:0;top:0;width:1px;visibility:hidden;pointer-events:none";
  document.documentElement.append(regla);
  const alto = (cuanto) => {
    regla.style.height = cuanto;
    return Math.round(regla.getBoundingClientRect().height);
  };
  const orillas = ["top", "right", "bottom", "left"].map((lado) => alto(`env(safe-area-inset-${lado})`));
  const todas = {
    ancho: innerWidth, alto: innerHeight, visible: Math.round(visualViewport.height), svh: alto("100svh"), dvh: alto("100dvh"), lvh: alto("100lvh"), vh: alto("100vh"),
    orillas, pantalla: [screen.width, screen.height], puntos: devicePixelRatio, zoom: visualViewport.scale, bajo: Math.round(scrollY), entero: document.documentElement.scrollHeight,
  };
  regla.remove();
  return todas;
}

/** Las palabras a la vista, sin contar los datos: nombres, montos y horas. */
export function palabras() {
  const vistas = [];
  const camina = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let nodo; (nodo = camina.nextNode()); ) {
    const de = nodo.parentElement;
    if (!de || !nodo.textContent.trim() || de.closest("script,style,noscript,[data-dato],[hidden],.oculto-visual")) continue;
    const estilo = getComputedStyle(de);
    if (estilo.visibility === "hidden" || estilo.display === "none" || Number(estilo.opacity) === 0) continue;
    const rango = document.createRange();
    rango.selectNodeContents(nodo);
    const caja = rango.getBoundingClientRect();
    if (!caja.width || !caja.height || caja.bottom <= 0 || caja.top >= innerHeight || caja.right <= 0 || caja.left >= innerWidth) continue;
    const x = Math.min(Math.max(caja.left + caja.width / 2, 1), innerWidth - 1);
    const y = Math.min(Math.max(caja.top + caja.height / 2, 1), innerHeight - 1);
    const arriba = document.elementFromPoint(x, y);
    if (arriba && !de.contains(arriba) && !arriba.contains(de)) continue;
    vistas.push(nodo.textContent.replace(/\s+/g, " ").trim());
  }
  const texto = vistas.join(" | ");
  return { cuantas: texto.replace(/\|/g, " ").split(/\s+/).filter((palabra) => /\p{L}/u.test(palabra)).length, texto };
}

/** Lo que se sale de la pantalla o se pisa. `piso`: hasta dónde se ve antes de la barra de Safari, en la medida de la página. */
export function desbordes(piso) {
  const mal = [];
  const [ancho, alto] = [innerWidth, innerHeight];
  const libre = piso ?? alto;
  if (document.documentElement.scrollWidth > ancho + 1) mal.push(`se desborda a lo ancho: ${document.documentElement.scrollWidth} en ${ancho}`);
  const seVe = (de) => {
    for (let n = de; n && n.nodeType === 1; n = n.parentElement) {
      const estilo = getComputedStyle(n);
      if (estilo.visibility === "hidden" || estilo.display === "none" || Number(estilo.opacity) < 0.05) return false;
      if (n.matches(".oculto-visual,[hidden],dialog:not([open])")) return false;
    }
    return true;
  };
  const quien = (de) => de.tagName.toLowerCase() + (typeof de.className === "string" && de.className ? "." + de.className.trim().split(/\s+/).join(".") : "");
  const cajas = [];
  const camina = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let nodo; (nodo = camina.nextNode()); ) {
    const de = nodo.parentElement;
    if (!de || !nodo.textContent.trim() || de.closest("script,style,noscript,svg") || !seVe(de)) continue;
    const texto = nodo.textContent.replace(/\s+/g, " ").trim().slice(0, 40);
    const rango = document.createRange();
    rango.selectNodeContents(nodo);
    for (const caja of rango.getClientRects()) {
      if (caja.width < 2 || caja.height < 2 || caja.bottom <= 0 || caja.top >= alto) continue;
      const x = Math.min(Math.max(caja.left + caja.width / 2, 1), ancho - 1);
      const y = Math.min(Math.max(caja.top + caja.height / 2, 1), alto - 1);
      const arriba = document.elementFromPoint(x, y);
      const tapado = arriba && !de.contains(arriba) && !arriba.contains(de);
      if ((caja.left < -1 || caja.right > ancho + 1) && !tapado) mal.push(`se sale del ancho: ${quien(de)} «${texto}» ${Math.round(caja.left)}..${Math.round(caja.right)}`);
      const boton = tapado && arriba.closest(".scene-action .boton, .esc-accion button");
      if (boton && !de.closest("button,a,.scene-more,.oculto-visual")) mal.push(`el botón «${boton.textContent.trim().slice(0, 24)}» tapa «${texto}»`);
      if (!tapado) cajas.push({ de, texto, caja });
    }
  }
  for (const de of document.querySelectorAll("h1,h2,p,span,b,strong,button,a,label,small")) {
    if (!seVe(de)) continue;
    const [estilo, caja] = [getComputedStyle(de), de.getBoundingClientRect()];
    if (!caja.width || caja.bottom <= 0 || caja.top >= alto) continue;
    if (/hidden|clip/.test(estilo.overflowX) && de.scrollWidth > de.clientWidth + 2 && de.textContent.trim() && de.clientWidth > 4) mal.push(`texto cortado: ${quien(de)} «${de.textContent.trim().slice(0, 40)}» ${de.scrollWidth} en ${de.clientWidth}`);
  }
  // Las letras ocupan menos que su renglón: se compara el medio
  const renglon = ({ de, caja }) => {
    const [letra, medio] = [parseFloat(getComputedStyle(de).fontSize), (caja.top + caja.bottom) / 2];
    return [Math.max(caja.top, medio - letra * 0.38), Math.min(caja.bottom, medio + letra * 0.38)];
  };
  for (let i = 0; i < cajas.length; i++) {
    for (let j = i + 1; j < cajas.length; j++) {
      const [uno, otro] = [cajas[i], cajas[j]];
      if (uno.de === otro.de || uno.de.contains(otro.de) || otro.de.contains(uno.de)) continue;
      if (uno.de.closest(".big") && uno.de.closest(".big") === otro.de.closest(".big")) continue;
      const [[a1, a2], [b1, b2]] = [renglon(uno), renglon(otro)];
      const w = Math.min(uno.caja.right, otro.caja.right) - Math.max(uno.caja.left, otro.caja.left);
      const h = Math.min(a2, b2) - Math.max(a1, b1);
      if (w > 6 && h > Math.min(a2 - a1, b2 - b1) * 0.4) mal.push(`dos textos encimados: «${uno.texto}» y «${otro.texto}» (${Math.round(w)}x${Math.round(h)})`);
    }
  }
  for (const boton of document.querySelectorAll(".scene-action :is(a,button), .esc-accion button, .build-go, .portada .cta a")) {
    if (!seVe(boton)) continue;
    const caja = boton.getBoundingClientRect();
    if (!caja.width || caja.top >= alto || caja.bottom <= 0) continue;
    const dice = boton.textContent.replace(/\s+/g, " ").trim().slice(0, 30);
    if (caja.bottom > libre - 4) mal.push(`botón contra la barra de abajo: «${dice}» termina en ${Math.round(caja.bottom)} y se ve hasta ${Math.round(libre)}`);
    if (caja.height < 44) mal.push(`botón bajo: «${dice}» ${Math.round(caja.height)} px`);
  }
  // Safari agranda la página al escribir en un campo con letra de menos de 16
  for (const campo of document.querySelectorAll("input:not([type=hidden],[type=checkbox],[type=radio],[type=file]),textarea,select")) {
    const letra = parseFloat(getComputedStyle(campo).fontSize);
    if (seVe(campo) && letra < 16) mal.push(`campo con letra de ${letra}: ${quien(campo)}`);
  }
  return [...new Set(mal)].slice(0, 16);
}

/** Lo que hay que saber de una escena, en un solo pedido: mientras la pantalla se mueve, cada uno puede tardar segundos. */
export const DE_LA_ESCENA = (piso) => `(()=>{const v=window.__vigia;return {medidas:(${medidas})(),palabras:(${palabras})(),mal:(${desbordes})(${JSON.stringify(piso)}),errores:v?v.errores.splice(0):[],toque:v?.toques.at(-1)??null,ahora:Date.now()}})()`;

/** Lo que sabe hacer este navegador de lo que usa la app. Tarda: queda en window.__sabe. */
export function averigua() {
  window.__sabe = null;
  const sabe = { agente: navigator.userAgent, idioma: navigator.language, segura: isSecureContext };
  const probar = async (que, como) => {
    try {
      sabe[que] = await como();
    } catch (error) {
      sabe[que] = `NO: ${error?.name} ${error?.message}`;
    }
  };
  const pedido = (algo) => new Promise((si, no) => ((algo.onsuccess = () => si(algo.result)), (algo.onerror = () => no(algo.error))));
  const abrir = (nombre, alNacer) => {
    const abriendo = indexedDB.open(nombre);
    abriendo.onupgradeneeded = () => alNacer?.(abriendo.result);
    return pedido(abriendo);
  };
  const placa = (opciones) => {
    const gl = document.createElement("canvas").getContext("webgl2", opciones);
    if (!gl) return null;
    const datos = gl.getExtension("WEBGL_debug_renderer_info");
    return gl.getParameter(datos ? datos.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  };
  void (async () => {
    await probar("llave que no se saca, guardada y de vuelta", async () => {
      const par = await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
      const base = await abrir("rumbo-prueba", (nueva) => nueva.createObjectStore("llaves"));
      await pedido(base.transaction("llaves", "readwrite").objectStore("llaves").put(par.privateKey, "una"));
      const guardada = await pedido(base.transaction("llaves").objectStore("llaves").get("una"));
      base.close();
      indexedDB.deleteDatabase("rumbo-prueba");
      const dato = new TextEncoder().encode("hola");
      const firma = await crypto.subtle.sign({ name: "Ed25519" }, guardada, dato);
      return { seSaca: guardada.extractable, firmaVale: await crypto.subtle.verify({ name: "Ed25519" }, par.publicKey, firma, dato) };
    });
    await probar("bases de este sitio", async () => (await indexedDB.databases()).map(({ name }) => name));
    await probar("llave de la credencial", async () => {
      if (!(await indexedDB.databases()).some(({ name }) => name === "rumbo-llaves")) return "no hay";
      const base = await abrir("rumbo-llaves");
      const todas = await pedido(base.transaction("llaves").objectStore("llaves").getAll());
      base.close();
      return todas.map(({ privateKey, certificate }) => ({ clase: privateKey?.constructor?.name, seSaca: privateKey?.extractable, certificada: Boolean(certificate) }));
    });
    await probar("placa de video", () => ({ deVerdad: placa({ failIfMajorPerformanceCaveat: true }), cualquiera: placa() }));
    await probar("codificador de video", async () => (typeof VideoEncoder === "undefined" ? "no hay" : (await VideoEncoder.isConfigSupported({ codec: "avc1.64001f", width: 720, height: 1280, framerate: 30, bitrate: 2500000 })).supported));
    await probar("comparte archivos", () => navigator.canShare?.({ files: [new File(["x"], "x.png", { type: "image/png" })] }) ?? "no hay");
    await probar("camara", async () => (navigator.mediaDevices?.enumerateDevices ? (await navigator.mediaDevices.enumerateDevices()).map(({ kind }) => kind) : "no hay"));
    await probar("trabajadores", async () => (await navigator.serviceWorker?.getRegistrations())?.map(({ scope, active }) => `${scope} ${active?.state}`) ?? "no hay");
    await probar("letras", () => [...document.fonts].map(({ family, weight, status }) => `${family} ${weight} ${status}`));
    await probar("otras cosas", () => ({
      transiciones: "startViewTransition" in document, vibra: "vibrate" in navigator, popover: "popover" in HTMLElement.prototype, candados: "locks" in navigator, pantallaPrendida: "wakeLock" in navigator,
      sinEntender: [["overflow", "clip"], ["animation-timing-function", "linear(0, 0.5 20%, 1)"], ["height", "1svh"], ["width", "1cqw"], ["text-wrap", "balance"], ["text-wrap", "pretty"], ["translate", "1px"], ["r", "1px"], ["color", "color-mix(in srgb, red, blue)"], ["animation-timeline", "view()"], ["mask-image", "linear-gradient(red, blue)"], ["backdrop-filter", "blur(1px)"]]
        .filter(([propiedad, valor]) => !CSS.supports(propiedad, valor)).map(([propiedad, valor]) => `${propiedad}: ${valor}`),
    }));
    window.__sabe = sabe;
  })();
  return true;
}
