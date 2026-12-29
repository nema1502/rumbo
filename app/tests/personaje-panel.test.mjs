import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

function panel(props) {
  const view = componente("components/pass/CharacterPicker.tsx");
  const draw = () => nodes(view.render("CharacterPicker", { seed: "Muestra", ...props }));
  const modal = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  draw().find(n => n.type === "dialog").props.ref.current = modal;
  const button = name => draw().find(({ type, props }) => type === "button" && (props["aria-label"] ?? props.children) === name).props;
  return { draw, button, modal, click: name => button(name).onClick() };
}

test("prueba piezas, combina los dos extras y conserva el personaje si falla guardar", async () => {
  const saves = [];
  const { draw, click, button, modal } = panel({ lang: "es", code: "26a40c0000", onSave: async code => {
    saves.push(code);
    if (saves.length === 1) throw Error();
  } });
  click("Armar mi personaje");
  assert.ok(modal.open);
  for (const name of ["Piel: siguiente", "Pelo o sombrero: siguiente", "Ropa: siguiente", "Anteojos", "Silla de ruedas", "De cromo"]) click(name);
  assert.equal(button("Anteojos")["aria-pressed"], true);
  assert.ok(draw().some(n => n.type === "svg" && n.props["data-seated"]));
  assert.deepEqual(saves, []);
  await click("Guardar");
  assert.ok(modal.open);
  assert.ok(draw().some(n => n.props.role === "alert" && n.props.children));
  await click("Guardar");
  assert.deepEqual(saves, ["2004000322", "2004000322"]);
  assert.ok(!modal.open);
  click("Armar mi personaje");
  click("Volver al de mi nombre");
  await click("Guardar");
  assert.equal(saves[2], null);
});

test("sin elección sigue el nombre; tirar el dado mantiene el acabado", async t => {
  t.mock.method(Math, "random", () => 0);
  const saves = [];
  const { click, button } = panel({ lang: "en", finish: 1, onSave: async code => saves.push(code) });
  click("Create my character");
  assert.equal(button("In the event color")["aria-pressed"], true);
  await click("Save");
  click("Create my character");
  click("Roll the dice");
  await click("Save");
  assert.equal(saves[0], null);
  assert.match(saves[1], /^2[0-9a-z]{8}1$/);
});
