// pnpm diagnostico: si este servidor está listo para un evento, con un sí o un no por cosa y qué revisar. Solo lee.
// MANUAL.md, "En producción", paso 4.
import { existsSync } from "node:fs";
import { ENV_PATH } from "./lib/env.mjs";

const messages = {
  es: {
    rpc: ["Red de prueba", "Revisá el RPC de Stellar y volvé a probar."],
    friendbot: ["Friendbot", "Revisá el servicio y su configuración antes de crear cuentas."],
    balance: ["Saldo disponible", "Revisá Horizon, los cupos y el saldo de la cuenta que paga."],
    gate: ["Firma de la puerta", "Comprobá primero la red, después los contratos y la puerta de cada evento abierto."],
    links: ["Enlaces", "Configurá NEXT_PUBLIC_BASE_URL con el origen público de la app."],
    list: ["Solo por lista", "Corregí RUMBO_LIST_ONLY_EVENTS: usá las direcciones actuales de los eventos."],
    failed: "NO: no se pudo completar el diagnóstico. Revisá la configuración y el acceso a Postgres.",
  },
  en: {
    rpc: ["Test network", "Check the Stellar RPC and retry."],
    friendbot: ["Friendbot", "Check the service and its configuration before creating accounts."],
    balance: ["Available balance", "Check Horizon, event capacities and the sponsor account balance."],
    gate: ["Gate signature", "Check the network first, then the contracts and configured gate for each open event."],
    links: ["Links", "Set NEXT_PUBLIC_BASE_URL to the public origin of the app."],
    list: ["List only", "Correct RUMBO_LIST_ONLY_EVENTS using current event paths."],
    failed: "NO: could not complete the check. Review configuration and Postgres access.",
  },
};

export async function run(repo, lang) {
  const { diagnose } = await import("../src/server/diagnostico.ts");
  const checks = await diagnose(repo);
  for (const [key, ok] of Object.entries(checks)) {
    const [label, action] = messages[lang][key];
    const yes = lang === "en" ? "YES" : "SÍ";
    console.log(ok ? `${yes}: ${label}` : `NO: ${label}. ${action}`);
  }
  return Object.values(checks).every(Boolean) ? 0 : 1;
}

if (import.meta.main) {
  const lang = process.argv.includes("--en") ? "en" : "es";
  try {
    if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);
    const { dataEngine, closeDb } = await import("../src/server/base/index.ts");
    // SQLite y PGlite aplican migraciones al abrirse. Este comando nunca debe hacerlo.
    if (dataEngine() !== "postgres") throw new Error();
    try {
      const { getRepo } = await import("../src/server/repo.ts");
      process.exitCode = await run(getRepo(), lang);
    } finally {
      await closeDb();
    }
  } catch {
    console.error(messages[lang].failed);
    process.exitCode = 2;
  }
}
