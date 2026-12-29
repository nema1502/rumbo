import assert from "node:assert/strict";
import { test } from "node:test";
import { drawQr } from "../src/lib/qr-svg.ts";
import { componente, nodes } from "./lib/componente.mjs";

function abrir(props, hash = "#ficha", lang = "es") {
  const pedidos = [];
  globalThis.location = { origin: "https://ejemplo.test", hash };
  globalThis.history = { replaceState: (_, __, url) => { location.hash = new URL(url, location.origin).hash; } };
  const servidor = { status: 200 };
  globalThis.fetch = async (url, { method, body }) => {
    pedidos.push([method, url, JSON.parse(body)]);
    return Response.json(props ? { token: "ficha" } : { ok: true }, servidor);
  };
  const vista = componente(props ? "components/vales/DarVale.tsx" : "app/vale/page.tsx", {
    "@/i18n/client.tsx": { useLang: () => lang },
  });
  const render = () => vista.render(props ? "DarVale" : "default", props);
  render();
  const ver = (tipo) => nodes(render()).find(n => n.type === tipo)?.props;
  return { pedidos, servidor, ver, enviar: () => ver("form").onSubmit({ preventDefault() {} }) };
}

test("la organización elige un canje para el pase de la fila y muestra su QR local", async () => {
  const { ver, enviar, pedidos } = abrir({ slug: "feria", passId: "P1", benefits: [{ id: "A", name: "Té" }, { id: "B", name: "Café" }] });
  assert.equal(ver("input"), undefined);
  ver("select").onChange({ target: { value: "B" } });
  assert.deepEqual(pedidos, []);
  await enviar();
  assert.deepEqual(pedidos, [["POST", "/api/admin/feria/vales", { passId: "P1", benefitId: "B" }]]);
  assert.equal(ver("path").d, drawQr("https://ejemplo.test/vale#ficha", "Byte").path);
});

test("el stand solo indica el pase, sin contactos ni selector; un rechazo no muestra QR", async () => {
  const { ver, enviar, pedidos, servidor } = abrir({ codigo: "mesa", benefit: "Té" });
  assert.equal(ver("select"), undefined);
  ver("input").onChange({ target: { value: " P2 " } });
  servidor.status = 409;
  await enviar();
  assert.deepEqual(pedidos, [["POST", "/api/stand/mesa/vales", { passId: "P2" }]]);
  assert.equal(ver("svg"), undefined);
  servidor.status = 200;
  await enviar();
  assert.ok(ver("svg"));
  ver("button").onClick();
  assert.equal(ver("input").value, "");
  assert.equal(ver("svg"), undefined);
});

for (const lang of ["es", "en"]) test(`solo al confirmar se envía la ficha, sin canjear (${lang})`, async () => {
  assert.equal(abrir(null, "").ver("form"), undefined);
  const { pedidos, ver, enviar } = abrir(null, "#ficha", lang);
  assert.deepEqual(pedidos, []);
  assert.equal(ver("button").children, lang === "es" ? "Confirmar vale" : "Confirm voucher");
  await enviar();
  assert.deepEqual(pedidos, [["POST", "/api/vales", { token: "ficha" }]]);
  assert.equal(location.hash, "");
  assert.equal(ver("form"), undefined);
});
