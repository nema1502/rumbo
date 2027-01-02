// In English: publishing an event. Each ticket type gets its own contract, because the price and the capacity are fixed when a
// contract is created.
//
// Publicar un borrador: cada tipo de entrada necesita su propio contrato (el precio, el cupo y cuántos canjes
// admite son fijos por contrato), y recién después el evento se ve en la página pública y recibe inscripciones.
// Cada contrato nace con lugar para CONTRACT_BENEFIT_SLOTS canjes, tenga los que tenga tildados su tipo.
// Quien despliega los contratos es un `ContractProvisioner`: el de verdad (networkProvisioner) los crea en la red
// de prueba desde el WASM que ya subió el despliegue de muestra; las pruebas usan uno falso, sin red.
//
// Publicar va de a un contrato por pedido (publishStep): un meetup trae ocho tipos de credencial, y desplegarlos
// todos en un solo pedido tardaba más de un minuto con la pantalla quieta (4-nov-2026). Primero van los tipos que
// se inscriben desde la página (el asistente); apenas tienen su contrato, el evento queda publicado y su página
// abre, aunque falten los del equipo (oradores, jurado, voluntarios...), que siguen en los pasos de después. La
// pantalla /admin/<evento>/publicando pide un paso tras otro y muestra el avance. Si una credencial del equipo se
// emite antes de que su tipo tenga contrato (importar una lista, una credencial importada que se inscribe por la
// página), el contrato se crea en ese momento (ensureTicketTypeContract). Si algo falla, lo que ya se creó queda
// guardado y el siguiente intento sigue desde ahí.
import { Address, Operation, TransactionBuilder, nativeToScVal } from "@stellar/stellar-sdk";
import { isPublicKind } from "../../lib/credential-kinds.ts";
import { BUSY, tryExclusive } from "../compartido.ts";
import { refillSpares } from "../cuentas-listas.ts";
import { allowEventContractInPollar, type AllowOutcome } from "../pollar-politica.ts";
import { presenceChain } from "../presencia/contrato.ts";
import { GateDateInvalid, ensureEventGate } from "../presencia/pozo-evento.ts";
import { addGatePass, getEventGate } from "../presencia/tablas.ts";
import { MAX_DISCARDED, countEventContracts, noteEventContract } from "./contratos-del-evento.ts";
import type { EventRecord, PollarNotice, Repo, TicketType } from "../repo.ts";
import { contractChain, publicationChain, type EventChain } from "../red-evento.ts";
import { getSolanaPass, isSolanaAddress, solanaEnabled } from "../solana/index.ts";
import { INCLUSION_FEE, NETWORK_PASSPHRASE, TX_TIMEOUT_SECONDS, getGate, getRpc, getSponsor, getTestAsset, prepareChannels, readDeployInfo, submitSponsored, toStroops, withSponsorLock } from "../stellar.ts";

/** Lo que fija el contrato de una entrada al crearse. */
export interface ContractSpec {
  /** En USDC de prueba. 0 es gratis. */
  price: number;
  capacity: number;
  /** Cuántos canjes admite (los números de 0 a benefits - 1). */
  benefits: number;
  /** La cuenta de quien organiza, a donde van los pagos. Null: la del despliegue de muestra. */
  organizerAccount: string | null;
  /** La puerta de dos firmas del evento, si tiene (src/server/presencia). Sin ella, la puerta es la cuenta del servidor. */
  gate?: string;
}

export interface ContractProvisioner {
  /** Crea el contrato y devuelve su id. */
  deploy(spec: ContractSpec, chain?: EventChain): Promise<string>;
  /**
   * Le avisa a Pollar que el contrato existe, para que firme por las cuentas que custodia lo que la persona
   * hace en él (register y buy). Sin esto, el de verdad usa allowEventContractInPollar; las pruebas, nada.
   */
  allow?(contractId: string, label: string): Promise<AllowOutcome>;
}

export type PublishFailure = "no_attendee" | "no_free_attendee" | "no_capacity" | "too_many_contracts" | "gate_date" | "deploy_failed" | "busy";

export type PublishResult =
  | { ok: true; deployed: number }
  | { ok: false; reason: PublishFailure; detail: string | null };

/** El avance de publicar: cuántos tipos de credencial ya tienen su contrato, de cuántos, y si el evento ya abrió. */
export interface PublishProgress {
  /** El evento ya se ve en la página pública: los tipos del asistente tienen su contrato. */
  published: boolean;
  /** Cuántos tipos tienen contrato, de `total`. */
  done: number;
  total: number;
  /** Los que se inscriben desde la página (el asistente): con todos listos, el evento se publica. */
  publicDone: number;
  publicTotal: number;
}

export type StepResult = ({ ok: true; deployed: number } & PublishProgress) | { ok: false; reason: PublishFailure; detail: string | null };

declare global {
  /** Un desplegador de mentira para las capturas y las pruebas con un servidor adentro, como __rumboKitChain. En producción se ignora. */
  var __rumboProvisioner: ContractProvisioner | undefined;
}

/** El desplegador de este proceso: el de la red de prueba, o el de mentira que pusieron las capturas y las pruebas. */
export function currentProvisioner(): ContractProvisioner {
  return process.env.NODE_ENV === "production" ? networkProvisioner : (globalThis.__rumboProvisioner ?? networkProvisioner);
}

const publishTurn = (eventId: string) => `publish:${eventId}`;

/**
 * Corre fn con el turno de publicar del evento, o devuelve BUSY si un paso está corriendo. Guardar el borrador lo
 * usa: un paso lee el precio de un tipo, despliega su contrato con ese precio y recién después lo guarda; si el
 * borrador cambiara en el medio, el contrato quedaría con otro precio.
 */
export function withPublishTurn<T>(eventId: string, fn: () => Promise<T>): Promise<T | typeof BUSY> {
  return tryExclusive(publishTurn(eventId), fn);
}

/** Los tipos en el orden en que se despliegan: primero los que se inscriben desde la página, después el resto, cada grupo en su orden. */
export function deployOrder(types: readonly TicketType[]): TicketType[] {
  return [...types.filter((t) => isPublicKind(t.credentialKind)), ...types.filter((t) => !isPublicKind(t.credentialKind))];
}

/** Si el tipo ya tiene con qué emitir: su contrato, o el del evento (los de muestra, armados a mano). */
const hasContract = (event: EventRecord, type: TicketType): boolean => Boolean(type.contractId ?? event.contractId);

function progressOf(event: EventRecord, types: readonly TicketType[]): PublishProgress {
  const publics = types.filter((t) => isPublicKind(t.credentialKind));
  return {
    published: event.published,
    done: types.filter((t) => hasContract(event, t)).length,
    total: types.length,
    publicDone: publics.filter((t) => hasContract(event, t)).length,
    publicTotal: publics.length,
  };
}

/** Cómo va la publicación del evento, sin tocar nada: para el panel ("Terminar de preparar") y la pantalla de publicar. */
export async function publishProgress(repo: Repo, event: EventRecord): Promise<PublishProgress> {
  return progressOf(event, await repo.listTicketTypes(event.id));
}

/** Si todavía queda algo por preparar: el evento sin publicar, o algún tipo sin contrato. */
export const isPublishPending = (p: PublishProgress): boolean => !p.published || p.done < p.total;

// 64 es el máximo que acepta el contrato (MAX_BENEFITS en contracts/rumbo-pass/src/lib.rs): así queda lugar para sumar canjes después de publicar.
export const CONTRACT_BENEFIT_SLOTS = 64;

/**
 * Crea el contrato de un tipo, lo guarda si sigue sin uno y le avisa a Pollar. Devuelve el contrato que quedó. En un evento
 * con la puerta de dos firmas, el de quienes asisten nace con esa puerta y se suma a ella antes de que lo use nadie: si
 * sumarlo falla es como si no se hubiera creado, y el próximo intento hace otro.
 */
async function deployFor(repo: Repo, event: EventRecord, type: TicketType, provisioner: ContractProvisioner, chain: EventChain): Promise<{ contractId: string; created: boolean }> {
  const gate = chain === "stellar" && isPublicKind(type.credentialKind) ? await ensureEventGate(event) : null;
  const contractId = await provisioner.deploy({
    price: type.priceUsdc,
    capacity: event.capacity ?? 0,
    benefits: CONTRACT_BENEFIT_SLOTS,
    organizerAccount: chain === "stellar" ? event.organizerAccount : null,
    ...(gate ? { gate } : {}),
  }, chain);
  const actual = contractChain(contractId);
  if (actual && actual !== chain) throw new Error("El contrato creado pertenece a otra red.");
  if (gate) {
    await presenceChain().gate.addPass(gate, contractId);
    await addGatePass(event.id, contractId);
  }
  await noteEventContract(event.id, type.id, contractId);
  // Solo si la entrada sigue sin contrato: el que ya tiene (con inscriptos, quizás) no se pisa nunca.
  if (await repo.setTicketTypeContractIfEmpty(type.id, contractId)) {
    // Con cuentas de Pollar, su firmante tiene que conocer el contrato; si el aviso falla, publicar sigue y
    // queda anotado: el panel lo muestra y lo reintenta (retryPollarNotices).
    if (chain === "stellar") await noticePollar(repo, event, { ...type, contractId }, provisioner);
    return { contractId, created: true };
  }
  console.warn(`[publicar] La entrada ${type.id} ya tenía contrato: el recién creado (${contractId}) queda sin usar`);
  const current = await repo.getTicketType(type.id);
  return { contractId: current?.contractId ?? contractId, created: false };
}

/** Le avisa a Pollar del contrato del tipo y anota cómo salió. Nunca lanza: un aviso que falla no frena a quien publica. */
async function noticePollar(repo: Repo, event: EventRecord, type: TicketType & { contractId: string }, provisioner: ContractProvisioner): Promise<PollarNotice> {
  let notice: PollarNotice;
  try {
    const outcome = await (provisioner.allow ?? allowEventContractInPollar)(type.contractId, `${event.name}: ${type.name}`);
    notice = outcome.ok ? "ok" : outcome.reason === "not_configured" ? "not_configured" : "failed";
  } catch (error) {
    console.warn(`[publicar] El aviso a Pollar del contrato ${type.contractId} falló: ${error instanceof Error ? error.message : String(error)}`);
    notice = "failed";
  }
  // Sin clave no se envió nada: solo una aceptación puede levantar un rechazo anterior.
  if (type.pollarNotice === "failed" && notice !== "ok") return "failed";
  try {
    await repo.setTicketTypePollarNotice(type.id, type.contractId, notice);
  } catch (error) {
    console.warn(`[publicar] No se pudo anotar el aviso a Pollar de ${type.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return notice;
}

/** Los tipos del evento cuyo contrato Pollar no aceptó: el panel los lista con "Reintentar". */
export function pollarRejected(types: readonly TicketType[]): TicketType[] {
  return types.filter((t) => t.contractId && !isSolanaAddress(t.contractId) && t.pollarNotice === "failed");
}

/** Vuelve a avisarle a Pollar de los contratos que no aceptó. Devuelve cuántos siguen sin aceptar. */
export async function retryPollarNotices(repo: Repo, event: EventRecord, provisioner: ContractProvisioner = currentProvisioner()): Promise<number> {
  let left = 0;
  for (const type of pollarRejected(await repo.listTicketTypes(event.id))) {
    if ((await noticePollar(repo, event, { ...type, contractId: type.contractId as string }, provisioner)) === "failed") left++;
  }
  return left;
}

/** Un paso, con el turno ya tomado. Se vuelve a leer todo: lo que leyó quien llamó puede ser de antes de otro paso. */
async function stepLocked(repo: Repo, eventId: string, provisioner: ContractProvisioner, requestedChain?: EventChain): Promise<StepResult> {
  let event = await repo.getEventById(eventId);
  if (!event) return { ok: false, reason: "deploy_failed", detail: "el evento ya no existe" };
  let types = await repo.listTicketTypes(event.id);
  // Lo que pide un borrador para abrir. Ya publicado, eso se revisó al abrir: los pasos que siguen solo terminan
  // las credenciales del equipo (y un evento de muestra, armado a mano, no se vuelve a juzgar).
  if (!event.published) {
    const attendees = types.filter((t) => isPublicKind(t.credentialKind));
    if (attendees.length === 0) return { ok: false, reason: "no_attendee", detail: null };
    if (!attendees.some((t) => t.priceUsdc === 0)) return { ok: false, reason: "no_free_attendee", detail: null };
    const capacity = event.capacity ?? 0;
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) return { ok: false, reason: "no_capacity", detail: null };
  }

  // La puerta de dos firmas, si se eligió, en un paso aparte: es otro contrato, y un paso tiene un minuto.
  const gate = await getEventGate(event.id);
  let chain: EventChain;
  try {
    chain = publicationChain(event, types, Boolean(gate), requestedChain);
  } catch (error) {
    return { ok: false, reason: "deploy_failed", detail: error instanceof Error ? error.message : String(error) };
  }
  if (gate && !gate.contractId) {
    try {
      await ensureEventGate(event);
    } catch (error) {
      if (error instanceof GateDateInvalid) return { ok: false, reason: "gate_date", detail: null };
      return { ok: false, reason: "deploy_failed", detail: error instanceof Error ? error.message : String(error) };
    }
    return { ok: true, deployed: 0, ...progressOf(event, types) };
  }

  let deployed = 0;
  const ready = (t: TicketType) => hasContract(event as EventRecord, t);
  const next = deployOrder(types).find((t) => !ready(t));
  // El tope de un borrador: un contrato por tipo y los que guardar el borrador deja descartar (contratos-del-evento.ts).
  // Guardar ya frena antes; esto es por si algo se le escapa: un borrador nunca crea contratos sin fin.
  if (next && !event.published && (await countEventContracts(event.id)) >= types.length + MAX_DISCARDED) {
    return { ok: false, reason: "too_many_contracts", detail: null };
  }
  if (next) {
    try {
      if ((await deployFor(repo, event, next, provisioner, chain)).created) deployed++;
    } catch (error) {
      return { ok: false, reason: "deploy_failed", detail: error instanceof Error ? error.message : String(error) };
    }
    types = await repo.listTicketTypes(event.id);
  }
  // Con todos los del asistente listos, la página abre: los del equipo siguen en los pasos de después.
  if (!event.published && types.filter((t) => isPublicKind(t.credentialKind)).every(ready)) {
    event = await repo.updateEvent(event.id, { published: true });
  }
  return { ok: true, deployed, ...progressOf(event, types) };
}

/**
 * Un paso de publicar: crea el contrato de un solo tipo de credencial (primero los del asistente, después los del
 * equipo) y, apenas los del asistente tienen el suyo, marca el evento como publicado. Devuelve el avance, o el
 * motivo si no se pudo. Un solo paso por evento a la vez: dos pestañas (o un doble clic) desplegaban el doble de
 * contratos y el segundo pisaba el contrato de una entrada que ya tenía inscriptos. Mientras uno trabaja, el otro
 * recibe "busy" sin esperar.
 */
export async function publishStep(repo: Repo, event: EventRecord, provisioner: ContractProvisioner = currentProvisioner(), requestedChain?: EventChain): Promise<StepResult> {
  const outcome = await tryExclusive(publishTurn(event.id), () => stepLocked(repo, event.id, provisioner, requestedChain));
  return outcome === BUSY ? { ok: false, reason: "busy", detail: null } : outcome;
}

/**
 * Publica el evento entero de una vez: los pasos de publishStep uno tras otro, con el turno tomado todo el tiempo
 * (lo usan el servidor MCP y las pruebas, que no tienen una pantalla que muestre el avance). Termina cuando todos
 * los tipos tienen contrato. Ya publicado y completo, no hace nada.
 */
export async function publishEvent(repo: Repo, event: EventRecord, provisioner: ContractProvisioner = currentProvisioner(), requestedChain?: EventChain): Promise<PublishResult> {
  const outcome = await tryExclusive(publishTurn(event.id), async (): Promise<PublishResult> => {
    let deployed = 0;
    // Cada paso crea un contrato o termina: nunca más vueltas que tipos (y una para publicar, o para la puerta).
    for (let round = 0; ; round++) {
      const step = await stepLocked(repo, event.id, provisioner, requestedChain);
      if (!step.ok) return step;
      deployed += step.deployed;
      if ((step.published && step.done >= step.total) || round > step.total) return { ok: true, deployed };
    }
  });
  return outcome === BUSY ? { ok: false, reason: "busy", detail: null } : outcome;
}

/** Cuánto espera ensureTicketTypeContract el turno de publicar si otro paso lo tiene: un despliegue tarda unos segundos. */
const ENSURE_WAIT_MS = 90_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** El tipo de credencial no tiene contrato y no se pudo crear ahora: quien emitía la credencial lo trata como un fallo para reintentar. */
export class ContractNotReady extends Error {
  constructor(detail: string) {
    super(`La credencial todavía no tiene su contrato: ${detail}`);
    this.name = "ContractNotReady";
  }
}

/**
 * El contrato con el que se emite una credencial de ese tipo: el suyo, el del evento, o uno nuevo creado en este
 * momento si el evento abrió antes de que le llegara el turno a ese tipo (las credenciales del equipo se terminan
 * de preparar después de publicar). Toma el mismo turno que publicar, esperándolo si otro paso lo tiene, así nunca
 * se crean dos contratos para el mismo tipo. Si no se puede, lanza ContractNotReady.
 */
export async function ensureTicketTypeContract(
  repo: Repo,
  event: EventRecord,
  type: TicketType,
  provisioner: ContractProvisioner = currentProvisioner(),
  waitMs: number = ENSURE_WAIT_MS,
): Promise<string> {
  const known = type.contractId ?? event.contractId;
  if (known) return known;
  const started = Date.now();
  for (let pause = 100; ; pause = Math.min(pause * 2, 1000)) {
    const outcome = await tryExclusive(publishTurn(event.id), async (): Promise<string> => {
      const current = await repo.getTicketType(type.id);
      if (!current || current.eventId !== event.id) throw new ContractNotReady(`el tipo ${type.id} ya no existe`);
      const fresh = (await repo.getEventById(event.id)) ?? event;
      const ready = current.contractId ?? fresh.contractId;
      if (ready) return ready;
      try {
        const chain = publicationChain(fresh, await repo.listTicketTypes(fresh.id), Boolean(await getEventGate(fresh.id)));
        return (await deployFor(repo, fresh, current, provisioner, chain)).contractId;
      } catch (error) {
        throw new ContractNotReady(error instanceof Error ? error.message : String(error));
      }
    });
    if (outcome !== BUSY) return outcome;
    if (Date.now() - started > waitMs) throw new ContractNotReady("otro paso de publicar sigue con el turno");
    await sleep(pause);
  }
}

const u32 = (n: number) => nativeToScVal(n, { type: "u32" });

/** Los argumentos del constructor de rumbo-pass, en su orden: quien organiza, Rumbo, la puerta, el activo, el precio, la comisión, el cupo y los canjes. */
export function constructorArgs(spec: ContractSpec, accounts: { organizer: string; treasury: string; gate: string; asset: string }, feeBps: number) {
  return [
    new Address(accounts.organizer).toScVal(),
    new Address(accounts.treasury).toScVal(),
    new Address(accounts.gate).toScVal(),
    new Address(accounts.asset).toScVal(),
    nativeToScVal(toStroops(spec.price), { type: "i128" }),
    u32(feeBps),
    u32(spec.capacity),
    u32(spec.benefits),
  ];
}

/**
 * Crea un contrato nuevo desde el WASM que subió el despliegue de muestra (su hash está en
 * contracts/rumbo-pass/deploy/testnet.json), con las cuentas y el activo del mismo despliegue.
 */
/** La comisión de la tesorería en Solana, donde no hay un despliegue de muestra que la fije: 2,5 por ciento. */
export const DEFAULT_FEE_BPS = 250;

/**
 * En Solana, el "contrato" de un tipo de credencial es su registro (src/server/solana): una cuenta con el precio, el
 * cupo y los canjes en el memo de su creación. No hay despliegue de muestra ni Pollar.
 */
async function deployOnSolana(spec: ContractSpec): Promise<string> {
  return (await getSolanaPass()).deploy({ price: spec.price, capacity: spec.capacity, benefits: spec.benefits, feeBps: DEFAULT_FEE_BPS, organizer: null });
}

export const networkProvisioner: ContractProvisioner = {
  async allow(contractId, label) {
    // Pollar firma solo en Stellar: en Solana no hay a quién avisarle.
    if (solanaEnabled() || isSolanaAddress(contractId)) return { ok: false, reason: "not_configured", detail: null };
    return allowEventContractInPollar(contractId, label);
  },
  async deploy(spec, chain = solanaEnabled() ? "solana" : "stellar") {
    if (chain === "solana") return deployOnSolana(spec);
    const info = readDeployInfo();
    const wasmHash = typeof info?.raw.wasmHash === "string" ? info.raw.wasmHash : null;
    const organizer = spec.organizerAccount ?? info?.accounts.organizer ?? null;
    const { treasury, gate } = info?.accounts ?? {};
    if (!info || !wasmHash || !organizer || !treasury || !gate) {
      throw new Error("Falta el despliegue de muestra (contracts/rumbo-pass/deploy/testnet.json) para crear el contrato del evento.");
    }
    // La puerta de dos firmas es un contrato del evento, no la cuenta que firma en el servidor.
    if (spec.gate == null && gate !== getGate().publicKey()) {
      throw new Error("La puerta del despliegue no coincide con la del servidor.");
    }
    const feeBps = Object.values(info.events)[0]?.feeBps ?? DEFAULT_FEE_BPS;
    const args = constructorArgs(spec, { organizer, treasury, gate: spec.gate ?? gate, asset: getTestAsset().contract }, feeBps);
    // Lo que viene después de publicar es gente inscribiéndose.
    prepareChannels();
    await refillSpares();
    return withSponsorLock(async () => {
      const sponsor = getSponsor();
      const account = await getRpc().getAccount(sponsor.publicKey());
      const tx = new TransactionBuilder(account, { fee: INCLUSION_FEE, networkPassphrase: NETWORK_PASSPHRASE })
        .addOperation(
          Operation.createCustomContract({
            address: new Address(sponsor.publicKey()),
            wasmHash: Buffer.from(wasmHash, "hex"),
            constructorArgs: args,
            salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))),
          }),
        )
        .setTimeout(TX_TIMEOUT_SECONDS)
        .build();
      const result = await submitSponsored(tx);
      if (typeof result.returnValue !== "string") throw new Error("La red no devolvió el id del contrato nuevo.");
      return result.returnValue;
    });
  },
};
