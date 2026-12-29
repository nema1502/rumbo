// Dar un premio desde la fila de una persona y recibirlo con el QR: se toca, nada se escribe, y cada pantalla dice la verdad cuando no sale.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { drawQr } from "../src/lib/qr-svg.ts";
import { vales } from "../src/i18n/vales.ts";
import { componente, nodes } from "./lib/componente.mjs";

const pieza = (type) => (props) => ({ type, props: { ...props, children: [props.title, props.line, props.children, props.action] } });
const RUMBO_LOOK = { theme: "island", accent: "orange", emblem: "compass", logoUrl: null };
const PIEZAS = {
  "@/components/album/EmptySea.tsx": { RUMBO_LOOK },
  "@/components/badge/Medal.tsx": { Medal: "Medal" },
  "@/components/lost/LostScene.tsx": { LostScene: pieza("LostScene") },
  "@/components/scene/BigName.tsx": { BigName: pieza("BigName") },
  "@/components/scene/Scene.tsx": { Scene: pieza("Scene") },
  "@/components/scene/SceneBar.tsx": { SceneBar: "SceneBar" },
  "@/components/scene/camera.ts": { tick() {} },
  "@/world/FlatMap.tsx": { FlatMap: "FlatMap" },
};

/** Lo que se lee, en orden. */
function textos(arbol) {
  if (typeof arbol === "string") return [arbol];
  if (Array.isArray(arbol)) return arbol.flatMap(textos);
  if (!arbol || typeof arbol !== "object") return [];
  return textos(typeof arbol.type === "function" ? arbol.type(arbol.props) : arbol.props.children);
}

/** `contesta` es el servidor: un estado, o "corte". */
function abrir(archivo, nombre, { lang = "es", hash = "", props = {}, cuerpo }) {
  const pedidos = [];
  const servidor = { contesta: 200 };
  Object.assign(globalThis, {
    location: { origin: "https://ejemplo.test", hash },
    history: { replaceState: (_datos, _titulo, hacia) => (location.hash = hacia) },
    fetch: async (url, { method, body }) => {
      pedidos.push([method, url, JSON.parse(body)]);
      if (servidor.contesta === "corte") throw new TypeError("sin conexión");
      return Response.json(servidor.contesta === 200 ? cuerpo : { ok: false }, { status: servidor.contesta });
    },
  });
  const vista = componente(archivo, { ...PIEZAS, "@/i18n/client.tsx": { useLang: () => lang } });
  const arbol = () => vista.render(nombre, props);
  arbol();
  const de = (tipo) => nodes(arbol()).filter((nodo) => nodo.type === tipo).map((nodo) => nodo.props);
  return { pedidos, servidor, props, de, dice: () => textos(arbol()), boton: (texto) => de("button").find(({ children }) => children === texto) };
}

const ANA = { id: "P1", name: "Ana Quiroga" };
const LIBRO = { id: "A", name: "Libro" }, GORRA = { id: "B", name: "Gorra" };
function fila(opciones = {}) {
  const vencidas = [];
  const vista = abrir("components/vales/DarVale.tsx", "DarVale", { cuerpo: { token: "ficha" }, props: { slug: "feria", pass: ANA, gifts: [LIBRO, GORRA], onVencida: () => vencidas.push(1) }, ...opciones });
  /** Toca ese botón y espera a que el servidor conteste. */
  const tocar = async (texto) => {
    vista.boton(texto).onClick();
    while (vista.de("button").some((boton) => boton["aria-disabled"])) await new Promise(setImmediate);
  };
  return { ...vista, vencidas, tocar };
}

for (const lang of ["es", "en"]) test(`tocar el premio saca su QR; al cerrarlo se puede volver a dar, y al confirmarlo se va solo (${lang})`, async () => {
  const t = vales[lang];
  const { de, dice, boton, tocar, pedidos, props } = fila({ lang });
  assert.deepEqual([de("select"), de("input"), pedidos].map((nada) => nada.length), [0, 0, 0], "no hay nada para escribir, y todavía no se pidió nada");
  assert.deepEqual(de("button").map(({ children }) => children), ["Libro", "Gorra"]);
  assert.equal(boton("Gorra")["aria-label"], lang === "es" ? "Dar Gorra a Ana Quiroga" : "Give Gorra to Ana Quiroga");
  await tocar("Gorra");
  assert.deepEqual(pedidos, [["POST", "/api/admin/feria/vales", { passId: "P1", benefitId: "B" }]]);
  assert.equal(de("path")[0].d, drawQr("https://ejemplo.test/vale?e=feria#ficha", "Byte").path);
  assert.deepEqual(de("a").map(({ href }) => href), ["https://ejemplo.test/vale?e=feria#ficha"], "sin otro celular a mano, se abre acá");
  boton(t.close).onClick();
  assert.equal(de("path").length, 0);
  await tocar("Gorra");
  assert.equal(pedidos.length, 2);
  // El panel se pone al día solo: la persona ya lo tiene.
  props.gifts = [LIBRO];
  assert.equal(de("path").length, 0);
  assert.deepEqual(de("button").map(({ children }) => children), ["Libro"]);
  assert.ok(!dice().join(" ").includes("Ana"));
});

test("si no sale, dice por qué y se puede tocar otra vez; con la sesión vencida lo avisa el panel", async () => {
  const { es } = vales;
  const { servidor, tocar, dice, de, vencidas } = fila();
  for (const [contesta, texto] of [[409, es.gone], ["corte", es.failed], [500, es.failed], [401, es.failed]]) {
    servidor.contesta = contesta;
    await tocar("Libro");
    assert.ok(dice().includes(texto), String(contesta));
    assert.equal(de("path").length, 0);
  }
  assert.equal(vencidas.length, 1);
  servidor.contesta = 200;
  await tocar("Libro");
  assert.equal(de("path").length, 1);
});

const recibir = (opciones = {}) => abrir("components/vales/VoucherScene.tsx", "VoucherScene", { hash: "#ficha", cuerpo: { ok: true, benefit: "Libro" }, ...opciones });
const confirmar = (pagina) => pagina.de("form")[0].action(new FormData());
/** La marca, arriba, es una palabra más. El nombre del premio es un dato, y no se cuenta. */
const palabras = (pagina) => 1 + pagina.dice().filter((texto) => texto !== "Libro").join(" ").split(/\s+/).filter((palabra) => /\p{L}/u.test(palabra)).length;

for (const lang of ["es", "en"]) test(`abrir el QR no confirma nada; al tocar llega el premio, y en cada momento se lee poco (${lang})`, async () => {
  const t = vales[lang];
  const pagina = recibir({ lang });
  assert.deepEqual(pagina.pedidos, []);
  assert.deepEqual(pagina.dice(), [t.title, t.line, t.claim]);
  assert.match(pagina.de("button")[0].className, /\bboton-primario\b/, "la única acción de la página va en naranja");
  const cuentas = [palabras(pagina)];
  await confirmar(pagina);
  assert.deepEqual(pagina.pedidos, [["POST", "/api/vales", { token: "ficha" }]]);
  assert.deepEqual(pagina.dice(), ["Libro", t.doneLine]);
  assert.equal(location.hash, "#listo", "la ficha usada no queda en la dirección");
  cuentas.push(palabras(pagina));
  assert.deepEqual(recibir({ lang, hash: "#listo" }).dice(), [t.done, t.doneLine], "al recargar sigue diciendo que salió bien");
  for (const [contesta, titulo, linea] of [[409, t.used, t.usedLine], [400, t.used, t.usedLine]]) {
    const usado = recibir({ lang });
    usado.servidor.contesta = contesta;
    await confirmar(usado);
    assert.deepEqual(usado.dice(), [titulo, linea]);
    cuentas.push(palabras(usado));
  }
  const vacia = recibir({ lang, hash: "" });
  assert.deepEqual(vacia.dice(), [t.missing, t.missingLine]);
  cuentas.push(palabras(vacia));
  assert.ok(Math.max(...cuentas) <= 20, cuentas.join(", "));
});

test("se recibe en la isla del evento, con su nombre arriba, y la medalla cae recién cuando el premio es suyo", async () => {
  const event = { name: "Feria del libro", look: { ...RUMBO_LOOK, accent: "pink" }, places: ["food", "stage"] };
  const pagina = recibir({ props: { event } });
  const enLaIsla = (tipo) => nodes(pagina.de("Scene")[0].isle).filter(({ type }) => type === tipo).map(({ props }) => props);
  const [{ look, places, open }] = enLaIsla("FlatMap");
  assert.deepEqual([look, places, open, pagina.de("Scene")[0].look], [event.look, event.places, false, event.look]);
  assert.equal(pagina.de("SceneBar")[0].event, "Feria del libro");
  assert.equal(enLaIsla("Medal").length, 0);
  await confirmar(pagina);
  assert.equal(enLaIsla("FlatMap")[0].open, true);
  assert.deepEqual(enLaIsla("Medal").map((medalla) => [medalla.look, medalla.legend]), [[event.look, "Libro"]], "con lo que ganó grabado");

  // Un enlace que no dice de qué evento viene: la isla de Rumbo, y ningún nombre arriba.
  const sinEvento = recibir();
  assert.deepEqual([sinEvento.de("Scene")[0].look, sinEvento.de("Scene")[0].menu, sinEvento.de("SceneBar")], [RUMBO_LOOK, true, []]);
});

test("si se corta la conexión, el mismo botón vuelve a probar", async () => {
  const pagina = recibir();
  pagina.servidor.contesta = "corte";
  await confirmar(pagina);
  assert.ok(pagina.dice().includes(vales.es.noAnswer));
  assert.equal(location.hash, "#ficha");
  pagina.servidor.contesta = 200;
  await confirmar(pagina);
  assert.ok(pagina.dice().includes("Libro"));
});

test("los textos están en los dos idiomas y hablan como el resto (textos.test.mjs)", () => {
  assert.deepEqual(Object.keys(vales.en), Object.keys(vales.es));
  const huecos = (texto) => (texto.match(/\{\w+\}/g) ?? []).sort();
  for (const [clave, texto] of Object.entries(vales.es)) assert.deepEqual(huecos(vales.en[clave]), huecos(texto), clave);
  assert.doesNotMatch(Object.values({ ...vales.es }).join(" "), /·|\b(hash|red|redes|cadena|direcci[oó]n|billetera|token|contrato|pases?)\b/i);
  assert.doesNotMatch(Object.values(vales.en).join(" "), /·|\b(hash|network|chain|address|wallet|token|contract|badge)\b/i);
});

test("el panel del stand no ofrece dar premios, y todo botón de la app lleva su color", () => {
  const src = new URL("../src/", import.meta.url);
  const pantallas = readdirSync(src, { recursive: true }).filter((archivo) => archivo.endsWith(".tsx")).map((archivo) => [archivo.replaceAll("\\", "/"), readFileSync(new URL(archivo.replaceAll("\\", "/"), src), "utf8")]);
  assert.doesNotMatch(pantallas.find(([archivo]) => archivo === "components/stands/PanelStand.tsx")[1], /vales?\b/i);
  const grises = pantallas.flatMap(([archivo, codigo]) => [...codigo.matchAll(/className="([^"]*)"/g)].filter(([, clases]) => /(^| )boton( |$)/.test(clases) && !/boton-(primario|secundario)/.test(clases)).map(([, clases]) => `${archivo}: ${clases}`));
  assert.deepEqual(grises, []);
});
