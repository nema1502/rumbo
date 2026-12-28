// Las variables del servidor, leídas al momento de usarlas. Next las carga de app/.env.local;
// los scripts las cargan con process.loadEnvFile antes de importar nada de src/server.
import fs from "node:fs";
import path from "node:path";

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`Falta ${name} en app/.env.local. Corré: pnpm setup:dev`);
    this.name = "MissingEnvError";
  }
}

export function getEnv(name: string): string | undefined;
export function getEnv(name: string, fallback: string): string;
export function getEnv(name: string, fallback?: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : fallback;
}

export function requireEnv(name: string): string {
  const value = getEnv(name);
  if (!value) throw new MissingEnvError(name);
  return value;
}

/** Solo la red de prueba. Con otro valor, ninguna operación con la red arranca. */
export function assertTestnet(): void {
  const network = getEnv("STELLAR_NETWORK", "testnet");
  if (network !== "testnet") {
    throw new Error(`Rumbo solo corre en la red de prueba por ahora (STELLAR_NETWORK=${network}).`);
  }
}

/** La carpeta app: next dev y los scripts corren desde ahí. */
export function appDir(): string {
  return process.cwd();
}

/** La raíz del repositorio, donde viven contracts/ y site/. */
export function repoRoot(): string {
  return path.resolve(appDir(), "..");
}

/** Donde viven la base local y los correos de desarrollo. Se crea si no existe. */
export function dataDir(): string {
  const dir = path.resolve(appDir(), getEnv("RUMBO_DATA_DIR", "./data"));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function rpcUrl(): string {
  return getEnv("STELLAR_RPC_URL", "https://soroban-testnet.stellar.org");
}

export function horizonUrl(): string {
  return getEnv("STELLAR_HORIZON_URL", "https://horizon-testnet.stellar.org");
}

export function friendbotUrl(): string {
  return getEnv("STELLAR_FRIENDBOT_URL", "https://friendbot.stellar.org");
}

/** Comprueba la dirección configurada, sin consultar DNS ni usar el valor local de desarrollo. */
export function hasPublicBaseUrl(): boolean {
  const raw = getEnv("NEXT_PUBLIC_BASE_URL");
  if (!raw || !/^https?:\/\//i.test(raw) || /[\s\\?#]/.test(raw)) return false;
  try {
    const url = new URL(raw);
    if (url.username || url.password || url.pathname !== "/") return false;
    // URL ya normalizó las variantes cortas, hexadecimales y en mayúsculas.
    const host = url.hostname.replace(/\.$/, "");
    if (host.startsWith("[")) return /^\[[23][a-f\d]{3}:/.test(host); // IPv6 global
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const [a, b] = host.split(".").map(Number);
      return a > 0 && a < 224 && a !== 127 && a !== 10 && !(a === 169 && b === 254) &&
        !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) && !(a === 100 && b >= 64 && b <= 127);
    }
    return host.includes(".") && !/\.(localhost|local|internal|lan)$/.test(host) &&
      host.split(".").every((part) => /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/.test(part));
  } catch {
    return false;
  }
}

/** La dirección de donde salen los enlaces. En producción, si falta o es la de una computadora, la que le dio Vercel al proyecto. */
export function baseUrl(): string {
  const own = process.env.VERCEL_ENV === "production" && !hasPublicBaseUrl() ? getEnv("VERCEL_PROJECT_PRODUCTION_URL") : undefined;
  return own ? `https://${own}` : getEnv("NEXT_PUBLIC_BASE_URL", "http://localhost:3000");
}
