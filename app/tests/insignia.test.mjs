// La insignia de haber estado, sin red: quién la recibe, qué pasa cuando la red tarda o se corta, que se muda una sola vez a la billetera
// de la persona, y que lo público no diga quién es nadie.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { Account, Keypair, SorobanDataBuilder, contract, xdr } from "@stellar/stellar-sdk";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";
import { contratoNuevo } from "./lib/red-de-auspicio.mjs";
import { redDeInsignia } from "./lib/red-de-insignia.mjs";

entornoDePrueba();
process.env.NEXT_PUBLIC_BASE_URL = "https://rumbo.example";
const { dataEngine, getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError } = await import("../src/server/stellar.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { BADGE_WASM, badgeArgs, collectionAddress, rumboBadge } = await import("../src/server/insignia/contrato.ts");
const { ensureCollection, giveBadge, publicBadge } = await import("../src/server/insignia/insignia.ts");
const { beginBurn, findBadge, saveBurn } = await import("../src/server/insignia/tabla.ts");
const { POST: pedir } = await import("../src/app/api/pase/[passId]/insignia/route.ts");
const { POST: llevar } = await import("../src/app/api/pase/[passId]/insignia/billetera/route.ts");
const { GET: leerFicha } = await import("../src/app/api/insignia/[contract]/[id]/route.ts");

const repo = getRepo();
let red, entra;
beforeEach(() => {
  const nueva = redDeInsignia({ ContractError });
  ({ red, entra } = nueva);
  globalThis.__rumboBadgeChain = nueva.chain;
});

/** Un evento con su propio contrato: las insignias son una colección por contrato. */
async function unEvento() {
  const evento = await eventoDePrueba(repo);
  const propio = contratoNuevo();
  await getDb().run("UPDATE events SET contract_id = ? WHERE id = ?", [propio, evento.event.id]);
  await getDb().run("UPDATE ticket_types SET contract_id = ? WHERE event_id = ?", [propio, evento.event.id]);
  return { ...evento, contrato: propio };
}

/** Una persona con su credencial y la llave de su cuenta guardada en el servidor. `entro`: la puerta la leyó. `enLaRed`: y la red ya lo sabe. */
async function alguien(evento, { entro = true, enLaRed = entro, numero = 1, ...resto } = {}) {
  const llave = Keypair.random();
  const { person, pass } = await paseDePrueba(repo, evento, { account: llave.publicKey(), ...resto });
  await repo.saveDevAccount({ personId: person.id, publicKey: llave.publicKey(), secretKey: llave.secret(), funded: true });
  await repo.updatePass(pass.id, { chainNumber: numero, ...(entro ? { status: "checked_in", checkedInAt: "2026-12-28T13:42:00.000Z" } : {}) });
  if (enLaRed) entra(evento.contrato, llave.publicKey(), numero);
  return { person, id: pass.id, cuenta: llave.publicKey(), k: await getOrCreateAccessKey(pass.id) };
}
const contesta = async (respuesta) => ({ status: respuesta.status, ...(await respuesta.json()) });
const pide = async ({ id, k }) => contesta(await pedir(await pedido("https://rumbo.example/", { body: { k } }), { params: Promise.resolve({ passId: id }) }));
const lleva = async ({ id, k }, wallet) => contesta(await llevar(await pedido("https://rumbo.example/", { body: { k, wallet } }), { params: Promise.resolve({ passId: id }) }));
const ficha = async ({ contract: contrato, number }, idioma = "es") => leerFicha(await pedido("https://rumbo.example/", { method: "GET", headers: { "accept-language": idioma } }), { params: Promise.resolve({ contract: contrato, id: String(number) }) });
const billetera = () => Keypair.random().publicKey();
async function borra({ id, k }, extra = {}, headers = {}) {
  const { POST } = await import("../src/app/api/pase/[passId]/insignia/borrar/route.ts");
  const respuesta = await POST(await pedido("https://rumbo.example/", { body: { k, confirm: true, ...extra }, headers }), { params: Promise.resolve({ passId: id }) });
  assert.equal(respuesta.headers.get("cache-control"), "no-store");
  return contesta(respuesta);
}
const veces = (paso) => red.pedidos.filter((p) => p === paso).length;

// En SQLite no hay turnos en la base. En Postgres observamos las dos escrituras reales, sin sustituirlas.
function observarTurno(t, id, alTomar) {
  const db = getDb();
  const pasos = [];
  const { one, run } = db;
  t.mock.method(db, "one", async (sql, params) => {
    const row = await one.call(db, sql, params);
    if (params?.[0] === id && /FROM badges WHERE pass_id/.test(sql)) pasos.push("leer");
    if (params?.[0] === `badge:${id}` && sql.startsWith("INSERT INTO leases")) {
      pasos.push("tomar");
      if (row) await alTomar?.();
    }
    return row;
  });
  t.mock.method(db, "run", async (sql, params) => {
    if (params?.[0] === `badge:${id}` && sql.startsWith("DELETE FROM leases")) pasos.push("soltar");
    return run.call(db, sql, params);
  });
  return pasos;
}

test("turno de insignia: abrir una resuelta no pide ni suelta el turno", async (t) => {
  const ana = await alguien(await unEvento());
  const primera = await pide(ana);
  const pasos = observarTurno(t, ana.id);
  assert.deepEqual(await pide(ana), { ...primera, isNew: false });
  assert.deepEqual(pasos, ["leer"]);
  assert.equal(veces("claim"), 1);
});

test("turno de insignia: si estaba pendiente, vuelve a leer bajo el turno antes de mostrarla", async (t) => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  const badge = await findBadge(ana.id);
  await beginBurn(badge);
  // Otra instancia termina el borrado mientras se espera el turno. El nodo aún devuelve la dueña anterior.
  const pasos = observarTurno(t, ana.id, () => saveBurn(badge));
  if (dataEngine() === "sqlite") await saveBurn(badge);
  assert.equal((await pide(ana)).status, 404);
  assert.deepEqual(pasos, dataEngine() === "sqlite" ? ["leer"] : ["leer", "tomar", "leer", "soltar"]);
  pasos.length = 0;
  assert.equal((await pide(ana)).status, 404);
  assert.deepEqual(pasos, ["leer"]);
  assert.deepEqual([veces("claim"), veces("badge")], [1, 0]);
});

test("la recibe quien entró, una sola vez, y con el número de su credencial", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento, { numero: 7 });
  const { status, state, badge, isNew: nueva } = await pide(ana);
  assert.deepEqual([status, state, nueva, badge.number, badge.wallet, badge.canMove], [200, "ready", true, 7, null, true]);
  assert.equal(badge.path, `/insignia/${badge.contract}/7`);
  assert.match(badge.checkUrl, /\/tx\/[0-9a-f]{64}$/);
  // El sello cae una vez: la segunda ya la tenía
  const { isNew, ...otra } = await pide(ana);
  assert.deepEqual([otra.badge, isNew], [badge, false]);
  assert.deepEqual([veces("deploy"), veces("claim")], [1, 1]);
});

test("borrarla no borra la entrada, no se vuelve a dar ni se muestra con una lectura vieja", async () => {
  const ana = await alguien(await unEvento());
  const { badge } = await pide(ana);
  assert.equal(badge.canBurn, true);
  const antes = (await repo.getPassView(ana.id)).pass;
  red.tarda = 10;
  for (const respuesta of await Promise.all([borra(ana), borra(ana)])) assert.deepEqual(respuesta, { status: 200, ok: true });
  assert.equal(red.colecciones.get(badge.contract).insignias.get(1).owner, null);
  assert.deepEqual((await repo.getPassView(ana.id)).pass, antes);
  red.colecciones.get(badge.contract).insignias.get(1).owner = ana.cuenta;
  assert.equal((await pide(ana)).status, 404);
  assert.equal((await lleva(ana, billetera())).status, 404);
  assert.equal((await ficha(badge)).status, 404);
  assert.deepEqual([veces("burn"), veces("transfer"), veces("claim")], [1, 0, 1]);
});

test("borrar pide clave, confirmación y origen propios; no acepta destino ni una dada de baja", async () => {
  const ana = await alguien(await unEvento());
  assert.equal((await borra(ana)).status, 404);
  await pide(ana);
  assert.equal((await borra(ana, { k: "OTRA" })).status, 404);
  for (const confirm of [undefined, false, "true"]) assert.equal((await borra(ana, { confirm })).status, 400);
  assert.equal((await borra(ana, { contract: contratoNuevo() })).status, 400);
  assert.equal((await borra(ana, {}, { origin: "https://otro.example" })).status, 403);
  assert.equal((await borra(ana, {}, { "content-type": "text/plain" })).status, 400);
  await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
  assert.equal((await borra(ana)).status, 403);
  assert.equal(veces("burn"), 0);
});

test("si la dan de baja o cambia la clave mientras se consulta la red, no se manda el borrado", async () => {
  const chain = globalThis.__rumboBadgeChain;
  const leer = chain.badge;
  for (const status of [403, 404]) {
    const ana = await alguien(await unEvento());
    await pide(ana);
    chain.badge = async (...args) => {
      if (status === 403) await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
      else await getDb().run("DELETE FROM pass_access WHERE pass_id = ?", [ana.id]);
      return leer(...args);
    };
    assert.equal((await borra(ana)).status, status);
    assert.equal(veces("burn"), 0);
    assert.ok(await findBadge(ana.id));
  }
});

for (const reintento of [false, true]) {
  test(`no firma si revocan durante la simulación (${reintento ? "reintento" : "primer intento"})`, async () => {
    const ana = await alguien(await unEvento());
    await pide(ana);
    const antes = globalThis.__rumboAccounts;
    let firmas = 0;
    globalThis.__rumboAccounts = {
      getForPerson: async () => ana.cuenta,
      authSigner: async () => ({ address: ana.cuenta, signAuthEntry: async () => { firmas++; } }),
    };
    const chain = globalThis.__rumboBadgeChain;
    const quemar = chain.burn;
    chain.burn = async (contract, signer, number, beforeSend) => {
      // Si la simulación quedó vieja, invoke vuelve a pedir la firma en el mismo llamado.
      if (reintento) await signer.signAuthEntry({}, 100);
      await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
      await signer.signAuthEntry({}, 101);
      return quemar(contract, signer, number, beforeSend);
    };
    try {
      assert.equal((await borra(ana)).status, 403);
      assert.equal(firmas, reintento ? 1 : 0);
      assert.equal(veces("burn"), 0);
    } finally {
      globalThis.__rumboAccounts = antes;
    }
  });

  test(`la prueba pública vuelve al confirmar el traslado después de un borrado fallido (${reintento ? "reintento" : "primer intento"})`, async () => {
    const ana = await alguien(await unEvento());
    const mia = billetera();
    await pide(ana);
    red.falla.burn = new Error("sin conexión");
    assert.equal((await capturarConsola(() => borra(ana))).resultado.status, 503);
    assert.equal(await findBadge(ana.id), null);
    if (reintento) {
      red.corta.add("transfer");
      assert.equal((await capturarConsola(() => lleva(ana, mia))).resultado.status, 503);
    }
    assert.equal((await lleva(ana, mia)).status, 200);
    assert.equal((await findBadge(ana.id))?.wallet, mia);
    assert.equal((await borra(ana)).status, 409);
    assert.equal(veces("burn"), 1);
  });
}

for (const momento of ["antes de firmar", "antes de mandar"]) {
  test(`no borra si la cuenta pasa a ser propia ${momento}`, async () => {
    const ana = await alguien(await unEvento());
    await pide(ana);
    const antes = globalThis.__rumboAccounts;
    let firmas = 0;
    globalThis.__rumboAccounts = {
      getForPerson: async () => ana.cuenta,
      authSigner: async () => ({ address: ana.cuenta, signAuthEntry: async () => { firmas++; } }),
    };
    const chain = globalThis.__rumboBadgeChain;
    const quemar = chain.burn;
    chain.burn = async (contract, signer, number, beforeSend) => {
      if (momento === "antes de mandar") await signer.signAuthEntry({}, 100);
      await repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: ana.cuenta });
      if (momento === "antes de firmar") await signer.signAuthEntry({}, 101);
      return quemar(contract, signer, number, beforeSend);
    };
    try {
      const respuesta = await borra(ana);
      assert.deepEqual([firmas, veces("burn"), respuesta], [momento === "antes de firmar" ? 0 : 1, 0, { status: 409, error: "yours" }]);
      assert.ok(await findBadge(ana.id));
    } finally {
      globalThis.__rumboAccounts = antes;
    }
  });
}

test("ligar otra billetera durante la simulación no cambia la custodia de la cuenta de prueba", async () => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  const chain = globalThis.__rumboBadgeChain;
  const quemar = chain.burn;
  chain.burn = async (...args) => {
    await repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: billetera() });
    return quemar(...args);
  };
  assert.deepEqual(await borra(ana), { status: 200, ok: true });
  assert.equal(veces("burn"), 1);
});

for (const momento of ["firma", "envío"]) {
  for (const cambio of ["baja", "cuenta propia"]) {
    test(`si cambia la custodia o el acceso al obtener la llave: ${cambio} durante la ${momento === "firma" ? "firma" : "preparación del envío"}`, async () => {
      const ana = await alguien(await unEvento());
      await pide(ana);
      const antes = globalThis.__rumboAccounts;
      const chain = globalThis.__rumboBadgeChain;
      const quemar = chain.burn;
      let firmando = false, intervino = false, firmas = 0;
      chain.burn = async (contract, signer, number, beforeSend) => {
        firmando = true;
        await signer.signAuthEntry({}, 100);
        firmando = false;
        return quemar(contract, signer, number, beforeSend);
      };
      globalThis.__rumboAccounts = {
        getForPerson: async () => ana.cuenta,
        authSigner: async () => {
          const pendiente = (await getDb().one("SELECT burn_state FROM badges WHERE pass_id = ?", [ana.id])).burn_state === "pending";
          if (!intervino && (momento === "firma" ? firmando : pendiente)) {
            intervino = true;
            if (cambio === "baja") await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
            else await repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: ana.cuenta });
          }
          return { address: ana.cuenta, signAuthEntry: async () => { firmas++; } };
        },
      };
      try {
        const respuesta = await borra(ana);
        assert.ok(intervino);
        assert.deepEqual([firmas, veces("burn"), respuesta.status], [momento === "firma" ? 0 : 1, 0, cambio === "baja" ? 403 : 409]);
        assert.ok(await findBadge(ana.id));
      } finally {
        globalThis.__rumboAccounts = antes;
      }
    });
  }
}

for (const caso of ["corte", "TRY_AGAIN_LATER", "ERROR", "FAILED", "pendiente anterior", "FAILED con pendiente anterior"]) {
  test(`burn no reenvía a ciegas y solo quita su pendiente ante un rechazo definitivo: ${caso}`, async () => {
    const ana = await alguien(await unEvento());
    await pide(ana);
    const corte = caso === "corte";
    const previo = caso.endsWith("pendiente anterior");
    const fallo = caso.startsWith("FAILED");
    if (previo) {
      red.falla.burn = new Error("sin conexión");
      assert.equal((await capturarConsola(() => borra(ana))).resultado.status, 503);
      assert.equal(await findBadge(ana.id), null);
    }
    globalThis.__rumboBadgeChain.burn = rumboBadge.burn;
    const antes = globalThis.__rumboRpc;
    let envios = 0, consultas = 0;
    process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
    globalThis.__rumboRpc = {
      getAccount: async (address) => new Account(address, "1"),
      simulateTransaction: async () => ({
        _parsed: true, latestLedger: 1, events: [], minResourceFee: "90000",
        transactionData: new SorobanDataBuilder().setResources(1_000_000, 0, 200).setResourceFee(90_000),
        result: { auth: [], retval: xdr.ScVal.scvVoid() },
      }),
      sendTransaction: async () => {
        if (++envios > 1 || fallo) return { status: "PENDING" };
        if (corte) throw new Error("sin conexión");
        return { status: caso === "ERROR" ? "ERROR" : "TRY_AGAIN_LATER" };
      },
      pollTransaction: async () => {
        consultas++;
        if (fallo) return { status: "FAILED", ledger: 2, resultXdr: { result: { type: "txFailed" } }, diagnosticEventsXdr: [] };
        return { status: "SUCCESS", ledger: 2 };
      },
    };
    try {
      const { resultado } = await capturarConsola(() => borra(ana));
      assert.deepEqual([resultado.status, envios, consultas], fallo ? [503, 2, 2] : [corte ? 200 : 503, 1, corte ? 1 : 0]);
      for (let i = 0; i < 2; i++) assert.equal((await pide(ana)).status, corte ? 404 : 200);
      assert.equal(Boolean(await findBadge(ana.id)), !corte && !previo);
    } finally {
      globalThis.__rumboRpc = antes;
      delete process.env.STELLAR_SPONSOR_SECRET;
    }
  });
}

async function alGuardarPendiente(momento, cambio, pedido) {
  const db = getDb();
  const run = db.run;
  let intervino = false;
  db.run = async (sql, params) => {
    if (intervino || !sql.startsWith("UPDATE badges SET burn_state") || params[0] !== "pending") return run.call(db, sql, params);
    intervino = true;
    if (momento === "antes") await cambio();
    const filas = await run.call(db, sql, params);
    if (momento === "al volver") await cambio();
    return filas;
  };
  try {
    const respuesta = await pedido();
    assert.ok(intervino);
    return respuesta;
  } finally {
    db.run = run;
  }
}

for (const momento of ["antes", "al volver"]) {
  for (const cambio of ["baja", "misma cuenta", "otra cuenta"]) {
    test(`último control de borrado: ${cambio}, ${momento} de guardar el pendiente`, async () => {
      const ana = await alguien(await unEvento());
      await pide(ana);
      const cuenta = cambio === "misma cuenta" ? ana.cuenta : billetera();
      const intervenir = () => cambio === "baja"
        ? getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id])
        : repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: cuenta });
      const respuesta = await alGuardarPendiente(momento, intervenir, () => borra(ana));
      if (cambio === "baja") assert.ok((await repo.getPassView(ana.id)).pass.revokedAt);
      else assert.equal((await repo.getWalletLink(ana.person.id)).publicKey, cuenta);
      if (cambio === "otra cuenta") {
        assert.deepEqual([respuesta.status, veces("burn")], [200, 1]);
      } else {
        assert.deepEqual([respuesta.status, veces("burn")], [cambio === "baja" ? 403 : 409, 0]);
        assert.ok(await findBadge(ana.id));
      }
    });
  }
}

test("negar un reintento antes de enviarlo no deshace el pendiente anterior", async () => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  red.falla.burn = new Error("sin conexión");
  assert.equal((await capturarConsola(() => borra(ana))).resultado.status, 503);
  const vincular = () => repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: ana.cuenta });
  const respuesta = await alGuardarPendiente("al volver", vincular, () => borra(ana));
  assert.deepEqual([respuesta.status, veces("burn")], [409, 1]);
  assert.equal((await getDb().one("SELECT burn_state FROM badges WHERE pass_id = ?", [ana.id])).burn_state, "pending");
});

test("cancelar el pendiente no toca una confirmación de borrado o traslado que ya llegó", async () => {
  for (const wallet of [null, billetera()]) {
    const ana = await alguien(await unEvento());
    await pide(ana);
    const estado = wallet ? null : "burned";
    const confirmar = async () => {
      await getDb().run("UPDATE badges SET burn_state = ?, wallet = ? WHERE pass_id = ?", [estado, wallet, ana.id]);
      await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
    };
    const respuesta = await alGuardarPendiente("al volver", confirmar, () => borra(ana));
    assert.deepEqual([respuesta.status, veces("burn")], [403, 0]);
    const fila = await getDb().one("SELECT burn_state, wallet FROM badges WHERE pass_id = ?", [ana.id]);
    assert.deepEqual([fila.burn_state, fila.wallet], [estado, wallet]);
  }
});

test("también verifica la baja después de preparar la transacción, justo antes de mandarla", async () => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  const chain = globalThis.__rumboBadgeChain;
  const quemar = chain.burn;
  chain.burn = async (...args) => {
    await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
    return quemar(...args);
  };
  assert.equal((await borra(ana)).status, 403);
  assert.equal(veces("burn"), 0);
  assert.ok(await findBadge(ana.id));
});

test("una respuesta perdida se comprueba en la red sin volver a pagar, incluso al recargar", async () => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  red.corta.add("burn");
  const chain = globalThis.__rumboBadgeChain;
  const leer = chain.badge;
  chain.badge = async (...args) => veces("burn") ? null : leer(...args);
  assert.equal((await capturarConsola(() => borra(ana))).resultado.status, 503);
  assert.equal(await findBadge(ana.id), null, "la prueba pública no muestra una pendiente");
  chain.badge = leer;
  assert.equal((await pide(ana)).status, 404);
  assert.equal(await findBadge(ana.id), null, "la prueba pública no muestra una borrada");
  assert.equal(veces("claim"), 1);
  assert.deepEqual(await borra(ana), { status: 200, ok: true });
  assert.equal(veces("burn"), 1);
});

test("ni una ausencia ni otra persona acreditan el borrado", async () => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  const chain = globalThis.__rumboBadgeChain;
  const leer = chain.badge;
  for (const valor of [null, { attendee: billetera(), owner: null }, { attendee: billetera(), owner: ana.cuenta }]) {
    chain.badge = async () => valor;
    assert.equal((await capturarConsola(() => borra(ana))).resultado.status, 503);
  }
  assert.equal(veces("burn"), 0);
  chain.badge = leer;
  red.corta.add("burn");
  assert.equal((await borra(ana)).status, 200);
});

test("AlreadyGiven no revive una borrada fuera de la app", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  const { contract } = await ensureCollection(evento.event.id, evento.contrato);
  await globalThis.__rumboBadgeChain.claim(contract, ana.cuenta);
  red.colecciones.get(contract).insignias.get(1).owner = null;
  assert.equal((await pide(ana)).status, 404);
  assert.equal((await pide(ana)).status, 404);
  assert.equal(veces("claim"), 2);
});

test("si cambió el número de la credencial, una pantalla vieja no la puede borrar", async () => {
  const ana = await alguien(await unEvento());
  await pide(ana);
  await repo.updatePass(ana.id, { chainNumber: 2 });
  assert.equal((await borra(ana)).status, 404);
  assert.equal(veces("burn"), 0);
});

test("NoBadge al moverla solo es definitivo si la red devuelve la insignia sin dueña", async () => {
  const ana = await alguien(await unEvento());
  const { badge } = await pide(ana);
  const insignias = red.colecciones.get(badge.contract).insignias;
  const original = insignias.get(1);
  insignias.delete(1);
  assert.equal((await capturarConsola(() => lleva(ana, billetera()))).resultado.status, 503);
  insignias.set(1, { ...original, owner: null });
  assert.equal((await lleva(ana, billetera())).status, 404);
  assert.equal((await pide(ana)).status, 404);
  assert.equal(veces("claim"), 1);
});

test("antes de migrar se sigue dando y llevando, pero no se ofrece ni se firma el borrado", async () => {
  const db = getDb();
  await db.exec("ALTER TABLE badges RENAME COLUMN burn_state TO futura");
  try {
    const ana = await alguien(await unEvento());
    assert.equal((await pide(ana)).badge.canBurn, false);
    assert.equal((await borra(ana)).status, 404);
    assert.equal((await lleva(ana, billetera())).status, 200);
    assert.equal(veces("burn"), 0);
  } finally {
    await db.exec("ALTER TABLE badges RENAME COLUMN futura TO burn_state");
  }
});

test("el evento entero usa el mismo contrato, que lleva su nombre", async () => {
  const evento = await unEvento();
  const [uno, otro] = await Promise.all([alguien(evento, { numero: 1 }), alguien(evento, { numero: 2 })]);
  const [a, b] = [await pide(uno), await pide(otro)];
  assert.equal(a.badge.contract, b.badge.contract);
  const { insignias, ...coleccion } = red.colecciones.get(a.badge.contract);
  assert.deepEqual([coleccion, insignias.size], [{ pass: evento.contrato, name: "Evento de prueba", base: "https://rumbo.example/api/insignia/" }, 2]);
});

test("sin haber entrado no hay insignia, y no se le pregunta nada a la red", async () => {
  const evento = await unEvento();
  const { status, error } = await pide(await alguien(evento, { entro: false }));
  assert.deepEqual([status, error, red.pedidos], [409, "outside", []]);
});

test("si la puerta la leyó y la red todavía no se enteró, espera, y después sale", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento, { enLaRed: false, numero: 3 });
  assert.deepEqual(await pide(ana), { status: 200, state: "waiting" });
  entra(evento.contrato, ana.cuenta, 3);
  assert.equal((await pide(ana)).badge.number, 3);
});

test("si la red la dio y se perdió la respuesta, la próxima vez aparece sin dar otra", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento, { numero: 4 });
  red.corta.add("claim");
  const { resultado, lineas } = await capturarConsola(() => pide(ana));
  assert.deepEqual([resultado.status, resultado.error], [503, "network"]);
  assert.ok(lineas.some((l) => l.includes("[insignia]") && !l.includes(ana.k)));
  const { badge } = await pide(ana);
  assert.deepEqual([badge.number, badge.canMove], [4, true]);
  // Sin la transacción, se comprueba en el contrato
  assert.match(badge.checkUrl, new RegExp(`/contract/${badge.contract}$`));
});

test("la puede pedir cualquiera por su cuenta: igual es de quien entró", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento, { numero: 5 });
  const { contract: contrato } = await ensureCollection(evento.event.id, evento.contrato);
  await globalThis.__rumboBadgeChain.claim(contrato, ana.cuenta);
  assert.equal((await pide(ana)).badge.number, 5);
});

test("sin la clave de esa credencial no se sabe nada, y una dada de baja no la pide", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  assert.deepEqual(await pide({ ...ana, k: "OTRA" }), { status: 404, error: "not_found" });
  assert.deepEqual(await lleva({ ...ana, k: "OTRA" }, billetera()), { status: 404, error: "not_found" });
  await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.id]);
  assert.equal((await pide(ana)).status, 403);
  assert.deepEqual(red.pedidos, []);
});

test("se la lleva a su billetera una sola vez", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  // Dirección sintética válida terminada en A: el caso inválido debe modificarla igual.
  const { StrKey } = await import("@stellar/stellar-sdk");
  const mia = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 2));
  assert.ok(mia.endsWith("A"));
  assert.deepEqual(await lleva(ana, mia), { status: 404, error: "not_found" }, "todavía no la tiene");
  await pide(ana);
  for (const mala of ["", "hola", "0x8007221ab6bdb20496eb74d038cbc5d590d1bea9", `${mia.slice(0, -1)}B`, Keypair.random().secret(), ana.cuenta]) {
    assert.deepEqual(await lleva(ana, mala), { status: 400, error: "wallet" }, mala);
  }
  const { status, badge } = await lleva(ana, ` ${mia} `);
  assert.deepEqual([status, badge.wallet, badge.canMove], [200, mia, false]);
  assert.deepEqual(await lleva(ana, billetera()), { status: 409, error: "moved" });
  assert.equal(veces("transfer"), 1);
  assert.equal(badge.canBurn, false);
  assert.equal((await borra(ana)).status, 409);
  assert.equal(veces("burn"), 0);
  assert.equal((await pide(ana)).badge.wallet, mia);
  // La red dice lo mismo que la base
  assert.equal(red.colecciones.get(badge.contract).insignias.get(1).owner, mia);
});

test("si se corta justo después de crear el contrato del evento, la próxima vez aparece y no se paga otro", async () => {
  const evento = await unEvento();
  const gente = [];
  for (const numero of [1, 2, 3]) gente.push(await alguien(evento, { numero }));
  red.corta.add("deploy");
  await capturarConsola(() => pide(gente[0]));
  for (const persona of gente) assert.equal((await pide(persona)).state, "ready");
  assert.deepEqual([veces("deploy"), red.colecciones.size], [1, 1]);
});

test("la dirección del contrato sale del evento y de quien lo crea, y no cambia", () => {
  const [pass, creador] = [contratoNuevo(), Keypair.random().publicKey()];
  assert.equal(collectionAddress(pass, creador), collectionAddress(pass, creador));
  assert.notEqual(collectionAddress(pass, creador), collectionAddress(contratoNuevo(), creador));
  assert.notEqual(collectionAddress(pass, creador), collectionAddress(pass, Keypair.random().publicKey()));
});

test("sin la entrada en la red no se paga ni el contrato del evento, y una lectura rechazada no es una entrada", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento, { enLaRed: false });
  assert.deepEqual([(await pide(ana)).state, veces("deploy")], ["waiting", 0]);
  const beto = await alguien(evento, { entro: false, numero: 2 });
  const lectura = await repo.recordCheckIn({ eventId: evento.event.id, passId: beto.id });
  await repo.markCheckIn(lectura.id, { synced: false, error: "NoPass" });
  assert.equal((await pide(beto)).error, "outside");
});

test("dos eventos con el mismo contrato no se mezclan: el segundo no da insignias con el nombre del primero", async () => {
  const [uno, otro] = [await unEvento(), await unEvento()];
  await getDb().run("UPDATE ticket_types SET contract_id = ? WHERE event_id = ?", [uno.contrato, otro.event.id]);
  assert.equal((await pide(await alguien(uno, { numero: 1 }))).state, "ready");
  assert.equal((await pide(await alguien({ ...otro, contrato: uno.contrato }, { numero: 2 }))).status, 404);
});

test("también a una billetera con passkey, que es un contrato", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  await pide(ana);
  const mia = contratoNuevo();
  assert.equal((await lleva(ana, mia)).badge.wallet, mia);
});

test("si se mudó y se perdió la respuesta, manda lo que dice la red", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  await pide(ana);
  const mia = billetera();
  red.corta.add("transfer");
  const { resultado } = await capturarConsola(() => lleva(ana, mia));
  assert.equal(resultado.status, 503);
  // Prueba con otra: ya no se puede, y la pantalla muestra a dónde fue de verdad
  assert.deepEqual(await lleva(ana, billetera()), { status: 409, error: "moved" });
  assert.equal((await pide(ana)).badge.wallet, mia);
});

test("un nodo atrasado no la deja anotada en la cuenta de donde nunca salió", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  const { badge } = await pide(ana);
  const mia = billetera();
  red.corta.add("transfer");
  await capturarConsola(() => lleva(ana, mia));
  const { badge: lee } = globalThis.__rumboBadgeChain;
  globalThis.__rumboBadgeChain.badge = async (...args) => ({ ...(await lee(...args)), owner: ana.cuenta });
  assert.equal((await capturarConsola(() => lleva(ana, mia))).resultado.status, 503);
  globalThis.__rumboBadgeChain.badge = lee;
  assert.equal((await lleva(ana, mia)).badge.wallet, mia);
  assert.equal((await pide(ana)).badge.number, badge.number);
});

test("repetir el mismo traslado después de un corte sale bien", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  await pide(ana);
  const mia = billetera();
  red.corta.add("transfer");
  await capturarConsola(() => lleva(ana, mia));
  assert.equal((await lleva(ana, mia)).badge.wallet, mia);
});

test("si la llave la tiene la persona, la insignia ya está en su cuenta y no se muda desde acá", async () => {
  const evento = await unEvento();
  const propia = billetera();
  const { person, pass } = await paseDePrueba(repo, evento, { account: propia });
  await repo.linkWallet({ personId: person.id, provider: "pollar", publicKey: propia });
  await repo.updatePass(pass.id, { chainNumber: 9, status: "checked_in", checkedInAt: "2026-12-28T13:42:00.000Z" });
  entra(evento.contrato, propia, 9);
  const antes = globalThis.__rumboAccounts;
  const { PollarAccountProvider } = await import("../src/server/accounts.ts");
  globalThis.__rumboAccounts = new PollarAccountProvider(repo);
  try {
    const ella = { id: pass.id, k: await getOrCreateAccessKey(pass.id) };
    assert.deepEqual((({ number, canMove }) => [number, canMove])((await pide(ella)).badge), [9, false]);
    assert.deepEqual(await lleva(ella, billetera()), { status: 409, error: "yours" });
    assert.equal((await pide(ella)).badge.canBurn, false);
    assert.equal((await borra(ella)).status, 409);
    assert.equal(veces("burn"), 0);
  } finally {
    globalThis.__rumboAccounts = antes;
  }
});

test("quien ligó su cuenta después de inscribirse sigue pudiendo llevársela: esa llave la guarda el servidor", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  await repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: billetera() });
  const antes = globalThis.__rumboAccounts;
  const { PollarAccountProvider } = await import("../src/server/accounts.ts");
  globalThis.__rumboAccounts = new PollarAccountProvider(repo);
  try {
    assert.equal((await pide(ana)).badge.canMove, true);
    const mia = billetera();
    assert.equal((await lleva(ana, mia)).badge.wallet, mia);
  } finally {
    globalThis.__rumboAccounts = antes;
  }
});

test("la ficha que lee una billetera no dice quién es", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento, { name: "Ana Quiroga", email: "ana.quiroga@example.com", numero: 12 });
  const { badge } = await pide(ana);
  const respuesta = await ficha(badge);
  assert.deepEqual([respuesta.status, respuesta.headers.get("access-control-allow-origin")], [200, "*"]);
  const datos = await respuesta.json();
  assert.deepEqual(datos, {
    name: "Evento de prueba",
    description: "Estuvo en Evento de prueba el 28 de diciembre de 2026. La puerta la leyó, y por eso el contrato se la dio.",
    image: `https://rumbo.example/api/insignia/${badge.contract}/12/imagen`,
    external_url: `https://rumbo.example${badge.path}`,
    attributes: [
      { trait_type: "Evento", value: "Evento de prueba" },
      { trait_type: "Lugar", value: "Santa Cruz" },
      { trait_type: "Día", value: "28 de diciembre de 2026" },
      { trait_type: "Llegada", value: 1 },
    ],
  });
  const todo = JSON.stringify([datos, await publicBadge(badge.contract, "12")]);
  for (const secreto of ["Quiroga", "ana.quiroga", ana.id, ana.k, ana.cuenta]) assert.ok(!todo.includes(secreto), secreto);
  assert.equal((await (await ficha(badge, "en-US,en;q=0.9")).json()).attributes[0].trait_type, "Event");
});

test("de un evento que entra solo por lista no se dice nada, ni en la red", async () => {
  const evento = await unEvento();
  process.env.RUMBO_LIST_ONLY_EVENTS = evento.event.slug;
  try {
    const { badge } = await pide(await alguien(evento));
    assert.equal(red.colecciones.get(badge.contract).name, "Rumbo");
    const publica = await publicBadge(badge.contract, "1");
    assert.deepEqual([publica.event, publica.arrival], [null, null]);
    const datos = await (await ficha(badge)).json();
    assert.deepEqual([datos.name, datos.attributes], ["Rumbo", []]);
    assert.ok(!/Evento de prueba|Santa Cruz|2026/.test(JSON.stringify(datos)));
  } finally {
    delete process.env.RUMBO_LIST_ONLY_EVENTS;
  }
});

test("la que no existe, la que se borró y la de un contrato ajeno no tienen página", async () => {
  const evento = await unEvento();
  const { badge } = await pide(await alguien(evento));
  for (const [contrato, numero] of [[badge.contract, "2"], [badge.contract, "0"], [badge.contract, "01"], [badge.contract, "4294967296"], [badge.contract, "1; DROP"], [contratoNuevo(), "1"], ["hola", "1"]]) {
    assert.equal(await publicBadge(contrato, numero), null, `${contrato}/${numero}`);
  }
  red.colecciones.get(badge.contract).insignias.get(1).owner = null;
  assert.equal((await ficha(badge)).status, 404);
});

test("si la red no contesta, la ficha lo dice y no se guarda en ningún caché", async () => {
  const evento = await unEvento();
  const { badge } = await pide(await alguien(evento));
  globalThis.__rumboBadgeChain.badge = async () => {
    throw new Error("sin conexión");
  };
  const { resultado } = await capturarConsola(() => ficha(badge));
  assert.deepEqual([resultado.status, resultado.headers.get("cache-control")], [503, "no-store"]);
});

test("borrar el evento borra sus insignias de la base", async () => {
  const evento = await unEvento();
  const ana = await alguien(evento);
  await pide(ana);
  await getDb().run("DELETE FROM passes WHERE id = ?", [ana.id]);
  assert.equal(Number((await getDb().one("SELECT COUNT(*) AS n FROM badges WHERE pass_id = ?", [ana.id])).n), 0);
});

test("en Solana no hay", async () => {
  const evento = await unEvento();
  const view = await repo.getPassView((await alguien(evento)).id);
  process.env.RUMBO_CHAIN = "solana";
  try {
    assert.deepEqual(await giveBadge(view), { state: "off" });
  } finally {
    delete process.env.RUMBO_CHAIN;
  }
});

test("lo que se le manda al contrato es lo que pide, con sus nombres y en su orden", () => {
  const spec = contract.Spec.fromWasm(readFileSync("../contracts/wasm/rumbo_badge.wasm"));
  const igual = (fn, args, enviado) => assert.deepEqual(enviado.map((a) => a.toXdr("base64")), spec.funcArgsToScVals(fn, args).map((a) => a.toXdr("base64")), fn);
  const [pass, cuenta, otra] = [contratoNuevo(), billetera(), billetera()];
  igual("__constructor", { pass, name: "Hackatón", base: "https://x/" }, badgeArgs.constructor({ pass, name: "Hackatón", base: "https://x/" }));
  igual("claim", { attendee: cuenta }, badgeArgs.claim(cuenta));
  igual("transfer", { from: cuenta, to: otra, token_id: 7 }, badgeArgs.transfer(cuenta, otra, 7));
  igual("extend_ttl", { token_ids: [7, 42] }, badgeArgs.extendTtl([7, 42]));
  igual("burn", { from: cuenta, token_id: 7 }, badgeArgs.burn(cuenta, 7));
  igual("badge", { token_id: 7 }, badgeArgs.badge(7));
});

test("el código que se crea es el que está guardado en el repositorio", () => {
  assert.equal(createHash("sha256").update(readFileSync("../contracts/wasm/rumbo_badge.wasm")).digest("hex"), BADGE_WASM);
});
