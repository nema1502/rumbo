import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as mock from "../scripts/lib/pollar-capturas-mock.mjs";
import { confirmacionesPollar } from "../src/lib/pollar-confirmacion.ts";

const asset = { code: "USDC", issuer: "GEMISOR-DE-PRUEBA" };
const address = "GCUENTA-DE-PRUEBA";
const tick = () => new Promise((resolve) => setImmediate(resolve));
function entorno() {
  const enviados = [];
  const window = { rumboFirmar: (json) => enviados.push(JSON.parse(json)) };
  runInNewContext(mock.POLLAR_FALSO, { window });
  const client = window.__rumboPollarFalso;
  window.__pollarFalso.set({ auth: { step: "authenticated" }, wallet: { address }, profile: { first_name: "Prueba" } });
  return { window, client, enviados };
}

test("el SDK falso publica y repite pendientes con la forma de 0.12.0; no firma antes de confirmar", async () => {
  const e = entorno(), snapshots = [];
  assert.equal(typeof e.client.onConfirmationRequest, "function");
  const off = e.client.onConfirmationRequest((list) => snapshots.push(list));
  assert.equal(snapshots[0].length, 0);
  const result = e.client.setTrustline(asset);
  const pending = snapshots.at(-1)[0];
  assert.equal(pending.kind, "build_sign_submit");
  assert.equal(pending.network, "STELLAR");
  assert.equal(pending.operation, "change_trust");
  assert.deepEqual(JSON.parse(JSON.stringify(pending.details)), { asset: { type: "credit_alphanum4", ...asset } });
  assert.equal("unsignedXdr" in pending, false);
  assert.equal(typeof pending.id, "string");
  assert.ok(Number.isFinite(Date.parse(pending.createdAt)));
  assert.deepEqual(e.enviados, []);
  const replay = [];
  const offReplay = e.client.onConfirmationRequest((list) => replay.push(list));
  assert.equal(replay[0][0].id, pending.id);
  pending.confirm(); pending.confirm(); pending.reject();
  await tick();
  assert.equal(e.enviados.length, 1);
  assert.deepEqual(e.enviados[0], { id: e.enviados[0].id, tipo: "linea", address, ...asset });
  assert.equal(snapshots.at(-1).length, 0);
  e.window.__pollarRespuesta(e.enviados[0].id, { status: "success" });
  e.window.__pollarRespuesta(e.enviados[0].id, { status: "error" });
  assert.equal((await result).status, "success");
  off(); offReplay();
  const count = snapshots.length;
  assert.equal((await e.client.setTrustline(asset)).code, "SDK_CONFIRMATION_UNAVAILABLE");
  assert.equal(snapshots.length, count);
  assert.equal(e.enviados.length, 1);
});

test("rechazo, logout y cuenta cambiada no mandan una línea ni dejan una confirmación viva", async () => {
  for (const action of ["reject", "logout", "change"]) {
    const e = entorno();
    assert.equal(typeof e.client.onConfirmationRequest, "function");
    let pending;
    e.client.onConfirmationRequest((list) => { if (list.length) pending = list[0]; });
    const result = e.client.setTrustline(asset);
    if (action === "reject") pending.reject();
    else if (action === "logout") await e.client.logout();
    else e.window.__pollarFalso.set({ wallet: { address: "GOTRA" } });
    pending.confirm();
    assert.equal((await result).code, "SDK_CONFIRMATION_DECLINED");
    assert.deepEqual(e.enviados, []);
    assert.equal(e.client.getPendingConfirmations().length, 0);
  }
});

test("cada pedido tiene un ID distinto y desuscribirse no recibe las siguientes notificaciones", async () => {
  const e = entorno();
  assert.equal(typeof e.client.onConfirmationRequest, "function");
  let calls = 0;
  const off = e.client.onConfirmationRequest(() => calls++);
  const a = e.client.setTrustline(asset), b = e.client.setTrustline(asset);
  const pending = e.client.getPendingConfirmations();
  assert.equal(pending.length, 2);
  assert.notEqual(pending[0].id, pending[1].id);
  off(); const before = calls;
  pending.forEach((p) => p.reject());
  await Promise.all([a, b]);
  assert.equal(calls, before);
  assert.deepEqual(e.enviados, []);
});

test("SEP-53 y Soroban conservan el puente exacto sin inventar otro pedido SDK", async () => {
  const e = entorno();
  const proof = e.client.stellar.sep53.signMessage("desafío local");
  const authorization = e.client.signAuthEntry("auth-entry-local", { validUntilLedger: 1060 });
  assert.deepEqual(e.enviados.map(({ id, ...rest }) => rest), [
    { tipo: "sep53", message: "desafío local" },
    { tipo: "autorizacion", entryXdr: "auth-entry-local", validUntilLedger: 1060 },
  ]);
  for (const p of e.enviados) e.window.__pollarRespuesta(p.id, { status: "signed" });
  assert.deepEqual((await Promise.all([proof, authorization])).map((r) => r.status), ["signed", "signed"]);
  await e.client.logout();
  assert.equal(e.client.getWallet(), null);
  assert.equal(e.client.getUserProfile(), null);
  assert.equal(e.client.getAuthState().step, "idle");
});

test("el paso de captura ejecuta la confirmación real de signup gratis/pago y organizador antes del puente", async () => {
  assert.equal(typeof mock.resolverConfirmacion, "function");
  for (const tipo of ["prueba", "autorizacion", "usdc", "organizador"]) {
    for (const aceptar of [true, false]) {
      const e = entorno(), controller = confirmacionesPollar(e.client), orden = [];
      let visible = null;
      const action = tipo === "usdc" ? () => e.client.setTrustline(asset) : tipo === "autorizacion"
        ? () => e.client.signAuthEntry("entrada", { validUntilLedger: 1060 }) : () => e.client.stellar.sep53.signMessage("desafío");
      const result = controller.ejecutar({ tipo, address, ...asset }, action, (p) => { visible = p; });
      const expected = aceptar || tipo === "usdc" ? result : assert.rejects(result, /cancelada/);
      const labels = ["Authorize", "Cancel"];
      const document = { querySelectorAll: () => visible ? labels.map((textContent, i) => ({
        textContent, disabled: false,
        click() { orden.push("click"); i ? visible.cancelar() : visible.confirmar(); },
      })) : [] };
      const cdp = {
        waitFor: async (expression) => ({ ok: !!runInNewContext(expression, { document }) }),
        eval: async (expression) => runInNewContext(expression, { document }),
      };
      await mock.resolverConfirmacion({
        cdp,
        sinPedidos: () => assert.deepEqual(e.enviados, []),
        capturar: async () => { assert.ok(visible); orden.push("captura"); },
        proximoPedido: async () => { await tick(); orden.push("puente"); assert.equal(e.enviados.length, 1); return e.enviados.shift(); },
        contestar: async (p) => { orden.push("respuesta"); e.window.__pollarRespuesta(p.id, { status: "signed" }); },
      }, { nombre: tipo, autorizar: labels[0], cancelar: labels[1], aceptar, tipo: tipo === "usdc" ? "linea" : tipo === "autorizacion" ? "autorizacion" : "sep53" });
      await expected;
      assert.equal(visible, null);
      assert.deepEqual(orden, aceptar ? ["captura", "click", "puente", "respuesta"] : ["captura", "click"]);
      assert.deepEqual(e.enviados, []);
    }
  }
});

test("el paso falla si no aparece el permiso, falta el clic o llega otra firma; nunca contesta a ciegas", async () => {
  assert.equal(typeof mock.resolverConfirmacion, "function");
  for (const problem of ["timeout", "click", "tipo", "anticipado"]) {
    let responses = 0;
    await assert.rejects(mock.resolverConfirmacion({
      cdp: { waitFor: async () => ({ ok: problem !== "timeout" }), eval: async () => problem !== "click" },
      capturar: async () => {},
      sinPedidos: () => { if (problem === "anticipado") throw new Error("firma antes del permiso"); },
      proximoPedido: async () => ({ tipo: "otra" }),
      contestar: async () => { responses++; },
    }, { nombre: "fallo", autorizar: "Authorize", cancelar: "Cancel", tipo: "sep53" }), /permiso|botón|pedido/);
    assert.equal(responses, 0);
  }
});

test("las capturas usan el falso extraído y una acción de consentimiento antes de esperar firmas", () => {
  const source = readFileSync(new URL("../scripts/capturas-pollar.mjs", import.meta.url), "utf8");
  assert.match(source, /pollar-capturas-mock\.mjs/);
  assert.doesNotMatch(source, /readFileSync|clavePublicable|conFalso\(false\)/);
  assert.match(source, /resolverConfirmacion/);
  assert.match(source, /organizador/);
});
