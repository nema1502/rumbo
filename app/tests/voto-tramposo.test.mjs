// Un servidor de Rumbo tramposo, sin cambiar la página: quiere saber qué votó alguien, o perder su voto sin que se note.
// Cada prueba es una trampa que en algún momento funcionó. Las de la lista inventada, la raíz, el contrato cambiado, el
// 200 sin mandar nada y el nodo caído están en voto-navegador.test.mjs.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import { Address, Keypair, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { NODO } from "./lib/nodo-de-mentira.mjs";
import { CONTRATO, HOJAS, LLEGA, NUMERO, OTRAS, OTRO_CONTRATO, SECRETOS, VOTACION, anotarse, publicado, raiz, red, responder, votar } from "./lib/servidor-de-mentira.mjs";

const { authorizesEnroll, chainBallot, checkEnrollEntry, isContract } = await import("../src/lib/voto/nodo.ts");
const { confirmVote, enroll, fetchBallot, peopleAfter } = await import("../src/lib/voto/pedidos.ts");
const { ContractChanged, commitmentOf, forgetSecrets, getOrCreateSecrets, readLocalVote, saveProgress, waitingBallots } = await import("../src/lib/voto/secretos.ts");
const { PROOF_FILES, downloadFile } = await import("../src/lib/voto/archivos.ts");
const { MIX_PEOPLE, isMixed, opensAtFrom } = await import("../src/lib/voto/mezcla.ts");
const { buildVote } = await import("../src/lib/voto/prueba.ts");

function almacen() {
  const datos = new Map();
  return { get length() { return datos.size; }, key: (i) => [...datos.keys()][i] ?? null, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

// ---------- Saber de quién es el voto ----------

test("un id de votación para cada persona no le pone nombre al voto: se vota por la dirección del contrato", async () => {
  // El servidor le dio a Ana el id "v1-ana", que es la misma votación que la de todos. El voto no lo menciona.
  const r = red({ votacion: { ...VOTACION, id: "v1-ana" } });
  assert.equal(await votar(r), "ok");
  await peopleAfter(CONTRATO, SECRETOS, undefined, r.fetchImpl);
  assert.deepEqual([...new Set(r.pedidos.filter((p) => p.url !== NODO).map((p) => p.url.split("/")[3]))], [CONTRATO]);
});

test("una dirección para cada persona tampoco: cada contrato tiene una sola", async () => {
  const cola = (fin) => CONTRATO.slice(0, -fin.length) + fin;
  const alias = [cola("AA"), cola("BB"), `CB${CONTRATO.slice(2)}`, `${CONTRATO}?ana`, CONTRATO.toLowerCase()];
  for (const otra of alias) {
    assert.equal(StrKey.isValidContract(otra), false);
    assert.equal(isContract(otra), false, otra);
    await assert.rejects(chainBallot(otra, red().fetchImpl));
    assert.throws(() => getOrCreateSecrets(almacen(), "v1", "PASE1", otra), ContractChanged, "ni se guarda al anotarse");
  }
  for (let i = 0; i < 50; i++) assert.equal(isContract(StrKey.encodeContract(randomBytes(32))), true);
});

/**
 * Una llave que calla todo menos de qué lado viene cada piso del árbol, que es el lugar en la lista de quien vota.
 * Devuelve también lo que hace falta para leerlo.
 */
function llaveMarcada(original) {
  const llave = Buffer.from(original);
  const secciones = {};
  for (let at = 12; at < llave.length; ) {
    const largo = Number(llave.readBigUInt64LE(at + 4));
    secciones[llave.readUInt32LE(at)] = [at + 12, largo];
    at += 12 + largo;
  }
  const borrar = (desde, largo) => llave.fill(0, desde, desde + largo);
  const puntos = secciones[2][0] + 4 + 48 + 4 + 32 + 12;
  borrar(puntos, 96 + 96 + 192); // alfa y beta
  for (const n of [5, 6, 7, 9]) borrar(...secciones[n]);
  // De los datos secretos quedan solo los diez "lados", que van después de los dos números de la persona.
  const [desde, largo] = secciones[8];
  const lados = Buffer.from(llave.subarray(desde + 96 * 2, desde + 96 * 12));
  borrar(desde, largo);
  lados.copy(llave, desde + 96 * 2);
  return { llave: new Uint8Array(llave), lados: Array.from({ length: 10 }, (_, i) => new Uint8Array(lados.subarray(96 * i, 96 * (i + 1)))), delta: new Uint8Array(llave.subarray(puntos + 672, puntos + 864)) };
}

test("con otra llave el voto diría en qué lugar de la lista está quien vota, y por eso no se usa ningún archivo que no sea el publicado", async () => {
  const { llave, lados, delta } = llaveMarcada(publicado("voto.zkey"));
  const lista = ["5", "6", "7", "8", "9", commitmentOf(SECRETOS), "10"];
  const { groth16 } = await import("snarkjs");
  let prueba;
  const prover = { fullProve: async (...args) => ((prueba = await groth16.fullProve(...args)), prueba) };
  await buildVote(prover, publicado("voto.wasm"), llave, { ...SECRETOS, leaves: lista, root: raiz(lista), pollId: "99", choice: 1 });
  // Lo que haría el servidor con ese voto: probar un lugar tras otro hasta que la cuenta cierre.
  const { getCurveFromName } = createRequire(import.meta.resolve("snarkjs"))("ffjavascript");
  const curva = await getCurveFromName("bls12381", { singleThread: true });
  const { G1, G2 } = curva;
  const [a, b, c] = [G1.fromObject(prueba.proof.pi_a.map(BigInt)), G2.fromObject(prueba.proof.pi_b.map((x) => x.map(BigInt))), G1.fromObject(prueba.proof.pi_c.map(BigInt))];
  const cierran = [];
  for (let lugar = 0; lugar < lista.length; lugar++) {
    const suma = lados.reduce((total, punto, i) => ((lugar >> i) & 1 ? G1.add(total, punto) : total), G1.zero);
    if (await curva.pairingEq(G1.neg(a), b, G1.add(c, G1.neg(suma)), delta)) cierran.push(lugar);
  }
  await curva.terminate();
  assert.deepEqual(cierran, [5], "la trampa funciona: se sabe que votó la sexta persona de la lista");

  const [wasm, zkey] = PROOF_FILES;
  await assert.rejects(downloadFile(zkey, async () => new Response(llave)), { problem: "download" });
  await assert.rejects(downloadFile(wasm, async () => new Response(publicado("voto.zkey"))), { problem: "download" });
  // Si lo cambiado es la copia que guardaba el navegador (la llave de antes), se pide de nuevo.
  const pedidos = [];
  const guardada = async (_url, { cache }) => (pedidos.push(cache), new Response(cache === "reload" ? publicado("voto.zkey") : llave));
  assert.deepEqual(await downloadFile(zkey, guardada), publicado("voto.zkey"));
  assert.deepEqual(pedidos, ["default", "reload"]);
});

test("las huellas que espera el celular son las de los archivos publicados", () => {
  for (const { path, sha256 } of PROOF_FILES) {
    assert.equal(createHash("sha256").update(publicado(path.replace("/voto/", ""))).digest("hex"), sha256, `si cambió la llave, cambiá la huella en src/lib/voto/archivos.ts: ${path}`);
  }
});

// ---------- Votar en lugar de alguien ----------

const [CUENTA, OTRA_CUENTA] = [Keypair.random().publicKey(), Keypair.random().publicKey()];
const PASE = StrKey.encodeContract(randomBytes(32));
const direccion = (id) => new Address(id).toScVal();
const llamada = (contrato, funcion, args, colgadas = []) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(contrato).toScAddress(), functionName: funcion, args })),
    subInvocations: colgadas,
  });
const anotacion = ({ contrato = CONTRATO, funcion = "enroll", cuenta = CUENTA, compromiso = commitmentOf(SECRETOS), colgadas } = {}) =>
  llamada(contrato, funcion, [direccion(PASE), direccion(cuenta), nativeToScVal(BigInt(compromiso), { type: "u256" })], colgadas);
/** Un permiso para firmar, como lo devuelve la red al simular. */
const permiso = (rootInvocation, cuenta = CUENTA) =>
  new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: new Address(cuenta).toScAddress(), nonce: randomBytes(8).readBigInt64BE(), signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() })),
    rootInvocation,
  }).toXdr("base64");

test("la cuenta propia firma solo el permiso para anotarse con su compromiso, y ningún otro", async () => {
  const revisar = (entry, cuenta = CUENTA) => checkEnrollEntry(entry, CONTRATO, cuenta, commitmentOf(SECRETOS));
  assert.equal(revisar(permiso(anotacion())), "ok");
  assert.equal(revisar(permiso(anotacion()), OTRA_CUENTA), "other_account", "entró con otra cuenta: eso no es una trampa");
  const pago = llamada(OTRO_CONTRATO, "transfer", [direccion(CUENTA), direccion(OTRA_CUENTA), nativeToScVal(500n, { type: "i128" })]);
  const trampas = {
    "el compromiso del servidor": permiso(anotacion({ compromiso: "123" })),
    "otra votación": permiso(anotacion({ contrato: OTRO_CONTRATO })),
    "otra función": permiso(anotacion({ funcion: "enrolk" })),
    "anotar a otra cuenta": permiso(anotacion({ cuenta: OTRA_CUENTA })),
    "un pago": permiso(pago),
    "un pago colgado de la anotación": permiso(anotacion({ colgadas: [pago] })),
    "la anotación colgada de un pago": permiso(llamada(OTRO_CONTRATO, "transfer", [], [anotacion()])),
    "algo de más al final": Buffer.concat([Buffer.from(permiso(anotacion()), "base64"), Buffer.alloc(4)]).toString("base64"),
    "algo cortado": permiso(anotacion()).slice(0, 80),
    "algo que no es un permiso": "no es",
    "nada": "",
  };
  for (const [cual, entry] of Object.entries(trampas)) {
    assert.equal(revisar(entry), "changed", cual);
    const r = red({ anotar: [() => responder({ error: "sign_required", authEntry: entry, validUntilLedger: 9 }, 409)] });
    const result = await anotarse(r, { account: CUENTA });
    assert.equal(result.ok, false);
    assert.equal(result.sign, undefined, `no llega a la cuenta: ${cual}`);
  }
  const bueno = permiso(anotacion());
  const pedir = () => red({ anotar: [() => responder({ error: "sign_required", authEntry: bueno, validUntilLedger: 9 }, 409)] });
  assert.deepEqual(await anotarse(pedir(), { account: CUENTA }), { ok: false, problem: "sign_required", sign: { authEntry: bueno, validUntilLedger: 9 } });
  assert.deepEqual(await anotarse(pedir(), { account: OTRA_CUENTA }), { ok: false, problem: "signature_invalid" });
});

test("el permiso de la inscripción al evento no puede llevar escondida la anotación en una votación", () => {
  const cobro = llamada(OTRO_CONTRATO, "transfer", [direccion(CUENTA), direccion(OTRA_CUENTA), nativeToScVal(5n, { type: "i128" })]);
  for (const inscripcion of ["register", "buy"]) assert.equal(authorizesEnroll(permiso(llamada(PASE, inscripcion, [direccion(CUENTA)], [cobro]))), false);
  assert.equal(authorizesEnroll(permiso(anotacion())), true);
  assert.equal(authorizesEnroll(permiso(llamada(PASE, "register", [direccion(CUENTA)], [cobro, anotacion()]))), true);
  assert.equal(authorizesEnroll("no es base64 !"), true, "lo que no se entiende no se firma");
});

// ---------- Perder el voto sin que se note ----------

test("decir que quedó anotada sin anotarla se descubre en el momento, y no cuando ya cerró", async () => {
  assert.deepEqual(await anotarse(red({ nodo: { hojas: OTRAS } })), { ok: false, problem: "mismatch" });
  // El nodo puede tardar unos segundos en mostrarla: se mira unas veces.
  const r = red({ nodo: { hojas: OTRAS } });
  let miradas = 0;
  const wait = async () => void (++miradas === 2 && (r.estado.hojas = HOJAS));
  assert.deepEqual(await enroll({ passId: "P", accessKey: "k", ballotId: "v1", contractId: CONTRATO, secrets: SECRETOS }, r.fetchImpl, wait), { ok: true });
  assert.deepEqual(await anotarse(red({ nodo: { caido: true } })), { ok: true }, "si la red no contesta se sigue: al votar se lee otra vez");
});

test("decir que todavía falta gente no la deja esperando hasta que cierre", async () => {
  const corta = { leaves: [commitmentOf(SECRETOS)], root: "0" };
  const mirar = (opensAt, extra = {}) => peopleAfter(CONTRATO, SECRETOS, opensAt, red({ lista: corta, nodo: { hojas: [...HOJAS, "8"] }, ...extra }).fetchImpl, 1_000);
  assert.deepEqual(await mirar(5_000), { after: 0 }, "mientras dura la espera alcanza con lo que dice");
  const pasada = await mirar(500);
  assert.deepEqual([pasada.after, pasada.chain.enrolled, pasada.chain.minEnrolled], [1, 5, 3], "después, los números son los de la red");
  // Y si dice que no está en la lista, o que hay gente de sobra, también se mira.
  assert.equal((await mirar(5_000, { lista: { leaves: OTRAS, root: "0" } })).after, 1);
  assert.equal((await mirar(5_000, { lista: { leaves: [...corta.leaves, ...Array(MIX_PEOPLE).fill("9")], root: "0" }, nodo: { hojas: OTRAS } })).after, null);
});

test("decir que cerró cuando sigue abierta se nota: vale lo que dice la red", async () => {
  const mirar = (nodo) => confirmVote(CONTRATO, SECRETOS, red({ votacion: { ...VOTACION, status: "closed" }, nodo }).fetchImpl, async () => undefined);
  assert.equal(await mirar({}), "open", "la tarjeta avisa que no coincide y no borra nada");
  assert.equal(await mirar({ cerrada: true }), "closed");
  assert.equal(await mirar({ cerrada: true, votos: new Set([NUMERO]) }), "counted");
  await assert.rejects(mirar({ caido: true }), "sin la red no se da por cerrada");
});

test("cambiar el orden o los nombres de las opciones entre que se muestran y se vota frena el voto", async () => {
  const con = (...labels) => ({ ...VOTACION, options: labels.map((label) => ({ label })) });
  for (const votacion of [con("Wayra", "Quinua"), con("Quinua", "Selva"), con("Quinua"), con("Quinua", "Wayra", "Selva")]) {
    const r = red({ votacion });
    assert.equal(await votar(r), "mismatch");
    assert.equal(r.mandados().length, 0);
  }
});

test("no contestar nunca no deja el voto en el aire: todo lo que se le pide tiene un tope", async () => {
  const r = red();
  assert.deepEqual(await anotarse(r), { ok: true });
  assert.equal(await votar(r), "ok");
  assert.deepEqual(r.pedidos.filter((p) => !(p.init.signal instanceof AbortSignal)).map((p) => p.url), []);
  // Pasado el tope, el pedido se corta como si se fuera la señal, y se mira en la red.
  assert.equal(await votar(red({ votos: [() => Promise.reject(new DOMException("tarde", "TimeoutError"))] })), "general");
  assert.equal(await votar(red({ votos: [(estado) => (LLEGA(estado), Promise.reject(new DOMException("tarde", "TimeoutError")))] })), "already");
});

test("una respuesta a medias no rompe la credencial ni saca un voto", async () => {
  for (const votacion of [{}, null, { ...VOTACION, options: undefined }, { ...VOTACION, options: "dos" }]) {
    const r = red({ votacion });
    await assert.rejects(fetchBallot(CONTRATO, r.fetchImpl));
    assert.equal(await votar(r), "not_sent");
    assert.equal(r.mandados().length, 0);
  }
  for (const lista of [{}, null, { leaves: null, root: "1" }, { leaves: HOJAS }]) {
    const r = red({ lista });
    assert.ok(["not_sent", "mismatch"].includes(await votar(r)), JSON.stringify(lista));
    assert.equal(r.mandados().length, 0);
  }
});

test("dejar de nombrar la votación en la que se anotó, o poner otra parecida en su lugar, no la hace desaparecer", () => {
  const db = almacen();
  const anotar = (id, pase, contrato = CONTRATO) => {
    getOrCreateSecrets(db, id, pase, contrato);
    saveProgress(db, id, pase, { opensAt: 5, question: "¿Qué proyecto te gustó más?" });
  };
  anotar("v1", "PASE1");
  anotar("v1", "OTRO.PASE1X");
  getOrCreateSecrets(db, "v3", "PASE1", CONTRATO); // empezó y no llegó a anotarse
  db.setItem("otra cosa.PASE1", "{}");
  assert.deepEqual(waitingBallots(db, "PASE1"), [{ id: "v1", question: "¿Qué proyecto te gustó más?" }]);
  anotar("v2", "PASE1", OTRO_CONTRATO);
  assert.deepEqual(waitingBallots(db, "PASE1").map((b) => b.id), ["v1", "v2"], "se ven las dos");
  forgetSecrets(db, "v1", "PASE1");
  assert.deepEqual(waitingBallots(db, "PASE1").map((b) => b.id), ["v2"]);
  assert.equal(readLocalVote(db, "v1", "PASE1").contractId, CONTRATO, "después de votar todavía se puede comparar en cuál votó");
});

test("si salieron dos votos con una recarga en el medio, queda anotado: el servidor pudo mandar cualquiera", () => {
  const db = almacen();
  getOrCreateSecrets(db, "v1", "PASE1", CONTRATO);
  saveProgress(db, "v1", "PASE1", { sent: true });
  assert.equal(readLocalVote(db, "v1", "PASE1").twice, undefined);
  saveProgress(db, "v1", "PASE1", { sent: true, twice: true });
  assert.equal(readLocalVote(db, "v1", "PASE1").twice, true);
});

// ---------- Lo que el celular solo no puede notar ----------
// Están en los límites de contracts/rumbo-vote/README.md. Si alguna de estas falla, ese límite dejó de ser cierto.

test("límite: una votación armada para una sola persona se ve igual que la de todos, y por eso se muestra su dirección", async () => {
  // El servidor abre otra con la misma pregunta, y completa el mínimo con cuentas suyas. Todo coincide con la red.
  const suyas = [commitmentOf(SECRETOS), "51", "52", "53"];
  const r = red({ votacion: { ...VOTACION, contractId: OTRO_CONTRATO, root: raiz(suyas) }, hojas: suyas, nodo: { contratos: [CONTRATO, OTRO_CONTRATO] } });
  assert.deepEqual(await anotarse(r, { contractId: OTRO_CONTRATO }), { ok: true });
  const pedidas = [];
  assert.equal(await votar(r, { contractId: OTRO_CONTRATO, prove: async (p) => (pedidas.push(p), { root: p.root, nullifierHash: NUMERO, choice: 1, proof: { a: "", b: "", c: "" } }) }), "ok");
  assert.equal(pedidas[0].leaves.length, 4);
  const db = almacen();
  getOrCreateSecrets(db, "v1", "PASE1", OTRO_CONTRATO);
  assert.notEqual(readLocalVote(db, "v1", "PASE1").contractId, CONTRATO, "lo que la delata es comparar la dirección con otra persona");
});

test("límite: si el servidor anota de a una persona y con minutos en el medio, cada voto sale con la lista que termina en ella", async () => {
  const opensAt = opensAtFrom(0);
  const r = red();
  const { after } = await peopleAfter(CONTRATO, SECRETOS, opensAt, r.fetchImpl, opensAt);
  assert.equal(after, 0);
  assert.equal(isMixed(opensAt, after, opensAt), true, "la espera se cumple igual");
  const pedidas = [];
  await votar(r, { prove: async (p) => (pedidas.push(p), Promise.reject({ problem: "failed" })) });
  assert.equal(pedidas[0].leaves.at(-1), commitmentOf(SECRETOS));
});
