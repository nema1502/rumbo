// What pnpm demo and pnpm verify say when a clone cannot run (scripts/lib/requirements.mjs), without touching the network
// outside this machine: an old Node, a busy port, and a testnet that does not answer, whole or in part.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { APP_DIR } from "../scripts/lib/env.mjs";
import { NODE_MAJOR, RequirementError, nextFreePort, nodeProblem, portInUse, requireTestnet } from "../scripts/lib/requirements.mjs";

let server;
let port;
let status = 200;
before(async () => {
  server = createServer((_request, response) => response.writeHead(status).end("{}"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
});
after(() => server.close());

/** A port of this machine where nobody listens: it was given out by the system and released. */
async function closedPort() {
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port: free } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return free;
}

test("an old Node is told which one it needs, and the pinned one passes", () => {
  assert.match(nodeProblem("22.18.0"), /needs Node 24 and this is Node 22\.18\.0/);
  assert.equal(nodeProblem(`${NODE_MAJOR}.0.0`), null);
  const { engines } = JSON.parse(readFileSync(join(APP_DIR, "package.json"), "utf8"));
  assert.equal(engines.node, `${NODE_MAJOR}.x`, "the check and package.json ask for the same Node");
});

test("a busy port is detected, and the suggestion is a free one", async () => {
  assert.equal(await portInUse(port), true);
  const free = await nextFreePort(port);
  assert.ok(free > port);
  assert.equal(await portInUse(free), false);
});

test("the testnet check passes when the services answer, and names the ones that do not", async () => {
  const up = `http://127.0.0.1:${port}`;
  const down = `http://127.0.0.1:${await closedPort()}`;
  const env = { STELLAR_RPC_URL: up, STELLAR_HORIZON_URL: up, STELLAR_FRIENDBOT_URL: up };
  await requireTestnet(env);

  await assert.rejects(requireTestnet({ ...env, STELLAR_FRIENDBOT_URL: down }), (error) => {
    assert.ok(error instanceof RequirementError);
    assert.match(error.message, /friendbot/);
    assert.match(error.message, /status\.stellar\.org/);
    assert.doesNotMatch(error.message, /Horizon/);
    return true;
  });
  await assert.rejects(requireTestnet({ STELLAR_RPC_URL: down, STELLAR_HORIZON_URL: down, STELLAR_FRIENDBOT_URL: down }), /Check the internet connection/);

  status = 503;
  await assert.rejects(requireTestnet(env), /it answered 503/);
  status = 200;
});
