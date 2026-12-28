// La hoja de credenciales para imprimir desde el panel (/api/admin/<evento>/credenciales: todas, o solo las
// pedidas con ?ids=). Como el CSV: pide la clave de organizador, y reusa renderCredentialSvg. Sin red: la hoja
// lee solo la base, no entra a la cadena por cada pase (para eso está la credencial individual).
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { NextRequest } = await import("next/server");
const { getRepo } = await import("../src/server/repo.ts");
const stellar = await import("../src/server/stellar.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { GET: credenciales } = await import("../src/app/api/admin/[slug]/credenciales/route.ts");

const repo = getRepo();

// Sin red: una lectura a la cadena contaría como trampa de la hoja (y haría la impresión lentísima).
let lecturas = 0;
stellar.rumboPass.status = async () => {
  lecturas++;
  return { has_pass: true, number: 1, checked_in: false, redeemed: [] };
};
stellar.rumboPass.register = async () => ({ hash: "h", ledger: 1, returnValue: 1, number: ++lecturas });

async function llamar(slug, query) {
  const request = new NextRequest(`http://localhost/api/admin/${slug}/credenciales${query ? `?${query}` : ""}`, { method: "GET" });
  const res = await credenciales(request, { params: Promise.resolve({ slug }) });
  return { status: res.status, tipo: res.headers.get("content-type"), cache: res.headers.get("cache-control"), cuerpo: await res.text() };
}

const trazoDe = (svg) => /<path d="(M[^"]+)" fill="#0F1C2E"\/>/.exec(svg)?.[1] ?? null;

/** Una credencial de muestra, como la de credencial-svg.test.mjs, solo con el nombre y el QR que interesa. */
function vistaDeMuestra(nombre, qrPayload) {
  return {
    pass: { id: "PASEPRUEBA12" },
    person: { name: nombre },
    event: { name: "Evento de prueba", startsAt: "2026-11-22T09:00:00-04:00", endsAt: "2026-11-22T19:00:00-04:00", timezone: "America/La_Paz", place: "Santa Cruz de la Sierra", venue: null },
    ticketType: { name: "Inscripción" },
    kind: "attendee",
    team: null,
    number: null,
    total: 1,
    paid: false,
    checkedIn: false,
    benefits: [],
    qrPayload,
    live: { passId: "PASEPRUEBA12", key: "", keyId: "" },
    chainChecked: false,
  };
}

test("la hoja completa: sin acceso 401, con acceso una figura por credencial emitida y ninguna lectura a la cadena", async () => {
  const d = await eventoDePrueba(repo);
  const ana = await paseDePrueba(repo, d, { name: "Ana Quiroga" });
  await paseDePrueba(repo, d, { name: "Beto Prueba" });
  await paseDePrueba(repo, d, { name: "Caro Sosa" });
  // Una credencial pendiente no se imprime: todavía no existe el pase del que depende su QR.
  const pendientePersona = await repo.upsertPerson({ name: "Pendiente Hoja", email: "pendiente.hoja@example.com" });
  await repo.createPass({ eventId: d.event.id, personId: pendientePersona.id, ticketTypeId: d.ticket.id, status: "pending" });

  const sinNada = await llamar(d.event.slug, "");
  assert.equal(sinNada.status, 401);
  const mala = await llamar(d.event.slug, "k=CLAVENO");
  assert.equal(mala.status, 401);

  lecturas = 0;
  const clave = await getOrCreateOrganizerKey(d.event.id);
  const hoja = await llamar(d.event.slug, `k=${clave}`);
  assert.equal(hoja.status, 200);
  assert.match(hoja.tipo ?? "", /text\/html/);
  assert.equal(hoja.cache, "no-store");
  // Tres credenciales, cada una con su SVG de 100 por 150 milímetros, y su nombre.
  assert.equal([...hoja.cuerpo.matchAll(/<svg\s/g)].length, 3);
  assert.match(hoja.cuerpo, /viewBox="0 0 400 600"/);
  assert.match(hoja.cuerpo, /width="100mm"/);
  assert.match(hoja.cuerpo, /height="150mm"/);
  for (const nombre of ["Ana Quiroga", "Beto Prueba", "Caro Sosa"]) assert.ok(hoja.cuerpo.includes(nombre), nombre);
  // El QR de la credencial impresa, el mismo que acepta el escáner en la puerta: la credencial de la hoja dibuja
  // el mismo trazado que dibuja renderCredentialSvg con ese payload (el QR va como path, no como texto).
  const { buildPrintedPayload } = await import("../src/server/qr.ts");
  const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
  const { renderCredentialSvg } = await import("../src/server/evento/credencial-svg.ts");
  const payload = buildPrintedPayload(ana.pass.id, await getEventQrKeys(d.event.id));
  const muestra = renderCredentialSvg(vistaDeMuestra("Ana Quiroga", payload), "es");
  const hojaCredencial = hoja.cuerpo.slice(hoja.cuerpo.indexOf("Ana Quiroga"));
  assert.equal(trazoDe(hojaCredencial), trazoDe(muestra), "el QR impreso lleva la firma del pase");
  // La hoja no entra a la cadena: los estados quedan como están en la base.
  assert.equal(lecturas, 0, "ninguna consulta a la cadena al armar la hoja");
});

test("elegidas por ids: esas solas y en el orden pedido; lo que no es de este evento o está pendiente no sale", async () => {
  const d = await eventoDePrueba(repo);
  const otra = await eventoDePrueba(repo);
  const ana = await paseDePrueba(repo, d, { name: "Ana Chica" });
  const beto = await paseDePrueba(repo, d, { name: "Beto Chico" });
  await paseDePrueba(repo, otra, { name: "De Otro Evento" });
  // Pendiente del mismo evento: pedida a propósito, no sale.
  const persona = await repo.upsertPerson({ name: "Pendiente Pago", email: "pe@example.com" });
  const pendiente = await repo.createPass({ eventId: d.event.id, personId: persona.id, ticketTypeId: d.ticket.id, status: "pending" });

  const clave = await getOrCreateOrganizerKey(d.event.id);
  const otraClave = await getOrCreateOrganizerKey(otra.event.id);

  const nadie = await llamar(d.event.slug, `k=${clave}&ids=`);
  assert.equal(nadie.status, 200);
  assert.equal([...nadie.cuerpo.matchAll(/<svg\s/g)].length, 0, "ids vacío: hoja sin nadie");

  const elegidas = await llamar(d.event.slug, `k=${clave}&ids=${beto.pass.id},${ana.pass.id},${ana.pass.id}`);
  assert.equal([...elegidas.cuerpo.matchAll(/<svg\s/g)].length, 2);
  assert.ok(elegidas.cuerpo.indexOf("Beto Chico") < elegidas.cuerpo.indexOf("Ana Chica"), "en el orden pedido");

  const ajena = await llamar(otra.event.slug, `k=${otraClave}&ids=${ana.pass.id}`);
  assert.ok(!ajena.cuerpo.includes("Ana Chica"), "un pase de otro evento no sale en su hoja");

  const pendientePedido = await llamar(d.event.slug, `k=${clave}&ids=,${pendiente.id},`);
  assert.equal([...pendientePedido.cuerpo.matchAll(/<svg\s/g)].length, 0, "una pendiente pedida a propósito no sale");
});

test("una credencial dada de baja no se imprime, ni en la hoja completa ni pedida por su id", async () => {
  const d = await eventoDePrueba(repo);
  const ana = await paseDePrueba(repo, d, { name: "Ana Vigente" });
  const beto = await paseDePrueba(repo, d, { name: "Beto De Baja" });
  assert.equal(await repo.revokePass(d.event.id, beto.pass.id), true);
  const clave = await getOrCreateOrganizerKey(d.event.id);

  const completa = await llamar(d.event.slug, `k=${clave}`);
  assert.ok(completa.cuerpo.includes("Ana Vigente"));
  assert.ok(!completa.cuerpo.includes("Beto De Baja"));

  const pedida = await llamar(d.event.slug, `k=${clave}&ids=${beto.pass.id},${ana.pass.id}`);
  assert.equal([...pedida.cuerpo.matchAll(/<svg\s/g)].length, 1);
  assert.ok(!pedida.cuerpo.includes("Beto De Baja"));
});

test("la hoja dice la mesa de cada canje, y el número de una sola dice lo mismo que en la hoja completa", async () => {
  const d = await eventoDePrueba(repo);
  const almuerzo = await repo.createBenefit({ eventId: d.event.id, name: "Almuerzo de la hoja", kind: "lunch", station: "Mesa del almuerzo" });
  const ana = await paseDePrueba(repo, d, { name: "Ana Mesa" });
  await repo.grantBenefit(ana.pass.id, almuerzo.id, "manual");
  await repo.updatePass(ana.pass.id, { chainNumber: 1 });
  await paseDePrueba(repo, d, { name: "Beto Mesa" });
  await repo.updateEvent(d.event.id, { capacity: null });
  const clave = await getOrCreateOrganizerKey(d.event.id);

  const completa = await llamar(d.event.slug, `k=${clave}`);
  assert.match(completa.cuerpo, /Mesa del almuerzo/);
  const sola = await llamar(d.event.slug, `k=${clave}&ids=${ana.pass.id}`);
  for (const hoja of [completa, sola]) assert.match(hoja.cuerpo, /1 de 2/, "cuenta las emitidas del evento, no las elegidas");
});

test("con doscientas credenciales la hoja sale por partes y no hace consultas por persona", async () => {
  const { credentialSheetParts } = await import("../src/server/evento/credencial-svg.ts");
  const partes = [...credentialSheetParts(Array.from({ length: 200 }, (_, i) => vistaDeMuestra(`Persona ${i}`, `PASE${i}.FIRMA`)), "es")];
  assert.equal(partes.length, 102, "la cabecera, cien filas de dos y el cierre");
  assert.ok(partes.every((parte) => parte.length < 200_000));

  const { getDb } = await import("../src/server/base/index.ts");
  const d = await eventoDePrueba(repo);
  const clave = await getOrCreateOrganizerKey(d.event.id);
  await paseDePrueba(repo, d, { name: "Una" });
  await llamar(d.event.slug, `k=${clave}`); // La primera vez el evento crea sus llaves: no cuenta.
  const db = getDb();
  let consultas = 0;
  const originales = { all: db.all, one: db.one };
  for (const fn of ["all", "one"]) db[fn] = (...args) => (consultas++, originales[fn].apply(db, args));
  try {
    await llamar(d.event.slug, `k=${clave}`);
    const conUna = consultas;
    for (let i = 0; i < 6; i++) await paseDePrueba(repo, d, { name: `Otra ${i}` });
    consultas = 0;
    await llamar(d.event.slug, `k=${clave}`);
    assert.equal(consultas, conUna, "las mismas consultas con una credencial que con siete");
  } finally {
    Object.assign(db, originales);
  }
});

test("el salto de página va antes de cada fila: algo agregado al final no deja una hoja en blanco", async () => {
  const d = await eventoDePrueba(repo);
  await paseDePrueba(repo, d, { name: "Ana Salto" });
  const { cuerpo } = await llamar(d.event.slug, `k=${await getOrCreateOrganizerKey(d.event.id)}`);
  assert.match(cuerpo, /\.pareja \+ \.pareja \{ break-before: page; \}/);
  assert.doesNotMatch(cuerpo, /break-after|last-of-type/);
});
