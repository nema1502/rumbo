import assert from "node:assert/strict";
import test from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const imports = {
  "@/i18n/client.tsx": { useLang: () => "es", useT: () => (key) => key },
  "./Dice.tsx": { Dice: "Dice" },
  "./Card.tsx": { Card: "Card" },
  react: { useId: () => "grupo" },
};
const plan = { template: "meetup", name: "Encuentro", startsAtLocal: "2030-01-10T18:00", timezone: "America/La_Paz" };
const nombre = "rumbo:armar:first-name-change";
const fecha = "rumbo:armar:first-date-change";

for (const modo of ["sugerencia", "calendario"]) {
  test(`Armar: solo el primer cambio de nombre y de día (${modo}) deja marca, sin datos`, (t) => {
    const marks = () => performance.getEntriesByType("mark").map(({ name, detail }) => [name, detail]);
    t.after(() => performance.clearMarks());
    const writes = [];
    const props = { plan, today: "2030-01-01", lastsMs: null, dispatch: (action) => writes.push(action) };
    const head = componente("components/world/build/EventHead.tsx", imports);
    const when = componente("components/world/build/cards/WhenCard.tsx", imports);
    const name = nodes(head.render("EventHead", props)).find((n) => n.type === "textarea");
    const fields = () => nodes(when.render("WhenCard", props)).filter((n) => n.type === "input");
    const inputs = fields();
    const pick = (type, value, valid = true) => inputs.find((n) => n.props.type === type).props.onChange({ target: { value, validity: { valid } } });
    pick("time", "15:00");
    pick("date", "0002-01-01", false);
    pick("date", "2030-01-10");
    name.props.onChange({ target: { value: plan.name } });
    assert.deepEqual(marks(), []);

    name.props.onChange({ target: { value: "Otro\nnombre" } });
    assert.deepEqual(writes.at(-1), { type: "write", change: { name: "Otro nombre" } });
    name.props.onChange({ target: { value: "Otro" } });
    assert.deepEqual(marks(), [[nombre, null]]);

    if (modo === "calendario") pick("date", "2030-01-15");
    else inputs.find((n) => n.props.type === "radio" && !n.props.checked).props.onChange();
    assert.deepEqual(marks(), [[nombre, null], [fecha, null]]);
    fields().find((n) => n.props.type === "date").props.onChange({ target: { value: "2030-01-20", validity: { valid: true } } });
    assert.deepEqual(writes.at(-1), { type: "write", change: { startsAtLocal: "2030-01-20T18:00" } });
    assert.deepEqual(marks(), [[nombre, null], [fecha, null]]);
  });
}
