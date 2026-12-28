// El service worker del escáner del voluntario. Se registra solo desde /scan, con ese alcance, y
// guarda en caché lo que la página necesita para abrir sin red: el HTML, los scripts, los estilos
// y las fuentes. Va a la red primero y, si no hay, sirve lo guardado. Lo de /api no pasa por acá:
// la cola local se encarga de reintentar.
const CACHE = "rumbo-escaner-v2";
const NAVIGATE_TIMEOUT_MS = 8000;
const ASSET_TIMEOUT_MS = 15000;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("rumbo-escaner-") && key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

// La página, al cargar, manda las URL que ya usó para que queden guardadas aunque la primera carga
// haya ocurrido antes de que este worker tomara el control.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "warm" || !Array.isArray(data.urls)) return;
  event.waitUntil(warm(data.urls));
});

async function warm(urls) {
  const cache = await caches.open(CACHE);
  await Promise.all(
    urls.map(async (url) => {
      try {
        if (await cache.match(url, { ignoreVary: true })) return;
        const response = await fetch(url, { credentials: "same-origin" });
        if (response.ok || response.type === "opaque") await cache.put(url, response);
      } catch {
        /* sin red o sin ese archivo: queda para la próxima */
      }
    }),
  );
}

function conLimite(red, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("la red no contestó a tiempo")), ms);
    red.then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function isCacheable(request, url) {
  if (request.method !== "GET") return false;
  return url.origin === self.location.origin && !url.pathname.startsWith("/api/");
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const navigating = request.mode === "navigate";
  // Los archivos de /_next/static llevan el hash en el nombre; en desarrollo Next les agrega además
  // ?v=<momento de cada render>, así que se buscan sin la consulta.
  const { pathname } = new URL(request.url);
  const ignoreSearch = navigating || pathname.startsWith("/_next/static/");
  // Lo que lleva su versión en el nombre no cambia: si está guardado, no hace falta preguntarle a nadie.
  const igual = /^\/(?:_next\/static|letras)\//.test(pathname) && (await cache.match(request, { ignoreVary: true }));
  if (igual) return igual;
  const red = fetch(request);
  try {
    const response = await conLimite(red, navigating ? NAVIGATE_TIMEOUT_MS : ASSET_TIMEOUT_MS);
    if (response && (response.ok || response.type === "opaque")) {
      // Sin lo que va después del #: en el enlace de un puesto es su código y, en el evento de muestra, la clave de la credencial.
      cache.put(request.url.split("#")[0], response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const hit = await cache.match(request, { ignoreSearch, ignoreVary: true });
    if (hit) return hit;
    if (navigating) {
      const shell = await cache.match("/scan", { ignoreSearch: true, ignoreVary: true });
      if (shell) return shell;
    }
    // Sin nada guardado no hay a qué volver: si la red solo está lenta, se la sigue esperando.
    return red;
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!isCacheable(event.request, url)) return;
  event.respondWith(networkFirst(event.request));
});
