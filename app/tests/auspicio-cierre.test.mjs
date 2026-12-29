import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";
import { contratoNuevo, redDeAuspicio } from "./lib/red-de-auspicio.mjs";
import "./lib/dibujar.mjs";
import { componente, nodes } from "./lib/componente.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError, getTestAsset } = await import("../src/server/stellar.ts");
const { GATE_WASM, POOL_WASM } = await import("../src/server/pozo.ts");
const { getOrCreateOrganizerKey, getPanelState } = await import("../src/server/panel.ts");
const { panelCookieName } = await import("../src/server/panel-sesion.ts");
const T = await import("../src/server/presencia/tablas.ts");
const panel = await import("../src/app/api/admin/[slug]/auspicio/route.ts");
const { makeT } = await import("../src/i18n/index.ts");

async function ejemplo(tipo = "server", faltan = -1000) {
  const { red, chain, usdcDe } = redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset: getTestAsset() });
  globalThis.__rumboPresenceChain = chain;
  const repo = getRepo();
  const { event: { id: eventId, slug } } = await eventoDePrueba(repo);
  await repo.updateEvent(eventId, { published: true });
  const gate = contratoNuevo(), contract = contratoNuevo();
  const cierra = Math.floor(Date.now() / 1000) + faltan;
  await T.chooseGate(eventId);
  await T.setGateContract(eventId, { contractId: gate, poolContract: contract, closesAt: new Date(cierra * 1000).toISOString() });
  const cuenta = Keypair.random();
  const terms = { sponsor: cuenta.publicKey(), perPerson: 10_000_000n, maxPeople: 5, advance: 0n };
  const organizer = Keypair.random().publicKey();
  red.puertas.set(gate, { cierra, puestos: [{}, { count: 2 }] });
  red.cuentas.set(contract, { sequence: 1n, usdc: 50_000_000n });
  red.pozos.push({ ...terms, contract, gate, organizer, station: 1, closed: false, released: 0n, refunded: 0n });
  if (tipo === "phone") await T.savePhonePool({ ...terms, eventId, station: 1, poolId: 1, createdAt: new Date().toISOString(), openTx: "a".repeat(64) });
  if (tipo === "server") {
    await T.saveEventPool({ ...terms, eventId, secret: cuenta.secret() });
    await T.markEventPool(eventId, { station: 1, poolId: 1 });
  }
  const cookie = `${panelCookieName(slug)}=${await getOrCreateOrganizerKey(eventId)}`;
  async function cerrar(headers = { cookie }, action = "close") {
    const body = { action, poolId: 99, contract: contratoNuevo() };
    const res = await panel.POST(await pedido(`http://localhost/api/admin/${slug}/auspicio`, { body, headers }), { params: Promise.resolve({ slug }) });
    return [res.status, await res.json()];
  }
  /** Lo que dice el registro del panel, del más nuevo al más viejo. */
  const registro = async () => (await getPanelState(await repo.getEventById(eventId), repo)).actions.map((a) => a.action);
  return { cerrar, registro, cookie, red, chain, gate, saldos: () => [usdcDe(contract), usdcDe(organizer), usdcDe(terms.sponsor)] };
}

test("una acción no textual no cierra el pozo", async () => {
  const a = await ejemplo();
  assert.deepEqual(await a.cerrar(undefined, ["close"]), [400, { error: "bad_request" }]);
  assert.deepEqual(a.red.pedidos, []);
  assert.deepEqual(a.saldos(), [5, 0, 0]);
});

test("la sesión de otro evento no permite cerrar", async () => {
  const otro = await ejemplo(), a = await ejemplo();
  assert.deepEqual(await a.cerrar({ cookie: otro.cookie }), [401, { error: "unauthorized" }]);
  assert.deepEqual(a.red.pedidos, []);
});

for (const campo of ["station", "sponsor"]) {
  test(`no cierra si difiere ${campo}`, async () => {
    const a = await ejemplo();
    a.red.pozos[0][campo] = campo === "station" ? 0 : Keypair.random().publicKey();
    assert.deepEqual(await a.cerrar(), [502, { error: "network" }]);
    assert.deepEqual(a.red.pedidos, []);
    assert.deepEqual(a.saldos(), [5, 0, 0]);
  });
}

test("no cierra durante el último segundo de la puerta", async (t) => {
  const a = await ejemplo();
  const limite = a.red.puertas.get(a.gate).cierra * 1000;
  t.mock.method(Date, "now", () => limite + 999);
  assert.deepEqual(await a.cerrar(), [409, { error: "too_early" }]);
  assert.deepEqual(a.red.pedidos, []);
});

test("sin asistencia devuelve todo una sola vez aunque se pierda la respuesta", async () => {
  const a = await ejemplo();
  a.red.puertas.get(a.gate).puestos[1].count = 0;
  a.red.corta.add("close");
  for (let i = 0; i < 2; i++) {
    const [status, { state }] = await a.cerrar();
    assert.equal(status, 200);
    assert.deepEqual(state.numbers, {
      people: 0, maxPeople: 5, released: 0, pending: 0, refund: 5, closed: true,
    });
    assert.deepEqual(a.saldos(), [0, 0, 5]);
    assert.deepEqual(a.red.pedidos, ["close"]);
  }
});

test("solo el panel del evento desde el propio sitio puede pedir el cierre", async () => {
  const { cerrar, cookie, red, saldos } = await ejemplo();
  assert.deepEqual(await cerrar({}), [401, { error: "unauthorized" }]);
  assert.deepEqual(await cerrar({ cookie, origin: "https://otro.example" }), [403, { error: "forbidden" }]);
  assert.deepEqual(red.pedidos, []);
  assert.deepEqual(saldos(), [5, 0, 0]);
});

for (const [tipo, faltan, error] of [["phone", -1000, "sponsor"], ["none", -1000, "no_pool"], ["server", 60, "too_early"]]) {
  test(`sin enviar nada: ${error}`, async () => {
    const { cerrar, red, saldos } = await ejemplo(tipo, faltan);
    assert.deepEqual(await cerrar(), [409, { error }]);
    assert.deepEqual(red.pedidos, []);
    assert.deepEqual(saldos(), [5, 0, 0]);
  });
}

test("la fecha del pozo y el margen que exige la red mandan aunque haya vencido la puerta", async () => {
  const { cerrar, red, gate, saldos } = await ejemplo();
  red.puertas.get(gate).cierra += 2000;
  assert.deepEqual(await cerrar(), [409, { error: "too_early" }]);
  assert.deepEqual(red.pedidos, []);
  red.puertas.get(gate).cierra -= 2000;
  red.falla.close = new ContractError("esperar", 205);
  assert.deepEqual(await cerrar(), [409, { error: "too_early" }]);
  assert.deepEqual(saldos(), [5, 0, 0]);
});

test("cierra el pozo del evento una sola vez, paga lo pendiente y devuelve el resto", async () => {
  const { cerrar, red, saldos } = await ejemplo();
  for (let i = 0; i < 2; i++) {
    const [status, { state }] = await cerrar();
    assert.equal(status, 200);
    assert.deepEqual(state.numbers, { people: 2, maxPeople: 5, released: 2, pending: 0, refund: 3, closed: true });
    assert.deepEqual(red.pedidos, ["close"]);
    assert.deepEqual(saldos(), [0, 2, 3]);
  }
});

/** Los nodos públicos no van a la par: las próximas `viejas` veces, el que contesta todavía muestra el pozo como está ahora. */
function nodoAtrasado({ chain, red }) {
  const leer = chain.read.read, { people, released, refunded } = red.pozos[0], nodo = { viejas: 0 };
  chain.read.read = async (contract, method, params) => {
    const ahora = await leer(contract, method, params);
    return method === "pool" && nodo.viejas-- > 0 ? { ...ahora, people, released, refunded, closed: false } : ahora;
  };
  return nodo;
}
const FINALES = { people: 2, maxPeople: 5, released: 2, pending: 0, refund: 3, closed: true };

test("aunque un nodo venga atrasado, contesta que cerró y con los números finales", async () => {
  const a = await ejemplo();
  const nodo = nodoAtrasado(a);
  nodo.viejas = 2;
  const [status, { state }] = await a.cerrar();
  assert.deepEqual([status, state.numbers, a.saldos()], [200, FINALES, [0, 2, 3]]);
  nodo.viejas = 0;
  assert.deepEqual((await a.cerrar())[1].state.numbers, FINALES);
  assert.deepEqual(a.red.pedidos, ["close"]);
});

for (const viejas of [1, 2]) {
  test(`si ya lo cerró otra persona y el nodo viene atrasado (${viejas}), dice que está cerrado y el registro no suma a quien tocó después`, async () => {
    const a = await ejemplo();
    const nodo = nodoAtrasado(a);
    assert.equal((await a.cerrar())[0], 200);
    // Esa lectura lo muestra abierto: se manda a cerrar otra vez, y el contrato dice que ya estaba.
    nodo.viejas = viejas;
    const [status, { state }] = await a.cerrar();
    assert.deepEqual([status, state?.numbers, a.saldos()], [200, FINALES, [0, 2, 3]]);
    assert.deepEqual([a.red.pedidos, await a.registro()], [["close", "close"], ["pool_closed"]]);
  });
}

test("si se pierde la respuesta y además el nodo viene atrasado, la transacción dice que cerró, y queda en el registro", async () => {
  const a = await ejemplo();
  nodoAtrasado(a).viejas = 2;
  a.red.corta.add("close");
  const [status, { state }] = await a.cerrar();
  assert.deepEqual([status, state?.numbers, a.saldos()], [200, FINALES, [0, 2, 3]]);
  assert.deepEqual(await a.registro(), ["pool_closed"]);
});

test("un cierre que no se pudo confirmar queda en el registro cuando alguien vuelve a tocar, una sola vez", async () => {
  const a = await ejemplo();
  nodoAtrasado(a).viejas = 2;
  a.red.corta.add("close");
  const { outcome } = a.chain.phone;
  a.chain.phone.outcome = async () => { throw new Error("sin red"); };
  assert.deepEqual([await a.cerrar(), await a.registro()], [[502, { error: "network" }], []], "no dice lo que no sabe");
  a.chain.phone.outcome = outcome;
  for (let i = 0; i < 2; i++) assert.deepEqual([(await a.cerrar())[0], await a.registro()], [200, ["pool_closed"]]);
  assert.deepEqual([a.red.pedidos, a.saldos()], [["close"], [0, 2, 3]]);
});

test("el cierre queda en el registro del panel, una sola vez y a nombre de quien lo hizo", async () => {
  const a = await ejemplo();
  a.red.falla.close = new Error("sin red");
  assert.equal((await a.cerrar())[0], 502);
  assert.deepEqual(await a.registro(), [], "lo que no se cerró no se anota");
  assert.equal((await a.cerrar())[0], 200);
  assert.deepEqual(await a.registro(), ["pool_closed"]);
  // El panel de otra persona tarda unos segundos en enterarse: si también toca Cerrar, no figura como quien lo hizo.
  assert.equal((await a.cerrar())[0], 200);
  assert.deepEqual(await a.registro(), ["pool_closed"]);
  for (const lang of ["es", "en"]) assert.notEqual(makeT(lang)("panel.actividad.pool_closed"), "panel.actividad.pool_closed");
});

test("no anuncia el cierre si la red falla; si se perdió la respuesta, comprueba el resultado", async () => {
  const { cerrar, red, saldos } = await ejemplo();
  red.falla.close = new Error("sin red");
  assert.deepEqual(await cerrar(), [502, { error: "network" }]);
  assert.deepEqual(saldos(), [5, 0, 0]);
  red.corta.add("close");
  const [status, { state }] = await cerrar();
  assert.equal(status, 200);
  assert.equal(state.numbers.closed, true);
  assert.deepEqual(saldos(), [0, 2, 3]);
  assert.deepEqual(red.pedidos, ["close", "close"]);
});

for (const [lang, label] of [["es", "Cerrar pozo de prueba"], ["en", "Close test pool"]]) {
  test(`el botón solo aparece con la cuenta de prueba vencida y sin cerrar (${lang})`, async () => {
    const { cerrar } = await ejemplo();
    const [, { state }] = await cerrar();
    assert.ok(state);
    const abierto = { ...state, numbers: { ...state.numbers, closed: false } };
    function boton(initial) {
      const card = componente("components/panel/AuspicioPanel.tsx", {
        "@/i18n/client.tsx": { useT: () => makeT(lang), useLang: () => lang },
        "next/link": { default: "a", __esModule: true },
        "./BotonCopiar.tsx": { BotonCopiar: "BotonCopiar" },
      });
      const tree = card.render("AuspicioPanel", { initial, slug: "prueba", timezone: "America/La_Paz", entered: 2 });
      function buscar(node) {
        if (Array.isArray(node)) return node.some(buscar);
        return node?.props?.children === label || Boolean(node?.props && buscar(node.props.children));
      }
      return buscar(tree);
    }
    assert.ok(boton(abierto));
    for (const otro of [state, { ...abierto, authorizedBy: "sponsor" }, { ...abierto, numbers: null }, { ...abierto, closesAt: "2099-01-01T00:00:00Z" }]) assert.ok(!boton(otro));
  });
}

test("el panel dice por qué no se pudo cerrar, y se calla cuando la tarjeta ya muestra que cerró", async (t) => {
  const { cerrar } = await ejemplo();
  const [, { state: cerrado }] = await cerrar();
  const abierto = { ...cerrado, numbers: { ...cerrado.numbers, closed: false } };
  const card = componente("components/panel/AuspicioPanel.tsx", {
    "@/i18n/client.tsx": { useT: () => makeT("es"), useLang: () => "es" },
    "next/link": { default: "a", __esModule: true },
    "./BotonCopiar.tsx": { BotonCopiar: "BotonCopiar" },
  });
  t.after(() => card.dispose());
  for (const [name, value] of Object.entries({ window: { confirm: () => true }, document: { hidden: false } })) {
    globalThis[name] = value;
    t.after(() => delete globalThis[name]);
  }
  /** Lo que muestra el panel cada vez que se actualiza, y lo que contesta el cierre. */
  let ahora = abierto, contesta;
  t.mock.method(globalThis, "fetch", async (_url, init) => Response.json(init?.method === "POST" ? contesta : { state: ahora }, { status: init?.method === "POST" ? 409 : 200 }));
  const ver = () => nodes(card.render("AuspicioPanel", { initial: abierto, slug: "prueba", timezone: "America/La_Paz", entered: 2 }));
  const espera = () => new Promise((r) => setTimeout(r, 20));
  const enRojo = () => ver().find((n) => n.props?.tono === "alerta")?.props.children ?? "";
  const intentar = async (error) => {
    contesta = { error };
    ver().find((n) => n.type === "button" && n.props.children === "Cerrar pozo de prueba").props.onClick();
    await espera();
    return enRojo();
  };
  ver();
  await espera();
  assert.equal(await intentar("too_early"), "Todavía no llegó la hora de cierre. Probá en un minuto.");
  assert.equal(await intentar("busy"), "Ya se está haciendo desde otra pestaña. Esperá un momento.");
  assert.match(await intentar("network"), /No se pudo terminar/);
  ahora = cerrado;
  card.intervals.find((timer) => timer.active).fn();
  await espera();
  assert.equal(enRojo(), "", "ya cerró: el aviso rojo no queda");
});
