// Qué código de contrato usan las votaciones: el hash del WASM que ya está subido a la red de prueba, que deja escrito
// contracts/rumbo-vote/deploy/testnet.json, como el de rumbo-pass. En Vercel lo de afuera de app/ no viaja: se lee la
// copia que arma pnpm build (scripts/copiar-despliegue.mjs), sin que haga falta ninguna variable. Con
// RUMBO_VOTE_DEPLOY_JSON se apunta a otro archivo.
import fs from "node:fs";
import path from "node:path";
import { appDir, getEnv, repoRoot } from "../env.ts";
import { solanaEnabled } from "../solana/index.ts";

const WASM_HASH = /^[0-9a-f]{64}$/i;

function candidates(): string[] {
  const own = getEnv("RUMBO_VOTE_DEPLOY_JSON");
  if (own) return [own];
  return [path.join(repoRoot(), "contracts", "rumbo-vote", "deploy", "testnet.json"), path.join(appDir(), "deploy", "rumbo-vote.json")];
}

/** El hash del contrato de las votaciones, o null si este servidor no lo tiene (y entonces no se ofrecen). */
export function voteWasmHash(): string | null {
  const file = candidates().find((f) => fs.existsSync(f));
  if (!file) return null;
  const hash = (JSON.parse(fs.readFileSync(file, "utf8")) as { wasmHash?: unknown }).wasmHash;
  return typeof hash === "string" && WASM_HASH.test(hash) ? hash.toLowerCase() : null;
}

/** Si acá se pueden abrir votaciones: solo en Stellar, y con el contrato subido. */
export function canCreateBallots(): boolean {
  return !solanaEnabled() && voteWasmHash() !== null;
}
