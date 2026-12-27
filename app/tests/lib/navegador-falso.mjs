// Un navegador de mentira para las acciones del servidor ("use server"): sus cookies, su conexión y su idioma. Las acciones
// los piden con next/headers, que solo anda adentro de un pedido de Next. Este archivo se pone en su lugar, así que se
// importa antes que las acciones.
import { AsyncLocalStorage } from "node:async_hooks";
import { registerHooks } from "node:module";

registerHooks({
  resolve: (specifier, context, siguiente) => (specifier === "next/headers" ? { url: import.meta.url, format: "module", shortCircuit: true } : siguiente(specifier, context)),
});

const pedidos = new AsyncLocalStorage();
export const cookies = async () => pedidos.getStore().cookies;
export const headers = async () => pedidos.getStore().headers;

/** Las cookies de un navegador, con lo que las acciones usan de ellas. `puestas` guarda con qué opciones se puso cada una. */
function frasco(iniciales) {
  const valores = new Map(Object.entries(iniciales));
  const puestas = {};
  return {
    puestas,
    get: (name) => (valores.has(name) ? { name, value: valores.get(name) } : undefined),
    set: (name, value, opciones) => {
      valores.set(name, value);
      puestas[name] = opciones;
    },
  };
}

export function navegador({ ip = "10.0.0.1", lang = "es", cookies: iniciales = {} } = {}) {
  const pedido = { cookies: frasco(iniciales), headers: new Headers({ "x-real-ip": ip, "x-forwarded-proto": "https", "x-rumbo-lang": lang }) };
  return {
    cookies: pedido.cookies,
    /** Llama a la acción con copias de los argumentos, como llegan de verdad. Devuelve lo que contestó, o { va } si redirigió. */
    async pide(accion, ...args) {
      try {
        return await pedidos.run(pedido, () => accion(...args.map((arg) => (arg instanceof FormData ? arg : structuredClone(arg)))));
      } catch (error) {
        const [que, , destino] = String(error?.digest).split(";");
        if (que !== "NEXT_REDIRECT") throw error;
        return { va: destino };
      }
    },
  };
}
