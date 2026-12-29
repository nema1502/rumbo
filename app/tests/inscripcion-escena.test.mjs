// Las tres inscripciones (el evento de muestra, una persona y un equipo) son acciones de su formulario: si alguien escribe y toca el
// botón antes de que la página despierte, React guarda ese toque y lo repite apenas puede. Con un onSubmit el navegador recargaba la
// página, y lo escrito quedaba en la dirección.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes, SCENE_PARTS } from "./lib/componente.mjs";

const quiet = { matches: false, addEventListener() {}, removeEventListener() {} };
Object.assign(globalThis, { matchMedia: () => quiet, scrollTo() {}, window: globalThis, document: { activeElement: null } });

/** Una escena de la inscripción, con lo que la persona alcanzó a escribir. Los saltos de la cámara van de una. */
function open(file, name, props) {
  const t = (key) => key;
  const scene = componente(`components/entry/${file}`, {
    ...SCENE_PARTS,
    "react-dom": { flushSync: (change) => change() },
    "next/script": { default: "Script" },
    "next/link": { default: "a" },
    "@/i18n/client.tsx": { useT: () => t, useLang: () => "es" },
    "@/components/scene/Scene.tsx": { Scene: ({ children, action }) => ({ type: "Scene", props: { children: [children, action] } }) },
    "@/components/scene/Person.tsx": { Person: "Person" },
    "@/components/scene/camera.ts": { jump: (change) => change(), tick() {} },
    "@/components/evento/VolverACredencial.tsx": { useLastPass: () => null },
    "./WaitingScene.tsx": { WaitingScene: "WaitingScene" },
  });
  const render = () => scene.render(name, { tone: "night", look: { theme: "orbit", accent: "orange" }, isle: null, asleep: null, ...props });
  return {
    render,
    shows: (key) => nodes(render()).some(({ props: { children } }) => [children].flat().includes(key)),
    send(fields) {
      const form = render();
      assert.equal(form.type, "form");
      assert.equal(form.props.onSubmit, undefined);
      const data = new FormData();
      const hidden = nodes(form.props.children).filter(({ type, props: input }) => type === "input" && input.type === "hidden");
      for (const [key, value] of [...hidden.map(({ props: input }) => [input.name, input.value]), ...Object.entries(fields)]) data.set(key, value);
      form.props.action(data);
    },
  };
}

test("la ayuda sin cuenta distingue la capacidad de envío, no el resultado de un correo", () => {
  for (const mailEnabled of [false, true]) {
    const guest = open("GuestSignUp.tsx", "GuestSignUp", {
      mailEnabled, slug: "feria", event: "Feria", ticket: { name: "General", amount: null },
      action: async () => ({}), signIn: { href: "/cuenta", problem: null },
    });
    const why = guest.render().props.note("email", {}).props.why;
    assert.deepEqual(why, ["cuenta.form.correoAyuda", "evento.form.contactoAyuda",
      mailEnabled ? "cuenta.form.sinCuentaConCorreo" : "cuenta.form.sinCuentaNota"]);
  }
});

const openSample = (action, siteKey = null) =>
  open("SampleScene.tsx", "SampleScene", {
    siteKey, eventId: "ev_1", slug: "muestra", headline: { name: "Muestra", when: "Ahora", where: "Santa Cruz" },
    tickets: [{ id: "general", name: "General", price: "Gratis", isFree: true }], start: 0, action,
  });

test("en el evento de muestra, tocar dos veces manda una sola inscripción, con el personaje que se veía", () => {
  const sent = [];
  const action = (_, data) => (sent.push(Object.fromEntries(data)), new Promise(() => {}));
  const sample = openSample(action);
  const form = sample.render();
  sample.send({});
  // El segundo toque también quedó guardado: trae el mismo formulario de antes.
  form.props.action(new FormData());
  assert.equal(sent.length, 1);
  const { correo, nombre, ...rest } = sent[0];
  assert.deepEqual(rest, { evento: "muestra", entrada: "general" });
  assert.ok(nombre.length > 3 && correo.endsWith("@example.com"));
  assert.equal(sample.render().type, "WaitingScene");
});

test("si el servidor no contestó, se vuelve a la isla con lo que pasó, y el botón anda otra vez", async () => {
  let tries = 0;
  const sample = openSample(async () => ({ error: `intento ${++tries}` }));
  for (const n of [1, 2]) {
    sample.send({});
    await new Promise((done) => setTimeout(done));
    sample.render();
    assert.ok(sample.shows(`intento ${n}`));
  }
});

test("lo escrito antes de que la página despierte vale: la inscripción sigue con ese nombre y ese correo", () => {
  const given = [];
  const person = open("SignUpScene.tsx", "SignUpScene", {
    event: "Feria", ticket: null, amount: null, questions: ["name", "email"], answers: { name: "", email: "", avoids: [], avoidsToo: "", contact: false },
    problem: null, community: "Rumbo", back: "/e/feria", note: () => null, onGo: ({ name, email }) => given.push([name, email]),
  });
  person.send({ nombre: "A" });
  assert.ok(person.shows("evento.form.nombreCorto"), "un nombre de una letra no alcanza, y se dice");
  person.send({ nombre: "Ana Quispe" });
  assert.ok(person.shows("escena.pregunta.email"));
  person.send({ correo: "ana@example.com" });
  assert.deepEqual(given, [["Ana Quispe", "ana@example.com"]]);
});

test("el cuadro se monta al pedir el nombre y Voy usa ese comprobante después del correo", (t) => {
  const sent = [];
  let verify;
  window.turnstile = {
    ready() { throw new Error("turnstile.ready() is not compatible with async script loading"); },
    render(_, options) { verify = options.callback; return "id"; },
    remove() {},
  };
  t.after(() => { delete window.turnstile; });
  const person = open("SignUpScene.tsx", "SignUpScene", {
    siteKey: "publica", event: "Feria", ticket: null, amount: null, questions: ["name", "email"],
    answers: { name: "", email: "", avoids: [], avoidsToo: "", contact: false },
    problem: null, note: () => null, onGo: (_, form, token) => sent.push(token),
  });
  const first = nodes(person.render());
  const script = first.find(({ type }) => type === "Script");
  assert.ok(script, "el cuadro debe estar en la primera pregunta");
  first.find(({ type, props }) => type === "div" && props.ref).props.ref.current = {};
  script.props.onReady();
  nodes(person.render());
  person.render(); // Corre el efecto del cuadro que nodes acaba de montar.
  verify("temprano");
  person.send({ nombre: "A" });
  assert.ok(person.shows("evento.form.nombreCorto"));
  person.send({ nombre: "Ana Quispe" });
  assert.ok(person.shows("escena.pregunta.email"));
  assert.deepEqual(sent, []);
  person.send({ correo: "ana@example.com" });
  assert.deepEqual(sent, ["temprano"]);
});

test("el nombre del equipo, igual", () => {
  const team = open("TeamSignUp.tsx", "TeamSignUp", { slug: "feria", event: "Feria", size: 3, action: async () => ({}) });
  team.send({ equipo: "L" });
  assert.ok(team.shows("kit.equipo.errorNombre"));
  team.send({ equipo: "Los Cóndores" });
  assert.ok(team.shows("escena.pregunta.name") && team.shows("Los Cóndores"));
});

test("si el cuadro no carga se puede enviar la muestra, la inscripción individual y la del equipo", () => {
  const sent = [];
  const action = (_, data) => sent.push(data.get("turnstileToken"));
  const sample = openSample(action, "publica");
  sample.send({});
  assert.deepEqual(sent, [null]);

  const person = open("SignUpScene.tsx", "SignUpScene", {
    siteKey: "publica", event: "Feria", ticket: null, amount: null, questions: ["name"],
    answers: { name: "", email: "", avoids: [], avoidsToo: "", contact: false },
    problem: null, note: () => null, onGo: (_, form, token) => sent.push(token),
  });
  person.send({ nombre: "Ana Quispe" });
  assert.deepEqual(sent, [null, undefined]);

  const team = open("TeamSignUp.tsx", "TeamSignUp", { siteKey: "publica", slug: "feria", event: "Feria", size: 3, action });
  team.send({ equipo: "Los Cóndores" });
  for (const [id, value] of [["nombre", "Ana Quispe"], ["correo", "ana@example.com"]]) {
    nodes(team.render()).find(({ props }) => props.id === id && props.onValue).props.onValue(value);
  }
  team.send({});
  assert.deepEqual(sent, [null, undefined, null]);
});
