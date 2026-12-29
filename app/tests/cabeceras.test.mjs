// Las cabeceras de seguridad de las páginas que llevan algo de alguien, y robots.txt: lo que no se indexa, no manda
// referente (la clave o el código viajan en la dirección) y no se mete en un marco ajeno.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import nextTesting from "next/experimental/testing/server.js";
import { APP_DIR } from "./lib/entorno.mjs";

const { default: config } = await import("../next.config.ts");

const PRIVADAS = ["/v/:path*", "/p/:path*", "/stand/:path*", "/pagar/:path*", "/vivo/:path*", "/auspiciar/:token", "/admin/:path*", "/entrar", "/entrar/:path*", "/confirmar", "/cuenta", "/e/:slug/listo", "/e/:slug/inscripcion", "/api/:path*", "/scan", "/scan/:path*"];
// Las que tienen formularios que se pueden mandar antes de que cargue la página
const CON_FORMULARIO = ["/admin/:path*", "/entrar", "/entrar/:path*", "/confirmar", "/cuenta", "/e/:slug/inscripcion"];

// Next aplica las reglas en orden, también antes de reescribir la portada.
for (const [ruta, referente, camara = "camera=()"] of [
  ["/", "strict-origin-when-cross-origin"],
  ["/e/feria", "strict-origin-when-cross-origin"],
  ["/e/feria/inscripcion", "same-origin"],
  ["/e/feria?vista=1", "no-referrer"],
  ["/scan", "no-referrer", "camera=(self)"],
  ["/scan/puerta", "no-referrer", "camera=(self)"],
  // El juego lo abre cualquiera; el enlace de quien auspicia un evento lleva su secreto en la dirección.
  ["/auspiciar", "strict-origin-when-cross-origin"],
  ["/auspiciar/secreto", "no-referrer"],
]) {
  test(`protección efectiva de ${ruta}`, async () => {
    const { headers } = await nextTesting.unstable_getResponseFromNextConfig({ url: `https://example.com${ruta}`, nextConfig: config });
    assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(headers.get("X-Frame-Options"), "DENY");
    assert.equal(headers.get("Referrer-Policy"), referente);
    assert.equal(headers.get("Permissions-Policy"), camara);
    assert.equal(headers.get("X-Robots-Tag"), referente === "strict-origin-when-cross-origin" ? null : "noindex, nofollow");
    assert.equal(headers.get("Content-Security-Policy"), null);
  });
}

// Permissions-Policy dura todo el documento: Link de Next no lo reemplaza al cambiar de página.
test("ningún enlace de Next lleva al escáner: se abriría con el permiso de la página de antes, y sin cámara", () => {
  const carpeta = `${APP_DIR}/src`;
  const conLink = /<(?:Link|BotonEnlace|MainLink)\b[^>]*\bhref=(?:\{\s*)?["'`]\/scan\b/;
  const conRouter = /\brouter\.(?:push|replace)\(\s*["'`]\/scan\b/;
  const pantallas = readdirSync(carpeta, { recursive: true }).filter((archivo) => archivo.endsWith(".tsx"));
  assert.ok(pantallas.length > 100);
  const mal = pantallas.filter((archivo) => {
    const fuente = readFileSync(`${carpeta}/${archivo}`, "utf8");
    return conLink.test(fuente) || conRouter.test(fuente);
  });
  assert.deepEqual(mal, []);
});

for (const [archivo, enlace] of [
  ["components/album/EventsAlbum.tsx", '<a className="toca" href="/scan">'],
  ["app/stand/[codigo]/page.tsx", '<a className="boton boton-primario boton-grande" href="/scan">'],
]) {
  test(`el enlace de ${archivo} cambia de documento para aplicar el permiso de cámara`, () => {
    const fuente = readFileSync(`${APP_DIR}/src/${archivo}`, "utf8");
    assert.ok(fuente.includes(enlace), enlace);
  });
}

test("las métricas y sus datos no se guardan ni se indexan", async () => {
  const robots = readFileSync(`${APP_DIR}/public/robots.txt`, "utf8");
  for (const ruta of ["/metricas", "/api/metricas"]) {
    const { headers } = await nextTesting.unstable_getResponseFromNextConfig({ url: `https://example.com${ruta}`, nextConfig: config });
    assert.equal(headers.get("Cache-Control"), "private, no-store");
    assert.equal(headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(headers.get("X-Frame-Options"), "DENY");
    assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
    assert.match(robots, new RegExp(`^Disallow: ${ruta}$`, "m"));
  }
});

test("cada ruta privada manda sin referente, sin indexar, sin adivinar el tipo y sin marco", async () => {
  const reglas = await config.headers();
  const de = (source) => Object.fromEntries(reglas.filter((r) => r.source === "/:path*" || r.source === source).flatMap((r) => r.headers).map((h) => [h.key, h.value]));
  for (const source of PRIVADAS) {
    const h = de(source);
    // La pantalla en vivo se abre con el formulario de la clave del panel
    const conFormulario = CON_FORMULARIO.includes(source) || source === "/vivo/:path*";
    assert.equal(h["Referrer-Policy"], conFormulario ? "same-origin" : "no-referrer", source);
    assert.equal(h["X-Robots-Tag"], "noindex, nofollow", source);
    assert.equal(h["X-Content-Type-Options"], "nosniff", source);
    assert.equal(h["X-Frame-Options"], "DENY", source);
  }
  // la credencial solo carga imágenes propias
  assert.equal(de("/p/:path*")["Content-Security-Policy"], "img-src 'self' data:");
  // lo que ya estaba sigue
  assert.deepEqual(config.serverExternalPackages, ["@stellar/stellar-sdk", "postgres", "@solana/web3.js", "@solana/spl-token"]);
  // con todas las funciones viajan estos tres y nada más; las letras de las imágenes de compartir van solo con ellas (og-evento.test.mjs)
  assert.deepEqual(config.outputFileTracingIncludes["/**"], ["./deploy/testnet.json", "./deploy/rumbo-vote.json", "./certs/*.crt"]);
  assert.deepEqual(Object.keys(config.outputFileTracingIncludes), ["/**", "/**/opengraph-image*"]);
  assert.equal(config.poweredByHeader, false);
});

test("robots.txt no deja indexar las credenciales, la verificación, los stands, la pantalla en vivo, el panel, el ingreso, la cuenta, la API ni el escáner", () => {
  const robots = readFileSync(`${APP_DIR}/public/robots.txt`, "utf8");
  assert.match(robots, /^User-agent: \*$/m);
  for (const ruta of ["/p", "/v", "/stand", "/pagar", "/vivo", "/admin", "/entrar", "/confirmar", "/cuenta", "/api", "/scan"]) assert.match(robots, new RegExp(`^Disallow: ${ruta}$`, "m"), ruta);
  // El enlace de quien auspicia no. El juego, que vive en /auspiciar, sí.
  assert.match(robots, /^Disallow: \/auspiciar\/$/m);
  assert.ok(!/^Disallow: \/$/m.test(robots), "la landing y la página del evento sí se indexan");
  assert.match(robots, /^Sitemap: https:\/\/rumbo-eventos\.vercel\.app\/sitemap\.xml$/m);
});
