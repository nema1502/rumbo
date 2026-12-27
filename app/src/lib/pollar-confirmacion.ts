import type { PendingConfirmation, PollarClient } from "@pollar/core";
import { Asset, Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

export type IntencionPollar = { address: string } & (
  | { tipo: "prueba" | "ingreso" | "organizador" }
  /** Con `monto` (ya formateado), la entrada es paga y la autorización incluye el pago. */
  | { tipo: "autorizacion"; monto?: string }
  | { tipo: "usdc"; code: string; issuer: string }
);
export type Confirmacion = IntencionPollar & { confirmar: () => void; cancelar: () => void };
type Mostrar = (pending: Confirmacion | null) => void;
export class FirmaPollarCancelada extends Error {
  constructor() { super("Firma cancelada"); }
}

/** 0.12.0 no emite confirmaciones para SEP-53 ni signAuthEntry: se piden antes de llamar al SDK.
 * setTrustline sí emite: la cuenta interna trae operation/details, no un envelope ni un auth entry. */
function corresponde(p: PendingConfirmation, intent: IntencionPollar): boolean {
  if (intent.tipo !== "usdc" || p.network !== "STELLAR") return false;
  if (p.kind === "build_sign_submit") {
    const d = p.details;
    const asset = d?.asset as Record<string, unknown> | undefined;
    return p.operation === "change_trust" && p.unsignedXdr === undefined && !!d && !!asset &&
      Object.keys(d).length === 1 && Object.keys(asset).length === 3 &&
      asset.type === (intent.code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12") &&
      asset.code === intent.code && asset.issuer === intent.issuer;
  }
  // Otras custodias reciben un envelope. Nunca interpretar un SorobanAuthorizationEntry como transacción.
  if (p.kind !== "sign" || !p.unsignedXdr || p.operation !== undefined || p.details !== undefined) return false;
  try {
    const tx = TransactionBuilder.fromXDR(p.unsignedXdr, Networks.TESTNET);
    if (!(tx instanceof Transaction) || tx.memo.type !== "none" || Number(tx.fee) > 100_000) return false;
    const ops = tx.operations;
    const trust = ops.length === 1 ? ops[0] : ops.length === 3 ? ops[1] : null;
    if (!trust || trust.type !== "changeTrust" || (trust.source ?? tx.source) !== intent.address ||
      !(trust.line instanceof Asset) || trust.line.code !== intent.code || trust.line.issuer !== intent.issuer ||
      trust.limit !== "922337203685.4775807") return false;
    if (ops.length === 1) return tx.source === intent.address;
    const [begin, , end] = ops;
    return begin.type === "beginSponsoringFutureReserves" && begin.sponsoredId === intent.address &&
      (begin.source ?? tx.source) !== intent.address && end.type === "endSponsoringFutureReserves" &&
      (end.source ?? tx.source) === intent.address;
  } catch {
    return false;
  }
}

interface Activa {
  intent: IntencionPollar;
  mostrar: Mostrar;
  cancelada: boolean;
  pedido: boolean;
  rechazar?: () => void;
}
const controllers = new WeakMap<PollarClient, ReturnType<typeof crearConfirmaciones>>();

/** Un suscriptor por cliente: otra pantalla nunca contesta el pedido que está mostrando la actual. */
export function confirmacionesPollar(client: PollarClient) {
  let controller = controllers.get(client);
  if (!controller) {
    controller = crearConfirmaciones(client);
    controllers.set(client, controller);
  }
  return controller;
}

function crearConfirmaciones(client: PollarClient) {
  let active: Activa | null = null;
  const vistos = new Set<string>();
  const mismaCuenta = (a: Activa) => !a.cancelada && client.getAuthState().step === "authenticated" && client.getWallet()?.address === a.intent.address;
  const cancelada = () => new FirmaPollarCancelada();
  function cancelar(mostrar?: Mostrar) {
    if (!active || (mostrar && active.mostrar !== mostrar)) return;
    active.cancelada = true;
    active.rechazar?.();
    active.mostrar(null);
  }
  function presentar(a: Activa, si: () => void, no: () => void) {
    let respondida = false;
    const responder = (aceptar: boolean) => {
      if (respondida) return;
      respondida = true;
      a.rechazar = undefined;
      a.mostrar(null);
      if (aceptar && active === a && mismaCuenta(a)) si(); else no();
    };
    a.rechazar = () => responder(false);
    a.mostrar({ ...a.intent, confirmar: () => responder(true), cancelar: () => responder(false) });
  }
  client.onConfirmationRequest((pending) => {
    for (const p of pending) {
      if (vistos.has(p.id)) continue;
      vistos.add(p.id); // Antes de contestar: el SDK notifica otra vez sincrónicamente.
      const a = active;
      if (!a || !mismaCuenta(a) || a.pedido || !corresponde(p, a.intent)) {
        p.reject();
        continue;
      }
      a.pedido = true;
      presentar(a, p.confirm, p.reject);
    }
  });
  client.onAuthStateChange(() => {
    if (active && !mismaCuenta(active)) cancelar();
  });
  return {
    cancelar,
    async ejecutar<T>(intent: IntencionPollar, action: () => Promise<T>, mostrar: Mostrar): Promise<T> {
      if (active) throw new Error("Ya hay una firma en curso");
      const a: Activa = { intent: { ...intent }, mostrar, cancelada: false, pedido: false };
      if (!mismaCuenta(a)) throw cancelada();
      active = a;
      try {
        if (intent.tipo !== "usdc") {
          await new Promise<void>((resolve, reject) => presentar(a, resolve, () => reject(cancelada())));
        }
        if (!mismaCuenta(a)) throw cancelada();
        const result = await action();
        if (!mismaCuenta(a)) throw cancelada();
        return result;
      } finally {
        a.rechazar?.();
        a.mostrar(null);
        if (active === a) active = null;
      }
    },
  };
}
