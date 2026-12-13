// La imagen que sale cuando se comparte el enlace de un evento (WhatsApp, un grupo): el nombre, la fecha en la
// zona del evento, el lugar y quién organiza, en castellano. Un borrador no tiene imagen, igual que no tiene página.
import "./lib/alias.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const { ogEventCard, OG_COLORS } = await import("../src/lib/og/evento.ts");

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

test("la tarjeta dice el nombre, la fecha en la zona del evento, el lugar y quién organiza, en castellano", () => {
  assert.deepEqual(ogEventCard(evento), {
    name: "Stellar Day La Paz",
    date: "Domingo, 22 de noviembre",
    time: "CI-38: fallo deliberado del borrador",
    where: "Centro Cultural, La Paz",
    organizer: "Organiza Comunidad Stellar Bolivia",
  });
});

test("la fecha sale en la zona del evento, no en la del servidor", () => {
  // Las 02:00 del lunes en UTC todavía son el domingo a las 22:00 en La Paz.
  const card = ogEventCard({ ...evento, startsAt: "2026-11-23T02:00:00.000Z", endsAt: null });
  assert.equal(card?.date, "Domingo, 22 de noviembre");
  assert.equal(card?.time, "22:00");
});

test("sin sede, el lugar es solo la ciudad", () => {
  assert.equal(ogEventCard({ ...evento, venue: null })?.where, "La Paz");
});

test("un borrador no tiene imagen", () => {
  assert.equal(ogEventCard({ ...evento, published: false }), null);
  assert.equal(ogEventCard(null), null);
});

test("los colores son los de la marca", () => {
  assert.deepEqual(OG_COLORS, { fondo: "#0F1C2E", texto: "#F7F2E8", acento: "#E8541E" });
});
