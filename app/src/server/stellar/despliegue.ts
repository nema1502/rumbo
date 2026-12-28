// El despliegue de muestra: qué contratos ya están en la red, con qué cuentas se crearon y con qué activo cobran.
// Lo deja escrito quien despliega, en contracts/rumbo-pass/deploy/testnet.json o en el archivo que diga RUMBO_DEPLOY_JSON.
import fs from "node:fs";
import path from "node:path";
import { getEnv, repoRoot } from "../env.ts";

export interface DeployedEvent {
  contract: string;
  /** En la unidad mínima del activo. "0" es gratis. */
  price: string;
  feeBps: number;
  capacity: number;
  /** Cuántos beneficios canjeables tiene (de 0 a benefits - 1). */
  benefits: number;
}

export interface DeployInfo {
  asset: { code: string; issuer: string; contract: string | null } | null;
  accounts: Partial<Record<"organizer" | "treasury" | "gate" | "sponsor", string>>;
  /** Los contratos desplegados, por nombre ("free", "paid"). */
  events: Record<string, DeployedEvent>;
  raw: Record<string, unknown>;
}

/** Dónde queda lo público del despliegue del contrato. */
export function deployInfoPath(): string {
  return getEnv("RUMBO_DEPLOY_JSON") ?? path.join(repoRoot(), "contracts", "rumbo-pass", "deploy", "testnet.json");
}

/** Lee contracts/rumbo-pass/deploy/testnet.json si existe. */
export function readDeployInfo(): DeployInfo | null {
  const file = deployInfoPath();
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  const text = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

  let asset: DeployInfo["asset"] = null;
  const rawAsset = raw.asset;
  if (rawAsset && typeof rawAsset === "object") {
    const a = rawAsset as Record<string, unknown>;
    const code = text(a.code);
    const issuer = text(a.issuer);
    if (code && issuer) asset = { code, issuer, contract: text(a.contract) ?? text(a.contractId) ?? text(a.sac) };
  }

  const accounts: DeployInfo["accounts"] = {};
  if (raw.accounts && typeof raw.accounts === "object") {
    for (const [key, value] of Object.entries(raw.accounts as Record<string, unknown>)) {
      const v = text(value);
      if (v && (key === "organizer" || key === "treasury" || key === "gate" || key === "sponsor")) accounts[key] = v;
    }
  }

  const events: DeployInfo["events"] = {};
  if (raw.events && typeof raw.events === "object") {
    for (const [name, value] of Object.entries(raw.events as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const e = value as Record<string, unknown>;
      const contract = text(e.contract) ?? text(e.contractId);
      if (!contract) continue;
      events[name] = {
        contract,
        price: String(e.price ?? "0"),
        feeBps: Number(e.feeBps ?? e.fee_bps ?? 0),
        capacity: Number(e.capacity ?? 0),
        benefits: Number(e.benefits ?? 0),
      };
    }
  }
  // La forma vieja, con un solo contrato arriba de todo.
  const single = text(raw.contractId) ?? text(raw.contract_id);
  if (single && Object.keys(events).length === 0) events.default = { contract: single, price: "0", feeBps: 0, capacity: 0, benefits: 0 };

  return { asset, accounts, events, raw };
}

/**
 * El contrato de un evento desplegado: "free" o "paid" en el despliegue de muestra. Primero
 * RUMBO_CONTRACT_ID (si se pide "default" o no hay despliegue), después el despliegue.
 */
export function resolveContractId(name: "free" | "paid" | "default" = "default"): string | null {
  const deploy = readDeployInfo();
  if (name !== "default") return deploy?.events[name]?.contract ?? null;
  return getEnv("RUMBO_CONTRACT_ID") ?? deploy?.events.free?.contract ?? deploy?.events.default?.contract ?? Object.values(deploy?.events ?? {})[0]?.contract ?? null;
}

export function requireContractId(contractId: string | null | undefined): string {
  if (!contractId) {
    throw new Error("Este evento no tiene contrato en la red de prueba: desplegalo (contracts/rumbo-pass) y guardá su id en el tipo de entrada o en el evento.");
  }
  return contractId;
}
