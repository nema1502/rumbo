// Mandar una transacción a la red: lo que el nodo contesta al enviarla no siempre es un error.
// DUPLICATE quiere decir "ya está en camino" (se sigue esperando el resultado por su hash) y TRY_AGAIN_LATER
// quiere decir "ocupado, reintentá después" (se vuelve a mandar con espera, y si sigue ocupado queda como
// algo para reintentar, no como un error de la transacción). Sin red: el nodo y el reloj son de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Keypair, Networks, Operation, StrKey, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const stellar = await import("../src/server/stellar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { processScanItems } = await import("../src/server/escaner.ts");
const { GATE_STATION } = await import("../src/lib/escaner-api.ts");

const { sendAndWait, withFreshSequence, withSource, SEND_RETRY_DELAYS_MS, ContractError, ExpiredTransaction, StaleSequence, SubmissionRejected, isContractError } = stellar;

/**
 * Una transacción cualquiera, armada pero no mandada a ninguna parte (solo hace falta su hash). Sin vencimiento,
 * para que dos llamadas den el mismo hash: con setTimeout(60) el tope de tiempo sale de "ahora" y el hash
 * cambia si la prueba cruza un segundo (pasó con la máquina cargada).
 */
function transaccion() {
  const cuenta = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "100");
  return new TransactionBuilder(cuenta, { fee: "100", networkPassphrase: Networks.TESTNET }).addOperation(Operation.bumpSequence({ bumpTo: "200" })).setTimeout(0).build();
}
const HASH = Buffer.from(transaccion().hash()).toString("hex");

/** Un nodo de mentira: contesta lo que se le dice, en orden, y anota cuántas veces le mandaron la transacción. */
function nodo(respuestas, resultado = { status: rpc.Api.GetTransactionStatus.SUCCESS, ledger: 77, returnValue: undefined }) {
  const visto = { envios: 0, consultas: [] };
  return {
    visto,
    sendTransaction: async () => {
      const respuesta = respuestas[Math.min(visto.envios, respuestas.length - 1)];
      visto.envios++;
      return { hash: HASH, latestLedger: 1, latestLedgerCloseTime: 1, ...respuesta };
    },
    pollTransaction: async (hash) => {
      visto.consultas.push(hash);
      return resultado;
    },
  };
}
const sinEspera = () => {
  const esperas = [];
  return { esperas, sleep: async (ms) => void esperas.push(ms) };
};

test("PENDING: se espera el resultado por el hash y se devuelve", async () => {
  const red = nodo([{ status: "PENDING" }]);
  const { esperas, sleep } = sinEspera();
  const tx = await sendAndWait(red, transaccion(), {}, { sleep });
  assert.deepEqual({ hash: tx.hash, ledger: tx.ledger }, { hash: HASH, ledger: 77 });
  assert.equal(red.visto.envios, 1);
  assert.deepEqual(red.visto.consultas, [HASH]);
  assert.deepEqual(esperas, []);
});

test("DUPLICATE: ya está en camino, no es un error; se sigue esperando el resultado por el hash", async () => {
  const red = nodo([{ status: "DUPLICATE" }]);
  const { esperas, sleep } = sinEspera();
  const tx = await sendAndWait(red, transaccion(), {}, { sleep });
  assert.equal(tx.hash, HASH);
  assert.equal(tx.ledger, 77);
  assert.equal(red.visto.envios, 1, "no se vuelve a mandar");
  assert.deepEqual(red.visto.consultas, [HASH], "se pregunta por el hash");
  assert.deepEqual(esperas, [], "y sin esperas de más");
});

test("si tras los sondeos la red todavía no sabe de la transacción, se espera a que venza antes de darla por perdida (y de soltar el turno)", async () => {
  // Una transacción con vencimiento, como las de verdad (TX_TIMEOUT_SECONDS): el tope sale de "ahora".
  const conVencimiento = () =>
    new TransactionBuilder(new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "100"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.bumpSequence({ bumpTo: "200" }))
      .setTimeout(stellar.TX_TIMEOUT_SECONDS)
      .build();
  const desconocida = { status: rpc.Api.GetTransactionStatus.NOT_FOUND };
  const entro = { status: rpc.Api.GetTransactionStatus.SUCCESS, ledger: 78, returnValue: undefined };
  // El nodo no la encuentra en la primera tanda de sondeos y sí después de la espera.
  const tarde = nodo([{ status: "PENDING" }]);
  const vistas = [];
  tarde.pollTransaction = async (hash, opciones) => {
    vistas.push(opciones?.attempts);
    return vistas.length === 1 ? desconocida : entro;
  };
  const { esperas, sleep } = sinEspera();
  const tx = await sendAndWait(tarde, conVencimiento(), {}, { sleep });
  assert.equal(tx.ledger, 78);
  assert.deepEqual(vistas, [40, 8], "cuarenta sondeos, la espera, y los que hacen falta para ver cerrar otro ledger");
  assert.equal(esperas.length, 1);
  assert.ok(esperas[0] > 50_000 && esperas[0] <= (stellar.TX_TIMEOUT_SECONDS + 5) * 1000, `esperó ${esperas[0]} ms: hasta que la transacción venció`);

  // Si ni después de vencer se sabe de ella, recién ahí es "no se confirmó a tiempo".
  const nunca = nodo([{ status: "PENDING" }], desconocida);
  const segunda = sinEspera();
  await assert.rejects(sendAndWait(nunca, conVencimiento(), {}, { sleep: segunda.sleep }), /no se confirmó a tiempo/);
  assert.equal(segunda.esperas.length, 1);

  // Sin vencimiento no hay nada que esperar: una sola tanda de sondeos.
  const sinVencer = nodo([{ status: "PENDING" }], desconocida);
  const tercera = sinEspera();
  await assert.rejects(sendAndWait(sinVencer, transaccion(), {}, { sleep: tercera.sleep }), /no se confirmó a tiempo/);
  assert.deepEqual([sinVencer.visto.consultas.length, tercera.esperas], [1, []]);
});

test("DUPLICATE sin hash en la respuesta: se usa el de la transacción", async () => {
  const red = nodo([{ status: "DUPLICATE", hash: "" }]);
  const tx = await sendAndWait(red, transaccion(), {}, { sleep: async () => {} });
  assert.equal(tx.hash, HASH);
  assert.deepEqual(red.visto.consultas, [HASH]);
});

test("DUPLICATE y la transacción terminó mal: es el error de la transacción, no de haberla mandado dos veces", async () => {
  const red = nodo([{ status: "DUPLICATE" }], {
    status: rpc.Api.GetTransactionStatus.FAILED,
    resultXdr: { result: { type: "txFailed" } },
    diagnosticEventsXdr: undefined,
  });
  await assert.rejects(sendAndWait(red, transaccion(), {}, { sleep: async () => {} }), (error) => isContractError(error) && /falló en la red/.test(error.message));
});

test("la transacción entró y el contrato la rechazó: el error dice cuál fue el motivo", async () => {
  // Los dos últimos eventos de una de verdad: la segunda de dos puertas que leyeron a la vez el mismo pase, el 27 de
  // diciembre de 2026 en la red de prueba (9780f715793c299f9f2bc46d62bedaead63c964b08d58bf0444a91d9cb717df4).
  const eventos = [
    "AAAAAAAAAAAAAAABKAh4IOJY74Yh+70BejsEf2eypFPn3nt8InCXEGoIjAYAAAACAAAAAAAAAAIAAAAPAAAABWVycm9yAAAAAAAAAgAAAAAAAAAEAAAADgAAADZlc2NhbGF0aW5nIE9rKFNjRXJyb3JUeXBlOjpDb250cmFjdCkgZnJhbWUtZXhpdCB0byBFcnIAAA==",
    "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAAAAEAAAAAQ==",
  ].map((evento) => xdr.DiagnosticEvent.fromXDR(evento, "base64"));
  const red = nodo([{ status: "PENDING" }], { status: rpc.Api.GetTransactionStatus.FAILED, resultXdr: { result: { type: "txFailed" } }, diagnosticEventsXdr: eventos });
  await assert.rejects(sendAndWait(red, transaccion(), {}, { sleep: async () => {} }), (error) => isContractError(error, "AlreadyCheckedIn") && error.code === 4);
});

test("TRY_AGAIN_LATER: espera y vuelve a mandar la misma transacción hasta que la tomen", async () => {
  const red = nodo([{ status: "TRY_AGAIN_LATER" }, { status: "TRY_AGAIN_LATER" }, { status: "PENDING" }]);
  const { esperas, sleep } = sinEspera();
  const rechazadas = [];
  const tx = await sendAndWait(red, transaccion(), { onRejected: () => void rechazadas.push(1) }, { sleep });
  assert.equal(tx.hash, HASH);
  assert.equal(red.visto.envios, 3);
  assert.deepEqual(esperas, SEND_RETRY_DELAYS_MS.slice(0, 2), "las esperas crecen: 1 s, 2 s");
  assert.deepEqual(red.visto.consultas, [HASH]);
  assert.deepEqual(rechazadas, [], "tomada, no se avisa que fue rechazada");
});

test("TRY_AGAIN_LATER sin parar: queda como algo para reintentar después, no como un error de la transacción", async () => {
  const red = nodo([{ status: "TRY_AGAIN_LATER" }]);
  const { esperas, sleep } = sinEspera();
  const rechazadas = [];
  await assert.rejects(
    sendAndWait(red, transaccion(), { onRejected: () => void rechazadas.push(1) }, { sleep }),
    (error) => {
      assert.ok(error instanceof ContractError);
      assert.equal(error.errorName, null, "sin código de contrato: no es permanente");
      assert.match(error.message, /reintent/);
      return true;
    },
  );
  assert.equal(red.visto.envios, SEND_RETRY_DELAYS_MS.length + 1);
  assert.deepEqual(esperas, [...SEND_RETRY_DELAYS_MS]);
  assert.deepEqual(red.visto.consultas, [], "una transacción que el nodo no tomó no se consulta");
  assert.deepEqual(rechazadas, [1], "se avisa una vez que no entró ni va a entrar");
  const total = SEND_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0);
  assert.ok(total < 60_000, `las esperas (${total} ms) caben dentro de lo que vale la transacción (60 s)`);
});

const rechazo = (type) => [{ status: "ERROR", errorResult: { result: { type } } }];

test("ERROR: la red la rechazó, y esa misma no se vuelve a mandar", async () => {
  for (const [type, esViejo] of [["txBadSeq", true], ["txInsufficientFee", false]]) {
    const red = nodo(rechazo(type));
    await assert.rejects(sendAndWait(red, transaccion(), {}, { sleep: async () => {} }), (error) => error instanceof SubmissionRejected && error instanceof StaleSequence === esViejo && error.message.includes(type));
    assert.equal(red.visto.envios, 1);
  }
});

test("con un número de secuencia viejo se arma otra transacción, hasta que el nodo se pone al día", async () => {
  const viejo = () => sendAndWait(nodo(rechazo("txBadSeq")), transaccion(), {}, { sleep: async () => {} });
  const { esperas, sleep } = sinEspera();
  let armadas = 0;
  assert.equal(await withFreshSequence(async () => (++armadas < 3 ? viejo() : "entró"), sleep), "entró");
  assert.deepEqual([armadas, esperas], [3, [1000, 3000]]);
  // Si no se pone al día nunca, se dice que no entró: la reserva de quien se inscribía se puede soltar.
  await assert.rejects(withFreshSequence(viejo, sleep), (error) => error instanceof SubmissionRejected && /txBadSeq/.test(error.message));
});

test("cualquier otro rechazo no se repite", async () => {
  let armadas = 0;
  await assert.rejects(withFreshSequence(async () => { armadas++; throw new ContractError("ya entró", 4); }, async () => {}), /ya entró/);
  assert.equal(armadas, 1);
});

test("si venció sin entrar se arma otra, una sola vez más: ya hubo que esperar un minuto", async () => {
  const vencida = () => { throw new ExpiredTransaction("no entró", null); };
  let armadas = 0;
  assert.equal(await withFreshSequence(async () => (++armadas === 1 ? vencida() : "entró"), async () => {}), "entró");
  assert.equal(armadas, 2);
  armadas = 0;
  // Si la segunda tampoco entra, se dice que no entró: la reserva de quien se inscribía se puede soltar.
  await assert.rejects(withFreshSequence(async () => { armadas++; vencida(); }, async () => {}), (error) => error instanceof SubmissionRejected);
  assert.equal(armadas, 2);
});

test("cada llamada a un contrato ofrece más que el mínimo: con la red llena, el mínimo queda afuera", async (t) => {
  process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
  const antes = globalThis.__rumboRpc;
  t.after(() => { globalThis.__rumboRpc = antes; });
  globalThis.__rumboRpc = { getAccount: async (cuenta) => new Account(cuenta, "100") };
  const contrato = StrKey.encodeContract(Buffer.alloc(32, 7));
  assert.equal(Number((await stellar.buildInvoke(contrato, "attendees", [])).fee), 1_000_000);
});

test("quien manda por un canal o por la patrocinadora no se entera de que el primer número era viejo", async () => {
  process.env.STELLAR_CHANNELS = "0";
  process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
  let armadas = 0;
  const fuentes = new Set();
  const quien = await withSource(async (source) => {
    fuentes.add(source.publicKey());
    if (++armadas === 1) throw new StaleSequence("txBadSeq", null);
    return "la número 9";
  });
  assert.deepEqual([quien, armadas, fuentes.size], ["la número 9", 2, 1]);
});

test("el escáner deja pendiente un registro cuando la red está ocupada, y olvida el hash de la transacción que no entró", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const ana = await paseDePrueba(repo, datos);
  const item = { clientId: "ocupada-1", action: "checkin", passId: ana.pass.id, benefitId: null, scannedAt: new Date().toISOString(), scannerId: "prueba", qr: await qrImpreso(datos.event.id, ana.pass.id) };

  let intento = 0;
  const cadena = {
    checkIn: async (contractId, account, hooks) => {
      intento++;
      await hooks.onSubmitted("h-no-entro");
      if (intento === 1) {
        // lo que hace sendAndWait cuando el nodo no la toma ni después de reintentar
        await hooks.onRejected();
        throw new ContractError("La red está ocupada y no tomó la transacción: reintentá más tarde", null);
      }
      return { hash: "h-entro" };
    },
    redeem: async () => ({ hash: "no" }),
    outcome: async () => "missing",
  };

  const [primero] = await processScanItems(repo, datos.event, GATE_STATION, [item], cadena);
  assert.equal(primero.status, "retry", "se reintenta después, no es un rechazo");
  const fila = (await repo.listCheckInsForPass(ana.pass.id))[0];
  assert.equal(fila.txHash, null, "el hash de la que no entró se olvida");
  assert.equal(fila.synced, false);

  // el próximo intento no espera los 90 segundos de la transacción que nunca entró: manda otra
  const [segundo] = await processScanItems(repo, datos.event, GATE_STATION, [item], cadena);
  assert.equal(segundo.status, "synced");
  assert.equal(segundo.txHash, "h-entro");
  assert.equal(intento, 2);
});

// ---------- La conexión se corta: no se sabe si la transacción entró ----------

const ENTRO = { status: rpc.Api.GetTransactionStatus.SUCCESS, ledger: 80, returnValue: undefined };
const corte = () => {
  throw new Error("se cortó la conexión (de mentira)");
};
/** Una transacción que vence, como las de verdad, y un reloj que avanza con cada espera. */
function conReloj(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const tx = new TransactionBuilder(new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "100"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.bumpSequence({ bumpTo: "200" }))
    .setTimeout(stellar.TX_TIMEOUT_SECONDS)
    .build();
  return { tx, vence: Number(tx.timeBounds.maxTime) * 1000, sleep: async (ms) => t.mock.timers.tick(ms) };
}

test("si se corta la respuesta al mandarla, se manda la misma otra vez y se sigue por su hash", async (t) => {
  const { tx, sleep } = conReloj(t);
  // Llegó a la red y ya entró: la segunda vez el nodo contesta DUPLICATE, o que su número de secuencia ya pasó.
  for (const segunda of [{ status: "DUPLICATE" }, { status: "ERROR", errorResult: { result: { type: "txBadSeq" } } }]) {
    const red = nodo([], ENTRO);
    const mandadas = [];
    red.sendTransaction = async (mandada) => (mandadas.push(mandada), mandadas.length === 1 ? corte() : segunda);
    const final = await sendAndWait(red, tx, { onRejected: () => assert.fail("no se puede decir que no entró") }, { sleep });
    assert.equal(final.ledger, 80, segunda.status);
    assert.deepEqual(mandadas, [tx, tx], "la misma, sin armar otra");
  }
});

test("si se corta la respuesta al preguntar cómo terminó, se vuelve a preguntar", async (t) => {
  const { tx, sleep } = conReloj(t);
  const red = nodo([{ status: "PENDING" }]);
  let veces = 0;
  red.pollTransaction = async () => (++veces < 4 ? corte() : ENTRO);
  assert.equal((await sendAndWait(red, tx, {}, { sleep })).ledger, 80);
  assert.deepEqual([veces, red.visto.envios], [4, 1]);
});

test("con el nodo cortado del todo, la cuenta no se suelta hasta que la transacción venció", async (t) => {
  const { tx, vence, sleep } = conReloj(t);
  const red = nodo([]);
  red.sendTransaction = async () => corte();
  red.pollTransaction = async () => corte();
  const inicio = Date.now();
  await assert.rejects(sendAndWait(red, tx, {}, { sleep }), (error) => /no se confirmó a tiempo/.test(error.message) && /se cortó/.test(error.detail));
  assert.ok(Date.now() > vence, "esperó a que venza");
  assert.ok(Date.now() - inicio < 75_000, "y no mucho más");
});

// El nodo contesta que no la conoce. `ultimo` es la hora del último ledger que vio, y `primero`, la del más viejo que guarda.
const alDia = (ahora) => Math.floor(ahora / 5) * 5; // cierra uno cada cinco segundos
for (const [caso, { ultimo = alDia, primero = (mandada) => mandada - 3600 }, definitivo] of [
  ["el nodo está al día", {}, true],
  ["el nodo está atrasado", { ultimo: (ahora) => alDia(ahora - 30) }, false],
  ["el último ledger que vio el nodo cerró justo cuando vencía, y todavía la podía traer", { ultimo: (ahora, vence) => Math.min(ahora, vence) }, false],
  ["el nodo arrancó después de que se mandó", { primero: (mandada) => mandada + 10 }, false],
]) {
  test(`venció sin aparecer, y ${caso}: ${definitivo ? "es seguro que no entró" : "no se sabe"}`, async (t) => {
    const { tx, vence, sleep } = conReloj(t);
    const mandada = Date.now() / 1000;
    const red = nodo([{ status: "PENDING" }]);
    red.pollTransaction = async (_hash, { attempts }) => {
      t.mock.timers.tick(attempts * 1000); // un sondeo por segundo
      return { status: rpc.Api.GetTransactionStatus.NOT_FOUND, latestLedgerCloseTime: String(ultimo(Date.now() / 1000, vence / 1000)), oldestLedgerCloseTime: String(primero(mandada)) };
    };
    await assert.rejects(sendAndWait(red, tx, {}, { sleep }), (error) => isContractError(error) && error.code === null && error instanceof SubmissionRejected === definitivo);
    assert.ok(Date.now() > vence && Date.now() - vence < 15_000, "se sabe apenas venció");
  });
}

test("si el 504 lo contesta quien está delante del nodo, que después diga ocupado no quiere decir que no entró", async (t) => {
  const original = globalThis.fetch;
  globalThis.__rumboRpc = undefined;
  t.after(() => {
    globalThis.fetch = original;
    globalThis.__rumboRpc = undefined;
  });
  // El nodo la tomó, y la red contesta TRY_AGAIN_LATER a la misma transacción desde que entró (medido en la red de prueba).
  let envios = 0;
  globalThis.fetch = async (_url, init) => {
    const { id, method } = JSON.parse(init.body);
    assert.equal(method, "sendTransaction");
    if (++envios === 1) return new Response("<html>gateway</html>", { status: 504 });
    return Response.json({ jsonrpc: "2.0", id, result: { status: "TRY_AGAIN_LATER", hash: HASH, latestLedger: 1, latestLedgerCloseTime: "1" } });
  };
  const server = stellar.getRpc();
  const red = { sendTransaction: (tx) => server.sendTransaction(tx), pollTransaction: nodo([]).pollTransaction };
  const { esperas, sleep } = sinEspera();
  const final = await sendAndWait(red, transaccion(), { onRejected: () => assert.fail("no se puede decir que no entró") }, { sleep });
  assert.equal(final.hash, HASH);
  assert.deepEqual([envios, esperas], [SEND_RETRY_DELAYS_MS.length + 1, [...SEND_RETRY_DELAYS_MS]], "solo sendAndWait la manda de nuevo");
});

test("una inscripción se da por perdida recién cuando el nodo vio pasar su vencimiento", async (t) => {
  t.after(() => void (globalThis.__rumboRpc = undefined));
  const mandada = Date.parse("2026-12-27T20:00:00Z");
  const { FAILED, NOT_FOUND, SUCCESS } = rpc.Api.GetTransactionStatus;
  for (const [respuesta, perdida] of [
    [{ status: SUCCESS }, false],
    [{ status: FAILED }, true],
    [{ status: NOT_FOUND, latestLedgerCloseTime: String(mandada / 1000 + stellar.TX_TIMEOUT_SECONDS) }, false],
    [{ status: NOT_FOUND, latestLedgerCloseTime: String(mandada / 1000 + stellar.TX_TIMEOUT_SECONDS + 1) }, true],
  ]) {
    globalThis.__rumboRpc = { getTransaction: async (hash) => (assert.equal(hash, HASH), respuesta) };
    assert.equal(await stellar.rumboPass.neverLanded(HASH, new Date(mandada).toISOString()), perdida, JSON.stringify(respuesta));
  }
});

test("si no se pudo anotar lo que se está por mandar, no se manda", async () => {
  let mandada = false;
  const intento = stellar.trackIssuance(async (hooks) => {
    await hooks.onSubmitted(HASH);
    mandada = true;
  }, { onSubmitted: async () => { throw new Error("la base no contestó"); } });
  await assert.rejects(intento, SubmissionRejected);
  assert.equal(mandada, false);
});
