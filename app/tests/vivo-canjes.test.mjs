// La pantalla en vivo cuenta todos los canjes que no son premio (#56): getLiveState trae cada canje con sus
// entregados y su tope (lunch y merch siguen, pero como el resumen de su tipo), las cifras de quien organiza
// llevan una por canje, y sin stands no se habla de la ruta.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getLiveState } = await import("../src/server/vivo.ts");
const { aLaVista, dibujar } = await import("./lib/dibujar.mjs");
const { Cifras } = await import("../src/components/vivo/Cifras.tsx");

const repo = getRepo();
const nombra = new Map();
const nombreDe = (id, nombre) => {
  if (!nombra.has(id)) nombra.set(id, nombre);
  return nombra.get(id);
};

/** Los por-canje del evento, por nombre (el orden es el de la base: puesto y nombre). */
const porNombre = (vivo, name) => vivo.benefits?.find((b) => b.name === name);

test("getLiveState trae cada canje que no es premio, con entregados y tope; lunch y merch siguen", async () => {
  const d = await eventoDePrueba(repo);
  const desayuno = await repo.createBenefit({ eventId: d.event.id, name: "Desayuno", kind: "other", station: "Mesa del desayuno", templateKey: "breakfast" });
  const foto = await repo.createBenefit({ eventId: d.event.id, name: "La foto", kind: "other", station: "Mesa de la foto" });
  const premio = await repo.createBenefit({ eventId: d.event.id, name: "Polera del premio", kind: "prize" });

  // Cinco con la entrada emitida (una pendiente de pago más, para ver que no la cuenta).
  const gente = [];
  for (const nombre of ["Ana", "Beto", "Carla", "Dani", "Eva"]) {
    gente.push((await paseDePrueba(repo, d, { name: `${nombre} Canje`, email: `${nombre.toLowerCase()}@example.com` })).pass);
  }
  for (const pass of gente) await repo.grantBenefit(pass.id, desayuno.id, "manual");
  for (const pass of gente.slice(0, 2)) await repo.grantBenefit(pass.id, foto.id, "manual");
  const { pass: pendiente } = await paseDePrueba(repo, d, { name: "Rafa Pendiente", email: "rafa@example.com" });
  await repo.updatePass(pendiente.id, { status: "pending" });
  await repo.grantBenefit(pendiente.id, d.lunch.id, "manual");
  await repo.grantBenefit(pendiente.id, desayuno.id, "manual");

  // Canjes: Ana, Beto y Carla canjearon el almuerzo; Ana y Beto el desayuno; Ana la foto y el premio.
  for (const [i, pass] of gente.slice(0, 3).entries()) await repo.recordRedemption({ clientId: `al-${i}`, eventId: d.event.id, passId: pass.id, benefitId: d.lunch.id });
  await repo.recordRedemption({ clientId: "de-0", eventId: d.event.id, passId: gente[0].id, benefitId: desayuno.id });
  await repo.recordRedemption({ clientId: "de-1", eventId: d.event.id, passId: gente[1].id, benefitId: desayuno.id });
  await repo.recordRedemption({ clientId: "fo-0", eventId: d.event.id, passId: gente[0].id, benefitId: foto.id });
  await repo.recordRedemption({ clientId: "pr-0", eventId: d.event.id, passId: gente[0].id, benefitId: premio.id });

  const vivo = await getLiveState(d.event);
  assert.ok(Array.isArray(vivo.benefits), `getLiveState trae la lista de canjes: ${JSON.stringify(vivo.benefits)}`);
  const canje = (name) => porNombre(vivo, name);
  assert.deepEqual(canje("Almuerzo"), { id: d.lunch.id, name: "Almuerzo", kind: "lunch", templateKey: null, delivered: 3, granted: 5 }, "el canje de la entrada, con entregados y su tope");
  assert.deepEqual(canje("Desayuno"), { id: desayuno.id, name: "Desayuno", kind: "other", templateKey: "breakfast", delivered: 2, granted: 5 }, "el desayuno (de tipo other) aparece, y dice qué es en su plantilla");
  assert.deepEqual(canje("La foto"), { id: foto.id, name: "La foto", kind: "other", templateKey: null, delivered: 1, granted: 2 }, "un canje propio como la foto aparece");
  // Solo lo que se entregó a una credencial emitida cuenta para el tope: el pase pendiente de Cara no suma.
  assert.ok(!vivo.benefits.some((b) => b.kind === "prize"), "el premio de la ruta no se cuenta");
  // El orden es el de la base (puesto y nombre), sin el premio.
  assert.deepEqual(vivo.benefits.map((b) => b.name), ["Almuerzo", "Desayuno", "La foto"]);
  // y tal cual estaba: lunch y merch siguen como el resumen de su tipo.
  assert.deepEqual(vivo.lunch, { delivered: 3, granted: 5 });
  assert.deepEqual(vivo.merch, { delivered: 0, granted: 0 });
});

// Las cifras, dibujadas de verdad.
const RUTA = { enabled: false, target: null, standCount: 0, completed: 0, ranking: [] };
const cifras = (benefits, route = RUTA) => dibujar(Cifras, { state: { capacity: null, issued: 5, entered: 4, benefits, route } });
const nombresEn = (html) => [...html.matchAll(/viv-cifra-nombre"[^>]*>([^<]+)</g)].map(([, nombre]) => nombre);

test("hay una cifra por cada canje, con cuántos van y cuántos son, y sin stands no se habla de la ruta", () => {
  const canjes = Array.from({ length: 9 }, (_, i) => ({ id: `b${i}`, name: `Canje ${i}`, kind: "other", delivered: i, granted: 12 }));
  const html = cifras(canjes);
  // Antes entraban seis, y de los demás había que ir a buscar el número al panel.
  assert.deepEqual(nombresEn(html), ["Entraron", ...canjes.map(({ name }) => name)]);
  assert.match(html, /Canje 7<\/span><b>7<\/b><small>\/ (?:<!-- -->)?12<\/small>/);
  assert.match(html, /Entraron<\/span><b>4<\/b><small>\/ (?:<!-- -->)?5<\/small>/);
  assert.equal(aLaVista(html).some((texto) => /stands/i.test(texto)), false);
});

test("con stands dice cómo va la ruta, y quien no eligió un nombre queda como anónimo", () => {
  const html = cifras([], { enabled: true, target: 2, standCount: 3, completed: 1, ranking: [{ rank: 1, label: "Ana", visited: 2, completed: true }, { rank: 2, label: null, visited: 1, completed: false }] });
  for (const texto of ["Ana", "Anónimo", 'aria-label="1 de 2"']) assert.ok(html.includes(texto), texto);
});
