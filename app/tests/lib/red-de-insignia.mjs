// La red de las insignias, de mentira y en memoria: contesta lo mismo que contracts/rumbo-badge, con sus códigos. Quién entró se le dice con
// `entra`, que es lo que en la red de verdad contesta el contrato del evento. La usan las pruebas y los guiones que levantan la app sin red.
import { randomBytes } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";

const contratoNuevo = () => StrKey.encodeContract(randomBytes(32));

/**
 * `ContractError` viene del servidor de esta prueba. `red.tarda`: cuánto demora cada transacción, en milisegundos. `red.falla[paso] = error`
 * lanza antes de que entre, una vez; `red.corta.add(paso)` la deja entrar y pierde la respuesta.
 */
export function redDeInsignia({ ContractError }) {
  // `pedidos` son las transacciones que se pagaron y las lecturas; volver a pedir un contrato que ya está no es una transacción
  const red = { tarda: 0, pedidos: [], falla: {}, corta: new Set(), colecciones: new Map(), entradas: new Map() };
  const no = (code) => new ContractError(`La red no acepta la operación: HostError: Error(Contract, #${code})`, code);
  const coleccion = (contract) => {
    const found = red.colecciones.get(contract);
    if (!found) throw new Error(`No existe el contrato ${contract}`);
    return found;
  };
  const insignia = (contract, number) => {
    const found = coleccion(contract).insignias.get(number);
    if (!found) throw no(303);
    return found;
  };
  async function manda(paso, hacer) {
    red.pedidos.push(paso);
    const error = red.falla[paso];
    if (error) {
      delete red.falla[paso];
      throw error;
    }
    const value = hacer();
    if (red.tarda) await new Promise((listo) => setTimeout(listo, red.tarda));
    if (red.corta.delete(paso)) throw new Error("fetch failed");
    return value;
  }
  const hash = () => randomBytes(32).toString("hex");

  return {
    red,
    /** La puerta dejó entrar a esa cuenta, con ese número de credencial. */
    entra: (pass, account, number) => red.entradas.set(`${pass}:${account}`, number),
    chain: {
      entered: async (pass, attendee) => red.entradas.has(`${pass}:${attendee}`),
      // La dirección es siempre la misma para un contrato de credenciales: si ya está, no se crea otro
      deploy: async ({ pass, name, base }) => {
        const nuevo = () => {
          const contract = contratoNuevo();
          red.colecciones.set(contract, { pass, name, base, insignias: new Map() });
          return contract;
        };
        const ya = [...red.colecciones].find(([, c]) => c.pass === pass);
        return ya ? ya[0] : manda("deploy", nuevo);
      },
      claim: (contract, attendee) =>
        manda("claim", () => {
          const { pass, insignias } = coleccion(contract);
          const number = red.entradas.get(`${pass}:${attendee}`);
          if (number === undefined) throw no(301);
          if (insignias.has(number)) throw no(302);
          insignias.set(number, { attendee, owner: attendee, givenAt: new Date().toISOString() });
          return { hash: hash(), returnValue: number, number };
        }),
      transfer: (contract, from, to, number) =>
        manda("transfer", () => {
          const badge = insignia(contract, number);
          if (badge.owner === null) throw no(303);
          if (badge.owner !== from.address) throw no(304);
          if (badge.attendee !== from.address) throw no(305);
          badge.owner = to;
          return { hash: hash(), returnValue: undefined };
        }),
      burn: async (contract, from, number, beforeSend) => {
        await beforeSend();
        return manda("burn", () => {
          const badge = insignia(contract, number);
          if (badge.owner === null) throw no(303);
          if (badge.owner !== from.address) throw no(304);
          badge.owner = null;
          return { hash: hash(), returnValue: undefined };
        });
      },
      badge: async (contract, number) => {
        red.pedidos.push("badge");
        const found = red.colecciones.get(contract)?.insignias.get(number);
        return found ? { ...found } : null;
      },
    },
  };
}
