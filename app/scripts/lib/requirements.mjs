// What pnpm demo and pnpm verify check before doing anything, so that a clone that cannot run says why.
// Only Node built-ins, and nothing from src/: it has to load on an old Node to be able to say that it is old.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createConnection } from "node:net";
import { join } from "node:path";
import { APP_DIR } from "./env.mjs";

/** The Node major version that app/package.json pins: node:sqlite and running TypeScript without a build step. */
export const NODE_MAJOR = 24;

/** A problem with a known way out: the message says what to do, and no stack trace is printed. */
export class RequirementError extends Error {}

/** Null if this Node works, or what to say if it does not. */
export function nodeProblem(version = process.versions.node) {
  if (Number(version.split(".")[0]) >= NODE_MAJOR) return null;
  return `Rumbo needs Node ${NODE_MAJOR} and this is Node ${version}.\nInstall it from https://nodejs.org (or: nvm install ${NODE_MAJOR}), open a new terminal and run the same command again.`;
}

export function requireNode() {
  const problem = nodeProblem();
  if (problem) throw new RequirementError(problem);
}

/** The path of the Next.js CLI, which runs with this same Node. Installs the dependencies if they are missing. */
export function requireDependencies() {
  const next = join(APP_DIR, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(next)) {
    console.log("Installing the dependencies (pnpm install)...");
    // Through the shell because on Windows pnpm can be a .cmd file. The command is a constant.
    const install = spawnSync("pnpm install --frozen-lockfile", { cwd: APP_DIR, stdio: "inherit", shell: true });
    if (install.status !== 0 || !existsSync(next)) throw new RequirementError("The dependencies did not install. Run pnpm install in app/ and read its error.");
  }
  return next;
}

/** Whether something already listens on this port of this machine, over IPv4 or IPv6. */
export async function portInUse(port) {
  const answers = (host) =>
    new Promise((resolve) => {
      const socket = createConnection({ host, port });
      const done = (value) => {
        socket.destroy();
        resolve(value);
      };
      socket.setTimeout(1500, () => done(false));
      socket.once("connect", () => done(true));
      socket.once("error", () => done(false));
    });
  const [v4, v6] = await Promise.all([answers("127.0.0.1"), answers("::1")]);
  return v4 || v6;
}

/** The first free port after the given one, to suggest it. */
export async function nextFreePort(port) {
  for (let candidate = port + 1; candidate < Math.min(port + 50, 65536); candidate++) {
    if (!(await portInUse(candidate))) return candidate;
  }
  return null;
}

/** Any HTTP answer counts: this asks whether the service can be reached, not whether it likes the request. */
async function reachable(url, init = {}) {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    return response.status < 500 ? null : `it answered ${response.status}`;
  } catch (error) {
    return error?.cause?.code ?? error?.name ?? String(error);
  }
}

/** Checks the three public Stellar testnet services that the demo uses, and says which one does not answer. */
export async function requireTestnet(env = process.env) {
  const services = [
    ["the Stellar testnet RPC", env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org", { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' }],
    ["Horizon for testnet", env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org"],
    ["friendbot, which gives test XLM to new accounts", env.STELLAR_FRIENDBOT_URL || "https://friendbot.stellar.org"],
  ];
  const results = await Promise.all(services.map(async ([name, url, init]) => ({ name, url, problem: await reachable(url, init) })));
  const down = results.filter((r) => r.problem);
  if (down.length === 0) return;
  const list = down.map((r) => `  ${r.name}: ${r.url} (${r.problem})`).join("\n");
  throw new RequirementError(
    down.length === services.length
      ? `Nothing on the Stellar testnet can be reached from here:\n${list}\nCheck the internet connection, or a firewall or proxy that blocks those addresses, and run the same command again.`
      : `Part of the Stellar testnet does not answer:\n${list}\nThe rest does, so this is probably on their side: see https://status.stellar.org, wait a minute and run the same command again.`,
  );
}

/** Stops a process started here and everything it started. */
export function stopTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill();
}
