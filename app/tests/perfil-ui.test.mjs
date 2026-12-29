import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { dibujar } from "./lib/dibujar.mjs";
import { makeT } from "../src/i18n/index.ts";

register("./lib/alias.mjs", import.meta.url);
const lang = "es", t = makeT(lang);
const profile = {
  name: "Sol", bio: "Me gustan las islas", community: "Club del Sol", organizerId: "dato-privado",
  badges: [
    { name: "Uno", badgeHref: "/insignia/uno", proofHref: "https://example.org/uno", passId: "dato-privado" },
    { name: "Dos", proofHref: "https://example.org/dos" },
    { name: "Tres" },
  ],
  events: [
    { name: "Ayer", href: "/e/ayer", timezone: "UTC", startsAt: "2026-01-01T09:00Z", endsAt: "2026-01-01T11:00Z", entered: 17 },
    { name: "Mañana", href: "/e/manana", timezone: "UTC", startsAt: "2026-01-03T09:00Z", endsAt: "2026-01-03T11:00Z", entered: 0 },
  ],
};

test("el álbum público muestra solo los datos elegidos, con isla aun sin tapa, prueba o espera y entradas por evento", async () => {
  const { PublicAlbum } = await import("../src/components/perfil/PublicAlbum.tsx");
  for (const lang of ["es", "en"]) {
    const t = makeT(lang);
    const html = dibujar(PublicAlbum, { profile, t, lang, now: Date.parse("2026-01-02T00:00Z") }, lang);
    assert.doesNotMatch(html, /dato-privado|example.org\/uno|perfil\./);
    assert.equal(html.match(/class="island-view island-small"/g).length, 5);
    for (const value of [profile.name, profile.bio, profile.community, 'href="/insignia/uno"', 'href="https://example.org/dos"', t("perfil.pendiente")]) assert.ok(html.includes(value), value);
    const order = [t("perfil.proximos"), "Mañana", t("perfil.entradas", { n: 0 }), t("perfil.pasados"), "Ayer", t("perfil.entradas", { n: 17 })];
    let position = -1;
    for (const item of order) {
      position = html.indexOf(item, position + 1);
      assert.notEqual(position, -1, item);
    }
  }
});

test("apagado o sin lectura pública se responde igual que si no existiera", async () => {
  for (const readPublic of [async () => null, async () => { throw Error("privado"); }]) {
    const page = componente("app/perfil/[id]/page.tsx", {
      "next/navigation": { notFound() { throw Error("404"); } },
      "@/server/repo.ts": { getRepo: () => ({}) },
      "@/server/perfil/service.ts": { readPublic },
      "@/i18n/server.ts": { getT: () => t, getLang: () => lang },
      "@/components/perfil/PublicAlbum.tsx": { PublicAlbum: "Album" },
    });
    await assert.rejects(page.render("default", { params: Promise.resolve({ id: "opaco" }) }), /404/);
  }
});

const editor = {
  name: "Sol", bio: "", community: "", enabled: false, href: null, passIds: [], eventIds: [],
  passes: [{ id: "p", name: "Uno" }], events: [{ id: "e", name: "Dos" }],
};
function editar(initial) {
  const vista = componente("components/perfil/Editor.tsx", {
    "@/i18n/client.tsx": { useT: () => t },
    "@/components/scene/Person.tsx": { Person: "Person" },
  });
  return () => nodes(vista.render("Editor", { initial, account: "cuenta-sintetica" }));
}

test("publicar envía solo lo marcado, para esta cuenta; un cambio borra el éxito anterior", async (ctx) => {
  const fetch = ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, href: "/perfil/opaco" }));
  const ver = editar(editor);
  const canDisable = () => ver().some(({ props }) => props.children === t("perfil.apagar"));
  assert.equal(canDisable(), false);
  const checks = () => ver().filter(({ props }) => props.type === "checkbox");
  assert.ok(checks().length >= 2 && checks().every(({ props }) => !props.checked));
  const name = ver().find(({ type, props }) => type === "input" && props.maxLength === 60);
  assert.equal(name.props.value, "");
  name.props.onChange({ target: { value: "Sol" } });
  checks()[0].props.onChange({ target: { checked: true } });
  assert.equal(checks()[2].props.required, true);
  await ver().find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(fetch.mock.callCount(), 0);
  checks()[2].props.onChange({ target: { checked: true } });
  await ver().find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
  const [url, init] = fetch.mock.calls[0].arguments;
  assert.equal(url, "/api/cuenta/perfil");
  assert.equal(init.method, "PUT");
  assert.equal(init.headers.get("x-rumbo-profile"), "new");
  assert.ok(canDisable());
  assert.equal(new Headers(init.headers).get("x-rumbo-account"), "cuenta-sintetica");
  assert.deepEqual(JSON.parse(init.body), { name: "Sol", bio: "", community: "", passIds: ["p"], eventIds: [] });
  const saved = () => ver().some(({ props }) => props.children === t("perfil.guardado"));
  assert.ok(saved());
  checks()[1].props.onChange({ target: { checked: true } });
  assert.ok(!saved());
});

test("una falla al armar las opciones no deja a la cuenta sin editor de baja", async () => {
  const page = componente("app/cuenta/perfil/page.tsx", {
    "next/navigation": { redirect() { throw Error("redirect"); } },
    "@/server/repo.ts": { getRepo: () => ({}) },
    "@/server/organizador.ts": { organizerFromCookies: async () => ({ id: "cuenta-sintetica" }) },
    "@/server/perfil/service.ts": { readEditor: async () => { throw Error("sin datos"); } },
    "@/i18n/server.ts": { getT: () => t },
    "@/components/perfil/Editor.tsx": { Editor: "Editor" },
  });
  const result = await page.render("default");
  assert.equal(result.type, "Editor");
  assert.deepEqual(result.props, { initial: null, account: "cuenta-sintetica" });
});

test("un rechazo no borra el texto ni confirma la publicación", async (ctx) => {
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: false }, { status: 403 }));
  const ver = editar({ ...editor, enabled: true, href: "/perfil/otro" });
  await ver().find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
  assert.ok(ver().some(({ props }) => props.children === t("perfil.error")));
  assert.ok(!ver().some(({ props }) => props.children === t("perfil.guardado")));
  assert.ok(ver().some(({ props }) => props.value === "Sol"));
});

test("aun sin poder leer el editor, la cuenta puede apagar sin enviar datos", async (ctx) => {
  const fetch = ctx.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, href: null }));
  const ver = editar(null);
  assert.ok(!ver().some(({ type }) => type === "form"));
  await ver().find(({ type }) => type === "button").props.onClick();
  const [, init] = fetch.mock.calls[0].arguments;
  assert.equal(init.method, "DELETE");
  assert.equal(init.body, undefined);
  assert.equal(new Headers(init.headers).get("x-rumbo-account"), "cuenta-sintetica");
  assert.ok(ver().some(({ props }) => props.children === t("perfil.apagado")));
});
