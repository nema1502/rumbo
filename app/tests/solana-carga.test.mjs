// Las dependencias de Solana tienen que cargar con require en un servidor que no acepta require de un módulo ESM:
// así corre el entorno donde se despliega la app. Si una actualización vuelve a meter una dependencia que es solo
// ESM en el camino CommonJS, esta prueba lo dice antes que el despliegue.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import http from "node:http";
import { json } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { Connection, Keypair } from "@solana/web3.js";

test("las dependencias de Solana cargan con require donde no se acepta require de un módulo ESM", () => {
  const r = spawnSync(
    process.execPath,
    ["--no-experimental-require-module", "-e", "require('@solana/web3.js'); require('@solana/spl-token')"],
    { cwd: fileURLToPath(new URL("..", import.meta.url)), encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
});

// @solana/web3.js pide jayson 4 y acá usa el 5 (el porqué está en pnpm-workspace.yaml). Las demás pruebas usan una
// conexión en memoria, que no pasa por jayson: si esa mezcla deja de andar, se ve acá.
test("cada pedido a Solana sale con su propio identificador, y la respuesta vuelve a quien la pidió", async (t) => {
  const [ana, beto] = [Keypair.generate().publicKey, Keypair.generate().publicKey];
  const balances = { [ana.toBase58()]: 7, [beto.toBase58()]: 42 };
  const ids = [];
  const server = http.createServer(async (req, res) => {
    const { id, params } = await json(req);
    ids.push(id);
    res.end(JSON.stringify({ jsonrpc: "2.0", id, result: { context: { slot: 1 }, value: balances[params[0]] } }));
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });

  const connection = new Connection(`http://127.0.0.1:${server.address().port}`);
  assert.deepEqual(await Promise.all([connection.getBalance(ana), connection.getBalance(beto)]), [7, 42]);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
