// Lo que dice una llave de cómo se hizo: snarkjs la comprueba entera y cuenta cada aporte y cada cierre en su registro.
import * as snarkjs from "snarkjs";

/** Comprueba la llave contra el circuito y la fase 1, y devuelve los pasos que tiene adentro, en orden. */
export async function ceremonyLog(r1cs, ptau, zkey) {
  const said = [];
  const listen = (message) => said.push(message);
  const ok = await snarkjs.zKey.verifyFromR1cs(r1cs, ptau, zkey, { info: listen, warn: listen, error: listen, debug: () => {} });
  const text = said.join("\n");
  // snarkjs los cuenta del último al primero: "contribution #2 nombre:" y abajo la huella en cuatro filas.
  const contributions = [...text.matchAll(/contribution #(\d+)\s*(.*?):?\s*\n((?:[\s\t]*[0-9a-f]{8}(?:\s+[0-9a-f]{8}){3}\s*\n?){4})/gi)]
    .map(([, number, name, hash]) => ({ number: Number(number), name: name.trim(), hash: hash.replaceAll(/\s+/g, "") }))
    .sort((a, b) => a.number - b.number);
  return { ok, contributions, log: text.replaceAll(/\s+/g, "") };
}

/** Si la llave tiene adentro ese paso: un aporte por su huella, o un cierre por el número que dio drand en esa ronda. */
export const showsStep = (log, step, randomness) =>
  step.kind === "contribution"
    ? log.includes(step.hash)
    : log.includes(`Beacongenerator:${randomness}`) && log.includes(`BeaconiterationsExp:${step.iterationsExp}`);
