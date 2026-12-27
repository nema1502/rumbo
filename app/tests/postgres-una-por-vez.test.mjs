// Por una conexión va una consulta a la vez: el pooler de Supabase, en modo transacción, deja colgada a la que llega antes de que
// termine la anterior. Un servidor de mentira que contesta despacio anota si le llegó alguna.
import assert from "node:assert/strict";
import { once } from "node:events";
import net from "node:net";
import { test } from "node:test";

const { openPostgres } = await import("../src/server/base/postgres.ts");
const { plainSecrets } = await import("../src/server/base/cifrado.ts");

/** Un mensaje del servidor: la letra que dice cuál es, su largo y lo que lleva. */
function message(letter, ...parts) {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(5);
  head.write(letter);
  head.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([head, body]);
}
const int32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const TEXT_TYPE = 25;
const READY = message("Z", Buffer.from("I"));
const DONE = message("C", Buffer.from("SELECT 0\0"));

/** Contesta lo mínimo del protocolo de Postgres, siempre sin filas. `early` cuenta las consultas que llegaron antes de tiempo. */
async function slowServer() {
  const seen = { early: 0, queries: 0 };
  const server = net.createServer((socket) => {
    let pending = Buffer.alloc(0);
    let started = false;
    let busy = false;
    const arrives = () => {
      if (busy) seen.early++;
      busy = true;
      seen.queries++;
    };
    const finishes = () => {
      setTimeout(() => {
        busy = false;
        if (!socket.destroyed) socket.write(READY);
      }, 5);
      return [];
    };
    const answers = {
      // Sin parámetros, el driver manda todo en un solo mensaje. Con parámetros, prepara (P), los pone (B), ejecuta (E) y cierra (S).
      Q: () => {
        arrives();
        finishes();
        return [DONE];
      },
      P: (body) => {
        arrives();
        const params = new Set(body.toString().match(/\$\d+/g) ?? []).size;
        const count = Buffer.alloc(2);
        count.writeInt16BE(params);
        return [message("1"), message("t", count, ...Array.from({ length: params }, () => int32(TEXT_TYPE))), message("n")];
      },
      B: () => [message("2")],
      E: () => [DONE],
      S: finishes,
    };
    socket.on("error", () => undefined);
    socket.on("data", (data) => {
      pending = Buffer.concat([pending, data]);
      while (pending.length >= (started ? 5 : 4)) {
        const letter = started ? String.fromCharCode(pending[0]) : "";
        const size = pending.readInt32BE(started ? 1 : 0) + (started ? 1 : 0);
        if (pending.length < size) return;
        const body = pending.subarray(started ? 5 : 4, size);
        pending = pending.subarray(size);
        const out = started ? (answers[letter]?.(body) ?? []) : [message("R", int32(0)), READY];
        started = true;
        if (out.length > 0) socket.write(Buffer.concat(out));
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { seen, url: `postgres://alguien:clave@127.0.0.1:${server.address().port}/base`, close: () => server.close() };
}

test("ninguna consulta sale por una conexión que todavía contesta la anterior", { timeout: 10_000 }, async () => {
  const { seen, url, close } = await slowServer();
  const db = openPostgres(url, plainSecrets);
  try {
    for (let round = 0; round < 3; round++) {
      // Sin parámetros y con ellos, y más que conexiones: así las pide la página de un evento.
      await Promise.all(Array.from({ length: 14 }, (_, i) => (i % 2 ? db.all("SELECT ? AS dato", ["x"]) : db.all("SELECT 1 AS dato"))));
    }
    assert.ok(seen.queries >= 42, `llegaron ${seen.queries}`);
    assert.equal(seen.early, 0, "llegó una consulta antes de que terminara la anterior");
  } finally {
    await db.close();
    close();
  }
});
