// Lo que hace el celular de quien vota: qué guarda, qué manda y qué no manda nunca. Sin red: los pedidos y la prueba
// son de mentira, salvo la última, que arma una prueba de verdad si están los archivos de public/voto.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR } from "./lib/entorno.mjs";

const { hash2 } = await import("../src/lib/voto/poseidon.ts");
const { treePath } = await import("../src/lib/voto/arbol.ts");
const { commitmentOf, forgetSecrets, getOrCreateSecrets, readLocalVote, saveProgress } = await import("../src/lib/voto/secretos.ts");
const { buildVote, checkedPath } = await import("../src/lib/voto/prueba.ts");
const { castVote, enroll, isUncertain, peopleAfter } = await import("../src/lib/voto/pedidos.ts");
const { downloadFile, prefetchProofFiles } = await import("../src/lib/voto/archivos.ts");
const { MIX_PEOPLE, isMixed, opensAtFrom } = await import("../src/lib/voto/mezcla.ts");
const { insideAnotherApp } = await import("../src/lib/voto/navegador.ts");
const { byVotes, winners } = await import("../src/lib/voto/resultado.ts");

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
  saveProgress(db, "v1", "PASE1", { opensAt: 5 });
  saveProgress(db, "v1", "PASE1", { sent: true });
  assert.deepEqual(readLocalVote(db, "v1", "PASE1"), { voted: false, nullifier, trapdoor, opensAt: 5, sent: true });
  assert.deepEqual(getOrCreateSecrets(db, "v1", "PASE1"), { nullifier, trapdoor }, "lo anotado no cambia los secretos");
  forgetSecrets(db, "v1", "PASE1");
  saveProgress(db, "v1", "PASE1", { sent: true });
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
  assert.equal((await con({ error: "blocked" }, 429)).problem, "blocked");
  assert.equal((await con({ error: "busy" }, 503)).problem, "busy");
});

test("quien se anota apenas entra espera a que su entrada llegue, y no ve un error", async () => {
  const cola = [responder({ error: "not_checked_in", pending: true }, 409), responder({ error: "not_checked_in", pending: true }, 409), responder({ index: 0 })];
  const esperas = [];
  assert.deepEqual(await enroll({ passId: "P", accessKey: "k", ballotId: "v1", secrets: SECRETOS }, async () => cola.shift(), async (ms) => void esperas.push(ms)), { ok: true });
  assert.equal(esperas.length, 2);
});

test("con la fila llena, anotarse se intenta solo antes de avisar", async () => {
  const cola = [responder({ error: "busy" }, 503), responder({ error: "busy" }, 503), responder({ index: 7 })];
  assert.deepEqual(await enroll({ passId: "P", accessKey: "k", ballotId: "v1", secrets: SECRETOS }, async () => cola.shift(), async () => undefined), { ok: true });
});

test("después de anotarse se espera a que haya con quién mezclar el voto, o unos minutos", async () => {
  const lista = (hojas) => peopleAfter("v1", SECRETOS, async () => responder({ leaves: hojas, root: raiz(hojas) }));
  assert.equal(await lista(OTRAS), null, "no está en la lista");
  assert.equal(await lista(HOJAS), 0);
  assert.equal(await lista([...HOJAS, "8", "9"]), 2);
  const [pronto, tarde] = [opensAtFrom(0, () => 0), opensAtFrom(0, () => 1)];
  assert.deepEqual([pronto, tarde], [120_000, 240_000], "entre dos y cuatro minutos, al azar");
  assert.equal(isMixed(pronto, 0, 0), false);
  assert.equal(isMixed(pronto, MIX_PEOPLE - 1, 0), false);
  assert.equal(isMixed(pronto, MIX_PEOPLE, 0), true);
  assert.equal(isMixed(pronto, 0, pronto), true, "si no se anota nadie más, igual se abre");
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

test("con fila se manda otra vez el mismo voto, y si ya estaba contado se dice", async () => {
  const ocupado = () => responder({ error: "busy" }, 503);
  const r = red({ votos: [ocupado(), ocupado(), responder({ error: "already_voted" }, 409)] });
  // Si es este mismo o uno de antes lo sabe la tarjeta, que recuerda si ya había mandado otro.
  assert.equal(await votar(r), "already");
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
});

test("se distingue lo que nunca salió de lo que pudo haber llegado", async () => {
  const sinRed = async () => Promise.reject(new TypeError("sin red"));
  assert.equal(await votar({ fetchImpl: sinRed }), "not_sent", "sin conexión antes de armar nada");
  const falla = red();
  assert.equal(await votar(falla, { prove: async () => Promise.reject({ problem: "failed" }) }), "not_sent");
  assert.equal(falla.mandados().length, 0);
  const r = red();
  const pasos = [];
  const cortada = { fetchImpl: (url, init) => (url.endsWith("/votar") ? sinRed() : r.fetchImpl(url, init)) };
  assert.equal(await votar(cortada, { onStep: (p) => pasos.push(p) }), "general", "se cortó mandándolo");
  assert.deepEqual(pasos, ["sending"]);
  assert.deepEqual(["general", "busy", "not_sent", "download", "invalid"].map(isUncertain), [true, true, false, false, false], "solo con los dos primeros queda fija la opción");
});

test("entre armar el voto y mandarlo hay una espera corta, al azar", async () => {
  const esperas = [];
  assert.equal(await votar(red(), { wait: async (ms) => void esperas.push(ms) }), "ok");
  assert.equal(esperas.length, 1);
  assert.ok(esperas[0] >= 0 && esperas[0] <= 5_000);
});

test("una descarga colgada se corta y se puede probar de nuevo", async () => {
  const colgada = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  // El reloj de AbortSignal.timeout no mantiene vivo al proceso: acá lo mantiene este.
  const vivo = setInterval(() => undefined, 1_000);
  try {
    await assert.rejects(downloadFile("/voto/voto.zkey", colgada, 20), { problem: "download" });
  } finally {
    clearInterval(vivo);
  }
  await assert.rejects(downloadFile("/voto/voto.zkey", async () => new Response("no", { status: 404 })), { problem: "download" });
  assert.deepEqual(await downloadFile("/voto/voto.wasm", async () => new Response(new Uint8Array([1, 2]))), new Uint8Array([1, 2]));
  const pedidos = [];
  await prefetchProofFiles(async (url, init) => {
    pedidos.push([url, init.credentials, init.referrerPolicy]);
    throw new TypeError("sin red");
  });
  assert.deepEqual(pedidos, [["/voto/voto.wasm", "omit", "no-referrer"], ["/voto/voto.zkey", "omit", "no-referrer"]], "bajarlos antes no dice quién es, y si falla no pasa nada");
});

test("se reconoce el navegador que traen otras aplicaciones", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  for (const ua of [`${iphone} Mobile/15E148`, `${iphone} Mobile/15E148 Instagram 350.0`, "Mozilla/5.0 (Linux; Android 14; SM-A15; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36"]) assert.equal(insideAnotherApp(ua), true, ua);
  assert.equal(insideAnotherApp(`${iphone} Mobile/15E148`, true), false, "la credencial en la pantalla de inicio no es otra aplicación");
  for (const ua of [`${iphone} Version/18.1 Mobile/15E148 Safari/604.1`, `${iphone} CriOS/131.0 Mobile/15E148 Safari/604.1`, "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"]) assert.equal(insideAnotherApp(ua), false, ua);
});

test("el resultado va de la más votada a la menos votada, y dice quién ganó o quiénes empatan", () => {
  const opciones = [["Quinua", 2], ["Selva", 0], ["Cóndores", 3], ["Wayra", 2]].map(([label, votes]) => ({ label, votes }));
  assert.deepEqual(byVotes(opciones).map((o) => o.label), ["Cóndores", "Quinua", "Wayra", "Selva"]);
  assert.equal(opciones[0].label, "Quinua", "la lista original no se toca: su orden es el del registro");
  assert.deepEqual(winners(opciones).map((o) => o.label), ["Cóndores"]);
  assert.deepEqual(winners(opciones.filter((o) => o.votes !== 3)).map((o) => o.label), ["Quinua", "Wayra"]);
  assert.deepEqual(winners([{ label: "a", votes: 0 }]), []);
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
