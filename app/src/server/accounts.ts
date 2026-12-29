// In English: the Stellar account behind each person, which they never see. Either a test account that this server keeps, or
// their own, through Pollar.
//
// Las cuentas de las personas. Debajo de cada persona hay una cuenta de Stellar que nunca ve.
// AccountProvider es la interfaz; DevAccountProvider la del modo de prueba (SOLO RED DE PRUEBA: el servidor
// guarda la llave); PollarAccountProvider la de la cuenta propia, con Google o con el correo (RUMBO_ACCOUNTS=pollar
// y la clave publicable de Pollar). Las passkeys quedan como esqueleto con TODO.
import { Keypair, Operation, xdr, type Transaction } from "@stellar/stellar-sdk";
import { refillSpares, takeSpareAccount } from "./cuentas-listas.ts";
import { assertTestnet, getEnv } from "./env.ts";
import { getRepo, type Repo } from "./repo.ts";
import { solanaEnabled } from "./solana/index.ts";
import {
  accountExists,
  buyUsdc,
  existingAccounts,
  fundWithFriendbot,
  getSponsor,
  getTestAsset,
  initialTestUsdc,
  keepSponsorFunded,
  keypairSigner,
  NEW_ACCOUNT_XLM,
  ownUsdcIssuer,
  submitClassic,
  submitSponsored,
  walletChain,
  type AuthSigner,
  type TxResult,
  type UsdcPurchase,
} from "./stellar.ts";

type AccountChain = "stellar" | "solana";
const defaultChain = (): AccountChain => solanaEnabled() ? "solana" : "stellar";

export type AccountProviderKind = "dev" | "pollar" | "passkey";

export interface AccountProvider {
  readonly kind: AccountProviderKind;
  /**
   * La cuenta de Stellar de la persona (clave pública). La crea si no existe. Con `usdc` (una entrada paga), además
   * se asegura de que tenga ese saldo de prueba, y lanza UsdcUnavailable si no se consigue. Sin `usdc`, que falte el
   * saldo no frena nada.
   */
  getOrCreateForPerson(personId: string, usdc?: number): Promise<string>;
  /** La cuenta si ya existe, o null. */
  getForPerson(personId: string): Promise<string | null>;
  /** Quien firma por la persona las autorizaciones que le pide el contrato (register, buy). */
  authSigner(personId: string): Promise<AuthSigner>;
  /** Firma por la persona lo que la transacción le pide y la manda, con la comisión patrocinada. */
  signAndSubmit(personId: string, tx: Transaction): Promise<TxResult>;
}

/** Si la red ya no conoce esa cuenta. Que el nodo no conteste no quiere decir eso: se sigue, y si algo anda mal lo dice la inscripción. */
const isGone = (address: string): Promise<boolean> => existingAccounts([address]).then((found) => !found.has(address), () => false);

/** Lo que puede gastar una cuenta que friendbot acaba de crear: sus 10.000 XLM menos la reserva, con algo de sobra. */
const FRIENDBOT_SPENDABLE_XLM = 9_990;

/**
 * SOLO PARA LA RED DE PRUEBA. NUNCA EN PRODUCCIÓN.
 *
 * El servidor le da a cada persona una de las cuentas de repuesto (cuentas-listas.ts) y, si no quedan, la crea con
 * friendbot. Si la entrada es paga, le agrega la línea de confianza al USDC de prueba y le consigue el saldo. Guarda la
 * llave secreta en la base local (tabla dev_accounts) y firma por la persona cuando el contrato se lo pide.
 *
 * Nada de esto vale con plata real: en producción la cuenta es de la persona (Google con Pollar, o
 * una passkey) y el servidor no tiene su llave. La interfaz lo dice: "Modo de prueba: la cuenta la
 * guarda el servidor; en producción es tuya, con Google o con una passkey".
 */
export class DevAccountProvider implements AccountProvider {
  readonly kind = "dev" as const;
  private readonly repo: Repo;

  private readonly chain?: AccountChain;

  constructor(repo: Repo, chain?: AccountChain) {
    assertTestnet();
    this.repo = repo;
    this.chain = chain;
  }

  async getForPerson(personId: string): Promise<string | null> {
    return (await this.repo.getDevAccount(personId))?.publicKey ?? null;
  }

  async getOrCreateForPerson(personId: string, usdc = 0): Promise<string> {
    const solana = (this.chain ?? defaultChain()) === "solana";
    let account = await this.repo.getDevAccount(personId);
    const spare = account || solana ? null : await takeSpareAccount(personId);
    account ??= spare;
    if (!account) {
      const keypair = Keypair.random();
      // Se guarda antes de tocar la red: si algo falla a mitad de camino, el próximo intento sigue desde acá.
      account = await this.repo.saveDevAccount({ personId, publicKey: keypair.publicKey(), secretKey: keypair.secret(), funded: false });
    }
    // En Solana la cuenta de la persona no se fondea ni acepta nada: el servidor paga cada transacción y la
    // compra acuña su saldo de prueba. La llave sigue haciendo falta para firmar la compra.
    if (solana) return account.publicKey;
    const keypair = Keypair.fromSecret(account.secretKey);
    let hasUsdc = false;
    // La que ya estuvo en la red (la de quien vuelve, o una de repuesto) puede no estar más: la red de prueba se reinicia.
    const missing = (account.funded || spare !== null) && (await isGone(account.publicKey));
    if (missing || (!account.funded && spare === null)) hasUsdc = await this.setUpOnChain(keypair, usdc);
    if (!account.funded) await this.repo.markDevAccountFunded(personId);
    if (!account.funded || missing) await refillSpares({ suspect: missing });
    // Una de repuesto no tiene XLM para comprar su saldo inicial. Se lo lleva igual que cualquier cuenta nueva: lo paga la patrocinadora.
    const minimum = spare ? Math.max(initialTestUsdc(), usdc) : usdc;
    if (usdc > 0 && !hasUsdc) await walletChain.topUpTestUsdc(account.publicKey, minimum, keypair);
    return account.publicKey;
  }

  /**
   * Friendbot, línea de confianza al USDC de prueba y saldo inicial, en una sola transacción patrocinada. El saldo lo
   * compra la cuenta con el XLM que le dio friendbot. Si friendbot se queda callado (tiempo límite) o no puede fondear,
   * la cuenta que paga las comisiones crea la cuenta sola: createAccount va primero, en la misma transacción, y la
   * inscripción no se corta por friendbot. Esa cuenta no tiene con qué comprar y queda sin saldo inicial: si después
   * compra una entrada, topUpTestUsdc le consigue lo que le falte.
   *
   * Para una entrada gratis (usdc 0) alcanza con que la cuenta exista, y con friendbot ya existe: no hay plata que mover,
   * y la persona espera un bloque menos. Si después compra algo, topUpTestUsdc agrega la línea de confianza y el saldo.
   *
   * No poder comprar USDC nunca frena la cuenta. Devuelve si quedó con su saldo.
   */
  private async setUpOnChain(keypair: Keypair, usdc: number): Promise<boolean> {
    const address = keypair.publicKey();
    let hayQueCrearla = false;
    let recienFondeada = false;
    // Corre a la vez que friendbot, y nunca falla.
    const patrocinadora = keepSponsorFunded();
    try {
      recienFondeada = await fundWithFriendbot(address);
    } catch (error) {
      console.warn(`[cuentas] Friendbot no fondeó ${address}: la crea la patrocinadora en la misma transacción (${error instanceof Error ? error.message : String(error)})`);
      // Por si igual llegó a existir mientras tanto (friendbot lento, u otro pedido): no vaya a crearla dos veces.
      hayQueCrearla = !(await accountExists(address));
    }
    await patrocinadora;
    if (usdc <= 0 && !hayQueCrearla) return false;

    let compra: UsdcPurchase | null = null;
    const saldo = Math.max(initialTestUsdc(), usdc);
    if (saldo > 0 && (!hayQueCrearla || ownUsdcIssuer())) {
      try {
        // Horizon puede tardar en enterarse de una cuenta recién creada: lo que le dio friendbot ya se sabe.
        compra = await buyUsdc({ destination: address, amount: saldo, payer: keypair, available: recienFondeada ? FRIENDBOT_SPENDABLE_XLM : undefined });
      } catch (error) {
        console.warn(`[cuentas] La cuenta ${address} queda sin saldo inicial: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    for (;;) {
      const operations: xdr.Operation[] = [];
      if (hayQueCrearla) operations.push(Operation.createAccount({ destination: address, startingBalance: NEW_ACCOUNT_XLM, source: getSponsor().publicKey() }));
      operations.push(Operation.changeTrust({ asset: getTestAsset().asset, source: address }));
      if (compra) operations.push(compra.operation);
      try {
        await submitClassic(operations, compra && compra.signer !== keypair ? [keypair, compra.signer] : [keypair]);
        return compra !== null;
      } catch (error) {
        if (hayQueCrearla && (await accountExists(address))) {
          // La fila de la patrocinadora puede tardar: si en ese rato la cuenta apareció (friendbot entró tarde, u otro
          // pedido de la misma persona la creó), sobra solo el createAccount y lo demás se manda de nuevo.
          hayQueCrearla = false;
        } else if (compra) {
          // Lo que se cayó puede ser la compra (el precio se movió): la cuenta se prepara igual, sin saldo.
          console.warn(`[cuentas] La cuenta ${address} se prepara sin saldo inicial: ${error instanceof Error ? error.message : String(error)}`);
          compra = null;
        } else {
          throw error;
        }
      }
    }
  }

  async authSigner(personId: string): Promise<AuthSigner> {
    const account = await this.repo.getDevAccount(personId);
    if (!account) throw new Error(`La persona ${personId} todavía no tiene cuenta: llamá antes a getOrCreateForPerson`);
    return keypairSigner(Keypair.fromSecret(account.secretKey));
  }

  async signAndSubmit(personId: string, tx: Transaction): Promise<TxResult> {
    if ((this.chain ?? defaultChain()) === "solana") throw new Error("En Solana no se mandan transacciones de Stellar: la capa de Solana firma y manda (src/server/solana).");
    return submitSponsored(tx, [await this.authSigner(personId)]);
  }
}

/** La persona tiene su cuenta propia (Pollar): lo que el contrato le pide lo firma su dispositivo, no el servidor. */
export class SignsOnDevice extends Error {
  constructor(personId: string) {
    super(`La cuenta de la persona ${personId} es suya (Pollar): la autorización la firma su dispositivo, con el paso de firma de la inscripción`);
    this.name = "SignsOnDevice";
  }
}

/** Pollar está prendido: RUMBO_ACCOUNTS=pollar y la clave publicable de la app de Pollar. Sin las dos, el modo de prueba. */
export function pollarEnabled(chain: AccountChain = defaultChain()): boolean {
  // En Solana el modo de cuentas es siempre el de prueba: Pollar custodia cuentas de Stellar.
  if (chain === "solana") return false;
  return getEnv("RUMBO_ACCOUNTS") === "pollar" && Boolean(getEnv("NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY"));
}

/**
 * Si, con Pollar prendido, la entrada gratis se saca también sin cuenta, con el nombre y el correo: RUMBO_GUEST_SIGNUP=1.
 * La credencial queda en una cuenta de prueba que guarda el servidor. Apagada, inscribirse pide entrar.
 */
export function guestSignupEnabled(): boolean {
  return getEnv("RUMBO_GUEST_SIGNUP") === "1";
}

/** La clave publicable de Pollar, para el navegador, o null si Pollar no está prendido. */
export function pollarPublishableKey(): string | null {
  return pollarEnabled() ? (getEnv("NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY") ?? null) : null;
}

/**
 * La cuenta con Google o con el correo, a través de Pollar: la persona entra en el navegador, Pollar crea su
 * cuenta de Stellar y custodia la llave, y la persona prueba que es suya (SEP-53, src/server/cuenta-propia.ts).
 * Ahí queda ligada (wallet_links). El servidor no puede firmar por ella: register y buy van en dos pasos, el
 * servidor prepara la autorización y el navegador la firma con Pollar (src/server/evento/inscripcion.ts).
 *
 * Quien no entró con Pollar (una lista importada por quien organiza, el evento de muestra) sigue, SOLO EN LA RED
 * DE PRUEBA, con la cuenta de prueba que guarda el servidor: para esas personas este proveedor es el de prueba.
 */
export class PollarAccountProvider implements AccountProvider {
  readonly kind = "pollar" as const;
  private readonly repo: Repo;
  private readonly fallback: AccountProvider;

  constructor(repo: Repo, fallback: AccountProvider = new DevAccountProvider(repo)) {
    this.repo = repo;
    this.fallback = fallback;
  }

  async getForPerson(personId: string): Promise<string | null> {
    return (await this.repo.getWalletLink(personId))?.publicKey ?? (await this.fallback.getForPerson(personId));
  }

  async getOrCreateForPerson(personId: string, usdc?: number): Promise<string> {
    return (await this.repo.getWalletLink(personId))?.publicKey ?? (await this.fallback.getOrCreateForPerson(personId, usdc));
  }

  async authSigner(personId: string): Promise<AuthSigner> {
    if (await this.repo.getWalletLink(personId)) throw new SignsOnDevice(personId);
    return this.fallback.authSigner(personId);
  }

  async signAndSubmit(personId: string, tx: Transaction): Promise<TxResult> {
    return submitSponsored(tx, [await this.authSigner(personId)]);
  }
}

/**
 * TODO: la cuenta con passkey (passkey-kit o smart-account-kit): una cuenta inteligente cuya firma
 * es la huella o la cara de la persona. La autorización la firma el navegador con WebAuthn.
 */
export class PasskeyAccountProvider implements AccountProvider {
  readonly kind = "passkey" as const;
  private todo(): never {
    throw new Error("TODO: PasskeyAccountProvider todavía no está implementado. Usá RUMBO_ACCOUNTS=dev.");
  }
  getOrCreateForPerson(): Promise<string> { return this.todo(); }
  getForPerson(): Promise<string | null> { return this.todo(); }
  authSigner(): Promise<AuthSigner> { return this.todo(); }
  signAndSubmit(): Promise<TxResult> { return this.todo(); }
}

declare global {
  var __rumboAccounts: AccountProvider | undefined;
}

const providers = new WeakMap<Repo, Partial<Record<AccountChain, AccountProvider>>>();

/** La red del evento manda; sin ella se conserva la configuración del servidor. */
export function getAccountProvider(repo: Repo = getRepo(), chain: AccountChain = defaultChain()): AccountProvider {
  if (globalThis.__rumboAccounts) return globalThis.__rumboAccounts;
  const cached = providers.get(repo) ?? {};
  if (cached[chain]) return cached[chain];

  let provider: AccountProvider;
  if (pollarEnabled(chain)) provider = new PollarAccountProvider(repo, new DevAccountProvider(repo, chain));
  else if (chain === "stellar" && getEnv("RUMBO_ACCOUNTS") === "passkey") provider = new PasskeyAccountProvider();
  else provider = new DevAccountProvider(repo, chain);
  cached[chain] = provider;
  providers.set(repo, cached);
  return provider;
}
