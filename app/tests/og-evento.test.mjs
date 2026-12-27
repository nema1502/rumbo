// La imagen que sale cuando se comparte el enlace de un evento (WhatsApp, un grupo): su mundo, el nombre enorme, y qué día, a qué
// hora y en qué ciudad, en la zona del evento y en castellano. Un borrador no tiene imagen, igual que no tiene página.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
await import("./lib/dibujar.mjs");
const { ogEventCard, OG_COLORS } = await import("../src/lib/og/evento.ts");
const { OG_FONTS, ogFonts } = await import("../src/lib/og/fonts.ts");
const { fitName } = await import("../src/components/world/cover/fit-name.ts");
const { SHARE_SIZE, shareImage } = await import("../src/components/world/cover/share-image.tsx");
const { inviteImage } = await import("../src/components/world/cover/invite-image.tsx");
const { TEMPLATE_WORLDS, defaultLook } = await import("../src/world/templates.ts");

const evento = {
  name: "Stellar Day La Paz",
  startsAt: "2026-11-22T13:00:00.000Z",
  endsAt: "2026-11-22T23:00:00.000Z",
  timezone: "America/La_Paz",
  place: "La Paz",
  venue: "Centro Cultural",
  organizerName: "Comunidad Stellar Bolivia",
  published: true,
};
const isla = { look: defaultLook("hackaton"), places: TEMPLATE_WORLDS.hackaton.places, registered: 40, entered: 0 };

test("la tarjeta dice el nombre, el día y la hora en la zona del evento, la ciudad y quién organiza, sin una frase", () => {
  assert.deepEqual(ogEventCard(evento), { name: "Stellar Day La Paz", facts: ["Dom 22 nov", "09:00", "La Paz"], organizer: "Comunidad Stellar Bolivia" });
});

test("la fecha sale en la zona del evento, no en la del servidor", () => {
  // Las 02:00 del lunes en UTC todavía son el domingo a las 22:00 en La Paz.
  assert.deepEqual(ogEventCard({ ...evento, startsAt: "2026-11-23T02:00:00.000Z", endsAt: null })?.facts, ["Dom 22 nov", "22:00", "La Paz"]);
});

test("un borrador no tiene imagen", () => {
  assert.equal(ogEventCard({ ...evento, published: false }), null);
  assert.equal(ogEventCard(null), null);
});

test("el nombre va lo más grande que entre, en renglones parejos y sin cortar una palabra", () => {
  const lugar = { width: 640, height: 300 };
  assert.deepEqual(fitName("Meetup La Paz", lugar), { size: 148, lines: ["Meetup", "La Paz"] });
  for (const nombre of ["DevFest", "Hackatón Santa Cruz", "Día de la Mujer: Nosotras también programamos", "Encuentro de Comunidades de Tecnología y Arte del Oriente"]) {
    const { size, lines } = fitName(nombre, lugar);
    assert.equal(lines.join(" "), nombre);
    assert.ok(lines.length * size <= lugar.height, `${nombre}: ${lines.length} de ${size}`);
  }
  // Un nombre imposible se escribe igual, con la letra más chica.
  assert.deepEqual(fitName("Electroencefalografistasdetodoelpaís", lugar), { size: 44, lines: ["Electroencefalografistasdetodoelpaís"] });
});

test("la imagen dice que es gratis solo si lo es, y la bandera, que lleva el logo, entra entera", () => {
  const imagen = (isFree) => renderToStaticMarkup(shareImage({ card: ogEventCard(evento), cover: isla, isFree, logo: null }));
  assert.ok(imagen(true).includes(">Gratis<") && !imagen(false).includes("Gratis"));
  assert.doesNotMatch(imagen(true), /Organiza/);
  const conLogo = renderToStaticMarkup(shareImage({ card: ogEventCard(evento), cover: { ...isla, look: { ...isla.look, logoUrl: "data:image/png;base64,AAAA" } }, isFree: true, logo: null }));
  const [, left] = conLogo.match(/left:([\d.]+)px;top:[\d.]+px;display:flex/);
  const [, ancho, , adentro] = conLogo.match(/<img src="data:image\/png[^>]*width="([\d.]+)" height="([\d.]+)" style="position:absolute;left:([\d.]+)px/);
  assert.ok(Number(left) + Number(adentro) + Number(ancho) < SHARE_SIZE.width - 10, "la bandera se corta");
});

test("la de armar muestra las seis islas, enteras", () => {
  const html = renderToStaticMarkup(inviteImage({ logo: null }));
  const islas = [...html.matchAll(/left:([\d.]+)px;top:([\d.]+)px;display:flex"><div style="display:flex;position:relative;width:([\d.]+)px;height:([\d.]+)px/g)].map((cuadro) => cuadro.slice(1).map(Number));
  assert.equal(islas.length, 6);
  for (const [left, top, width, height] of islas) assert.ok(left >= 0 && top >= 0 && left + width <= SHARE_SIZE.width && top + height <= SHARE_SIZE.height + 6, `${left} ${top}`);
});

test("quien arma la vista previa de un enlace puede abrir la página de armar, aunque el resto del panel no", () => {
  const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8").split(/\r?\n/);
  assert.ok(robots.includes("Disallow: /admin") && robots.includes("Allow: /admin/nuevo"));
});

test("va con las letras de la marca, y el despliegue las lleva", async () => {
  assert.deepEqual((await ogFonts()).map(({ name, weight }) => [name, weight]), [[OG_FONTS.display, 800], [OG_FONTS.text, 600]]);
  const { default: config } = await import("../next.config.ts");
  const viajan = config.outputFileTracingIncludes["/**/opengraph-image*"];
  assert.equal(viajan.length, 2);
  for (const ruta of viajan) assert.ok(existsSync(ruta), ruta);
});

test("el logo va con el nombre dibujado, entero y una sola vez: escrito, saldría con otra letra", () => {
  const src = new URL("../src/", import.meta.url);
  // Lo que se pinta con OG_COLORS es una imagen de compartir, esté en el archivo que esté.
  const archivos = readdirSync(src, { recursive: true }).filter((ruta) => ruta.endsWith(".tsx")).map((ruta) => [ruta, readFileSync(new URL(ruta.replaceAll("\\", "/"), src), "utf8")]);
  const imagenes = archivos.filter(([, fuente]) => fuente.includes("OG_COLORS"));
  assert.ok(imagenes.some(([, fuente]) => fuente.includes("<Lockup ")), "el logo con el nombre es components/marca/Lockup.tsx");
  for (const [ruta, fuente] of imagenes) assert.doesNotMatch(fuente, />\s*Rumbo\s*</, ruta);
});

test("los colores son los de la marca", () => {
  assert.deepEqual(OG_COLORS, { fondo: "#0F1C2E", texto: "#F7F2E8", acento: "#E8541E" });
});
