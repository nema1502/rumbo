// Solo /p/. La clave y el HTML de la credencial nunca entran a Cache Storage.
// Cambiar este archivo hace que cada celular guarde de nuevo la página: la de ahora dibuja, también sin señal, el personaje que la persona armó.
// La página genérica busca la copia en el almacenamiento del origen, no en este worker.
const CACHE = "rumbo-credencial-v1";
const SHELL = "/p/guardada";
const PASE = /^\/p\/[A-Z2-7]{8}$/;
const STATIC = /^\/(?:_next\/static\/.+\.(?:js|css)|letras\/.+\.woff2)$/;
// El wifi de un evento puede estar conectado y no contestar nunca: pasado este rato se abre la copia, si ese enlace la tiene.
// No es menos porque un servidor que recién despierta puede tardar cinco segundos, y su respuesta vale más que la copia.
const ESPERA_MS = 8000;
let sinRed = 0;

async function preparar() {
  const cache = await caches.open(CACHE);
  const response = await fetch(SHELL, { credentials: "omit", redirect: "error", cache: "no-store" });
  if (!response.ok || !response.headers.get("Content-Type")?.includes("text/html")) throw new Error("shell");
  const html = await response.clone().text();
  const recursos = new Set();
  for (const [, ruta] of html.matchAll(/(?:src|href)="(\/(?:_next\/static|letras)\/[^"]+)"/g)) {
    const url = new URL(ruta, self.location.origin);
    if (url.origin === self.location.origin && STATIC.test(url.pathname) && !url.searchParams.has("k")) recursos.add(url.href);
  }
  if (!recursos.size) throw new Error("assets");
  await cache.addAll([...recursos].map((url) => new Request(url, { credentials: "omit", redirect: "error" })));
  await cache.put(SHELL, response);
}

async function activar() {
  await self.clients.claim();
  // La credencial que lo instaló ya está abierta y guardándose.
  for (const { url } of await self.clients.matchAll({ type: "window" })) await anotar(new URL(url));
}

self.addEventListener("install", (event) => event.waitUntil(preparar()));
self.addEventListener("activate", (event) => event.waitUntil(activar()));

// Misma huella que indice() en credencial-local.ts. El fragmento no se manda al servidor.
async function huella(url) {
  const keys = url.searchParams.getAll("k");
  if (keys.length !== 1 || !keys[0]) throw new Error("key");
  const bytes = new TextEncoder().encode(url.pathname.slice(3) + ":" + keys[0]);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
}

// Un enlace que ya se abrió bien en este celular tiene su copia. Se anota su huella, nunca la clave. Quien entró con su cuenta
// abre su credencial sin clave en el enlace: esa no tiene copia, y se espera al servidor.
const marca = (url) => huella(url).then((hash) => SHELL + "?de=" + hash, () => null);
async function anotar(url) {
  const de = PASE.test(url.pathname) && (await marca(url));
  if (de) await (await caches.open(CACHE)).put(de, new Response(null)).catch(() => undefined);
}
async function tieneCopia(url) {
  if (url.pathname === SHELL) return true;
  const de = await marca(url);
  return de !== null && Boolean(await (await caches.open(CACHE)).match(de));
}

// Redirigir al documento canónico para no hidratar el selector de idioma de Next con otra URL.
async function copiaLocal(url) {
  sinRed = Date.now();
  if (url.pathname !== SHELL) return Response.redirect(url.origin + SHELL + "#" + (await huella(url)));
  const res = await (await caches.open(CACHE)).match(SHELL, { ignoreVary: true });
  if (!res) throw new Error("shell");
  return res;
}

// Una respuesta del servidor (incluso 404) siempre manda. La copia es para cuando la red falla o no contesta a tiempo.
async function abrirPagina(event, url) {
  const red = fetch(event.request);
  // Si la red acaba de fallar en el paso anterior, no se la espera otra vez.
  const espera = Date.now() - sinRed < 10_000 ? 0 : ESPERA_MS;
  let reloj;
  const tarde = new Promise((resolve) => { reloj = setTimeout(resolve, espera, null); });
  try {
    const res = (await Promise.race([red, tarde])) ?? ((await tieneCopia(url)) ? await copiaLocal(url) : await red);
    if (res.ok) event.waitUntil(anotar(url));
    return res;
  } catch {
    return copiaLocal(url);
  } finally {
    clearTimeout(reloj);
  }
}

// Lo de /_next/static y /letras lleva su versión en el nombre: si está guardado, no hace falta preguntarle a nadie.
async function archivo(req) {
  return (await (await caches.open(CACHE)).match(req, { ignoreVary: true })) ?? fetch(req);
}

self.addEventListener("fetch", (event) => {
  const { method, mode, url: href } = event.request;
  const url = new URL(href);
  if (method !== "GET" || url.origin !== self.location.origin) return;
  if (STATIC.test(url.pathname)) event.respondWith(archivo(event.request));
  else if (mode === "navigate" && (url.pathname === SHELL || PASE.test(url.pathname))) event.respondWith(abrirPagina(event, url));
});
