import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";
import { copySite } from "../scripts/copiar-sitio.mjs";

const dir = entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "prueba";
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const repo = getRepo();
const db = getDb();
const { event } = await eventoDePrueba(repo);
const origin = "https://example.com";
const visit = { tipo: "visita", pagina: "/p/[passId]", evento: event.slug, navegador: "primera" };
async function post(body, headers = { origin }, ip = "192.0.2.1") {
  const { POST } = await import("../src/app/api/contar/route.ts");
  const res = await POST(await pedido(`${origin}/api/contar`, { body, headers, ip }));
  assert.equal(await res.text(), "");
  return res.status;
}
const rows = () => db.all("SELECT * FROM metric_counts ORDER BY kind, page");

test("rechaza el pedido entero; sin origen propio, borradores, robots y preferencias de privacidad no suman", async () => {
  for (const patch of [{ pagina: "/p/ABCD?k=clave" }, { tipo: "entro_organizador" }, { navegador: "otro valor" }, { url: "/" }, { evento: "bad/slug" }, { pagina: "/" }]) {
    assert.equal(await post({ ...visit, ...patch }), 400);
  }
  for (const headers of [{}, { origin: "https://otro.example.com" }, { origin: "null" }, { origin, "sec-fetch-site": "cross-site" }]) assert.equal(await post(visit, headers), 403);
  for (const h of [{ dnt: "1" }, { "sec-gpc": "1" }, { "user-agent": "HeadlessChrome" }]) assert.equal(await post(visit, { origin, ...h }), 204);
  const { event: draft } = await eventoDePrueba(repo);
  await repo.updateEvent(draft.id, { published: false });
  assert.equal(await post({ ...visit, evento: draft.slug }), 204);
  assert.deepEqual(await rows(), []);
});

test("la credencial solo deja su tipo y el evento; suma una vez cada apertura y cada inscripción lista", async () => {
  assert.equal(await post(visit, { origin: "null", "sec-fetch-site": "same-origin" }), 204);
  assert.equal(await post({ ...visit, pagina: "/e/[slug]/inscripcion", navegador: "otra" }), 204);
  assert.equal(await post({ tipo: "inscripcion_lista", evento: event.slug }), 204);
  const data = await rows();
  assert.deepEqual(data.map(({ kind, page, total }) => [kind, page, total]), [
    ["inscripcion_abierta", "", 1], ["inscripcion_lista", "", 1], ["navegador", "otra", 1], ["navegador", "primera", 1],
    ["visita", "/e/[slug]/inscripcion", 1], ["visita", "/p/[passId]", 1],
  ]);
  assert.ok(data.every((r) => r.event_id === event.id && /^\d{4}-\d\d-\d\d$/.test(r.day)));
  assert.deepEqual(Object.keys(data[0]).sort(), ["day", "event_id", "kind", "page", "total"]);
  if (db.dialect === "postgres") assert.equal((await db.one("SELECT relrowsecurity FROM pg_class WHERE relname='metric_counts'")).relrowsecurity, true);
});

test("solo el ingreso válido y sin exclusión cuenta; la respuesta y la sesión no dependen del contador", async () => {
  const { issueChallenge, sep53Digest } = await import("../src/server/cuenta-propia.ts");
  const { POST } = await import("../src/app/api/organizador/entrar/route.ts");
  const key = Keypair.random();
  const publicKey = key.publicKey();
  for (const [noContar, headers] of [[false, {}], [true, {}], [false, { dnt: "1" }]]) {
    const d = await issueChallenge(repo, publicKey, "es");
    const wallet = { provider: "pollar", publicKey, challengeId: d.challengeId, signature: Buffer.from(key.sign(sep53Digest(d.message))).toString("base64") };
    const login = async () => POST(await pedido(`${origin}/api/organizador/entrar`, { headers, body: { wallet, noContar } }));
    const res = await login();
    assert.equal(res.status, 200);
    assert.ok(res.cookies.get("rumbo.organizador"));
    assert.equal((await login()).status, 401);
  }
  assert.deepEqual((await rows()).filter(r => r.kind === "entro_organizador").map(r => [r.page, r.event_id, r.total]), [["", "", 1]]);
});

test("topes por conexión y por día sin tocar el resto de la app", async () => {
  const { PER_MINUTE, PER_DAY } = await import("../src/server/contar.ts");
  const ip = "192.0.2.22";
  for (let i = 0; i < PER_MINUTE; i++) assert.equal(await post(visit, { origin }, ip), 204);
  const before = await rows();
  assert.equal(await post(visit, { origin }, ip), 429);
  assert.deepEqual(await rows(), before);
  await db.run("UPDATE metric_budget SET used = ?", [PER_DAY - 1]);
  assert.deepEqual((await Promise.all([post(visit), post(visit)])).sort(), [204, 429]);
  assert.equal((await repo.getEventBySlug(event.slug)).published, true);
  await import("./lib/dibujar.mjs");
  const { default: scan } = await import("../src/app/scan/page.tsx");
  const page = await scan({ searchParams: Promise.resolve({ demo: "1" }) });
  assert.equal(page.props.demo, true);
});

test("con una sala entera abriendo el evento, cada instancia cuenta de a dos y nadie espera; después sigue contando", async (t) => {
  const { AT_ONCE, countPublic } = await import("../src/server/contar.ts");
  assert.equal(AT_ONCE, 2);
  await db.run("DELETE FROM metric_counts");
  await db.run("DELETE FROM metric_budget");
  const visitas = async () => Number((await db.one("SELECT COALESCE(SUM(total), 0) AS n FROM metric_counts WHERE kind = 'visita'")).n);
  const abrir = t.mock.method(db, "transaction");
  assert.deepEqual(new Set(await Promise.all(Array.from({ length: 150 }, () => countPublic(visit)))), new Set([204]));
  assert.equal(abrir.mock.callCount(), 2, "las demás ni tocan la base");
  assert.equal(await visitas(), 2);
  abrir.mock.mockImplementationOnce(async () => { throw new Error("la base se cortó"); });
  await assert.rejects(countPublic(visit), /se cortó/);
  await countPublic(visit);
  assert.equal(await visitas(), 3, "un conteo que falla no deja el lugar tomado");
});

test("la portada de Solana monta un solo contador en / y en /eventos", async () => {
  await import("./lib/dibujar.mjs");
  const { Children, createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { PathnameContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime.js");
  const { default: Template } = await import("../src/app/template.tsx");
  const { Contar } = await import("../src/components/Contar.tsx");

  for (const path of ["/", "/eventos"]) {
    const pages = [];
    function Probe() {
      const tree = Template({ children: null });
      Children.forEach(tree.props.children, child => {
        if (child?.type === Contar) pages.push(child.props.page);
      });
      return tree;
    }
    renderToStaticMarkup(createElement(PathnameContext.Provider, { value: path }, createElement(Probe)));
    assert.deepEqual(pages, ["/"], path);
  }
});

test("la portada solo lleva el contador en la copia integrada", () => {
  copySite({ to: dir, chain: "" });
  assert.match(readFileSync(`${dir}/index.html`, "utf8"), /src="\/contar-portada.js" referrerpolicy="no-referrer"/);
  assert.doesNotMatch(readFileSync("../site/index.html", "utf8"), /contar-portada/);
});

test("el navegador solo recuerda la fecha boliviana; no envía dirección, código, fecha, cookie ni Referer", async (t) => {
  const { visitPage, registrationDone } = await import("../public/contar.js");
  const store = () => { const data = new Map(); return { data, getItem: k => data.get(k), setItem: (k,v) => data.set(k,v) }; };
  const calls = [];
  const browser = { navigator: {}, localStorage: store(), sessionStorage: store(), fetch: async (url, opts) => { calls.push([url, opts]); } };
  globalThis.window = browser;
  t.after(() => { delete globalThis.window; });
  for (const date of ["2026-03-31T23:00Z", "2026-04-01T03:59Z", "2026-04-01T04:00Z", "2026-04-02T04:00Z"]) visitPage("/p/[passId]", event.slug, Date.parse(date));
  assert.deepEqual([...browser.localStorage.data.values()], ["2026-04-02"]);
  assert.deepEqual(calls.map(([url, opts]) => {
    assert.equal(url, "/api/contar");
    assert.equal(opts.referrerPolicy, "no-referrer");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.mode, "same-origin");
    const body = JSON.parse(opts.body);
    assert.deepEqual(body, { ...visit, navegador: body.navegador });
    return body.navegador;
  }), ["primera", "otra", "mes", "dia"]);
  visitPage("/p/ABCD?k=clave", event.slug);
  visitPage("/p/[passId]", "?k=clave");
  assert.equal(calls.length, 4);
  for (let i = 0; i < 2; i++) { visitPage("/scan"); visitPage("/vivo/[slug]", event.slug); }
  for (const nav of [{ webdriver: true }, { globalPrivacyControl: true }, { doNotTrack: "1" }]) {
    browser.navigator = nav;
    visitPage("/");
    registrationDone(event.slug);
  }
  assert.equal(calls.length, 6);
  browser.navigator = {};
  const { orSay } = await import("../src/components/entry/asking.ts");
  const form = new FormData();
  form.set("evento", event.slug);
  const existing = { existing: { href: "/p/ABCD?k=clave" } };
  assert.equal(await orSay(async () => existing, "error")({}, form), existing);
  assert.equal(calls.length, 6);
  const redirect = { digest: "NEXT_REDIRECT;push;/p/ABCD?k=clave;303;" };
  const register = orSay(async () => { throw redirect; }, "error");
  await assert.rejects(register({}, form), error => error === redirect);
  assert.equal(calls.length, 7);
  assert.deepEqual(JSON.parse(calls.at(-1)[1].body), { tipo: "inscripcion_lista", evento: event.slug });
  browser.fetch = () => { throw Error("sin conexión"); };
  await assert.rejects(register({}, form), error => error === redirect);
  assert.doesNotThrow(() => registrationDone(event.slug));
});
