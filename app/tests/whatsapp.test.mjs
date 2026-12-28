// Mandar una credencial por WhatsApp. El mensaje lleva el enlace que la abre entera: tiene que llegar completo, en el idioma de quien lo
// manda, y salir solo cuando alguien toca. Si el servidor no da el enlace, no sale nada.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { navegador } from "./lib/navegador-falso.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import "./lib/dibujar.mjs";
import { componente, nodes } from "./lib/componente.mjs";

entornoDePrueba();
const { makeT } = await import("../src/i18n/index.ts");
const { privacidad } = await import("../src/i18n/privacidad.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { credentialHref } = await import("../src/server/cuenta.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { passUrl } = await import("../src/server/evento/inscripcion.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const gates = await import("../src/server/presencia/tablas.ts");
const { ToMyWhatsApp } = await import("../src/components/pass/ToMyWhatsApp.tsx");
const { default: PassPage } = await import("../src/app/p/[passId]/page.tsx");
const { requestPersonLink } = await import("../src/components/panel/person-link.ts");

const NAME = "Ana Ñuflo & Hijas";
const EVENT = "¿Café #3? 100% comunidad";
const KEY = "aB3_-9xYzQwErTyUiOpAsD";

/** Lo que escribe WhatsApp al abrir ese enlace. No lleva a ningún otro lado, ni a ningún teléfono. */
function written(href) {
  const url = new URL(href);
  assert.deepEqual([url.origin, url.pathname, [...url.searchParams.keys()]], ["https://wa.me", "/", ["text"]]);
  return url.searchParams.get("text");
}

/** Lo que pasó, en orden: lo que se abrió, lo que se pidió y lo que salió. */
const log = [];
let expired = 0;
beforeEach(() => {
  log.length = 0;
  expired = 0;
});
/** Cada prueba se lleva su navegador de mentira: PGlite, si ve uno, busca sus archivos en la página. */
const own = ["window", "matchMedia", "navigator", "fetch"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
afterEach(() => {
  for (const [name, was] of own) {
    if (was) Object.defineProperty(globalThis, name, was);
    else delete globalThis[name];
  }
});

/** Un navegador de mentira. `popups: false` no deja abrir pestañas; `share` es la hoja del sistema, que solo está en un celular. */
function browser({ share, popups = true, server = () => Response.json({ url: passUrl("ABCDEFGH", KEY, "es") }) } = {}) {
  const tab = { closed: false, opener: "el panel", location: { replace: (href) => log.push(["sale", href]) }, close: () => log.push(["se cierra"]) };
  globalThis.window = { open: (url, target) => (log.push(["se abre", url, target]), popups ? tab : null), location: { origin: "https://rumbo.example" } };
  globalThis.matchMedia = () => ({ matches: Boolean(share) });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: share ? { share: async (data) => (log.push(["hoja", data]), share()) } : {} });
  globalThis.fetch = async (url, { body }) => (log.push(["se pide", url, body]), server());
  return tab;
}

/** El botón de la lista. `tap` lo toca dos veces, como quien se impacienta, y espera a que termine: el segundo toque no hace nada. */
function rowButton(lang = "es") {
  const button = componente("components/panel/SendOnWhatsApp.tsx", { "@/i18n/client.tsx": { useT: () => makeT(lang) } });
  const requestLink = () => requestPersonLink("encuentro", "ABCDEFGH", () => expired++);
  const draw = () => nodes(button.render("SendOnWhatsApp", { name: NAME, event: EVENT, requestLink })).find(({ type }) => type === "button" || type === "a").props;
  return {
    draw,
    async tap() {
      draw().onClick();
      assert.equal(draw()["aria-disabled"], true);
      draw().onClick();
      await new Promise((resolve) => setTimeout(resolve, 5));
      return draw();
    },
  };
}

for (const [lang, organizer, own] of [
  ["es", `Hola, ${NAME}. Esta es tu credencial para ${EVENT}. Es personal: quien tiene este enlace la abre.`, `Mi credencial para ${EVENT}. Es personal: quien tiene este enlace la abre.`],
  ["en", `Hi, ${NAME}. This is your pass for ${EVENT}. It is personal: whoever has this link can open it.`, `My pass for ${EVENT}. It is personal: whoever has this link can open it.`],
]) {
  test(`el mensaje de quien organiza lleva el nombre, el evento y el enlace entero, solo en su renglón (${lang})`, async () => {
    const link = passUrl("ABCDEFGH", KEY, lang);
    const tab = browser({ server: () => Response.json({ url: link }) });
    const { draw, tap } = rowButton(lang);
    assert.equal(draw()["aria-label"], `${makeT(lang)("panel.pase.whatsapp")}: ${NAME}`);
    assert.equal((await tap()).children, makeT(lang)("panel.pase.whatsappOtra"), "queda a la vista a quién ya se le mandó");
    // La pestaña se abre con el toque y vacía: abierta después de esperar, el navegador la bloquea.
    assert.deepEqual(log.map(([what]) => what), ["se abre", "se pide", "sale"]);
    assert.deepEqual(log[0], ["se abre", "", "_blank"]);
    assert.deepEqual(log[1], ["se pide", "/api/admin/encuentro/enlace", '{"passId":"ABCDEFGH"}']);
    assert.equal(written(log[2][1]), `${organizer}\n${link}`);
    assert.equal(tab.opener, null, "la página de WhatsApp no puede tocar el panel");
  });

  test(`el que se manda cada quien dice que es suyo y que es personal, con el enlace de esta misma página (${lang})`, () => {
    browser();
    const { render } = componente("components/pass/ToMyWhatsApp.tsx", { "@/i18n/client.tsx": { useT: () => makeT(lang) } });
    const href = credentialHref("ABCDEFGH", KEY);
    const link = render("ToMyWhatsApp", { href, event: EVENT });
    assert.deepEqual([link.type, link.props.href, link.props.target, link.props.rel], ["a", href, "_blank", "noopener noreferrer"]);
    const tapped = { href };
    link.props.onClick({ currentTarget: tapped });
    assert.equal(written(tapped.href), `${own}\nhttps://rumbo.example/p/ABCDEFGH?k=${KEY}`);
    assert.deepEqual(log, [], "nada se le pide a nadie");
  });
}

test("si el servidor no da el enlace no sale nada: la pestaña se cierra y el botón lo dice", async () => {
  const failures = { "falla": () => new Response("{}", { status: 500 }), "se corta": () => Promise.reject(new TypeError("sin red")), "contesta sin enlace": () => Response.json({}), "venció la sesión": () => Response.json({ error: "unauthorized" }, { status: 401 }) };
  for (const [why, server] of Object.entries(failures)) {
    log.length = 0;
    browser({ server });
    const { tap } = rowButton();
    assert.equal((await tap()).children, "No se pudo mandar, probá de nuevo", why);
    assert.deepEqual(log.map(([what]) => what), ["se abre", "se pide", "se cierra"], why);
    // En un celular, tampoco se abre la hoja.
    log.length = 0;
    browser({ server, share: async () => {} });
    await rowButton().tap();
    assert.deepEqual(log.map(([what]) => what), ["se pide"], why);
  }
  assert.equal(expired, 2, "con la sesión vencida, el panel se entera");
});

test("en un celular va por la hoja del sistema, con el mensaje y nada más: ni un título", async () => {
  browser({ share: async () => {} });
  assert.equal((await rowButton().tap()).children, "Mandar otra vez");
  assert.deepEqual(log.map(([what]) => what), ["se pide", "hoja"]);
  assert.deepEqual(Object.keys(log[1][1]), ["text"]);
  assert.ok(log[1][1].text.endsWith(`\n${passUrl("ABCDEFGH", KEY, "es")}`));
});

test("cerrar la hoja sin elegir, o la pestaña antes de que llegue el enlace, no es un error ni cuenta como mandado", async () => {
  browser({ share: async () => { throw new DOMException("cerrada", "AbortError"); } });
  assert.equal((await rowButton().tap()).children, "Mandar por WhatsApp");
  browser().closed = true;
  assert.equal((await rowButton().tap()).children, "Mandar por WhatsApp");
  assert.ok(!log.some(([what]) => what === "sale"));
  // Si ya se le había mandado, eso no se olvida.
  const { tap } = rowButton();
  browser();
  await tap();
  browser().closed = true;
  assert.equal((await tap()).children, "Mandar otra vez");
});

test("si el navegador no avisa que la hoja se cerró, el botón igual vuelve a andar", async () => {
  browser({ share: () => new Promise(() => {}) });
  const { children, "aria-disabled": waits } = await rowButton().tap();
  assert.deepEqual([children, waits], ["Mandar por WhatsApp", undefined]);
});

test("si el navegador no deja abrir nada, el botón pasa a ser el enlace a WhatsApp, para tocarlo", async () => {
  const late = async () => { throw new DOMException("el toque ya no vale", "NotAllowedError"); };
  for (const how of [{ popups: false }, { share: late }]) {
    browser(how);
    const link = await rowButton().tap();
    assert.deepEqual([link.children, link.target, link.rel], ["Abrir WhatsApp", "_blank", "noopener noreferrer"]);
    assert.ok(written(link.href).includes(passUrl("ABCDEFGH", KEY, "es")));
  }
});

test("cada credencial se puede mandar a su WhatsApp, y en el evento de muestra no aparece nada nuevo", async () => {
  const repo = getRepo();
  /** Las herramientas de la credencial de alguien de ese evento. */
  async function tools(data) {
    const { pass } = await paseDePrueba(repo, data);
    const key = await getOrCreateAccessKey(pass.id);
    const page = await navegador().pide(() => PassPage({ params: Promise.resolve({ passId: pass.id }), searchParams: Promise.resolve({ k: key }) }));
    const find = (node) => (Array.isArray(node) ? node.flatMap(find) : !node?.props ? [] : node.props.className === "tools" ? [node] : find(node.props.children));
    return { href: credentialHref(pass.id, key), event: data.event.name, found: find(page)[0].props.children.flat().filter(Boolean) };
  }
  const real = await tools(await eventoDePrueba(repo));
  assert.deepEqual(real.found.find(({ type }) => type === ToMyWhatsApp).props, { href: real.href, event: real.event });

  const sample = await eventoDePrueba(repo);
  const contract = () => StrKey.encodeContract(randomBytes(32));
  const passContract = contract();
  await repo.updateTicketType(sample.ticket.id, { contractId: passContract });
  await gates.chooseGate(sample.event.id, { autoAuthorize: true });
  await gates.setGateContract(sample.event.id, { contractId: contract(), poolContract: contract(), closesAt: new Date(Date.now() + 86_400_000).toISOString() });
  await gates.addGatePass(sample.event.id, passContract);
  await ensureStationCodes(sample.event, repo);
  const { found } = await tools(sample);
  assert.equal(found.length, 4);
  assert.ok(!found.some(({ type }) => type === ToMyWhatsApp));
});

test("la página de privacidad dice qué recibe WhatsApp, y que Rumbo no guarda teléfonos", () => {
  assert.match(privacidad.es.parts.partners.join("\n"), /WhatsApp recibe.*nombre.*enlace.*no guarda ningún teléfono/);
  assert.match(privacidad.en.parts.partners.join("\n"), /WhatsApp gets.*name.*link.*doesn't keep any phone number/);
});
