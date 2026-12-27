// La pantalla en vivo con la red de un evento lleno: cada respuesta tarda más que el turno de tres segundos. Los números
// tienen que seguir subiendo, y si no hay señal, decirlo.
import assert from "node:assert/strict";
import { test } from "node:test";

const { Poll } = await import("../src/components/vivo/poll.ts");

/** Una red de mentira: cada pedido espera a que se le conteste a mano. */
function red() {
  const pedidos = [];
  const visto = { numeros: [], conexion: [] };
  const poll = new Poll(
    () => new Promise((contesta, falla) => pedidos.push({ contesta: (n) => contesta({ n }), vence: () => contesta("expired"), falla: () => falla(new Error("sin red")) })),
    { onState: ({ n }) => visto.numeros.push(n), onConnection: (connection) => visto.conexion.push(connection) },
  );
  return { poll, pedidos, visto };
}
const unRato = () => new Promise((listo) => setImmediate(listo));

test("con cada respuesta tardando más que el turno, los números igual se ven, y no se acumulan pedidos", async () => {
  const { poll, pedidos, visto } = red();
  void poll.tick();
  void poll.tick();
  void poll.tick();
  assert.equal(pedidos.length, 1, "mientras uno está en camino no sale otro");
  pedidos[0].contesta(104);
  await unRato();
  assert.deepEqual(visto, { numeros: [104], conexion: ["ok"] });
  void poll.tick();
  assert.equal(pedidos.length, 2, "contestado ese, el turno siguiente vuelve a pedir");
  pedidos[1].contesta(113);
  await unRato();
  assert.deepEqual(visto.numeros, [104, 113]);
});

test("lo que se pide después de cambiar algo sale en el acto, y una respuesta vieja que llega tarde no lo pisa", async () => {
  const { poll, pedidos, visto } = red();
  void poll.tick();
  void poll.refresh();
  assert.equal(pedidos.length, 2);
  pedidos[1].contesta(2);
  await unRato();
  pedidos[0].contesta(1);
  await unRato();
  assert.deepEqual(visto.numeros, [2]);

  // Y al revés: la que se pidió antes, si llega antes, también se muestra.
  void poll.refresh();
  void poll.refresh();
  pedidos[2].contesta(3);
  await unRato();
  assert.deepEqual(visto.numeros, [2, 3]);
});

test("sin red se dice, y al volver también; con la sesión vencida, que hay que entrar", async () => {
  const { poll, pedidos, visto } = red();
  void poll.tick();
  pedidos[0].falla();
  await unRato();
  void poll.tick();
  pedidos[1].contesta(5);
  await unRato();
  void poll.tick();
  pedidos[2].vence();
  await unRato();
  assert.deepEqual(visto, { numeros: [5], conexion: ["offline", "ok", "expired"] });
});
