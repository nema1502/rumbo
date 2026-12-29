// La página del pedido de confirmar un correo: abrirla no confirma nada (los lectores de correo abren los enlaces solos), el toque
// manda la ficha una vez, y en cada momento hay una sola cosa para hacer y menos de veinte palabras.
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeT } from "../src/i18n/index.ts";
import { componente, nodes } from "./lib/componente.mjs";

const pieza = (type) => (props) => ({ type, props: { ...props, children: [props.title, props.line, props.isle, props.children, props.action] } });
const PIEZAS = {
  "next/link": { default: "a" },
  "@/components/album/EmptySea.tsx": { RUMBO_LOOK: {} },
  "@/components/scene/Scene.tsx": { Scene: pieza("Scene") },
  "@/components/scene/Why.tsx": { Why: "Why" },
  "@/components/scene/camera.ts": { tick() {} },
  "@/components/lost/LostScene.tsx": { LostScene: pieza("LostScene") },
  "./LoginIsland.tsx": { LoginIsland: "LoginIsland" },
};

/** Lo que se lee sin tocar nada: lo de adentro del "?" no. */
function aLaVista(arbol) {
  if (typeof arbol === "string") return [arbol];
  if (Array.isArray(arbol)) return arbol.flatMap(aLaVista);
  if (!arbol || typeof arbol !== "object" || arbol.type === "Why") return [];
  return aLaVista(typeof arbol.type === "function" ? arbol.type(arbol.props) : arbol.props.children);
}

/** La página abierta con esa dirección. `contesta` es el servidor: un estado, o "corte". */
function abrir({ lang = "es", hash = "#ficha", contesta = 200 } = {}) {
  const pedidos = [];
  const servidor = { contesta };
  const barra = { hash };
  Object.assign(globalThis, {
    location: barra,
    history: { replaceState: (_datos, _titulo, hacia) => (barra.hash = hacia) },
    fetch: async (url, { method, body }) => {
      pedidos.push([method, url, JSON.parse(body)]);
      if (servidor.contesta === "corte") throw new TypeError("sin conexión");
      return servidor.eventName ? Response.json({ eventName: servidor.eventName }, { status: servidor.contesta }) : new Response(null, { status: servidor.contesta });
    },
  });
  const t = makeT(lang);
  const pagina = componente("components/login/ConfirmEmail.tsx", { ...PIEZAS, "@/i18n/client.tsx": { useT: () => t } });
  const arbol = () => pagina.render("ConfirmEmail");
  arbol();
  const de = (type) => nodes(arbol()).filter((nodo) => nodo.type === type);
  return {
    visible: () => aLaVista(arbol()),
    pedidos,
    servidor,
    barra,
    de,
    dice: (clave) => aLaVista(arbol()).includes(t(`evento.confirmar.${clave}`)),
    // La marca, arriba, es una palabra más.
    palabras: () => 1 + aLaVista(arbol()).join(" ").split(/\s+/).filter((palabra) => /\p{L}/u.test(palabra)).length,
    confirmar: () => de("form")[0].props.action(new FormData()),
  };
}

test("abrir el enlace no confirma nada; al tocar va la ficha, la puerta se abre y no queda otro botón", async () => {
  const pagina = abrir();
  assert.ok(pagina.dice("pregunta"));
  assert.equal(pagina.de("LoginIsland")[0].props.isOpen, false);
  assert.deepEqual(pagina.pedidos, []);
  await pagina.confirmar();
  assert.deepEqual(pagina.pedidos, [["POST", "/api/confirmar", { token: "ficha" }]]);
  assert.ok(pagina.dice("listo"));
  assert.equal(pagina.de("LoginIsland")[0].props.isOpen, true);
  assert.equal(pagina.de("form").length, 0);
  assert.equal(pagina.barra.hash, "#listo", "la ficha usada no queda en la dirección");
});

test("una ficha vencida o usada dice por dónde seguir; si se corta la conexión, el botón vuelve a andar", async () => {
  const vencida = abrir({ contesta: 400 });
  await vencida.confirmar();
  assert.ok(vencida.dice("noSirve"));
  assert.deepEqual(vencida.de("a").map(({ props }) => props.href), ["/eventos"]);
  for (const contesta of ["corte", 500]) {
    const pagina = abrir({ contesta });
    await pagina.confirmar();
    assert.ok(pagina.dice("sinRespuesta"));
    assert.ok(pagina.de("p").some(({ props }) => props.role === "alert"));
    pagina.servidor.contesta = 200;
    await pagina.confirmar();
    assert.ok(pagina.dice("listo"));
  }
});

test("sin ficha no hay nada que confirmar, y al recargar después de confirmar se sigue viendo que salió bien", () => {
  assert.ok(abrir({ hash: "" }).dice("noSirve"));
  assert.ok(abrir({ hash: "#listo" }).dice("listo"));
});

for (const lang of ["es", "en"]) {
  test(`solo el POST exitoso muestra el nombre como texto, sin guardarlo (${lang})`, async () => {
    const pagina = abrir({ lang, contesta: 500 });
    const evento = "<b>Feria</b>";
    pagina.servidor.eventName = evento;
    const visible = () => pagina.visible().includes(makeT(lang)("evento.confirmar.evento", { evento }));
    assert.equal(visible(), false);
    await pagina.confirmar();
    assert.equal(visible(), false);
    pagina.servidor.contesta = 200;
    await pagina.confirmar();
    assert.equal(visible(), true);
    assert.equal(pagina.barra.hash, "#listo");
    assert.doesNotMatch(abrir({ lang, hash: "#listo" }).visible().join(" "), /Feria/);
  });

  test(`menos de veinte palabras a la vista en cada momento (${lang})`, async () => {
    const pregunta = abrir({ lang });
    const cuentas = { pregunta: pregunta.palabras() };
    await pregunta.confirmar();
    cuentas.listo = pregunta.palabras();
    for (const [momento, contesta] of [["noSirve", 400], ["sinRespuesta", "corte"]]) {
      const pagina = abrir({ lang, contesta });
      await pagina.confirmar();
      cuentas[momento] = pagina.palabras();
    }
    for (const [momento, palabras] of Object.entries(cuentas)) assert.ok(palabras > 3 && palabras < 20, `${momento}: ${palabras}`);
  });
}

test("cambiar de idioma no pierde la ficha", () => {
  const { barra } = abrir();
  globalThis.window = globalThis;
  const t = (clave) => clave;
  const selector = componente("components/SelectorIdioma.tsx", {
    "next/navigation": { usePathname: () => "/confirmar", useSearchParams: () => new URLSearchParams("lang=es") },
    "@/i18n/client.tsx": { useT: () => t, useLang: () => "es" },
  });
  const [enlace] = nodes(selector.render("SelectorIdioma"));
  assert.equal(enlace.props.href, "/confirmar?lang=en");
  const currentTarget = { hash: "" };
  enlace.props.onClick({ currentTarget });
  assert.equal(currentTarget.hash, barra.hash);
});
