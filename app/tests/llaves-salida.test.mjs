import assert from "node:assert/strict";
import test from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import "./lib/entorno.mjs";

const session = await import("../src/lib/cerrar-sesion.ts");

async function localLogoutProps() {
  const page = componente("app/cuenta/page.tsx", {
    "next/navigation": {},
    "@/components/album/AccountAlbum.tsx": { AccountAlbum: ({ account }) => account },
    "@/components/album/OrganizerAlbum.tsx": {},
    "@/components/scene/Why.tsx": {},
    "@/components/cuenta/AccountKey.tsx": { AccountKey: "key" },
    "@/components/cuenta/AvisarSesion.tsx": {},
    "@/components/panel/CerrarSesion.tsx": { CerrarSesion: "exit" },
    "@/i18n/server.ts": { getLang: () => "es", getT: () => k => k },
    "@/server/accounts.ts": { pollarPublishableKey: () => "pk" },
    "@/server/cuenta.ts": { myCredentials: () => ({ person: { kind: "no_email" }, credentials: [] }), myEvents: () => [] },
    "@/server/evento/tapa.ts": { eventIslands: () => [] },
    "@/server/passkeys/config.ts": { passkeyOrigin: () => "https://example.invalid" },
    "@/server/organizador.ts": { organizerFromCookies: () => ({ id: "B", publicKey: "passkey:B" }) },
    "@/server/presencia/muestra.ts": { samplePath: () => "/" },
    "@/server/repo.ts": { getRepo: () => ({}) },
  });
  return nodes(await page.render("default")).find(n => n.type === "exit").props;
}

function browser(t, stored = true) {
  const calls = [];
  let open = stored;
  let fail = false;
  const sdk = {
    apiKeyHash: "test",
    async ready() { calls.push("ready"); },
    async logout() { calls.push("logout"); if (fail === "silent") return; if (fail) throw new Error("offline"); open = false; },
  };
  globalThis.window = {
    get __rumboPollarFalso() { calls.push("load"); return sdk; },
    localStorage: { get length() { return Number(open); }, key: () => "pollar:test:session" },
    location: { protocol: "https:", replace: () => calls.push("navigate"), assign: url => calls.push(url) }, dispatchEvent: () => true,
  };
  globalThis.document = { cookie: "" };
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  t.mock.method(globalThis, "fetch", async url => { calls.push(url); return Response.json({}); });
  t.mock.method(console, "warn", () => {});
  return { calls, open: () => open, fail: value => { fail = value; } };
}

test("salir desde B local también cierra la sesión anterior de A; si falla, avisa y permite reintentar", async t => {
  const sdk = browser(t);
  const { pollarKey: key, localOnly } = await localLogoutProps();
  assert.equal(localOnly, true);
  sdk.fail(true);
  assert.equal(await session.cerrarSesion(key, { localOnly }), "pollar_abierta");
  assert.deepEqual(sdk.calls, ["load", "ready", "logout", "/api/organizador/salir"]);
  sdk.fail("silent");
  assert.equal(await session.cerrarSesion(key, { localOnly }), "pollar_abierta", "logout resolvió pero no pudo borrar la sesión guardada");
  sdk.fail(false);
  assert.equal(await session.cerrarSesion(key, { localOnly }), "cerrada");
  assert.equal(sdk.open(), false);
});

test("salir desde Mi cuenta sin billetera ni sesión guardada no carga Pollar aunque esté configurado", async t => {
  const sdk = browser(t, false);
  const props = await localLogoutProps();
  assert.equal(props.pollarKey, "pk");
  const button = componente("components/panel/CerrarSesion.tsx", {
    "@/components/scene/Why.tsx": { Why: "why" },
    "@/components/ui.tsx": {},
    "@/i18n/client.tsx": { useT: () => k => k },
    "@/lib/cerrar-sesion.ts": session,
  });
  await nodes(button.render("CerrarSesion", props)).find(n => n.type === "button").props.onClick();
  assert.deepEqual(sdk.calls, ["/api/organizador/salir", "/"]);
});

test("la salida anterior sigue cerrando el SDK aunque no haya una sesión persistida", async t => {
  const sdk = browser(t, false);
  assert.equal(await session.cerrarSesion("pk"), "cerrada");
  assert.deepEqual(sdk.calls, ["load", "ready", "logout", "/api/organizador/salir"]);
});

function login(calls, previous) {
  const scene = componente("components/login/PasskeyLogin.tsx", {
    "@/components/album/EmptySea.tsx": {},
    "@/components/scene/Scene.tsx": { Scene: "scene" },
    "@/i18n/client.tsx": { useT: () => k => k },
    "@/lib/cerrar-sesion.ts": session,
    "next/link": { default: "a" },
    "./LoginIsland.tsx": { LoginIsland: "island" },
    "./keys.ts": { submitKey: async ({ action }) => calls.push(action) },
  });
  const draw = () => nodes(scene.render("PasskeyLogin", { pollarKey: "pk", previousPollar: previous, inside: previous, back: "/cuenta" }));
  const click = label => draw().find(n => n.type === "button" && n.props.children === label).props.onClick();
  return { draw, click };
}

test("con otra cuenta: un fallo del SDK detiene el cambio antes de abrir B", async t => {
  const sdk = browser(t);
  const view = login(sdk.calls, true);
  await view.click("cuenta.entrar.conOtra");
  sdk.fail(true);
  await view.click("llave.entrar");
  assert.deepEqual(sdk.calls, ["load", "ready", "logout"]);
  assert.ok(view.draw().some(n => n.props.role === "alert"));
  sdk.fail(false);
  await view.click("llave.entrar");
  assert.equal(sdk.open(), false);
  assert.deepEqual(sdk.calls.slice(-5), ["load", "ready", "logout", "login", "navigate"]);
});

test("sin sesión de Rumbo se respeta una sesión guardada; sin ninguna no se carga el SDK", async t => {
  const sdk = browser(t);
  await login(sdk.calls, false).click("llave.entrar");
  assert.equal(sdk.open(), false);
  sdk.calls.length = 0;
  await login(sdk.calls, false).click("llave.crear");
  assert.deepEqual(sdk.calls, ["signup", "navigate"]);
});
