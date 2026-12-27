// Un servidor de Rumbo de mentira, con un nodo de Stellar al lado, para las pruebas del celular de quien vota. Cada uno
// dice lo que se le pase, así que el servidor puede mentir en lo que haga falta.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_DIR } from "./entorno.mjs";
import { NODO, contratoDeMentira, nodoDeMentira } from "./nodo-de-mentira.mjs";

const { hash2 } = await import("../../src/lib/voto/poseidon.ts");
const { treePath } = await import("../../src/lib/voto/arbol.ts");
const { commitmentOf } = await import("../../src/lib/voto/secretos.ts");
const { castVote, enroll } = await import("../../src/lib/voto/pedidos.ts");

export const responder = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
export const SECRETOS = { nullifier: "111", trapdoor: "222" };
export const OTRAS = ["5", "6", "7"];
export const HOJAS = [...OTRAS, commitmentOf(SECRETOS)];
export const raiz = (hojas) => String(treePath(hojas.map(BigInt), 0).root);
export const [CONTRATO, OTRO_CONTRATO] = [contratoDeMentira(1), contratoDeMentira(2)];
export const VOTACION = { id: "v1", status: "open", minEnrolled: 3, pollId: "99", root: raiz(HOJAS), enrolled: 4, contractId: CONTRATO, options: [{ label: "Quinua" }, { label: "Wayra" }] };
export const NUMERO = String(hash2(111n, 99n));
export const VOTO = { root: VOTACION.root, nullifierHash: NUMERO, choice: 1, proof: { a: "aa", b: "bb", c: "cc" } };

/** El servidor mandó el voto: la red lo cuenta y él contesta que sí. */
export const LLEGA = (estado) => (estado.votos.add(NUMERO), responder({ txHash: "x", explorerUrl: "y" }));
/**
 * El servidor de Rumbo y un nodo de Stellar, los dos de mentira. Cada uno dice lo que se le pase: si no se dice otra
 * cosa, los dos cuentan lo mismo. En `votos` va lo que contesta el servidor a cada voto, en orden, y en `anotar` lo que
 * contesta a quien se anota.
 */
export function red({ votacion = VOTACION, hojas = HOJAS, lista = { leaves: hojas, root: raiz(hojas) }, votos = [LLEGA], anotar = [() => responder({ index: 3 })], nodo = {} } = {}) {
  const pedidos = [];
  const [cola, colaAnotar] = [[...votos], [...anotar]];
  const estado = { contratos: [CONTRATO], pollId: "99", minEnrolled: 3, hojas, cerrada: false, votos: new Set(), caido: false, ...nodo };
  const contestar = nodoDeMentira(estado, raiz);
  const fetchImpl = async (url, init) => {
    pedidos.push({ url, init });
    if (url === NODO) return contestar(init);
    if (url.startsWith("/api/pase/")) return colaAnotar.shift()(estado);
    if (url.endsWith("/hojas")) return responder(lista);
    if (url.endsWith("/votar")) {
      const respuesta = cola.shift();
      return typeof respuesta === "function" ? respuesta(estado) : respuesta;
    }
    return responder(votacion);
  };
  return { pedidos, estado, fetchImpl, mandados: () => pedidos.filter((p) => p.url.endsWith("/votar")) };
}
export const votar = (r, extra = {}) => castVote({ contractId: CONTRATO, secrets: SECRETOS, choice: 1, options: VOTACION.options.map((o) => o.label), onStep: () => undefined, prove: async () => VOTO, fetchImpl: r.fetchImpl, wait: async () => undefined, ...extra });
/** Anota a la persona de los secretos de siempre. */
export const anotarse = (r, extra = {}) => enroll({ passId: "PASE1", accessKey: "clave", ballotId: "v1", contractId: CONTRATO, secrets: SECRETOS, ...extra }, r.fetchImpl, async () => undefined);

/** Un archivo de los que usa la prueba de verdad, como está publicado. */
export const publicado = (nombre) => new Uint8Array(readFileSync(join(APP_DIR, "public", "voto", nombre)));
