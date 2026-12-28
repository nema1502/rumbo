// El evento de muestra en un navegador con una sola pestaña, como los que vienen adentro de otras apps: abrir el escáner cierra la
// credencial, y el escáner la vuelve a abrir. Lo que se comprueba es quién puede leerla, dónde y hasta cuándo, qué queda guardado, y
// que siempre se pueda volver. Sin red: la credencial la contesta la ruta de verdad, y las pestañas son de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente } from "./lib/componente.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { GET: verPase } = await import("../src/app/api/pase/[passId]/route.ts");
const { verifyQrPayloadInBrowser } = await import("../src/lib/qr-verify.ts");
const { browserStore, tabStore } = await import("../src/lib/browser-store.ts");
const { NIGHT_QUERY, isNightCookie } = await import("../src/lib/luz-credencial.ts");

const repo = getRepo();
const CUARTO_DE_HORA = 15 * 60_000;
const global = (name, descriptor) => Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });

const almacen = () => {
  const datos = new Map();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, String(v)), removeItem: (k) => void datos.delete(k) };
};
const prohibido = { get: () => { throw new DOMException("Access is denied for this document.", "SecurityError"); } };

const CHROME = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
let paginas = 0;

/** Un navegador, con sus pestañas. `guarda: false`: con las cookies bloqueadas, ni nombrar localStorage se puede. */
function navegador({ guarda = true, userAgent = CHROME } = {}) {
  const deTodas = almacen();
  return {
    guardado: () => JSON.stringify([...deTodas.datos]),
    pestana() {
      const [propio, ventana] = [almacen(), { name: "", cerro: 0, close: () => void ventana.cerro++ }];
      return {
        ventana,
        guardado: () => JSON.stringify([...propio.datos]) + ventana.name,
        /** Carga una página: lo que tenía en la memoria la anterior se pierde, lo de la pestaña sigue. */
        async abre() {
          global("window", { value: ventana });
          global("navigator", { value: { cookieEnabled: true, userAgent } });
          let cookies = "";
          const alCambiar = new Set();
          const documento = {
            hidden: false,
            addEventListener: (tipo, avisa) => void (tipo === "visibilitychange" && alCambiar.add(avisa)),
            removeEventListener: (_tipo, avisa) => void alCambiar.delete(avisa),
            get cookie() { return cookies; },
            set cookie(texto) { if (guarda) cookies = texto; },
          };
          global("document", { value: documento });
          global("localStorage", guarda ? { value: deTodas } : prohibido);
          global("sessionStorage", guarda ? { value: propio } : prohibido);
          const lugar = { va: null, replace: (a) => void (lugar.va = a) };
          global("location", { value: lugar });
          /** La persona tapa esta pestaña, o vuelve a ella. */
          const tapa = (hidden) => { documento.hidden = hidden; for (const avisa of [...alCambiar]) avisa(); };
          return { lugar, tapa, ...(await import(`../src/lib/credencial-prestada.ts?pagina=${++paginas}`)) };
        },
      };
    },
  };
}

/** Una persona del evento de muestra, y el servidor que contesta su credencial. */
async function persona(name = "Lía Cóndor") {
  const d = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, d, { name });
  const accessKey = await getOrCreateAccessKey(pass.id);
  const { live, benefits } = await loadCredentialUnchecked(pass.id, { chain: false });
  const pedidos = [];
  globalThis.fetch = async (url) => (pedidos.push(url), verPase(await pedido(`http://localhost${url}`, { method: "GET" }), { params: Promise.resolve({ passId: decodeURIComponent(url.split(/[/?]/)[3]) }) }));
  return { eventId: d.event.id, pedidos, live, pase: { eventId: d.event.id, passId: pass.id, name, accessKey, benefits: benefits.map((b) => b.id), grant: live } };
}

/** Abre la credencial, toca un botón de la guía, y la página se cierra porque lo que sigue se abre acá mismo. */
async function saleDeSuCredencial(pestana, pase, by = "door") {
  const pagina = await pestana.abre();
  pagina.lendPass(browserStore(), pase);
  pagina.leavePass(tabStore(), pase, by);
  pagina.takeBackPass(browserStore(), pase.passId);
}

test("en una sola pestaña el escáner vuelve a abrir la credencial que se cerró al venir, y arma el mismo QR que lee la cámara", async () => {
  const { eventId, pedidos, live, pase } = await persona();
  const nav = navegador();
  const pestana = nav.pestana();
  await saleDeSuCredencial(pestana, pase);

  const escaner = await pestana.abre();
  assert.equal(escaner.isLent(escaner.knownPass(eventId)), false, "se cerró");
  await escaner.reopenPass(eventId);
  const abierta = escaner.knownPass(eventId);
  assert.deepEqual([escaner.isLent(abierta), abierta.name, abierta.passId, abierta.benefits], [true, pase.name, pase.passId, pase.benefits]);
  const ahora = Date.now();
  const leida = await verifyQrPayloadInBrowser(await escaner.lentPayload(abierta, null, ahora), await getEventPublicKey(eventId), ahora);
  assert.deepEqual([leida.ok, leida.passId, leida.via], [true, pase.passId, "live"]);

  await escaner.reopenPass(eventId);
  assert.equal(pedidos.length, 1, "al pasar a la mesa ya la tiene");
  // Lo que queda alcanza para volver a ella, y no para armar su QR.
  assert.ok(!(nav.guardado() + pestana.guardado()).includes(live.seed));
});

test("solo la abre esa pestaña, para ese evento y por un rato", async () => {
  const { eventId, pedidos, pase } = await persona();
  const nav = navegador();
  const pestana = nav.pestana();
  await saleDeSuCredencial(pestana, pase);

  const otra = await nav.pestana().abre();
  await otra.reopenPass(eventId);
  assert.equal(otra.isLent(otra.knownPass(eventId)), false, "en otra pestaña la credencial está cerrada");
  assert.equal(otra.knownPass(eventId).passId, pase.passId, "y queda cómo volver a ella");

  const misma = await pestana.abre();
  await misma.reopenPass("otro-evento");
  assert.equal(misma.knownPass("otro-evento"), null);
  assert.deepEqual([CUARTO_DE_HORA - 1000, CUARTO_DE_HORA + 1000].map((ms) => misma.cameFrom(tabStore(), eventId, Date.now() + ms) !== null), [true, false]);
  assert.equal(pedidos.length, 0, "no se la pidió a nadie");

  assert.equal(misma.arrivePass(tabStore(), pase.passId), "door");
  await misma.reopenPass(eventId);
  assert.equal(misma.isLent(misma.knownPass(eventId)), false, "de vuelta en su credencial, la pestaña ya no viene de ningún lado");
});

test("si el servidor no contesta, no hay ninguna credencial abierta, y queda cómo volver", async () => {
  const { eventId, pase } = await persona();
  const pestana = navegador().pestana();
  await saleDeSuCredencial(pestana, pase);
  const escaner = await pestana.abre();
  for (const contesta of [async () => { throw new TypeError("Failed to fetch"); }, async () => new Response("{}", { status: 404 })]) {
    globalThis.fetch = contesta;
    await escaner.reopenPass(eventId);
    assert.deepEqual([escaner.isLent(escaner.knownPass(eventId)), escaner.knownPass(eventId).passId], [false, pase.passId]);
  }
});

test("lo prestado vence: un navegador que se cierra de golpe no avisa, y no deja con qué armar el QR", async () => {
  const { eventId, live, pase } = await persona();
  const nav = navegador();
  const pagina = await nav.pestana().abre();
  pagina.lendPass(browserStore(), pase);
  assert.ok(pagina.isLent(pagina.lastPass(browserStore(), eventId)));
  const despues = Date.now() + CUARTO_DE_HORA + 1000;
  assert.equal(pagina.isLent(pagina.lastPass(browserStore(), eventId, despues), despues), false);
  assert.ok(!nav.guardado().includes(live.seed), "se borra apenas alguien la mira");
  assert.equal(pagina.passHref(pagina.lastPass(browserStore(), eventId)), pagina.passHref(pase));
});

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("volver es un toque: se cierra la pestaña si la credencial sigue abierta en otra, y si no, o si no se deja cerrar, se va a ella", async () => {
  const { eventId, pase } = await persona();
  const nav = navegador();
  const [una, dos] = [nav.pestana(), nav.pestana()];
  (await una.abre()).lendPass(browserStore(), pase);
  const escaner = await dos.abre();
  escaner.backToPass(escaner.knownPass(eventId));
  assert.deepEqual([dos.ventana.cerro, escaner.lugar.va], [1, null]);
  await espera(350);
  assert.equal(escaner.lugar.va, escaner.passHref(pase), "no se cerró");

  // En una sola pestaña, cerrarla sería irse: ni se intenta.
  await saleDeSuCredencial(una, pase);
  const misma = await una.abre();
  await misma.reopenPass(eventId);
  misma.backToPass(misma.knownPass(eventId));
  await espera(5);
  assert.deepEqual([una.ventana.cerro, misma.lugar.va], [0, misma.passHref(pase)]);
});

test("sin cookies no se recuerda que falta amanecer: lo dice la dirección, una vez y solo al volver de la puerta", async () => {
  const { eventId, pase } = await persona();
  for (const [guarda, by, luz] of [[false, "door", "&luz=noche"], [false, "table", ""], [true, "door", ""]]) {
    const pestana = navegador({ guarda }).pestana();
    await saleDeSuCredencial(pestana, pase, by);
    const escaner = await pestana.abre();
    escaner.backToPass(escaner.knownPass(eventId));
    await espera(5);
    assert.equal(escaner.lugar.va, escaner.passHref(pase) + luz);
  }
  assert.equal(isNightCookie(NIGHT_QUERY.split("=")[1]), true, "y la página lo lee como a la cookie");
});

test("un navegador que no guarda nada también hace los dos lados, y al volver del informe se sabe que lo vio", async () => {
  const { eventId, live, pase } = await persona();
  const pestana = navegador({ guarda: false }).pestana();
  await saleDeSuCredencial(pestana, pase, "report");
  assert.ok(!pestana.guardado().includes(live.seed));
  const sigue = await pestana.abre();
  assert.equal(sigue.passHref(sigue.knownPass(eventId)), sigue.passHref(pase), "el informe sabe a dónde volver");
  await sigue.reopenPass(eventId);
  assert.ok(sigue.isLent(sigue.knownPass(eventId)));
  const devuelta = await pestana.abre();
  assert.deepEqual([devuelta.arrivePass(tabStore(), pase.passId), pestana.ventana.name, devuelta.arrivePass(tabStore(), pase.passId)], ["report", "", null]);
});

// ---------- La guía de la credencial ----------

const GUIA = { stations: [{ code: "P", benefitId: null, name: "" }], sponsor: { path: "/pozo", perPerson: 1, place: 9, closed: null }, ballot: "v1", report: "/informe" };
/** La guía de una credencial recién abierta en esa pestaña, ya con lo que recuerda el navegador. */
function guia({ passId = "ABCDEFGH", ...estado } = {}) {
  const ahora = { checkedIn: true, benefits: [], guide: GUIA, consulta: 1, ...estado };
  const tour = componente("components/pass/useSampleTour.ts", {
    "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => ahora },
    "@/components/world/path/card-news.ts": { useCardNews: () => ({}) },
  });
  const mira = () => (tour.render("useSampleTour", passId), tour.render("useSampleTour", passId));
  return { mira, pasos: () => mira().steps.map(({ id, status }) => `${id} ${status}`) };
}

test("el informe cuenta cuando la credencial se tapa: mientras carga en esta misma pestaña, el final todavía espera", async () => {
  const pestana = navegador().pestana();
  const pagina = await pestana.abre();
  const credencial = guia();
  credencial.mira().seeReport();
  assert.equal(credencial.pasos().at(-1), "report open");
  pagina.tapa(true);
  assert.equal(credencial.pasos().at(-1), "report done");
  await pestana.abre();
  assert.equal(guia().pasos().at(-1), "report done", "y queda anotado");
});

test("quien se inscribe en la pestaña donde otra persona ya terminó empieza de cero", async () => {
  const [ana, beto] = ["AAAAAAAA", "BBBBBBBB"].map((passId) => ({ eventId: "e", passId, accessKey: "clave" }));
  const nueva = { passId: beto.passId, checkedIn: false, guide: { ...GUIA, sponsor: { ...GUIA.sponsor, place: null } } };
  const DE_CERO = ["door now", "sponsor later", "vote later", "report later"];
  const pestana = navegador().pestana();
  // Ana fue al informe en otra pestaña, y la suya no se cerró nunca: nadie recogió lo que anotó al salir.
  (await pestana.abre()).leavePass(tabStore(), ana, "report");
  assert.match(pestana.guardado(), /AAAAAAAA/);
  assert.deepEqual(guia(nueva).pasos(), DE_CERO);
  assert.ok(!Object.keys(Object.fromEntries(localStorage.datos)).some((k) => k.includes("BBBBBBBB")), "ni queda anotado que lo vio");

  // Si Ana vuelve a la suya, lo que anotó se borra ahí.
  const pagina = await pestana.abre();
  const deAna = guia({ passId: ana.passId });
  deAna.mira();
  pagina.leavePass(tabStore(), ana, "report");
  pagina.tapa(true);
  assert.match(pestana.guardado(), /AAAAAAAA/);
  pagina.tapa(false);
  assert.doesNotMatch(pestana.guardado(), /AAAAAAAA/);
  assert.equal(deAna.pasos().at(-1), "report done");
});

test("lo que se anotó hace rato no cuenta, aunque sea de la misma credencial", async () => {
  const pestana = navegador().pestana();
  (await pestana.abre()).leavePass(tabStore(), { eventId: "e", passId: "ABCDEFGH", accessKey: "clave" }, "report", Date.now() - CUARTO_DE_HORA - 1000);
  assert.equal(guia().pasos().at(-1), "report open");
});

test("donde no se guarda nada la guía sigue sin votar, y termina en el informe", async () => {
  const { pase } = await persona();
  await navegador().pestana().abre();
  assert.deepEqual(guia().pasos(), ["door done", "sponsor done", "vote now", "report open"]);
  const pestana = navegador({ guarda: false }).pestana();
  await pestana.abre();
  assert.deepEqual(guia().pasos(), ["door done", "sponsor done", "report now"]);
  await saleDeSuCredencial(pestana, pase, "report");
  await pestana.abre();
  assert.deepEqual(guia({ passId: pase.passId }).pasos(), ["door done", "sponsor done", "report done"]);
});

test("lo que sale de la credencial se abre en otra pestaña, menos adentro de otra app o donde no se guarda nada", async () => {
  const instagram = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 380.0.0.28.92";
  global("matchMedia", { value: () => ({ matches: false }) });
  for (const [userAgent, guarda, target] of [[CHROME, true, "_blank"], [instagram, true, undefined], [CHROME, false, undefined]]) {
    await navegador({ guarda, userAgent }).pestana().abre();
    const hook = componente("components/pass/useNewTab.ts");
    assert.equal(hook.render("useNewTab"), "_blank", "el servidor no lo sabe");
    assert.equal(hook.render("useNewTab"), target);
  }
});
