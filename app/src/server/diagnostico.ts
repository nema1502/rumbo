import { assertTestnet, friendbotUrl, hasPublicBaseUrl } from "./env.ts";
import { listOnlyConfigValid } from "./evento/por-lista.ts";
import { reportNetwork } from "./explorador.ts";
import { eventContracts, gateVerifier } from "./panel.ts";
import type { EventRecord, Repo } from "./repo.ts";
import { getRpc, getSponsor, NETWORK_PASSPHRASE, NEW_ACCOUNT_XLM, rumboPass, spendableXlm, SPONSOR_FLOOR_XLM } from "./stellar.ts";
import { hasEnded } from "./vivo/isla.ts";

// Ningún mensaje del proveedor sale en el informe, ni siquiera por la consola.
async function check(read: () => Promise<boolean>): Promise<boolean> {
  try {
    return await read();
  } catch {
    return false;
  }
}

async function testnetAvailable(): Promise<boolean> {
  const rpc = getRpc();
  return (await rpc.getHealth()).status === "healthy" && (await rpc.getNetwork()).passphrase === NETWORK_PASSPHRASE;
}

async function friendbotAvailable(): Promise<boolean> {
  assertTestnet();
  const url = new URL(friendbotUrl());
  if (url.search || url.hash || url.username || url.password) return false;
  const response = await fetch(url, { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(10_000) });
  // Sin cuenta de destino puede rechazar el pedido o no admitir HEAD.
  return response.ok || response.status === 400 || response.status === 405;
}

async function enoughBalance(events: EventRecord[]): Promise<boolean> {
  const available = await spendableXlm(getSponsor().publicKey());
  // Reservamos el piso para comisiones y una cuenta nueva por plaza, incluso si ya se emitieron pases.
  let needed = SPONSOR_FLOOR_XLM;
  for (const event of events) {
    if (!event.capacity || event.capacity < 0) return false; // sin cupo no hay cota
    needed += event.capacity * Number(NEW_ACCOUNT_XLM);
  }
  return available >= needed;
}

async function verifyGates(repo: Repo, events: EventRecord[]): Promise<boolean> {
  if (reportNetwork() !== "testnet") return false;
  for (const event of events) {
    const types = await repo.listTicketTypes(event.id);
    const ids = eventContracts(event, types);
    if (!ids.length || types.some((type) => !(type.contractId ?? event.contractId))) return false;
    const matches = await gateVerifier(event.id);
    for (const id of ids) {
      const info = await rumboPass.info(id);
      if (!info.gate || !matches(id, info.gate)) return false;
    }
  }
  return true;
}

export async function diagnose(repo: Repo) {
  const events = await repo.listEvents();
  const open = events.filter((event) => event.published && !hasEnded(event));
  const [rpc, friendbot, balance] = await Promise.all([
    check(testnetAvailable),
    check(friendbotAvailable),
    check(() => enoughBalance(open)),
  ]);
  const gate = rpc && await check(() => verifyGates(repo, open));
  return { rpc, friendbot, balance, gate, links: hasPublicBaseUrl(), list: listOnlyConfigValid(events) };
}
