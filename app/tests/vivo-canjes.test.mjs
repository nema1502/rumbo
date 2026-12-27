// La pantalla en vivo cuenta todos los canjes que no son premio (#56): getLiveState trae cada canje con sus
// entregados y su tope (lunch y merch siguen, pero como el resumen de su tipo), la pantalla dibuja una cifra
// por canje (hasta seis) y sin stands no se dibuja la tarjeta de la ruta.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { vivo as textos } from "../src/i18n/vivo.ts";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getLiveState } = await import("../src/server/vivo.ts");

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

// La vista de cifras: los componentes reales del proyector con hooks controlados, sin cámara ni red ni reloj.
const t = (key) => textos.es[key] ?? key;
function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
const textoDe = (node) => typeof node === "string" || typeof node === "number" ? String(node) : typeof node === "object" && node ? (Array.isArray(node.props?.children) ? node.props.children : typeof node.props?.children === "undefined" || node.props?.children === null ? [] : [node.props.children]).flat(Infinity).map(textoDe).join("") : "";
let transpilada = null;
/** La vista de cifras como la ve el proyector: solo mira. */
const pantalla = (estado) => {
  if (!transpilada) crearPantalla();
  const nada = () => undefined;
  return transpilada({ slug: "prueba", live: { state: estado, connection: "ok", refresh: nada, expire: nada }, manages: false, languageHref: "?lang=en", onIsland: nada, onProjector: nada });
};
function crearPantalla() {
  const slots = [];
  let index = 0;
  const react = {
    useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], (v) => { slots[i] = typeof v === "function" ? v(slots[i]) : v; }]; },
    useRef(value) { const i = index++; return slots[i] ??= { current: value }; },
    useCallback(fn, deps) { const i = index++; return fn; },
    useEffect() {}, // En esta prueba solo se mira el primer render: sin medir la caja.
    useLayoutEffect() {},
    useId: () => "id",
  };
  // Un componente de función (Cifra, Entregas) se ejecuta en el acto: así sus hijos quedan en el árbol.
  const jsx = (type, props) => (typeof type === "function" ? type(props) : { type, props });
  const intl = { useT: () => t, useLang: () => "es" };
  const fecha = {
    formatEventWhen: () => ({ date: "Domingo, 22 de noviembre", time: "09:00 a 19:00" }),
    formatEventWhere: () => "Santa Cruz",
  };
  const cargar = (archivo) => {
    const source = ts.transpileModule(readFileSync(new URL(`../src/components/vivo/${archivo}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
    const exports = {};
    new Function("require", "exports", source)(require2, exports);
    return exports;
  };
  const require2 = (name) =>
    name === "react" ? react
    : name === "react/jsx-runtime" ? { jsx, jsxs: jsx }
    : name === "next/link" ? "Link"
    : name === "./TarjetaSorteo.tsx" ? cargar("TarjetaSorteo.tsx")
    : name === "@/components/Marca.tsx" ? { LogoRumbo: "Logo" }
    : name === "@/i18n/client.tsx" ? intl
    : name === "@/i18n/index.ts" ? { otherLang: (l) => (l === "es" ? "en" : "es"), formatDate: () => "22 de noviembre" }
    : name === "@/server/evento/fecha.ts" ? fecha
    : (() => { throw new Error(`la vista de cifras importa ${name}`); })();
  const { VistaCifras } = cargar("VistaCifras.tsx");
  transpilada = (props) => { index = 0; slots.length = 0; return VistaCifras(props); };
}
const estado = (benefits, route = { enabled: false, target: null, standCount: 0, completed: 0, ranking: [] }) => ({
  generatedAt: new Date().toISOString(),
  event: { slug: "prueba", name: "Evento", startsAt: "2026-11-22T09:00:00-04:00", endsAt: null, timezone: "UTC", place: "Santa Cruz", venue: null },
  issued: 5, capacity: null, entered: 4,
  lunch: benefits.filter((b) => b.kind === "lunch").reduce((a, b) => ({ delivered: a.delivered + b.delivered, granted: a.granted + b.granted }), { delivered: 0, granted: 0 }),
  merch: benefits.filter((b) => b.kind === "merch").reduce((a, b) => ({ delivered: a.delivered + b.delivered, granted: a.granted + b.granted }), { delivered: 0, granted: 0 }),
  benefits,
  route,
  raffle: { eligible: 4, frozen: null },
});

test("la pantalla dibuja una cifra por cada canje, y sin stands no dibuja la tarjeta de la ruta", () => {
  const beneficios = [
    { id: "b1", name: "Almuerzo del sábado", kind: "lunch", delivered: 3, granted: 5 },
    { id: "b2", name: "Desayuno", kind: "other", delivered: 2, granted: 5 },
    { id: "b3", name: "La foto", kind: "other", delivered: 1, granted: 2 },
    { id: "b4", name: "Polera de Acme", kind: "merch", delivered: 1, granted: 2 },
    { id: "b5", name: "Café de Acme", kind: "other", delivered: 0, granted: 5 },
  ];
  const tree = pantalla(estado(beneficios));
  const etiquetas = [];
  for (const node of nodes(tree)) if (node.props?.className === "viv-cifra-etiqueta") etiquetas.push(textoDe(node));
  assert.deepEqual(etiquetas, ["Entraron", ...beneficios.map((b) => b.name)], `una etiqueta por canje; salió: ${JSON.stringify(etiquetas)}`);
  const valores = nodes(tree).filter((n) => n.props?.className === "viv-cifra-valor").map((n) => textoDe(n));
  assert.deepEqual(valores, ["4", ...beneficios.map((b) => String(b.delivered))], "y el valor de cada canje son sus entregados");
  const plano = textoDe(tree);
  assert.ok(!plano.includes(t("vivo.ruta.sinStands")), "sin stands no aparece la frase de siempre");
  assert.ok(!nodes(tree).some((n) => typeof n.props?.className === "string" && n.props.className.includes("viv-ruta")), "sin stands no se dibuja la tarjeta de la ruta");
  // El proyector no ve el botón de su enlace, ni la vuelta al panel, ni los botones del sorteo.
  for (const clave of ["vivo.proyector.titulo", "vivo.volver", "vivo.sorteo.congelar", "vivo.sorteo.exportar"]) assert.ok(!plano.includes(t(clave)), clave);
});

test("la pantalla muestra hasta seis canjes y sigue dibujando la ruta cuando hay stands", () => {
  const beneficios = Array.from({ length: 7 }, (_, i) => ({ id: `b${i}`, name: `Canje ${i}`, kind: "other", delivered: i, granted: 5 }));
  const tree = pantalla(estado(beneficios, { enabled: true, target: 2, standCount: 3, completed: 1, ranking: [{ rank: 1, label: "Ana", visited: 2, completed: true }] }));
  const etiquetas = nodes(tree).filter((n) => n.props?.className === "viv-cifra-etiqueta").map((n) => textoDe(n));
  assert.deepEqual(etiquetas, ["Entraron", ...beneficios.slice(0, 6).map((b) => b.name)]);
  assert.ok(nodes(tree).some((n) => typeof n.props?.className === "string" && n.props.className.includes("viv-ranking")), "con stands vuelve el ranking");
  // El séptimo no se calla: la pantalla dice que hay más, y cuántas columnas necesita la fila.
  assert.ok(textoDe(tree).includes(t("vivo.canjesDeMas")));
  const fila = nodes(tree).find((n) => n.props?.className === "viv-cifras viv-cifras-muchas");
  assert.equal(fila?.props.style["--viv-n"], 7);
});
