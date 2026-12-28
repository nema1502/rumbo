import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";

const client = { useLang: () => "es", useT: () => (key) => key };
const tick = () => new Promise((resolve) => setImmediate(resolve));

function widget(fails = false, lang = "es") {
  const view = componente("components/entry/Turnstile.tsx", {
    "next/script": { default: "Script" },
    "@/components/ui.tsx": { Aviso: "Aviso" },
    "@/i18n/client.tsx": { ...client, useLang: () => lang },
  });
  let options, token;
  const answer = (value) => { token = value; };
  const draw = () => nodes(view.render("Turnstile", { siteKey: "publica", answer, pending: !token }));
  const first = draw();
  first.find(({ type }) => type === "div").props.ref.current = {};
  const script = first.find(({ type }) => type === "Script").props;
  globalThis.window = { turnstile: {
    ready() { throw new Error("turnstile.ready() is not compatible with async script loading"); },
    render(_, callbacks) {
      if (fails) throw new Error("No se pudo dibujar el cuadro");
      options = callbacks;
      return "id";
    },
    remove() {},
  } };
  script.onReady();
  draw();
  if (!fails) assert.ok(options, "onReady debe dibujar el cuadro con el script async");
  return { view, options, script, pending: () => draw().some(({ props }) => props.children === "turnstile.pending") };
}

test("con el script async, onReady dibuja el cuadro en el idioma de la página", () => {
  for (const lang of ["es", "en"]) {
    const { options, view } = widget(false, lang);
    assert.equal(options.language, lang);
    assert.equal(options.sitekey, "publica");
    view.dispose();
  }
});

test("si tarda un segundo aparece el aviso, hasta que contesta", () => {
  const { pending, view, options } = widget();
  assert.equal(pending(), false);
  const delay = view.timers.find(({ active, ms }) => active && ms === 1000);
  delay.fn();
  assert.equal(pending(), true);
  options.callback("buena");
  assert.equal(pending(), false);
  options["expired-callback"]();
  assert.equal(pending(), false);
  view.dispose();
  assert.ok(view.timers.every(({ active }) => !active));
});

test("si el proveedor falla al dibujar no se cae el formulario", () => {
  const w = widget(true);
  assert.equal(w.pending(), false);
  assert.ok(w.view.timers.every(({ active }) => !active));
});

test("si contesta rápido o falla se cancela el aviso", () => {
  for (const finish of [({ options }) => options.callback("buena"), ({ options }) => options["error-callback"](), ({ script }) => script.onError()]) {
    const w = widget();
    finish(w);
    assert.equal(w.pending(), false);
    assert.ok(w.view.timers.every(({ active }) => !active));
  }
});

for (const retry of ["nueva", null, "sin respuesta", "apagado"]) {
  test(`al volver de aceptar USDC: ${retry}`, async () => {
    const sent = [];
    const view = componente("components/entry/useWalletSignUp.ts", {
      "next/navigation": { useRouter: () => ({}) },
      "@/i18n/client.tsx": client,
      "@/lib/voto/nodo.ts": {},
      "@/lib/cerrar-sesion.ts": {},
      "@/app/e/[slug]/inscripcion/actions.ts": {
        walletChallengeAction: async () => ({}),
        walletRegisterAction: async ({ turnstileToken }) => {
          sent.push(turnstileToken);
          return sent.length === 1 ? { needsTrustline: { code: "USDC" } } : {};
        },
      },
      "@/components/evento/usePollar.ts": { usePollar: () => ({
        client: {}, wallet: { address: "ana" }, confirmar: async () => ({ status: "signed", signerAddress: "ana" }),
      }) },
    });
    const siteKey = retry === "apagado" ? null : "publica";
    const draw = () => view.render("useWalletSignUp", { session: { publicKey: "ana" }, siteKey });
    const done = draw().signUp({ turnstileToken: siteKey && retry !== "nueva" ? "anterior" : undefined });
    if (!siteKey) {
      await done;
      assert.deepEqual(sent, [undefined, undefined]);
      assert.equal(view.timers.length, 0);
      return;
    }
    await tick();
    const check = draw().retryCheck;
    assert.equal(typeof check, "function");
    if (retry === "sin respuesta") view.timers.find(({ active, ms }) => active && ms <= 10000).fn();
    else check(retry);
    await done;
    assert.equal(draw().retryCheck, null);
    assert.ok(view.timers.every(({ active }) => !active));
    assert.deepEqual(sent, retry === "nueva" ? [undefined, "nueva"] : ["anterior", undefined]);
  });
}

test("Pollar puede enviar sin cuadro y distingue el límite de un comprobante inválido", async (t) => {
  const { comun } = await import("../src/i18n/comun.ts");
  const view = componente("components/evento/PollarSolana.tsx", {
    "next/script": { default: "Script" },
    "@/components/marca/Waiting.tsx": { Waiting: "Waiting" },
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "button", Campo: "input", Tarjeta: "section" },
    "@/i18n/client.tsx": client,
    "./IngresoPollar.tsx": { useIngresoPollar: () => ({}) },
    "@pollar/core-next": { PollarClient: class {
      onAuthStateChange() { return () => {}; }
      onWalletStateChange() { return () => {}; }
      async ready() {}
      getAuthState() { return { step: "authenticated" }; }
      getWallets() { return [{ chain: "SOLANA", address: "cuenta" }]; }
      getUserProfile() { return { first_name: "Ana" }; }
    } },
  });
  globalThis.window = { location: { origin: "http://localhost" } };
  const page = view.render("PollarSolana", { slug: "feria", ticketId: "general", siteKey: "publica", pollarKey: "prueba" });
  view.exports.Ingreso = page.type;
  const draw = () => nodes(view.render("Ingreso", page.props));
  draw();
  await tick();
  draw();
  const send = t.mock.method(globalThis, "fetch");
  for (const [status, error, key] of [[429, "turnstile_limit", "turnstile.limit"], [403, "turnstile", "turnstile.error"]]) {
    send.mock.mockImplementation(() => Response.json({ error }, { status }));
    const form = draw();
    assert.equal(form.find(({ props }) => props.type === "submit").props.disabled, false);
    form.find(({ type }) => type === "form").props.onSubmit({ preventDefault() {} });
    await tick();
    assert.equal(JSON.parse(send.mock.calls.at(-1).arguments[1].body).turnstileToken, undefined);
    assert.ok(draw().some(({ type, props }) => type === "Aviso" && props.children === key));
    for (const lang of ["es", "en"]) assert.ok(comun[lang][key]);
  }
});
