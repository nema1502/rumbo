// La tarjeta del auspicio en el panel: que la plata la ponga quien auspicia desde su celular, o probarlo con una cuenta de prueba. Lo que
// manda: con la plata de quien auspicia, el panel no ofrece autorizar ni retirar a nadie, y el enlace llega entero y no se confunde.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";
import "./lib/dibujar.mjs";
import { componente } from "./lib/componente.mjs";

entornoDePrueba();
const { makeT } = await import("../src/i18n/index.ts");

const INVITE = { path: "/auspiciar/aB3_-9xYzQwErTyUiOpAsD", taken: false };
const NADIE = {
  status: "none", authorizedBy: "panel", invite: null, canInvite: true, closesAt: "2099-01-02T12:00:00Z", autoAuthorize: false, terms: null, path: null, numbers: null, waiting: 0, counting: 0, scanners: [],
};
const PUESTA = {
  ...NADIE, status: "open", authorizedBy: "sponsor", invite: { ...INVITE, taken: true }, terms: { perPerson: 1, maxPeople: 20, advance: 0 }, path: "/pozo/CPOZO/7",
  numbers: { people: 2, maxPeople: 20, released: 2, pending: 0, refund: 18, closed: false }, waiting: 1,
  scanners: [{ key: "una", letters: "K7QX2M", status: "active" }, { key: "otra", letters: "PLT4WA", status: "waiting" }],
};

const own = ["window", "document", "fetch"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
afterEach(() => {
  for (const [name, was] of own) {
    if (was) Object.defineProperty(globalThis, name, was);
    else delete globalThis[name];
  }
});

/** Lo que queda dibujado, una vez cada cosa. */
const nodes = (tree) => (Array.isArray(tree) ? tree.flatMap(nodes) : !tree || typeof tree !== "object" ? [] : typeof tree.type === "function" ? nodes(tree.type(tree.props)) : [tree, ...nodes([tree.props?.children].flat(Infinity))]);

/** La tarjeta con ese estado, y lo que le pide al servidor. */
function tarjeta(initial, { lang = "es", contesta = {} } = {}) {
  const pedidos = [];
  Object.assign(globalThis, { window: { location: { origin: "https://rumbo.example" }, confirm: () => true }, document: { hidden: false } });
  globalThis.fetch = async (url, init) => {
    if (init?.method === "POST") pedidos.push([url, JSON.parse(init.body)]);
    return Response.json(init?.method === "POST" ? contesta : { state: null });
  };
  const card = componente("components/panel/AuspicioPanel.tsx", {
    "@/i18n/client.tsx": { useT: () => makeT(lang), useLang: () => lang },
    "next/link": { default: "a", __esModule: true },
    "./BotonCopiar.tsx": { BotonCopiar: "BotonCopiar" },
  });
  const props = { slug: "encuentro", evento: "¿Café #3? 100% comunidad", initial, timezone: "America/La_Paz", capacity: 50, proposal: null, entered: 3, onVencida() {} };
  const draw = () => nodes(card.render("AuspicioPanel", props));
  const botones = () => draw().filter(({ type, props: p }) => type === "button" || (type === "a" && p.className?.includes("boton")));
  return { pedidos, draw, botones, textos: () => draw().flatMap(({ props: p }) => [p?.children].flat(Infinity)).filter((x) => typeof x === "string") };
}
const dichos = (lista) => lista.map(({ props }) => [props.children].flat(Infinity).filter(Boolean).join(""));

test("lo primero que se ofrece es que la plata la ponga quien auspicia, y Enter hace eso", async () => {
  const { botones, draw, pedidos } = tarjeta(NADIE);
  const enviar = botones().filter(({ props }) => props.type === "submit");
  assert.deepEqual(enviar.map(({ props }) => props.value), ["invite", "open"]);
  assert.match(enviar[0].props.className, /boton-primario/);
  assert.match(enviar[1].props.className, /boton-secundario/);
  const form = draw().find(({ type }) => type === "form");
  form.props.onSubmit({ preventDefault() {}, nativeEvent: { submitter: { value: "invite" } } });
  assert.deepEqual(pedidos, [["/api/admin/encuentro/auspicio", { action: "invite", perPerson: "1", maxPeople: 50, advance: "0" }]]);
});

test("en el evento de muestra, o antes de la migración, queda solo la cuenta de prueba, como hasta ahora", () => {
  const enviar = tarjeta({ ...NADIE, canInvite: false }).botones().filter(({ props }) => props.type === "submit");
  assert.deepEqual(enviar.map(({ props }) => [props.value, /primario/.test(props.className)]), [["open", true]]);
});

for (const [lang, saluda, sigue] of [["es", "Hola. Este es el auspicio de ¿Café #3? 100% comunidad: pagás 1 USDC de prueba", "Todavía no puso la plata"], ["en", "Hi. This is the sponsorship of ¿Café #3? 100% comunidad: you pay 1 test USDC", "They have not put the money in yet"]]) {
  test(`con el enlace hecho se lo puede mandar, copiar y cortar, y el mensaje lo lleva entero, solo en su renglón (${lang})`, async () => {
    const invitado = tarjeta({ ...NADIE, authorizedBy: "sponsor", invite: INVITE, terms: { perPerson: 1, maxPeople: 20, advance: 0 } }, { lang });
    assert.ok(invitado.textos().some((texto) => texto.startsWith(sigue)));
    assert.ok(!invitado.draw().some(({ type }) => type === "form"), "los montos quedan fijos hasta que se corte");
    const manda = invitado.botones().find(({ type }) => type === "a");
    assert.deepEqual([manda.props.href, manda.props.target, manda.props.rel], [INVITE.path, "_blank", "noopener noreferrer"]);
    const tocado = {};
    manda.props.onClick({ currentTarget: tocado });
    const url = new URL(tocado.href);
    assert.deepEqual([url.origin, [...url.searchParams.keys()]], ["https://wa.me", ["text"]], "a quién mandárselo se elige en WhatsApp");
    const [frase, enlace] = url.searchParams.get("text").split("\n");
    assert.ok(frase.startsWith(saluda), frase);
    assert.equal(enlace, `https://rumbo.example${INVITE.path}`);
    assert.equal(invitado.draw().find(({ type }) => type === "BotonCopiar").props.texto(), enlace, "el que se copia es el mismo");
    invitado.botones().find(({ type }) => type === "button").props.onClick();
    assert.deepEqual(invitado.pedidos, [["/api/admin/encuentro/auspicio", { action: "uninvite" }]]);
  });
}

test("si un celular ya lo tomó, lo dice; y si se quiere cortar tarde, también", async () => {
  const tomado = tarjeta({ ...NADIE, authorizedBy: "sponsor", invite: { ...INVITE, taken: true }, terms: PUESTA.terms }, { contesta: { error: "taken" } });
  assert.ok(tomado.textos().some((texto) => texto.startsWith("Ya lo tomó un celular")));
  tomado.botones().find(({ type }) => type === "button").props.onClick();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(tomado.textos().includes("Quien auspicia ya puso la plata, o la está poniendo."));
});

test("con la plata de quien auspicia, el panel muestra lo mismo y no ofrece autorizar ni retirar a nadie", () => {
  const { botones, textos, draw } = tarjeta(PUESTA);
  assert.deepEqual(dichos(botones()), ["Descartar", "Ver la página del auspicio"]);
  for (const dicho of ["K7QX2M", "PLT4WA", "La plata la puso quien auspicia, desde su celular. Es USDC de prueba.", "Los autoriza quien auspicia, comparando estas letras. Si sacás uno de la puerta, pedile que lo retire."]) assert.ok(textos().includes(dicho), dicho);
  assert.ok(textos().some((texto) => texto.startsWith("Entraron y esperan para contar: 1. Falta que quien auspicia")));
  assert.ok(!textos().some((texto) => texto.includes("que guarda Rumbo")), "ya no hay ninguna cuenta de prueba");
  assert.equal(draw().find(({ type }) => type === "BotonCopiar").props.texto(), `https://rumbo.example${INVITE.path}`, "el enlace sigue siendo su manera de volver");
});

test("con la cuenta de prueba todo sigue como estaba: se autoriza y se retira desde acá", () => {
  const { botones, textos, draw } = tarjeta({ ...PUESTA, authorizedBy: "panel", invite: null });
  assert.deepEqual(dichos(botones()), ["Retirar", "Autorizar", "Descartar", "Ver la página del auspicio"]);
  assert.ok(textos().includes("La plata es USDC de prueba, y la puso una cuenta que guarda Rumbo."));
  assert.ok(!draw().some(({ type }) => type === "BotonCopiar"));
});
