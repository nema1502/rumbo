// Lo que hace el celular de quien vota: qué guarda, qué manda y qué no manda nunca. Sin red: los pedidos y la prueba
// son de mentira, salvo la última, que arma una prueba de verdad si están los archivos de public/voto.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR } from "./lib/entorno.mjs";

const { hash2 } = await import("../src/lib/voto/poseidon.ts");
const { treePath } = await import("../src/lib/voto/arbol.ts");
const { commitmentOf, forgetSecrets, getOrCreateSecrets, readLocalVote } = await import("../src/lib/voto/secretos.ts");
const { buildVote, checkedPath } = await import("../src/lib/voto/prueba.ts");
const { castVote, enroll } = await import("../src/lib/voto/pedidos.ts");

function almacen() {
  const datos = new Map();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v) };
}
const responder = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const SECRETOS = { nullifier: "111", trapdoor: "222" };
const OTRAS = ["5", "6", "7"];
const HOJAS = [...OTRAS, commitmentOf(SECRETOS)];
const raiz = (hojas) => String(treePath(hojas.map(BigInt), 0).root);
const VOTACION = { id: "v1", status: "open", minEnrolled: 3, pollId: "99", root: raiz(HOJAS), enrolled: 4 };
const VOTO = { root: VOTACION.root, nullifierHash: "1234", choice: 1, proof: { a: "aa", b: "bb", c: "cc" } };

test("los secretos se guardan antes de usarse, son los mismos al repetir y no se mezclan entre credenciales", () => {
  const db = almacen();
  const primeros = getOrCreateSecrets(db, "v1", "PASE1");
  assert.deepEqual(getOrCreateSecrets(db, "v1", "PASE1"), primeros);
  assert.notDeepEqual(getOrCreateSecrets(db, "v1", "PASE2"), primeros);
  assert.notDeepEqual(getOrCreateSecrets(db, "v2", "PASE1"), primeros);
  assert.deepEqual(readLocalVote(db, "v1", "PASE1"), { voted: false, ...primeros });
});

test("si el navegador no guarda, no hay secretos: nadie se anota con algo que se va a perder", () => {
  assert.throws(() => getOrCreateSecrets({ getItem: () => null, setItem: () => undefined }, "v1", "PASE1"));
  assert.throws(() => getOrCreateSecrets({ getItem: () => null, setItem: () => { throw new Error("quota"); } }, "v1", "PASE1"));
});

test("después de votar no queda nada con qué buscar el voto: ni los secretos ni la opción", () => {
  const db = almacen();
  const { nullifier, trapdoor } = getOrCreateSecrets(db, "v1", "PASE1");
  forgetSecrets(db, "v1", "PASE1");
  assert.deepEqual([...db.datos.values()], ['{"voted":true}']);
  assert.ok(![...db.datos.entries()].flat().some((x) => x.includes(nullifier) || x.includes(trapdoor)));
  assert.throws(() => getOrCreateSecrets(db, "v1", "PASE1"));
});

test("al anotarse viaja el compromiso y nunca los secretos", async () => {
  const pedidos = [];
  const red = async (url, init) => (pedidos.push([url, init]), responder({ index: 3 }));
  assert.deepEqual(await enroll({ passId: "PASE1", accessKey: "clave", ballotId: "v1", secrets: SECRETOS }, red), { ok: true });
  assert.equal(pedidos[0][0], "/api/pase/PASE1/votacion?k=clave");
  assert.deepEqual(JSON.parse(pedidos[0][1].body), { ballotId: "v1", commitment: String(hash2(111n, 222n)) });
});

test("cada motivo para no anotarse llega con su nombre", async () => {
  const con = (body, status = 409) => enroll({ passId: "P", accessKey: "k", ballotId: "v1", secrets: SECRETOS }, async () => responder(body, status), async () => undefined);
  assert.equal((await con({ error: "not_checked_in", pending: false })).problem, "not_checked_in");
  assert.equal((await con({ error: "not_checked_in", pending: true })).problem, "pending");
  assert.equal((await con({ error: "already_enrolled" })).problem, "other_device");
  assert.deepEqual(await con({ error: "sign_required", authEntry: "AAAA", validUntilLedger: 9 }), { ok: false, problem: "sign_required", authEntry: "AAAA", validUntilLedger: 9 });
  assert.equal((await con({ error: "otra cosa" }, 500)).problem, "general");
});

test("quien se anota apenas entra espera a que su entrada llegue, y no ve un error", async () => {
  const cola = [responder({ error: "not_checked_in", pending: true }, 409), responder({ error: "not_checked_in", pending: true }, 409), responder({ index: 0 })];
  const esperas = [];
  assert.deepEqual(await enroll({ passId: "P", accessKey: "k", ballotId: "v1", secrets: SECRETOS }, async () => cola.shift(), async (ms) => void esperas.push(ms)), { ok: true });
  assert.equal(esperas.length, 2);
});

/** Una red de mentira: contesta la votación, la lista y los votos con lo que se le pase. */
function red({ votacion = VOTACION, hojas = HOJAS, votos = [responder({ txHash: "x", explorerUrl: "y" })] } = {}) {
  const pedidos = [];
  const cola = [...votos];
  const fetchImpl = async (url, init) => {
    pedidos.push({ url, init });
    if (url.endsWith("/hojas")) return responder({ leaves: hojas, root: raiz(hojas) });
    if (url.endsWith("/votar")) return cola.shift();
    return responder(votacion);
  };
  return { pedidos, fetchImpl, mandados: () => pedidos.filter((p) => p.url.endsWith("/votar")) };
}
const votar = (r, extra = {}) => castVote({ ballotId: "v1", secrets: SECRETOS, choice: 1, onStep: () => undefined, prove: async () => VOTO, fetchImpl: r.fetchImpl, wait: async () => undefined, ...extra });

test("ningún pedido del voto dice quién es: sin cookies, sin la página de origen y sin datos de más", async () => {
  const r = red();
  // Aunque la prueba trajera algo de más, no sale del navegador.
  assert.equal(await votar(r, { prove: async () => ({ ...VOTO, nullifier: "111", passId: "PASE1" }) }), "ok");
  assert.deepEqual(r.pedidos.map((p) => p.url), ["/api/votacion/v1", "/api/votacion/v1/hojas", "/api/votacion/v1/votar"]);
  for (const { init } of r.pedidos) {
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
  }
  assert.deepEqual(JSON.parse(r.mandados()[0].init.body), VOTO);
  assert.deepEqual(Object.keys(r.mandados()[0].init.headers), ["content-type"]);
});

test("con menos gente que el mínimo en la lista no se vota, diga lo que diga el servidor", async () => {
  const r = red({ votacion: { ...VOTACION, minEnrolled: 5, enrolled: 50 } });
  assert.equal(await votar(r), "too_few");
  assert.equal(r.mandados().length, 0);
});

test("con fila se manda otra vez el mismo voto, y si ya estaba contado es que llegó", async () => {
  const ocupado = () => responder({ error: "busy" }, 503);
  const r = red({ votos: [ocupado(), ocupado(), responder({ error: "already_voted" }, 409)] });
  assert.equal(await votar(r), "ok");
  assert.equal(new Set(r.mandados().map((p) => p.init.body)).size, 1);
  assert.equal(await votar(red({ votos: [ocupado(), ocupado(), ocupado(), ocupado()] })), "busy");
});

test("si la lista cambió, la prueba se arma de nuevo con la lista fresca", async () => {
  let pruebas = 0;
  const r = red({ votos: [responder({ error: "stale_root" }, 409), responder({ txHash: "x" })] });
  assert.equal(await votar(r, { prove: async () => (pruebas++, VOTO) }), "ok");
  assert.equal(pruebas, 2);
});

test("cerrada, inválida o sin conexión: cada una con su motivo y sin repetir de más", async () => {
  assert.equal(await votar(red({ votacion: { ...VOTACION, status: "closed" } })), "closed");
  assert.equal(await votar(red({ votos: [responder({ error: "invalid" }, 400)] })), "invalid");
  assert.equal(await votar(red(), { prove: async () => Promise.reject({ problem: "download" }) }), "download");
  assert.equal(await votar(red(), { prove: async () => Promise.reject({ problem: "not_in_list" }) }), "not_in_list");
  assert.equal(await votar({ fetchImpl: async () => Promise.reject(new TypeError("sin red")) }), "general");
});

test("la lista se compara con la raíz antes de armar nada", () => {
  const { sides, siblings } = checkedPath({ ...SECRETOS, leaves: HOJAS, root: VOTACION.root });
  assert.deepEqual([sides.length, siblings.length], [10, 10]);
  assert.throws(() => checkedPath({ ...SECRETOS, leaves: [...HOJAS].reverse(), root: VOTACION.root }), { problem: "stale_list" });
  assert.throws(() => checkedPath({ ...SECRETOS, leaves: OTRAS, root: raiz(OTRAS) }), { problem: "not_in_list" });
});

const archivo = (nombre) => join(process.env.RUMBO_VOTO_DIR ?? join(APP_DIR, "public", "voto"), nombre);
const hayArchivos = ["voto.wasm", "voto.zkey", "verification_key.json"].every((n) => existsSync(archivo(n)));

test("una prueba de verdad: vale para esa opción y para ninguna otra", { skip: !hayArchivos && "faltan los archivos de public/voto" }, async () => {
  const { groth16 } = await import("snarkjs");
  const leer = (n) => new Uint8Array(readFileSync(archivo(n)));
  let entera;
  const prover = { fullProve: async (...args) => (entera = await groth16.fullProve(...args)) };
  const voto = await buildVote(prover, leer("voto.wasm"), leer("voto.zkey"), { ...SECRETOS, leaves: HOJAS, root: VOTACION.root, pollId: "99", choice: 1 });
  assert.equal(voto.nullifierHash, String(hash2(111n, 99n)));
  assert.match(voto.proof.a + voto.proof.b + voto.proof.c, /^[0-9a-f]{768}$/);
  const clave = JSON.parse(readFileSync(archivo("verification_key.json"), "utf8"));
  const señales = [voto.root, voto.nullifierHash, "99", "1"];
  try {
    assert.equal(await groth16.verify(clave, señales, entera.proof), true);
    assert.equal(await groth16.verify(clave, [...señales.slice(0, 3), "2"], entera.proof), false);
  } finally {
    // Comprobar abre hilos que nadie cierra: sin esto, el proceso de la prueba no termina.
    await globalThis.curve_bls12381?.terminate();
  }
});
