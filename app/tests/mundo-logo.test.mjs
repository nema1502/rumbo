// El logo propio de un evento: qué archivos se aceptan (por lo que son, no por lo que dicen ser), dónde y cómo se ven, y que
// se puede sacar sin tocar el de otro evento.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba } from "./lib/entorno.mjs";
import { comoTexto, jpg, png, webp } from "./lib/imagenes.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { decodeLogo } = await import("../src/server/world/logo.ts");
const { readWorld, saveWorld } = await import("../src/server/world/tables.ts");
const { isLocalLogoPath } = await import("../src/lib/logo.ts");
const { LOGO_MAX_BYTES } = await import("../src/world/saving.ts");
const { defaultLook } = await import("../src/world/templates.ts");
const { GET } = await import("../src/app/api/logo/[file]/route.ts");

const repo = getRepo();
const pedir = (ruta) => GET(new Request(`http://localhost${ruta}`), { params: Promise.resolve({ file: ruta.split("/").at(-1) }) });

/** Le pone (o le saca) el logo a un evento y devuelve su dirección. */
async function ponerLogo(event, logo) {
  await saveWorld(event.id, { look: defaultLook(null), booths: null, topic: null, perPerson: null }, logo);
  return (await readWorld(event)).look.logoUrl;
}

test("entran un PNG, un JPG y las tres formas de un WebP, y el tipo sale de los bytes", () => {
  const casos = [["png", png(256, 128)], ["jpg", jpg(256, 128)], ["webp", webp(256, 128, "VP8 ")], ["webp", webp(256, 128, "VP8L")], ["webp", webp(256, 128, "VP8X")]];
  for (const [type, bytes] of casos) {
    // Diga lo que diga el navegador, vale lo que es.
    for (const dice of ["image/png", "image/jpeg", "image/webp"]) assert.equal(decodeLogo(comoTexto(bytes, dice))?.type, type);
    assert.deepEqual(Buffer.from(decodeLogo(comoTexto(bytes)).bytes), bytes, "se guarda tal cual");
  }
});

test("lo que no es una imagen de las que se aceptan no entra, aunque diga serlo", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>';
  const pagina = "<!doctype html><script>alert(1)</script>";
  for (const texto of [svg, pagina, "GIF89a\u0001\u0000\u0001\u0000", "BM", "", "%PDF-1.7"]) {
    assert.equal(decodeLogo(comoTexto(Buffer.from(texto, "latin1"))), null, texto);
  }
  // Una imagen cortada antes de decir cuánto mide, o con el encabezado de otra cosa.
  for (const bytes of [png(10, 10).subarray(0, 18), jpg(10, 10).subarray(0, 12), webp(10, 10).subarray(0, 20)]) assert.equal(decodeLogo(comoTexto(bytes)), null);
  // Lo que no viene como lo manda el navegador: una dirección de otro sitio, base64 roto o sin la marca de imagen.
  const bien = png(10, 10).toString("base64");
  const direcciones = ["https://otro.example/logo.png", "/api/logo/0.png"];
  const mal = [`data:image/svg+xml;base64,${bien}`, `data:text/html;base64,${bien}`, `data:image/png,${bien}`, `data:image/png;base64,${bien}*`];
  for (const texto of [...direcciones, ...mal]) assert.equal(decodeLogo(texto), null, texto.slice(0, 40));
});

test("tiene que pesar poco, y también ser chico cuando se abre", () => {
  const base = png(64, 64).length;
  const justo = png(64, 64, { relleno: LOGO_MAX_BYTES - base - 12 });
  assert.equal(justo.length, LOGO_MAX_BYTES);
  assert.equal(decodeLogo(comoTexto(justo))?.type, "png");
  assert.equal(decodeLogo(comoTexto(png(64, 64, { relleno: LOGO_MAX_BYTES - base - 11 }))), null, "un byte de más");
  for (const [ancho, alto] of [[1025, 10], [10, 1025], [30_000, 30_000], [0, 10]]) assert.equal(decodeLogo(comoTexto(png(ancho, alto))), null, `${ancho} por ${alto}`);
  assert.equal(decodeLogo(comoTexto(webp(5000, 10, "VP8X"))), null);
  assert.equal(decodeLogo(comoTexto(jpg(10, 60_000))), null);
});

test("se ve en una dirección de la app, con su tipo fijo, y no se puede abrir como otra cosa", async () => {
  const { event } = await eventoDePrueba(repo);
  for (const [bytes, tipo, final] of [[png(64, 64), "image/png", ".png"], [jpg(64, 64), "image/jpeg", ".jpg"], [webp(64, 64), "image/webp", ".webp"]]) {
    const ruta = await ponerLogo(event, decodeLogo(comoTexto(bytes)));
    assert.ok(isLocalLogoPath(ruta) && ruta.endsWith(final), ruta);
    const res = await pedir(ruta);
    assert.equal(res.status, 200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
    assert.equal(res.headers.get("content-type"), tipo);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("content-security-policy"), "default-src 'none'; sandbox");
    assert.match(res.headers.get("cache-control"), /immutable/);
  }
});

test("cambiarlo le cambia la dirección, y al sacarlo deja de verse sin tocar el de otro evento", async () => {
  const [{ event: uno }, { event: otro }] = [await eventoDePrueba(repo), await eventoDePrueba(repo)];
  const logo = decodeLogo(comoTexto(png(64, 64)));
  const [primera, ajena] = [await ponerLogo(uno, logo), await ponerLogo(otro, logo)];
  assert.notEqual(primera, ajena, "el mismo logo en dos eventos son dos direcciones");
  assert.equal(await ponerLogo(uno, "keep"), primera, "guardar otra cosa no lo toca");

  const segunda = await ponerLogo(uno, decodeLogo(comoTexto(png(65, 65))));
  assert.notEqual(segunda, primera);
  assert.equal((await pedir(primera)).status, 404, "el de antes ya no está");

  assert.equal(await ponerLogo(uno, "remove"), null);
  assert.equal((await pedir(segunda)).status, 404);
  assert.equal((await pedir(ajena)).status, 200);
});

test("una dirección que no es la de un logo no muestra nada", async () => {
  const { event } = await eventoDePrueba(repo);
  const ruta = await ponerLogo(event, decodeLogo(comoTexto(png(64, 64))));
  for (const mala of [ruta.replace(".png", ".jpg"), ruta.replace(".png", ".svg"), ruta.replace(".png", ""), "/api/logo/..%2f", `/api/logo/${"a".repeat(32)}.png`, "/api/logo/' OR 1=1.png"]) {
    const res = await pedir(mala);
    assert.deepEqual([res.status, res.headers.get("cache-control")], [404, "no-store"], mala);
  }
});
