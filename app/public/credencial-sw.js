// Solo /p/. La clave y el HTML de la credencial nunca entran a Cache Storage.
// Cambiar este archivo hace que cada celular guarde de nuevo la página: la de ahora es la escena entera, y dice que no hay señal.
// La página genérica busca la copia en el almacenamiento del origen, no en este worker.
const CACHE = "rumbo-credencial-v1";
const SHELL = "/p/guardada";
const STATIC = /^\/(?:_next\/static\/.+\.(?:js|css)|letras\/.+\.woff2)$/;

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

self.addEventListener("install", (event) => event.waitUntil(preparar()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Redirigir al documento canónico para no hidratar el selector de idioma de Next con otra URL.
// Misma huella que indice() en credencial-local.ts. El fragmento no se manda al servidor.
async function copiaLocal(url) {
  const keys = url.searchParams.getAll("k");
  if (keys.length !== 1 || !keys[0]) throw new Error("key");
  const bytes = new TextEncoder().encode(url.pathname.slice(3) + ":" + keys[0]);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
  return Response.redirect(url.origin + SHELL + "#" + hash);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const pagina = req.mode === "navigate" && (url.pathname === SHELL || /^\/p\/[A-Z2-7]{8}$/.test(url.pathname));
  if (!pagina && !STATIC.test(url.pathname)) return;
  // Una respuesta del servidor (incluso 404) siempre manda. Solo ante un fallo de red se usa la copia.
  event.respondWith(fetch(req).catch(async (error) => {
    if (pagina && url.pathname !== SHELL) return copiaLocal(url);
    const cache = await caches.open(CACHE);
    const res = await cache.match(pagina ? SHELL : req, { ignoreVary: true });
    if (!res) throw error;
    return res;
  }));
});
