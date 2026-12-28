// La red de Stellar, de mentira y en memoria, para el auspicio con el celular: las cuentas con su USDC, los puestos, los celulares que
// cuentan, los pozos y los números de un solo uso. Comprueba lo mismo que los contratos (la firma, el número, el vencimiento, los
// montos) y contesta con sus códigos. La usan las pruebas y scripts/auspiciar-local.mjs, que levanta la app sin esperar a la red.
import { randomBytes } from "node:crypto";
import { Asset, Keypair, StrKey, Transaction, buildAuthorizationEntryPreimage, hash as sha256, inspectAuthEntry, scValToNative } from "@stellar/stellar-sdk";

const NETWORK = "Test SDF Network ; September 2015";
const nuevo = () => randomBytes(32).toString("hex");
export const contratoNuevo = () => StrKey.encodeContract(randomBytes(32));
const segundos = () => Math.floor(Date.now() / 1000);

/**
 * `ContractError` y los hashes de los WASM vienen del servidor de esta prueba. Con `red.tarda`, cada transacción demora eso en entrar, en
 * milisegundos. Para probar cortes: `red.falla[paso] = error` lanza antes de que entre, una vez; `red.corta.add(paso)` la deja entrar y
 * pierde la respuesta.
 */
export function redDeAuspicio({ ContractError, POOL_WASM, GATE_WASM, asset }) {
  const usdc = new Asset(asset.code, asset.issuer).contractId(NETWORK);
  const red = { ledger: 5000, tarda: 0, pedidos: [], falla: {}, corta: new Set(), cuentas: new Map(), puertas: new Map(), pozos: [], usados: new Set(), txs: new Map(), entradas: new Set(), atrasado: 0 };
  const cuenta = (address) => red.cuentas.get(address);
  const puerta = (gate) => {
    if (!red.puertas.has(gate)) red.puertas.set(gate, { cierra: Infinity, organiza: null, puestos: [{ admin: null, count: 0 }], claves: new Map(), vistas: new Set() });
    return red.puertas.get(gate);
  };
  const no = (code) => new ContractError(`La red no acepta la operación: HostError: Error(Contract, #${code})`, code);
  const auth = (what) => new ContractError(`La red no acepta la operación: HostError: Error(Auth, ${what})`, null);

  /** Una transacción: anota el pedido, avisa su hash antes de entrar y la deja en el registro. */
  async function manda(paso, hooks, hacer, hash = nuevo()) {
    red.pedidos.push(paso);
    const error = red.falla[paso];
    if (error) {
      delete red.falla[paso];
      throw error;
    }
    const value = hacer();
    await hooks?.onSubmitted?.(hash);
    red.txs.set(hash, { status: "success", value: value.returnValue });
    if (red.tarda) await new Promise((r) => setTimeout(r, red.tarda * (0.7 + Math.random() * 0.6)));
    red.ledger++;
    if (red.corta.delete(paso)) throw new Error("fetch failed");
    return { hash, ledger: red.ledger, ...value };
  }

  /** Lo que comprueba la red de una autorización: de quién es, que valga, que no se haya usado, y que autorice justo eso. */
  function gasta(entry, account, contract, fn, args, adentro = []) {
    const { address, nonce, signatureExpirationLedger, signers, invocation } = inspectAuthEntry(entry);
    if (address !== account || !cuenta(account)) throw auth("InvalidAction");
    if (signatureExpirationLedger <= red.ledger) throw auth("InvalidInput");
    const payload = sha256(buildAuthorizationEntryPreimage(entry, signatureExpirationLedger, NETWORK).toXdr());
    const [firma] = signers[0].signatures ?? [];
    if (!firma || firma.publicKey !== account || !Keypair.fromPublicKey(account).verify(Buffer.from(payload), Buffer.from(firma.signature))) throw auth("InvalidAction");
    const dice = ({ function: f, subInvocations }) => {
      const call = f.value;
      return JSON.stringify([StrKey.encodeContract(call.contractAddress.value.value ?? call.contractAddress.value), String(call.functionName), call.args.map((a) => scValToNative(a)), subInvocations.map(dice)], (_, v) => (typeof v === "bigint" ? Number(v) : v instanceof Uint8Array ? Buffer.from(v).toString("base64url") : v));
    };
    if (dice(invocation) !== JSON.stringify([contract, fn, args, adentro.map((a) => JSON.stringify(a))])) throw auth("InvalidAction");
    if (red.usados.has(`${account}:${nonce}`)) throw auth("ExistingValue");
    red.usados.add(`${account}:${nonce}`);
  }

  const mueve = (de, a, monto) => {
    if ((cuenta(de)?.usdc ?? 0n) < monto) throw no(10);
    cuenta(de).usdc -= monto;
    if (!cuenta(a)) red.cuentas.set(a, { sequence: 1n, usdc: 0n });
    cuenta(a).usdc = (cuenta(a).usdc ?? 0n) + monto;
  };
  const pozo = (id) => red.pozos[id - 1] ?? (() => { throw no(201); })();
  const ganado = (p) => { const n = p.perPerson * BigInt(Math.min(puerta(p.gate).puestos[p.station].count, p.maxPeople)); return n > p.advance ? n : p.advance; };
  const paga = (p) => { const falta = ganado(p) - p.released; if (falta > 0n) mueve(p.contract, p.organizer, falta); p.released += falta; return falta; };
  const termina = (id) => {
    const p = pozo(id);
    if (p.closed) throw no(206);
    const vuelve = p.perPerson * BigInt(p.maxPeople) - ganado(p);
    if (vuelve > 0n) mueve(p.contract, p.sponsor, vuelve);
    paga(p);
    Object.assign(p, { closed: true, refunded: vuelve, people: Math.min(puerta(p.gate).puestos[p.station].count, p.maxPeople) });
    return vuelve;
  };
  const cuentaUna = (gate, r) => {
    const g = puerta(gate);
    if (g.vistas.has(`${r.station}:${r.attendee}`)) return 101;
    const clave = g.claves.get(`${r.station}:${r.scanner}`);
    if (!clave || red.atrasado-- > 0) return 102;
    if (r.at < clave.from) return 103;
    if (r.at > clave.until) return 104;
    if (Math.abs(Math.floor(r.at / 20) - r.window) > 1) return 106;
    g.vistas.add(`${r.station}:${r.attendee}`);
    g.puestos[r.station].count++;
    red.entradas.add(r.attendee);
    return 0;
  };

  const phone = {
    wallets: async (addresses) => addresses.map((a) => ({ exists: Boolean(cuenta(a)), sequence: cuenta(a)?.sequence ?? 0n, usdc: cuenta(a)?.usdc ?? null })),
    latestLedger: async () => red.ledger,
    createAccount: async (address) => {
      const { hash } = await manda("createAccount", {}, () => (red.cuentas.set(address, { sequence: (BigInt(red.ledger) << 32n) + 1n, usdc: null }), {}));
      return { hash, sequence: cuenta(address).sequence };
    },
    async stockUp(payer, amount) {
      await manda("stockUp", {}, () => {
        const antes = cuenta(payer.publicKey()) ?? { sequence: 1n, usdc: 0n };
        red.cuentas.set(payer.publicKey(), { ...antes, usdc: (antes.usdc ?? 0n) + BigInt(amount) * 10_000_000n });
        return {};
      });
    },
    async furnish(pass, organizer) {
      await manda("furnish", {}, () => (red.cuentas.set(organizer.publicKey(), { sequence: 1n, usdc: 0n }), {}));
    },
    sendMoney(transaction, { account, signature, payer }, hooks) {
      const tx = new Transaction(transaction, NETWORK);
      return manda("money", hooks, () => {
        const [, pago] = tx.operations;
        if (tx.source !== account || !Keypair.fromPublicKey(account).verify(Buffer.from(tx.hash()), Buffer.from(signature))) throw new ContractError("La red no aceptó la transacción (txBadAuth)", null);
        if (BigInt(tx.sequence) !== cuenta(account).sequence) throw new ContractError("La red no aceptó la transacción (txBadSeq)", null);
        if (Number(tx.timeBounds.maxTime) < segundos()) throw new ContractError("La red no aceptó la transacción (txTooLate)", null);
        cuenta(account).usdc ??= 0n;
        mueve(payer.publicKey(), pago.destination, BigInt(pago.amount.replace(".", "")));
        cuenta(account).sequence++;
        return {};
      }, Buffer.from(tx.hash()).toString("hex"));
    },
    openStation: (gate, account, entry, hooks) =>
      manda("station", hooks, () => {
        gasta(entry, account, gate, "open_station", [account]);
        const station = puerta(gate).puestos.push({ admin: account, count: 0 }) - 1;
        return { station, returnValue: station };
      }),
    setKey: (gate, { station, key, from, until }, entry, hooks) =>
      manda("setKey", hooks, () => {
        const { admin } = puerta(gate).puestos[station];
        gasta(entry, admin, gate, "set_key", [station, key, from, until]);
        if (until < segundos()) throw no(109);
        puerta(gate).claves.set(`${station}:${key}`, { from: Math.min(from, puerta(gate).claves.get(`${station}:${key}`)?.from ?? from), until });
        return {};
      }),
    deposit: (pool, sponsor, { gate, station, perPerson, maxPeople, advance }, entry, hooks) =>
      manda("deposit", hooks, () => {
        const total = perPerson * BigInt(maxPeople);
        gasta(entry, sponsor, pool, "open", [sponsor, gate, station, Number(perPerson), maxPeople, Number(advance)], [[usdc, "transfer", [sponsor, pool, Number(total)], []]]);
        if (puerta(gate).puestos[station]?.admin !== sponsor) throw no(208);
        mueve(sponsor, pool, total);
        const p = { contract: pool, sponsor, organizer: puerta(gate).organiza ?? "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", gate, station, perPerson, maxPeople, advance, released: 0n, refunded: 0n, closed: false, people: 0 };
        const id = red.pozos.push(p);
        paga(p);
        return { id, returnValue: id };
      }),
    async recordAnyway(gate, reading, hooks) {
      const { hash, returnValue } = await manda("recordAnyway", hooks, () => ({ returnValue: [cuentaUna(gate, reading)] }));
      return { hash, code: returnValue[0] };
    },
    async cancel(pool, id, organizer, hooks) {
      const { hash, returnValue } = await manda("cancel", hooks, () => {
        if (organizer.publicKey() !== pozo(id).organizer) throw auth("InvalidAction");
        return { returnValue: termina(id) };
      });
      return { hash, refunded: returnValue };
    },
    async close(pool, id, hooks) {
      const { hash, returnValue } = await manda("close", hooks, () => {
        if (segundos() <= puerta(pozo(id).gate).cierra) throw no(205);
        return { returnValue: termina(id) };
      });
      return { hash, refunded: returnValue };
    },
    outcome: async (hash) => red.txs.get(hash) ?? { status: "missing" },
  };

  const gate = {
    addPass: () => manda("addPass", {}, () => ({})),
    admit: async (g, pass, account, hooks) => {
      if (red.entradas.has(account)) throw no(4);
      return manda("admit", hooks, () => (red.entradas.add(account), {}));
    },
    redeem: (g, pass, account, benefit, hooks) => manda("redeem", hooks, () => ({})),
    async recordMany(g, reads) {
      const { hash, returnValue } = await manda("recordMany", {}, () => ({ returnValue: reads.map((r) => cuentaUna(g, r)) }));
      return { codes: returnValue, hash: returnValue.includes(0) ? hash : null };
    },
    // Lo que firma la cuenta de prueba que guarda el servidor.
    openStation: async (g, admin) => manda("openStation", {}, () => ({ station: puerta(g).puestos.push({ admin: admin.address, count: 0 }) - 1 })),
    setKey: async (g, k) => manda("setKeyDelServidor", {}, () => (puerta(g).claves.set(`${k.station}:${k.key}`, k), {})),
  };
  const pool = {
    deploy: async () => (await manda("poolContract", {}, () => ({}))) && contratoNuevo(),
    async createGate(contract, terms) {
      const contractId = contratoNuevo();
      await manda("createGate", {}, () => (Object.assign(puerta(contractId), { cierra: terms.closesAt, organiza: terms.organizer }), {}));
      return { contractId };
    },
    fund: (sponsor, amount) => manda("fund", {}, () => (red.cuentas.set(sponsor.publicKey(), { sequence: 1n, usdc: BigInt(amount) * 10_000_000n }), {})),
    open: (contract, terms, sponsor, hooks) => manda("open", hooks, () => ({ id: red.pozos.push({ contract, sponsor: sponsor.address, organizer: puerta(terms.gate).organiza, ...terms, released: 0n, refunded: 0n, closed: false, people: 0 }) })),
    openedBy: async (hash) => (red.txs.has(hash) ? red.txs.get(hash).value : "missing"),
    async settle(contract, id) {
      if (ganado(pozo(id)) === pozo(id).released) return null;
      const { hash, returnValue } = await manda("settle", {}, () => ({ returnValue: paga(pozo(id)) }));
      return { hash, paid: returnValue };
    },
  };
  /** Lo que lee la página del pozo. */
  const read = {
    wasmHash: async () => POOL_WASM,
    async read(contract, method, args = []) {
      if (method === "config") return { asset: usdc, gate_wasm: Buffer.from(GATE_WASM, "hex") };
      if (method === "station") return { count: puerta(contract).puestos[Number(scValToNative(args[0]))].count };
      const p = red.pozos[Number(scValToNative(args[0])) - 1];
      const { cierra } = puerta(p?.gate);
      return p ? { sponsor: p.sponsor, organizer: p.organizer, gate: p.gate, station: p.station, per_person: p.perPerson, max_people: p.maxPeople, advance: p.advance, people: p.people, released: p.released, refunded: p.refunded, closed: p.closed, closes_at: BigInt(Number.isFinite(cierra) ? cierra : 1_900_000_000) } : null;
    },
  };
  return { red, chain: { gate, pool, phone, read }, usdcDe: (address) => Number(cuenta(address)?.usdc ?? 0n) / 1e7 };
}
