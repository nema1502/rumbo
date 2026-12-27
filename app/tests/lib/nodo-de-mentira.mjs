// Un nodo de Stellar de mentira para las pruebas del voto. Lee los pedidos y escribe las respuestas con el SDK, así que
// de paso comprueba que lo que el celular arma a mano (src/lib/voto/nodo.ts) es lo que entiende la red.
import { Address, StrKey, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { NODE_URL } from "../../src/lib/voto/nodo.ts";

export const NODO = NODE_URL;
export const contratoDeMentira = (n) => StrKey.encodeContract(Buffer.alloc(32, n));

const u256 = (n) => nativeToScVal(BigInt(n), { type: "u256" });
const u32 = (n) => nativeToScVal(n, { type: "u32" });
const mapa = (campos) => xdr.ScVal.scvMap(Object.entries(campos).map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })));

/** Lo que devuelve info(), con sus campos en el orden de la red. */
export function info({ contratos, pollId, minEnrolled, hojas, cerrada, votos }, raiz) {
  return mapa({
    admin: new Address("GDR5VSGBBBPRZB2TWMSAVRMWHGDETXUJEE7VBIE7UG3SCD6SA3RSGOBO").toScVal(),
    closed: xdr.ScVal.scvBool(cerrada),
    enrolled: u32(hojas.length),
    min_enrolled: u32(minEnrolled),
    options: u32(2),
    passes: xdr.ScVal.scvVec([new Address(contratos[0]).toScVal()]),
    poll_id: u256(pollId),
    root: u256(raiz(hojas)),
    tally: xdr.ScVal.scvVec([u32(0), u32(votos.size)]),
    votes: u32(votos.size),
  });
}

/**
 * Contesta como el nodo según `estado`: { contratos, pollId, minEnrolled, hojas, cerrada, votos, caido, atraso }.
 * `atraso`: cuántos cierres atrás va el nodo que busca el voto.
 */
export function nodoDeMentira(estado, raiz) {
  const LEDGER = 1000;
  const conocido = (address) => {
    if (!estado.contratos.includes(Address.fromScAddress(address).toString())) throw new Error("contrato desconocido");
  };
  const metodos = {
    simulateTransaction({ transaction }) {
      const op = xdr.TransactionEnvelope.fromXdr(transaction, "base64").v1.tx.operations[0].body.invokeHostFunctionOp;
      const { contractAddress, functionName, args } = op.hostFunction.invokeContract;
      conocido(contractAddress);
      const [desde, cuantas] = args.map(scValToNative);
      const retval = String(functionName) === "info" ? info(estado, raiz) : xdr.ScVal.scvVec(estado.hojas.slice(desde, desde + cuantas).map(u256));
      return { results: [{ auth: [], xdr: retval.toXdr("base64") }], latestLedger: LEDGER };
    },
    getLedgerEntries({ keys }) {
      const { contract, key, durability } = xdr.LedgerKey.fromXdr(keys[0], "base64").contractData;
      conocido(contract);
      const [nombre, numero] = scValToNative(key);
      if (nombre !== "Used" || durability.name !== "persistent") throw new Error("no es la marca de un voto");
      return { entries: estado.votos.has(String(numero)) ? [{ key: keys[0], xdr: "" }] : [], latestLedger: LEDGER - (estado.atraso ?? 0) };
    },
  };
  return async ({ body }) => {
    if (estado.caido) throw new TypeError("sin red");
    const { id, method, params } = JSON.parse(body);
    let respuesta;
    try {
      respuesta = { result: metodos[method](params) };
    } catch (error) {
      respuesta = { error: { code: -32602, message: error.message } };
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, ...respuesta }), { headers: { "content-type": "application/json" } });
  };
}
