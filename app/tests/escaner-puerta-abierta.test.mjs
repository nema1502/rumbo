// Una puerta no se apaga con la fila adelante. La ficha de un puesto dura treinta y seis horas y un evento puede durar tres días: cuando
// el servidor dice que venció, el celular pide otra con el código que ya tiene. Si no puede, la puerta sigue como sin señal. El escáner
// es el de verdad, y las rutas también; la cadena es de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SCENE_PARTS, componente, nodes } from "./lib/componente.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";
import { escaner } from "../src/i18n/escaner.ts";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ensureStationCodes, regenerateStationCode } = await import("../src/server/panel.ts");
const { networkChain } = await import("../src/server/escaner.ts");
const { SCAN_SESSION_TTL_MS, issueScanSession, revokeScanner } = await import("../src/server/sesion-escaner.ts");
const { RENEW_QUIET_MS, sessionRenewal } = await import("../src/lib/escaner-ficha.ts");
const { importEventKey, verifyQrPayloadInBrowser } = await import("../src/lib/qr-verify.ts");
const { scanner, tick } = await import("./lib/escaner-real.mjs");
const rutas = {
  open: (await import("../src/app/api/scan/open/route.ts")).POST,
  sync: (await import("../src/app/api/scan/sync/route.ts")).POST,
  anotar: (await import("../src/app/api/scan/anotar/route.ts")).POST,
};

const repo = getRepo();
const servidor = async (url, body) => {
  const res = await rutas[url.split("/").pop()](await pedido(`http://localhost${url}`, { body, ip: "200.1.1.1" }));
  return { status: res.status, data: await res.json() };
};

/** Un puesto abierto hace más de treinta y seis horas: su ficha ya no vale, y el código sí. `antes`: lo que pasó mientras tanto. */
async function fichaVencida(t, { puesto = "gate", transport = servidor, antes = async () => {} } = {}) {
  t.mock.method(networkChain, "checkIn", async (_contract, account, hooks) => (await hooks.onSubmitted?.(`tx-${account}`), { hash: `tx-${account}` }));
  const d = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana Prueba" });
  const { code } = (await ensureStationCodes(d.event, repo)).find((c) => c.kind === puesto);
  const { data } = await servidor("/api/scan/open", { code, scannerId: "phone" });
  const { session: _, ...photo } = data;
  const { token } = await issueScanSession({ eventId: d.event.id, code, scannerId: "phone" }, Date.now() - SCAN_SESSION_TTL_MS - 1000);
  await antes({ d, code });
  const s = await scanner({ photo, code, token, transport, noteReply: servidor, qrVerifier: { importEventKey, verifyQrPayloadInBrowser } });
  const avisos = () => nodes(s.render()).filter((n) => n.type === "Aviso").map((n) => [n.props.children].flat(Infinity)[0]).filter((texto) => texto !== escaner.es["escaner.sinPersistencia"]);
  return { d, pass, code, token, s, avisos, camara: () => nodes(s.render()).find((n) => n.type === "Camara")?.props, qr: await qrImpreso(d.event.id, pass.id) };
}
const vuelta = (s) => s.fire(s.intervals.find((timer) => timer.active));
/** El botón del aviso. */
const volverAAbrir = (s) => nodes(s.render()).find((n) => n.type === "button" && n.props.children === escaner.es["escaner.volverAAbrir"]);

test("la ficha de la puerta venció: el celular pide otra con su código, nadie se entera y la fila sigue entrando", async (t) => {
  const { d, s, token, code, avisos, camara, qr } = await fichaVencida(t);
  try {
    assert.deepEqual([avisos(), camara().activa], [[], true]);
    const { token: nueva } = await s.queue.getSession();
    assert.notEqual(nueva, token);
    assert.deepEqual(s.requests.filter((r) => r.url.endsWith("open")).map((r) => [r.body.code, r.body.token]), [[code, undefined]], "una sola vez, y con el código que ya tenía");
    assert.equal((await s.scan(qr)).veredicto.kind, "ok");
    await vuelta(s);
    assert.deepEqual((await s.queue.list(d.event.id)).map((e) => [e.token, e.status]), [[nueva, "synced"]]);
    assert.equal((await repo.listCheckIns(d.event.id)).length, 1);
  } finally { s.close(); }
});

test("si no consigue otra ficha, la puerta sigue leyendo como sin señal, y se arregla sola cuando puede", async (t) => {
  let frenado = true;
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { d, s, avisos, camara, qr } = await fichaVencida(t, {
    // Alguien probó códigos desde ese wifi: abrir un puesto está frenado para todos.
    transport: async (url, body) => (frenado && body.code ? { status: 429, data: { error: "too_many_attempts" } } : servidor(url, body)),
  });
  try {
    assert.deepEqual([avisos(), camara().activa], [[escaner.es["escaner.sesionVencidaPuerta"]], true]);
    assert.equal((await s.scan(qr)).veredicto.kind, "ok");
    s.verdict().onCerrar();
    await vuelta(s);
    assert.deepEqual((await s.queue.list(d.event.id)).map((e) => e.status), ["pending"], "lo leído espera en este celular");
    assert.equal(camara().activa, true);
    assert.ok(await s.queue.getSession(), "y si se recarga la página sin señal, el puesto sigue abierto");
    const pedidas = () => s.requests.filter((r) => r.body.code).length;
    assert.equal(pedidas(), 1, "no insiste en cada vuelta");
    frenado = false;
    t.mock.timers.tick(RENEW_QUIET_MS);
    await vuelta(s);
    assert.deepEqual([avisos(), pedidas()], [[], 2]);
    await vuelta(s);
    assert.deepEqual((await s.queue.list(d.event.id)).map((e) => e.status), ["synced"]);
  } finally { s.close(); }
});

for (const [motivo, contesta] of [
  ["escaner.demasiadosIntentos", async () => ({ status: 429, data: { error: "too_many_attempts" } })],
  ["escaner.errorRed", async () => { throw new Error("sin red"); }],
]) {
  test(`si el toque de volver a abrir no salió (${motivo}), el aviso se va cuando el celular consigue la ficha solo`, async (t) => {
    let frenado = true;
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const { s, avisos, camara, qr } = await fichaVencida(t, { transport: (url, body) => (frenado && body.code ? contesta() : servidor(url, body)) });
    try {
      volverAAbrir(s).props.onClick();
      for (let i = 0; i < 20; i++) await tick();
      assert.deepEqual([avisos(), camara().activa], [[escaner.es["escaner.sesionVencidaPuerta"], escaner.es[motivo]], true]);
      frenado = false;
      t.mock.timers.tick(RENEW_QUIET_MS);
      await vuelta(s);
      assert.deepEqual([avisos(), volverAAbrir(s)], [[], undefined], "ya anda: no queda nada en rojo");
      assert.equal((await s.scan(qr)).veredicto.kind, "ok");
    } finally { s.close(); }
  });
}

test("si quien organiza cambió el código o sacó a ese celular, la ficha vencida no lo deja volver solo", async (t) => {
  const cambiado = await fichaVencida(t, { antes: ({ d, code }) => regenerateStationCode(d.event, code, repo) });
  try {
    assert.deepEqual([cambiado.avisos(), cambiado.camara().activa], [[escaner.es["escaner.puestoCerrado"]], false]);
    assert.equal(await cambiado.s.queue.getSession(), null);
  } finally { cambiado.s.close(); }

  const sacado = await fichaVencida(t, { antes: ({ d, code }) => revokeScanner(d.event.id, code, "phone") });
  try {
    assert.equal(sacado.camara(), undefined);
    assert.ok(nodes(sacado.s.render()).some((n) => n.type === "Campo" && n.props.id === "esc-codigo"), "vuelve a la pantalla del código");
    assert.deepEqual(sacado.s.requests.filter((r) => r.body.code), [], "y no vuelve a abrir por su cuenta");
  } finally { sacado.s.close(); }
});

/** Un servidor en el que la ficha `viva` es la única que vale. Con el código da otra, salvo que esté `cortado`. */
function unaFichaPorVez(photo, { cortado = false } = {}) {
  const red = { viva: "session", photo, cortado };
  red.transport = async (url, body) => {
    if (body.code && red.cortado) throw new Error("sin red");
    if (body.code) return { status: 200, data: { ...red.photo, session: { token: (red.viva = "otra"), expiresAt: "" } } };
    if (body.token !== red.viva) return { status: 401, data: { error: "session_expired" } };
    return { status: 200, data: url.endsWith("open") ? { ...red.photo, session: { token: red.viva, expiresAt: "" } } : { results: (body.items ?? []).map(({ clientId }) => ({ clientId, status: "synced", txHash: "tx", error: null })), snapshot: null } };
  };
  red.noteReply = async (url, body) => (body.token === red.viva ? { status: 200, data: { clientId: body.item.clientId, status: "noted", error: null } } : { status: 401, data: { error: "session_expired" } });
  return red;
}
const ana = { id: "AAAAAAAA", name: "Ana Prueba", benefits: ["d"], checkedInAt: null, redeemed: {} };
const puerta = { id: "gate", kind: "gate", name: "", place: null };
const foto = (station, passes) => ({ event: { id: "event", timezone: "UTC" }, station, passes, publicKey: "test", generatedAt: new Date().toISOString(), stock: null });
const vueltas = async () => { for (let i = 0; i < 20; i++) await tick(); };

test("si el celular consigue la ficha solo mientras un toque espera, y ese toque no sale, no queda ningún aviso", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const red = unaFichaPorVez(foto(puerta, [ana]), { cortado: true });
  const toque = Promise.withResolvers();
  let tocado = false;
  const s = await scanner({ photo: red.photo, noteReply: red.noteReply, transport: (url, body) => (tocado && body.code ? (tocado = false, toque.promise) : red.transport(url, body)) });
  const avisos = () => nodes(s.render()).filter((n) => n.type === "Aviso").map((n) => [n.props.children].flat(Infinity)[0]).filter((texto) => texto !== escaner.es["escaner.sinPersistencia"]);
  const otraVuelta = async () => { s.intervals.find((timer) => timer.active).fn(); await vueltas(); };
  try {
    red.viva = "vencida";
    assert.equal((await s.scan()).veredicto.kind, "ok");
    s.verdict().onCerrar();
    await otraVuelta();
    assert.deepEqual(avisos(), [escaner.es["escaner.sesionVencidaPuerta"]]);
    tocado = true;
    volverAAbrir(s).props.onClick();
    await vueltas();
    red.cortado = false;
    t.mock.timers.tick(RENEW_QUIET_MS);
    await otraVuelta();
    assert.deepEqual([avisos(), volverAAbrir(s)], [[], undefined], "la ficha llegó sola");
    toque.reject(new Error("sin red"));
    await vueltas();
    assert.deepEqual(avisos(), []);
  } finally { s.close(); }
});

test("si el toque abrió el puesto y el pedido que el celular había hecho solo falla después, no vuelve a decir que venció", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const red = unaFichaPorVez(foto(puerta, [ana]), { cortado: true });
  const colgado = Promise.withResolvers();
  let cuelga = false;
  const s = await scanner({ photo: red.photo, noteReply: red.noteReply, transport: (url, body) => (cuelga && body.code ? (cuelga = false, colgado.promise) : red.transport(url, body)) });
  const avisos = () => nodes(s.render()).filter((n) => n.type === "Aviso").map((n) => [n.props.children].flat(Infinity)[0]).filter((texto) => texto !== escaner.es["escaner.sinPersistencia"]);
  const otraVuelta = async () => { s.intervals.find((timer) => timer.active).fn(); await vueltas(); };
  try {
    red.viva = "vencida";
    assert.equal((await s.scan()).veredicto.kind, "ok");
    s.verdict().onCerrar();
    await otraVuelta();
    t.mock.timers.tick(RENEW_QUIET_MS);
    cuelga = true;
    await otraVuelta();
    red.cortado = false;
    volverAAbrir(s).props.onClick();
    await vueltas();
    assert.deepEqual(avisos(), [], "el toque salió");
    colgado.reject(new Error("sin red"));
    await vueltas();
    assert.deepEqual(avisos(), []);
  } finally { s.close(); }
});

test("si la ficha vence justo al leer a alguien que no estaba en la lista, igual entra y con su nombre", async () => {
  const red = unaFichaPorVez(foto(puerta, []));
  const s = await scanner({ photo: red.photo, transport: red.transport, noteReply: red.noteReply });
  try {
    Object.assign(red, { viva: "vencida", photo: foto(puerta, [ana]) });
    const { veredicto } = await s.scan();
    assert.deepEqual([veredicto.kind, veredicto.name], ["ok", ana.name]);
    assert.deepEqual((await s.queue.list("event")).map((e) => e.token), ["otra"], "la lectura ya va con la ficha nueva");
  } finally { s.close(); }
});

test("si la ficha que pidió el celular tarda, cada lectura de la puerta espera solo lo suyo, y la fila sigue entrando", async () => {
  const beto = { ...ana, id: "BBBBBBBB", name: "Beto Prueba" };
  const red = unaFichaPorVez(foto(puerta, [ana]));
  const lenta = Promise.withResolvers();
  let tarda = false;
  const s = await scanner({
    photo: red.photo, noteReply: red.noteReply, esperas: { READ_REFRESH_TIMEOUT_MS: 60 },
    transport: async (url, body) => {
      if (tarda && body.code) await lenta.promise;
      return red.transport(url, body);
    },
    qrVerifier: { verifyQrPayloadInBrowser: async (passId) => ({ ok: true, passId, via: "printed" }) },
  });
  /** Una lectura, sin esperar a lo que quedó pidiendo el celular. */
  const leer = async (passId) => {
    nodes(s.render()).find((n) => n.type === "Camara").props.onLectura(passId);
    for (let i = 0; i < 60 && !s.verdict(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    const verdict = s.verdict();
    verdict?.onCerrar();
    return verdict?.veredicto.kind;
  };
  const avisos = () => nodes(s.render()).filter((n) => n.type === "Aviso").map((n) => [n.props.children].flat(Infinity)[0]);
  try {
    // Lo que quedó en la cola hace que el celular hable con el servidor, y ahí se entera de que venció.
    assert.equal(await leer(ana.id), "ok");
    Object.assign(red, { viva: "vencida", photo: foto(puerta, [ana, beto]) });
    tarda = true;
    s.intervals.find((timer) => timer.active).fn();
    await vueltas();
    assert.equal(s.requests.filter((r) => r.body.code).length, 1, "el pedido del celular está en camino");
    assert.equal(await leer(beto.id), "ok", "no está en la lista, y no espera los quince segundos de ese pedido");
    assert.equal(await leer("CCCCCCCC"), "ok", "la fila sigue");
    assert.equal(s.requests.filter((r) => r.body.code).length, 1, "y sin pedir otra");
    lenta.resolve();
    await vueltas();
    assert.ok(!avisos().includes(escaner.es["escaner.sesionVencidaPuerta"]), "cuando llega, el puesto queda como siempre");
    await vuelta(s);
    assert.deepEqual((await s.queue.list("event")).map((e) => e.status), ["synced", "synced", "synced"]);
  } finally { s.close(); }
});

for (const [que, cortado] of [["y con otra ficha sigue", false], ["y si no consigue otra, vuelve con un toque y sin escribir el código", true]]) {
  test(`si la ficha vence justo al entregar, la mesa pregunta de nuevo antes de decir Canjeado, ${que}`, async () => {
    const mesa = { id: "d", kind: "benefit", name: "Desayuno", place: null };
    const red = unaFichaPorVez(foto(mesa, [{ ...ana, checkedInAt: "2026-01-01T09:00:00Z" }]), { cortado });
    const s = await scanner({ photo: red.photo, transport: red.transport, noteReply: red.noteReply });
    try {
      red.viva = "vencida";
      if (!cortado) {
        assert.equal((await s.scan()).veredicto.kind, "ok");
        assert.deepEqual(s.requests.filter((r) => r.url.endsWith("anotar")).map((r) => r.body.token), ["session", "otra"]);
        return;
      }
      assert.equal(await s.ignored("QR"), undefined, "sin que el servidor lo admita, la mesa no entrega");
      assert.deepEqual(await s.queue.list("event"), []);
      const camara = () => nodes(s.render()).find((n) => n.type === "Camara").props;
      assert.equal(camara().activa, false);
      red.cortado = false;
      volverAAbrir(s).props.onClick();
      for (let i = 0; i < 20; i++) await tick();
      assert.deepEqual([camara().activa, volverAAbrir(s)], [true, undefined]);
      assert.equal((await s.scan()).veredicto.kind, "ok");
    } finally { s.close(); }
  });
}

test("al buscar a alguien con la ficha vencida se lo encuentra en la lista del celular, que mientras pide otra ficha", async () => {
  const pedidos = [], avisos = [];
  const manual = componente("components/escaner/Manual.tsx", {
    ...SCENE_PARTS,
    "@/components/ui.tsx": { Aviso: "Aviso", Boton: "Boton", Campo: "Campo", Chip: "Chip" },
    "@/i18n/client.tsx": { useT: () => (key) => key, useLang: () => "es" },
    "@/lib/http.ts": { postJson: async (url, body) => (pedidos.push([url, body.token]), { status: 401, data: { error: "session_expired" } }) },
  });
  const ver = (token) => nodes(manual.render("Manual", { token, enLinea: true, snapshot: foto({ id: "gate", kind: "gate", name: "", place: null }, [ana]), local: new Map(), conQrDeLuma: false, onMarcar() {}, onVolver() {}, onSacado: () => assert.fail("no lo sacaron"), onVencida: () => avisos.push("vencida") }));
  ver("vieja").find((n) => n.type === "Campo").props.onChange({ target: { value: "ana" } });
  ver("vieja");
  await manual.timers.at(-1).fn();
  const pantalla = ver("vieja");
  assert.deepEqual([pedidos, avisos], [[["/api/scan/buscar", "vieja"]], ["vencida"]]);
  assert.ok(pantalla.some((n) => n.type === "strong" && n.props.children === ana.name));
  assert.ok(!pantalla.some((n) => n.type === "Aviso"), "no dice que no se pudo buscar");
  ver("nueva");
  await manual.timers.at(-1).fn();
  assert.deepEqual(pedidos.map(([, token]) => token), ["vieja", "nueva"], "con la ficha nueva busca de nuevo, solo");
});

// ---------- Una ficha por vez ----------

test("pedir otra ficha: un solo pedido aunque lo necesiten dos a la vez, y si no salió, silencio por un rato", async () => {
  let ahora = 0, pedidos = 0, contesta;
  const { renew } = sessionRenewal({ now: () => ahora });
  const pedir = () => renew(async () => (pedidos++, contesta()));
  const nueva = { session: { token: "nueva" } };
  contesta = async () => ({ status: 200, data: nueva });
  assert.deepEqual(await Promise.all([pedir(), pedir()]), [nueva, nueva]);
  assert.equal(pedidos, 1);
  // Quien dice hasta cuándo espera se va sin cortar el pedido, que le sirve al otro.
  contesta = () => new Promise((resolve) => setTimeout(resolve, 200, { status: 200, data: nueva }));
  const paciente = pedir();
  assert.equal(await renew(async () => assert.fail("ya hay uno en camino"), 10), "vencida");
  assert.deepEqual([await paciente, pedidos], [nueva, 2]);
  for (const falla of [async () => { throw new Error("sin red"); }, async () => ({ status: 429, data: { error: "too_many_attempts" } }), async () => ({ status: 200, data: null })]) {
    contesta = falla;
    const van = pedidos;
    assert.equal(await pedir(), "vencida");
    assert.equal(await pedir(), "vencida");
    assert.equal(pedidos, van + 1);
    ahora += RENEW_QUIET_MS;
  }
  // Lo que contesta el servidor no es una falla: el puesto se cerró, o el evento terminó.
  for (const [error, estado] of [["wrong_code", "cerrado"], ["expired", "eventoVencido"]]) {
    contesta = async () => ({ status: 401, data: { error } });
    assert.equal(await pedir(), estado);
  }
});
