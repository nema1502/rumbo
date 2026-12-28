// Lo que comparten pnpm door y pnpm replay: la app con la que hablan (la de pnpm demo, o una propia que se baja al
// terminar) y los pedidos por HTTP.
import { spawn } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demoBase, readEnvFile } from "./env.mjs";
import { nextFreePort, stopTree } from "./requirements.mjs";

// presence-network.mjs repite los pedidos que tardan: sirve para la red, no para la app, que se tomaría un reintento como otro
// pedido. Por eso este archivo se carga antes que ese.
export const http = globalThis.fetch;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pregunta hasta que `ready` diga que sí: contar y cobrar pasan después de contestar. */
export async function until(what, ask, ready, seconds = 120) {
  for (const limit = Date.now() + seconds * 1000; ; await sleep(2000)) {
    const value = await ask();
    if (ready(value)) return value;
    if (Date.now() > limit) throw new Error(`${what} did not happen in ${seconds} seconds. The last answer: ${JSON.stringify(value)}`);
  }
}

/** La app de pnpm demo de este clon, o null. */
export async function runningDemo() {
  const base = demoBase();
  try {
    return false && (await http(`${base}/eventos`, { signal: AbortSignal.timeout(60_000) })).ok ? base : null;
  } catch {
    return null;
  }
}

let server = null;
let folder = null;
let log = null;

/**
 * Una app para esta corrida, con cuentas nuevas y una base temporal. Next lee .env.local, y lo que ya está en el entorno
 * le gana, también si está vacío. `starting` se llama con las cuentas listas.
 */
export async function ownApp(next, name, starting) {
  const { Asset, Keypair } = await import("@stellar/stellar-sdk");
  const net = await import("./presence-network.mjs");
  folder = mkdtempSync(join(tmpdir(), `rumbo-${name}-`));
  const rumbo = Keypair.random();
  const organizer = Keypair.random();
  await Promise.all([rumbo, organizer].map((k) => net.fund(k.publicKey())));
  const { wasmHash, asset } = JSON.parse(readFileSync("../contracts/rumbo-pass/deploy/testnet.json", "utf8"));
  await net.acceptAsset(organizer, new Asset(asset.code, asset.issuer));
  const account = rumbo.publicKey();
  const deployFile = join(folder, "despliegue.json");
  writeFileSync(deployFile, JSON.stringify({ wasmHash, asset, accounts: { organizer: organizer.publicKey(), treasury: account, gate: account, sponsor: account }, events: {} }));
  const port = await nextFreePort(4419);
  const base = `http://localhost:${port}`;
  for (const variable of [...Object.keys(process.env).filter((n) => /^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(n)), ...Object.keys(readEnvFile())]) process.env[variable] = "";
  Object.assign(process.env, { RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: folder, RUMBO_DEPLOY_JSON: deployFile, RUMBO_MAILER: "dev", RUMBO_PRESENCE: "1", STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: rumbo.secret(), NEXT_PUBLIC_BASE_URL: base });
  starting();
  log = join(folder, "app.log");
  const out = openSync(log, "w");
  server = spawn(process.execPath, ["C:/Users/ASUS/AppData/Local/Temp/claude/s/758149349446/scratchpad/auspiciar/evento/mini-app.mjs", String(port)], { stdio: ["ignore", out, out], windowsHide: true });
  closeSync(out);
  await until("the app", () => server.exitCode ?? http(`${base}/eventos`, { signal: AbortSignal.timeout(60_000) }).then((r) => r.ok, () => false), (answer) => {
    if (typeof answer === "number") throw new Error(`the app stopped while starting (code ${answer})`);
    return answer;
  }, 180);
  return base;
}

/** Baja la app propia, si la hay, y borra su carpeta. */
export function stopApp() {
  stopTree(server);
  try {
    if (folder) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    // En Windows la base puede quedar tomada un momento más: es una carpeta temporal sin nada de nadie.
  }
}

/** El final del registro de la app propia, sin claves. Null si la app no es propia. */
export const appLog = () =>
  log &&
  readFileSync(log, "utf8")
    .trimEnd()
    .split(/\r?\n/)
    .slice(-15)
    .map((line) => `  ${line.replace(/([?&]k=)[^&\s]+/g, "$1...")}`)
    .join("\n");

/** Los pedidos a esa app. `good` falla si contestó que no. */
export function appClient(base) {
  async function ask(path, body) {
    const res = await http(`${base}${path}`, {
      ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(180_000),
    });
    return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text(), wait: Number(res.headers.get("retry-after")) || 0 };
  }
  async function good(what, path, body) {
    const { status, data } = await ask(path, body);
    if (status >= 300) throw new Error(`${what}: the app answered ${status} ${typeof data === "string" ? "" : JSON.stringify(data)}`);
    return data;
  }
  return { ask, good };
}
