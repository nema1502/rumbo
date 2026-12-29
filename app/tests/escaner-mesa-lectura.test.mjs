import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { test } from "node:test";
import { SCENE_PARTS, componente, nodes } from "./lib/componente.mjs";
import * as cola from "../src/lib/cola.ts";

for (const inmediato of [false, true]) {
  test(`la lectura de desayuno no cambia a almuerzo ${inmediato ? "antes del siguiente render" : "mientras espera al servidor"}`, async (t) => {
    let view;
    t.after(() => view?.dispose());
    for (const [key, value] of Object.entries({
      location: { hash: "" }, history: {}, navigator: { onLine: true }, window: { addEventListener() {}, removeEventListener() {} },
    })) {
      const old = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { configurable: true, value });
      t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
    }
    const queue = await cola.abrirCola();
    const options = [{ id: "d", name: "Desayuno" }, { id: "a", name: "Almuerzo" }];
    const generatedAt = new Date().toISOString();
    const snapshot = {
      event: { id: "evento", timezone: "UTC" }, generatedAt, publicKey: "test",
      station: { id: "mesa:comidas", kind: "mesa", name: "Patio", options },
      passes: [{ id: "AAAAAAAA", name: "Ana", benefits: ["d", "a"], checkedInAt: generatedAt, redeemed: {} }],
    };
    await queue.saveSession({ code: "MESAMESAMESA", token: "session", scannerId: "phone", snapshot, savedAt: generatedAt });
    const respuesta = Promise.withResolvers();
    const preguntas = [];
    view = componente("components/escaner/Escaner.tsx", {
      ...SCENE_PARTS,
      "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip" },
      "@/i18n/client.tsx": { useT: () => (key) => key, useLang: () => "es" },
      "@/lib/cola.ts": { ...cola, abrirCola: async () => queue },
      "@/lib/http.ts": { postJson: async (url, body) => {
        if (!url.endsWith("anotar")) return { status: 200, data: url.endsWith("open") ? snapshot : { results: [], snapshot: null } };
        preguntas.push(body.item);
        await respuesta.promise;
        return { status: 200, data: { clientId: body.item.clientId, status: "noted", error: null } };
      } },
      "@/lib/qr-verify.ts": { importEventKey: () => new Uint8Array(), verifyQrPayloadInBrowser: async () => ({ ok: true, passId: "AAAAAAAA", via: "printed" }) },
      "@/lib/escaner-dispositivo.ts": { consumirCodigoFragmento: () => null, mantenerPantalla: () => () => {}, mientrasVisible: () => () => {} },
      "@/lib/ed25519.ts": { prepararRespaldoEd25519: async () => true },
      "./Camara.tsx": { Camara: "Camara" }, "./Veredicto.tsx": { Veredicto: "Veredicto" },
      "./Manual.tsx": { Manual: "Manual" }, "./ResumenStand.tsx": { ResumenStand: "ResumenStand" },
    });
    const props = (type) => nodes(view.render("Escaner")).find((n) => n.type === type)?.props;
    view.render("Escaner");
    await tick();
    const selector = props("select");
    assert.equal(selector.value, "d");
    const cambiar = () => selector.onChange({ target: { value: "a" } });
    props("Camara").onLectura("QR");
    if (inmediato) cambiar();
    await tick();
    if (!inmediato) cambiar();
    const esperando = props("select");
    respuesta.resolve();
    await tick();
    assert.deepEqual(preguntas.map((item) => item.benefitId), ["d"]);
    assert.equal(props("Veredicto").puesto.id, "d");
    assert.equal(props("Veredicto").veredicto.kind, "ok");
    assert.deepEqual((await queue.list("evento")).map((item) => item.benefitId), ["d"]);
    assert.equal(esperando.disabled, true);
    assert.equal(props("select").disabled, false);
    props("select").onChange({ target: { value: "a" } });
    assert.equal(props("select").value, "a");
    assert.equal(props("Veredicto"), undefined);
  });
}
