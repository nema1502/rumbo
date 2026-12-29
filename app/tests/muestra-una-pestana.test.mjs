// El evento de muestra con un solo aparato: quien tiene la credencial atiende también la puerta. En un navegador con una sola pestaña,
// como los que vienen adentro de otras apps, abrir el escáner cierra la credencial, y el escáner la vuelve a abrir. Con dos, la que
// quedó tapada se puede dormir. Lo que se comprueba es quién puede leerla, dónde y hasta cuándo, qué queda guardado, y que siempre se
// pueda volver. Sin red: la credencial la contesta la ruta de verdad, y las pestañas son de mentira.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { componente, nodes } from "./lib/componente.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { savePassCharacter } = await import("../src/server/personaje.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { GET: verPase } = await import("../src/app/api/pase/[passId]/route.ts");
const { verifyQrPayloadInBrowser } = await import("../src/lib/qr-verify.ts");
const { browserStore } = await import("../src/lib/browser-store.ts");
const { NIGHT_QUERY, isNightCookie } = await import("../src/lib/luz-credencial.ts");

const repo = getRepo();
const UN_RATO = 16 * 60_000;
const global = (name, descriptor) => Object.defineProperty(globalThis, name, { configurable: true, ...descriptor });

const reloj = Date.now;
/** Cuánto pasó desde que empezó la prueba, además de lo que tarda. */
let pasaron = 0;
Date.now = () => reloj() + pasaron;
afterEach(() => void (pasaron = 0));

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
      const [propio, ventana] = [almacen(), { name: "", cerro: 0, close: () => void ventana.cerro++, addEventListener() {}, removeEventListener() {} }];
      return {
        ventana,
        guardado: () => JSON.stringify([...propio.datos]) + ventana.name,
        /** Carga una página: lo que tenía en la memoria la anterior se pierde, lo de la pestaña sigue. */
        async abre() {
          global("window", { value: ventana });
          global("navigator", { value: { cookieEnabled: true, userAgent } });
          const [cookies, alCambiar] = [[], new Set()];
          const documento = {
            hidden: false,
            addEventListener: (tipo, avisa) => void (tipo === "visibilitychange" && alCambiar.add(avisa)),
            removeEventListener: (_tipo, avisa) => void alCambiar.delete(avisa),
            get cookie() { return cookies.at(-1) ?? ""; },
            set cookie(texto) { if (guarda) cookies.push(texto); },
          };
          global("document", { value: documento });
          global("localStorage", guarda ? { value: deTodas } : prohibido);
          global("sessionStorage", guarda ? { value: propio } : prohibido);
          const lugar = { va: null, replace: (a) => void (lugar.va = a) };
          global("location", { value: lugar });
          /** La persona tapa esta pestaña, o vuelve a ella. */
          const tapa = (hidden) => { documento.hidden = hidden; for (const avisa of [...alCambiar]) avisa(); };
          return { lugar, cookies, tapa, ...(await import(`../src/lib/credencial-prestada.ts?pagina=${++paginas}`)) };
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
  const pase = { eventId: d.event.id, passId: pass.id, name, accessKey, benefits: benefits.map((b) => b.id), grant: live };
  return { eventId: d.event.id, pedidos, live, pase, enlace: (by = "door") => ({ passId: pass.id, accessKey, by }) };
}

/** Abre la credencial en esa pestaña y la cierra, porque lo que sigue se abre acá mismo. */
async function saleDeSuCredencial(pestana, pase) {
  const pagina = await pestana.abre();
  pagina.lendPass(browserStore(), pase);
  pagina.takeBackPass(browserStore(), pase.passId);
}
/** Y el escáner que abre su enlace. */
async function llegaAlEscaner(pestana, { pase, enlace, eventId }, by) {
  await saleDeSuCredencial(pestana, pase);
  const escaner = await pestana.abre();
  await escaner.reopenPass(eventId, enlace(by));
  return escaner;
}
const seLee = (pagina, eventId) => pagina.isLent(pagina.knownPass(eventId));

test("en una sola pestaña el escáner vuelve a abrir la credencial que se cerró al venir, y arma el mismo QR que lee la cámara", async () => {
  const quien = await persona();
  const { eventId, pedidos, live, pase } = quien;
  const nav = navegador();
  const pestana = nav.pestana();
  const escaner = await llegaAlEscaner(pestana, quien);
  const abierta = escaner.knownPass(eventId);
  assert.deepEqual([escaner.isLent(abierta), abierta.name, abierta.passId, abierta.benefits], [true, pase.name, pase.passId, pase.benefits]);
  const ahora = Date.now();
  const leida = await verifyQrPayloadInBrowser(await escaner.lentPayload(abierta, null, ahora), await getEventPublicKey(eventId), ahora);
  assert.deepEqual([leida.ok, leida.passId, leida.via], [true, pase.passId, "live"]);

  await escaner.reopenPass(eventId);
  assert.equal(pedidos.length, 1, "al pasar a la mesa ya la tiene");
  // Lo que queda alcanza para volver a ella, y no para armar su QR.
  assert.ok(!(nav.guardado() + pestana.guardado()).includes(live.seed));

  const recargada = await pestana.abre();
  await recargada.reopenPass(eventId);
  assert.ok(seLee(recargada, eventId), "recargar el escáner no la pierde");
});

test("por la mira llega vestida como quedó: el personaje viaja con lo prestado, y también si hubo que volver a abrirla", async () => {
  const quien = await persona("Beto Mejía");
  const { eventId, pase } = quien;
  const [propio, otro] = ["2644010302", "20530a0001"];
  assert.ok(await savePassCharacter(pase.passId, pase.accessKey, propio));
  // La credencial sigue abierta en otra pestaña, y se acaba de cambiar
  const nav = navegador();
  (await nav.pestana().abre()).lendPass(browserStore(), { ...pase, character: otro });
  const prestada = (await nav.pestana().abre()).knownPass(eventId);
  assert.equal(prestada.character, otro);
  const mira = componente("components/escaner/SampleScan.tsx", {
    "./useLentPass.ts": { useLentPass: () => ({ pass: prestada, lent: prestada }) },
    "@/i18n/client.tsx": { useT: () => (clave) => clave },
    "@/components/pass/wardrobe/OwnPerson.tsx": { OwnPerson: "OwnPerson" },
  });
  const { figure } = nodes(mira.render("SampleScan", { snapshot: { event: { id: eventId }, station: { kind: "gate" } }, onLent() {} })).find(({ type }) => type === "OwnPerson").props;
  assert.deepEqual([figure.props.seed, figure.props.code], ["Beto Mejía", otro]);
  // En una sola pestaña se la vuelve a pedir
  const escaner = await llegaAlEscaner(navegador().pestana(), quien);
  assert.equal(escaner.knownPass(eventId).character, propio);
});

test("si se toca el botón antes de que la credencial despierte, nadie anotó nada, y el enlace alcanza", async () => {
  const { eventId, pase, enlace } = await persona();
  const escaner = await navegador().pestana().abre();
  assert.equal(escaner.knownPass(eventId), null);
  await escaner.reopenPass(eventId, enlace());
  assert.ok(seLee(escaner, eventId));
  // La credencial tampoco llegó a anotar que era de noche: sin eso, al volver no se la vería amanecer.
  assert.deepEqual(escaner.cookies.map((c) => c.split("; ").slice(0, 2)), [["rumbo.luz=noche", `path=/p/${pase.passId}`]]);

  const mesa = await navegador().pestana().abre();
  await mesa.reopenPass(eventId, enlace("table"));
  assert.deepEqual(mesa.cookies, [], "a la mesa se va ya de día");
});

test("la abre solo la pestaña que salió de ella, para ese evento y por un rato", async () => {
  const quien = await persona();
  const { eventId, pedidos, pase } = quien;
  const nav = navegador();
  const pestana = nav.pestana();
  await llegaAlEscaner(pestana, quien);

  const otra = await nav.pestana().abre();
  await otra.reopenPass(eventId);
  assert.equal(seLee(otra, eventId), false, "en otra pestaña la credencial está cerrada");
  assert.equal(otra.knownPass(eventId).passId, pase.passId, "y queda cómo volver a ella");

  const misma = await pestana.abre();
  await misma.reopenPass("otro-evento");
  assert.equal(misma.knownPass("otro-evento"), null);
  pasaron = UN_RATO;
  const tarde = await pestana.abre();
  await tarde.reopenPass(eventId);
  assert.equal(seLee(tarde, eventId), false, "lo anotado venció");
  assert.equal(pedidos.length, 1, "no se la pidió a nadie");
});

test("si el servidor no contesta, no hay ninguna credencial abierta, y queda cómo volver", async () => {
  const { eventId, pase, enlace } = await persona();
  const contesta = globalThis.fetch;
  for (const falla of [async () => { throw new TypeError("Failed to fetch"); }, async () => new Response("{}", { status: 404 })]) {
    globalThis.fetch = falla;
    const pestana = navegador().pestana();
    const escaner = await pestana.abre();
    await escaner.reopenPass(eventId, enlace());
    assert.deepEqual([seLee(escaner, eventId), escaner.passHref(escaner.knownPass(eventId))], [false, escaner.passHref(pase)]);

    globalThis.fetch = contesta;
    const recargada = await pestana.abre();
    await recargada.reopenPass(eventId);
    assert.ok(seLee(recargada, eventId), "y si vuelve la señal, recargar alcanza");
  }
});

// ---------- Con la credencial abierta en otra pestaña ----------

test("si la otra pestaña se durmió, lo prestado vence, y el escáner que salió de ella la vuelve a pedir", async () => {
  const { eventId, pedidos, live, pase, enlace } = await persona();
  const nav = navegador();
  (await nav.pestana().abre()).lendPass(browserStore(), pase);
  const suelto = await nav.pestana().abre();
  const escaner = await nav.pestana().abre();
  await escaner.reopenPass(eventId, enlace());
  assert.deepEqual([seLee(escaner, eventId), pedidos.length], [true, 0], "está abierta: no hace falta pedirla");

  pasaron = UN_RATO;
  await suelto.reopenPass(eventId);
  assert.equal(seLee(suelto, eventId), false, "el que no salió de ella no la abre");
  assert.ok(!nav.guardado().includes(live.seed), "y lo vencido se borra apenas alguien lo mira");
  await escaner.reopenPass(eventId);
  assert.deepEqual([seLee(escaner, eventId), pedidos.length], [true, 1]);
  pasaron += UN_RATO;
  await escaner.reopenPass(eventId);
  assert.deepEqual([seLee(escaner, eventId), pedidos.length], [true, 2], "y otra vez, mientras esa página siga ahí");
});

test("lo vencido se borra también si lo que se mira es otro evento de muestra", async () => {
  const { live, pase } = await persona();
  const nav = navegador();
  const pagina = await nav.pestana().abre();
  pagina.lendPass(browserStore(), pase);
  pasaron = UN_RATO;
  assert.equal(pagina.lastPass(browserStore(), "otro-evento"), null);
  assert.ok(!nav.guardado().includes(live.seed));
  assert.equal(pagina.passHref(pagina.lastPass(browserStore(), pase.eventId)), pagina.passHref(pase), "y se sabe volver a ella");
});

test("abierta y tapada, la credencial renueva lo prestado; pero si después se abrió otra, la prestada es esa", async () => {
  const { eventId, pase } = await persona();
  const pagina = await navegador().pestana().abre();
  const estado = { checkedIn: false, benefits: [], guide: {} };
  const guia = componente("components/pass/useSampleTour.ts", { "@/lib/credencial-prestada.ts": pagina, "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => estado }, "@/components/world/path/card-news.ts": {} });
  const useLendPass = guia.exports.useLendPass;
  guia.exports.abierta = () => useLendPass(true, pase);
  guia.render("abierta");
  const [reloj] = guia.intervals;
  assert.ok(reloj.ms < UN_RATO / 2);
  for (let i = 0; i < 6; i++) { pasaron += reloj.ms; reloj.fn(); }
  assert.ok(seLee(pagina, eventId), "media hora después sigue prestada");
  pagina.lendPass(browserStore(), { ...pase, passId: "OTRA" });
  reloj.fn();
  assert.equal(pagina.knownPass(eventId).passId, "OTRA");
});

test("al tocar leer, el escáner mira en ese instante: si lo prestado venció, la vuelve a pedir y la lee", async () => {
  const { eventId, pedidos, pase, enlace } = await persona();
  const nav = navegador();
  (await nav.pestana().abre()).lendPass(browserStore(), pase);
  const pagina = await nav.pestana().abre();
  await pagina.reopenPass(eventId, enlace());
  const leidas = [];
  const paso = componente("components/escaner/SampleMove.tsx", { "@/lib/credencial-prestada.ts": pagina, "@/components/ui.tsx": { Boton: "Boton" }, "@/i18n/client.tsx": { useT: () => (key) => key } });
  const snapshot = { event: { id: eventId }, station: { id: null, kind: "gate", name: "" }, sampleStations: [] };
  const toca = async () => {
    const boton = nodes(paso.render("SampleMove", { snapshot, last: null, clockOffsetMs: 0, onRead: (qr) => leidas.push(qr) })).find((n) => n.type === "Boton");
    boton.props.onClick();
    for (let i = 0; i < 200 && leidas.length === 0; i++) await espera(5);
  };
  pasaron = UN_RATO;
  await toca();
  const { ok, passId } = await verifyQrPayloadInBrowser(leidas[0], await getEventPublicKey(eventId), Date.now());
  assert.deepEqual([ok, passId, pedidos.length], [true, pase.passId, 1]);
});

// ---------- Volver ----------

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("volver es un toque: se cierra la pestaña si la credencial sigue abierta en otra, y si no, o si no se deja cerrar, se va a ella", async () => {
  const quien = await persona();
  const { eventId, pase, enlace } = quien;
  const nav = navegador();
  const [una, dos] = [nav.pestana(), nav.pestana()];
  (await una.abre()).lendPass(browserStore(), pase);
  const escaner = await dos.abre();
  await escaner.reopenPass(eventId, enlace());
  escaner.backToPass(escaner.knownPass(eventId));
  assert.deepEqual([dos.ventana.cerro, escaner.lugar.va], [1, null]);
  await espera(350);
  assert.equal(escaner.lugar.va, escaner.passHref(pase), "no se cerró");

  // En una sola pestaña, cerrarla sería irse: ni se intenta.
  const misma = await llegaAlEscaner(una, quien);
  misma.backToPass(misma.knownPass(eventId));
  await espera(5);
  assert.deepEqual([una.ventana.cerro, misma.lugar.va], [0, misma.passHref(pase)]);
});

test("sin cookies no se recuerda que falta amanecer: lo dice la dirección, una vez y solo al volver de la puerta", async () => {
  const quien = await persona();
  for (const [guarda, by, luz] of [[false, "door", "&luz=noche"], [false, "table", ""], [true, "door", ""]]) {
    const escaner = await llegaAlEscaner(navegador({ guarda }).pestana(), quien, by);
    escaner.backToPass(escaner.knownPass(quien.eventId));
    await espera(5);
    assert.equal(escaner.lugar.va, escaner.passHref(quien.pase) + luz);
  }
  assert.equal(isNightCookie(NIGHT_QUERY.split("=")[1]), true, "y la página lo lee como a la cookie");
});

test("un navegador que no guarda nada también hace los dos lados, y al volver del informe se sabe que lo vio", async () => {
  const quien = await persona();
  const { eventId, live, pase } = quien;
  const pestana = navegador({ guarda: false }).pestana();
  assert.ok(seLee(await llegaAlEscaner(pestana, quien), eventId));
  assert.equal(pestana.guardado(), "[]", "al escáner se lo dijo el enlace");

  (await pestana.abre()).leavePass(pase, "report");
  assert.ok(!pestana.guardado().includes(live.seed));
  const informe = await pestana.abre();
  assert.equal(informe.passHref(informe.knownPass(eventId)), informe.passHref(pase), "el informe sabe a dónde volver");
  // El nombre de la ventana seguiría puesto en otro sitio, si desde el informe se va a uno: ya no dice nada.
  assert.equal(pestana.ventana.name, "");
  informe.backToPass(informe.knownPass(eventId));
  const devuelta = await pestana.abre();
  assert.deepEqual([devuelta.arrivePass(pase.passId), pestana.ventana.name, devuelta.arrivePass(pase.passId)], ["report", "", null]);
});

// ---------- La guía de la credencial ----------

const GUIA = { stations: [{ code: "P", benefitId: null, name: "" }], sponsor: { path: "/pozo", perPerson: 1, place: 9, closed: null }, ballot: "v1", report: "/informe" };
/** La guía de una credencial recién abierta en esa pestaña, ya con lo que recuerda el navegador. */
function guia({ passId = "ABCDEFGH", accessKey = "clave", ...estado } = {}) {
  const ahora = { checkedIn: true, benefits: [], guide: GUIA, consulta: 1, ...estado };
  const tour = componente("components/pass/useSampleTour.ts", {
    "@/components/evento/CredencialAlDia.tsx": { useEstadoCredencial: () => ahora },
    "@/components/world/path/card-news.ts": { useCardNews: () => ({}) },
  });
  const mira = () => (tour.render("useSampleTour", { passId, accessKey }), tour.render("useSampleTour", { passId, accessKey }));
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
  const nueva = { ...beto, checkedIn: false, guide: { ...GUIA, sponsor: { ...GUIA.sponsor, place: null } } };
  const DE_CERO = ["door now", "sponsor later", "vote later", "report later"];
  const pestana = navegador().pestana();
  // Ana fue al informe en otra pestaña, y la suya no se cerró nunca: nadie recogió lo que anotó al salir.
  (await pestana.abre()).leavePass(ana, "report");
  assert.match(pestana.guardado(), /AAAAAAAA/);
  assert.deepEqual(guia(nueva).pasos(), DE_CERO);
  assert.ok(!Object.keys(Object.fromEntries(localStorage.datos)).some((k) => k.includes("BBBBBBBB")), "ni queda anotado que lo vio");

  // Si Ana vuelve a la suya, lo que anotó se borra ahí.
  const pagina = await pestana.abre();
  const deAna = guia(ana);
  deAna.mira();
  pagina.leavePass(ana, "report");
  pagina.tapa(true);
  assert.match(pestana.guardado(), /AAAAAAAA/);
  pagina.tapa(false);
  assert.doesNotMatch(pestana.guardado(), /AAAAAAAA/);
  assert.equal(deAna.pasos().at(-1), "report done");
});

test("lo que se anotó hace rato no cuenta, aunque sea de la misma credencial", async () => {
  const pestana = navegador().pestana();
  (await pestana.abre()).leavePass({ eventId: "e", passId: "ABCDEFGH", accessKey: "clave" }, "report");
  pasaron = UN_RATO;
  assert.equal(guia().pasos().at(-1), "report open");
});

test("donde no se guarda nada la guía sigue sin votar, y termina en el informe", async () => {
  await navegador().pestana().abre();
  assert.deepEqual(guia().pasos(), ["door done", "sponsor done", "vote now", "report open"]);
  const pestana = navegador({ guarda: false }).pestana();
  const pagina = await pestana.abre();
  assert.deepEqual(guia().pasos(), ["door done", "sponsor done", "report now"]);
  pagina.leavePass({ eventId: "e", passId: "ABCDEFGH", accessKey: "clave" }, "report");
  await pestana.abre();
  assert.deepEqual(guia().pasos(), ["door done", "sponsor done", "report done"]);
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
