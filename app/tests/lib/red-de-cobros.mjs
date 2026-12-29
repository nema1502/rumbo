// La red de los cobros, de mentira: cuentas con su saldo y transacciones que entran una sola vez por hash, como en la de
// verdad. Cada prueba dice qué le pasa al próximo pago: entra, la red lo rechaza, se corta la señal después de mandarlo, o
// el servidor se cae antes o después.
import { randomBytes } from "node:crypto";

const CENTAVO = 100_000n;

export function redDeCobros(chargeNetwork) {
  const red = {
    /** Lo que se movió de verdad, en orden. */
    transferencias: [],
    /** Cuántas transacciones se armaron, salieran o no. */
    armadas: 0,
    abiertas: [],
    saldos: new Map(),
    /** Cómo terminó cada hash. El que no está, la red no lo conoce. */
    libro: new Map(),
    /** Lo que le pasa a los próximos pagos, en orden. Sin nada, entran. */
    guion: [],
    /** Si la red ya cerró ledgers después de la hora de las transacciones que no conoce. */
    vencidas: false,
    caida: false,
    demora: 0,
  };
  const entrar = (tx) => {
    if (red.libro.has(tx.hash)) return; // la misma transacción no entra dos veces
    red.libro.set(tx.hash, { state: "paid", at: new Date().toISOString() });
    const { de, a, cents } = JSON.parse(tx.xdr);
    red.saldos.set(de, (red.saldos.get(de) ?? 0n) - BigInt(cents) * CENTAVO);
    red.saldos.set(a, (red.saldos.get(a) ?? 0n) + BigInt(cents) * CENTAVO);
    red.transferencias.push({ hash: tx.hash, de, a, cents });
  };
  const viva = () => {
    if (red.caida) throw new Error("fetch failed");
  };
  Object.assign(chargeNetwork, {
    openAccount: async (stand) => {
      viva();
      await new Promise((r) => setTimeout(r, 5));
      red.abiertas.push(stand.publicKey());
    },
    pay: async ({ payer, destination, cents }, claim) => {
      viva();
      red.armadas++;
      const tx = { hash: randomBytes(32).toString("hex"), xdr: JSON.stringify({ de: payer.publicKey(), a: destination, cents }), builtAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString() };
      if (!(await claim(tx))) return false;
      if (red.demora) await new Promise((r) => setTimeout(r, red.demora));
      switch (red.guion.shift() ?? "entra") {
        case "entra":
          entrar(tx);
          return true;
        case "rechazada":
          red.libro.set(tx.hash, { state: "failed" });
          throw new Error("La transacción falló en la red (txFailed)");
        case "entra y se corta":
          entrar(tx);
          throw new Error("fetch failed");
        case "se corta sin llegar":
          throw new Error("fetch failed");
        case "vence sin entrar":
          return false;
        case "se cae el servidor":
          return new Promise(() => undefined);
        case "entra y se cae el servidor":
          entrar(tx);
          return new Promise(() => undefined);
        default:
          throw new Error("guion desconocido");
      }
    },
    resend: async (tx) => {
      viva();
      entrar(tx);
    },
    outcome: async (tx) => {
      viva();
      return red.libro.get(tx.hash) ?? { state: red.vencidas ? "failed" : "pending" };
    },
    balance: async (address) => {
      viva();
      return red.saldos.get(address) ?? null;
    },
  });
  return red;
}
