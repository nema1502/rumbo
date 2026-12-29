import assert from "node:assert/strict";
import test from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { cuenta } from "../src/i18n/cuenta.ts";
import { submitKey, recoveryLink, readPending, startRecovery, replaceKey } from "../src/components/login/keys.ts";

test("el ingreso no toca Pollar hasta elegir la cuenta anterior; los errores se anuncian en ambos idiomas", async () => {
  for (const lang of ["es", "en"]) {
    const calls = [];
    const screen = componente("components/panel/EntrarOrganizador.tsx", {
      "@/components/album/EmptySea.tsx": {},
      "@/components/scene/Scene.tsx": { Scene: "Scene" },
      "@/components/evento/IngresoPollar.tsx": { useIngresoPollar: () => ({}) },
      "@/components/evento/usePollar.ts": { usePollar: () => { calls.push("pollar"); return { auth: { step: "idle" } }; } },
      "@/components/login/LoginScene.tsx": { LoginScene: "Legacy" },
      "./LoginIsland.tsx": { LoginIsland: "Island" },
      "./keys.ts": { submitKey: async ({ action }) => { calls.push(action); throw new Error(); } },
      "@/lib/cerrar-sesion.ts": { closePreviousPollar: async () => {} },
      "@/i18n/client.tsx": { useLang: () => lang, useT: () => key => cuenta[lang][key] },
      "next/navigation": { useRouter: () => ({}) },
      "next/link": { default: "a" },
    });
    const render = () => nodes(screen.render("EntrarOrganizador", { pollarKey: "pk", passkeys: true }));
    const button = name => render().find(node => node.type === "button" && node.props.children === cuenta[lang][name]);
    assert.ok(button("llave.crear"));
    assert.deepEqual(calls, []);
    await button("llave.entrar").props.onClick();
    assert.deepEqual(calls, ["login"]);
    assert.equal(render().find(node => node.props.role === "alert").props.children, cuenta[lang]["llave.error"]);
    button("llave.migrar").props.onClick();
    assert.ok(render().some(node => node.type === "Legacy"));
    assert.deepEqual(calls, ["login", "pollar"]);
  }
});

function network(t, answer) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.method, "POST");
    requests.push([url, JSON.parse(init.body)]);
    return Response.json(answer(url));
  });
  return requests;
}
const browser = {
  startAuthentication: async ({ optionsJSON }) => ({ auth: optionsJSON }),
  startRegistration: async ({ optionsJSON }) => ({ register: optionsJSON }),
};

test("cada gesto prueba su desafío; cancelar usa la llave actual, no crea otra", async (t) => {
  const requests = network(t, (url) => url.endsWith("options") ? { options: { challenge: "abc" } } : { ok: true });
  for (const action of ["signup", "login", "link", "cancel", "replace"]) {
    const body = action === "replace" ? { action, recovery: "local" } : { action };
    await submitKey(body, browser);
    const kind = ["login", "cancel"].includes(action) ? "auth" : "register";
    assert.deepEqual(requests.splice(0), [
      ["/api/passkeys/options", body],
      ["/api/passkeys/finish", { ...body, response: { [kind]: { challenge: "abc" } } }],
    ]);
  }
});

test("leer el enlace no lo consume; el permiso local persiste ante un rechazo y se borra tras el reemplazo", async (t) => {
  let ok = false;
  const requests = network(t, (url) => url.endsWith("start") ? { ok: true, recovery: "local", readyAt: 123 } : url.endsWith("options") ? { options: {} } : { ok });
  assert.deepEqual(recoveryLink("#confirm=a"), { action: "confirm", token: "a" });
  assert.deepEqual(recoveryLink("#start=b"), { action: "start", token: "b" });
  assert.equal(recoveryLink("#start=b&confirm=a"), null);
  assert.equal(requests.length, 0);
  const items = new Map();
  const storage = { getItem: k => items.get(k) ?? null, setItem: (k,v) => items.set(k,v), removeItem: k => items.delete(k) };
  const pending = await startRecovery("b", storage);
  assert.deepEqual(requests[0], ["/api/recovery/start", { token: "b" }]);
  assert.deepEqual(pending, { recovery: "local", readyAt: 123 });
  await assert.rejects(replaceKey(pending, storage, browser));
  assert.deepEqual(readPending(storage), pending);
  ok = true;
  await replaceKey(pending, storage, browser);
  assert.equal(readPending(storage), null);
});
