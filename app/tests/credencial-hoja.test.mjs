// La hoja de la credencial, lo que aparece al deslizar: cada cosa que le toca a la persona es un dibujo, y lleva su sello solo cuando la
// mesa la entregó.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const LOOK = { theme: "island", accent: "orange", emblem: "star", logoUrl: null };
const thing = (more) => ({ id: "b", name: "Polera", kind: "merch", station: "Stand 2", state: "paraRetirar", redeemed: false, inDraw: false, place: "shirts", ...more });

function sheetWith(...benefits) {
  const things = componente("components/pass/MyThings.tsx", {
    "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => ({ checkedIn: true, benefits }) },
    "@/i18n/client.tsx": { useT: () => (key) => key },
    "@/world/icons.tsx": { Icon: "Icon" },
  });
  return nodes(things.render("MyThings", { look: LOOK }));
}
const textOf = (all) => all.flatMap(({ props }) => [props?.children].flat(Infinity)).filter((child) => typeof child === "string");
const isStamped = (all) => all.some(({ props }) => props?.className === "thing-stamp");

test("lo que falta retirar dice dónde, y lo que la mesa entregó lleva su sello", () => {
  const waiting = sheetWith(thing());
  assert.equal(isStamped(waiting), false);
  assert.ok(textOf(waiting).includes("Stand 2"));

  const given = sheetWith(thing({ state: "canjeado", redeemed: true }));
  assert.ok(isStamped(given));
  assert.ok(textOf(given).includes("evento.beneficio.canjeado"), "quien no ve el sello también se entera");
  assert.ok(!textOf(given).includes("Stand 2"), "ya no hace falta ir");
});

test("en Comprobalo vos están la inscripción, la entrada y lo que retiró: cada una recién cuando la red la confirma, y nada de eso a la vista", () => {
  const [registration, entry, shirt] = ["register", "check_in", "redeem"].map((name) => `https://example.com/tx/${name}`);
  const links = (all) => all.filter(({ type }) => type === "a").map(({ props }) => [props.children, props.href, props.target, props.rel]);
  const records = (estado) => {
    const component = componente("components/pass/Records.tsx", { "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => estado }, "@/i18n/client.tsx": { useT: () => (key) => key } });
    return links(nodes(component.render("Records", { registration })));
  };
  const outside = [["comprobar.inscripcion", registration, "_blank", "noopener noreferrer"]];
  assert.deepEqual(records({ checkedIn: false, benefits: [thing()] }), outside);
  const given = thing({ redeemed: true, state: "canjeado" });
  assert.deepEqual(records({ checkedIn: true, arrival: {}, benefits: [given] }), outside, "ya pasó, pero la red todavía no lo dijo");
  const inside = records({ checkedIn: true, arrival: { txUrl: entry }, benefits: [{ ...given, txUrl: shirt }, thing({ id: "otra", name: "Almuerzo" })] });
  assert.deepEqual(inside.map(([name, url]) => [name, url]), [["comprobar.inscripcion", registration], ["comprobar.entrada", entry], [given.name, shirt]]);
  // Si alguien paga por persona, también dónde se la contó y la página que lee ese pago. Sin la transacción, queda la página.
  const [counted, pool] = ["https://example.com/tx/record_many", "/pozo/C/1"];
  const paidRows = (visit) => records({ checkedIn: true, arrival: { txUrl: entry }, benefits: [], visit }).slice(2).map(([name, url]) => [name, url]);
  assert.deepEqual(paidRows({ path: pool, txUrl: counted }), [["comprobar.contada", counted], ["comprobar.pago", pool]]);
  assert.deepEqual(paidRows({ path: pool }), [["comprobar.pago", pool]]);
  // En la isla de cada cosa sigue el sello solo.
  const stamped = sheetWith({ ...given, txUrl: shirt });
  assert.ok(isStamped(stamped));
  assert.deepEqual(links(stamped), []);
});

test("se escribe solo lo que no se ve: que está pagada, que está en el sorteo o que la ganó", () => {
  const said = (state, more = {}) => textOf(sheetWith(thing({ state, ...more }))).filter((text) => text.startsWith("evento.beneficio."));
  assert.deepEqual([said("pagada"), said("sorteo", { inDraw: true }), said("ganado")], [["evento.beneficio.pagada"], ["evento.beneficio.sorteo"], ["evento.beneficio.ganado"]]);
  assert.deepEqual([said("pendiente"), said("paraRetirar")], [[], []]);
});

test("algo que no es de ningún lugar de la isla también tiene su dibujo, y sin nada para retirar no hay lista", () => {
  assert.ok(sheetWith(thing({ kind: "other", place: null })).some(({ type }) => type === "svg"));
  assert.deepEqual(sheetWith(), []);
});

test("en el evento de muestra la guía está una sola vez, en el aro: la hoja no repite el avance", () => {
  const page = read("app/p/[passId]/page.tsx");
  assert.match(page, /\{view\.path && !guide && <PassPath/);
  assert.doesNotMatch(page + read("components/world/path/PassPath.tsx"), /camino\.avance/);
});

test("dada de baja con la credencial abierta, la página se vuelve a pedir y sale la escena que lo dice", () => {
  assert.match(read("components/evento/CredencialAlDia.tsx"), /=== "revoked"\) router\.refresh\(\)/);
  assert.match(read("app/p/[passId]/page.tsx"), /if \("revoked" in view\) return <RevokedPass/);
});
