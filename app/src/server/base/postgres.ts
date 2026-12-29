// El motor de producción: Postgres en Supabase, por el pooler en modo transacción (Supavisor, puerto 6543),
// con el driver postgres (porsager). Ese pooler le da a cada transacción una conexión cualquiera del servidor:
// no sostiene sentencias preparadas con nombre (prepare: false) ni nada que viva en la sesión, así que acá no
// hay SET, ni LISTEN, ni candados de sesión. El paquete se carga recién cuando hace falta: con SQLite no se toca.
import fs from "node:fs";
import type { Sql, TransactionSql } from "postgres";
import { getEnv } from "../env.ts";
import { assertCurrentTarget, assertRehearsalTarget } from "./ensayo.ts";
import type { SecretCodec } from "./cifrado.ts";
import { normalizePgRow, toDollarParams, withoutNul, type Db, type Row, type SqlValue } from "./comun.ts";

type Runner = Sql | TransactionSql;

const toPg = (params: readonly SqlValue[]): unknown[] => withoutNul(params).map((v) => (v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v) : v));

/**
 * Una consulta por conexión a la vez. Si la que está en curso no lleva parámetros, el driver manda la siguiente sin esperar que
 * termine; el pooler, que entre una y otra puede cambiar de servidor, deja a la segunda esperando para siempre, y la página se
 * cuelga. Con esto cada consulta ocupa su conexión hasta el final. Bajar max_pipeline a cero no sirve: rompe las transacciones.
 */
const ALONE = { prepare: false, onexecute: () => false };

/** Las sentencias sobre una conexión: la del pool, o la de una transacción. */
class PgRunner implements Db {
  readonly engine = "postgres" as const;
  readonly dialect = "postgres" as const;
  readonly secrets: SecretCodec;
  private readonly runner: () => Promise<Runner>;
  private readonly inTransaction: boolean;
  private readonly target = process.env.RUMBO_ENSAYO_DESTINO;

  constructor(runner: () => Promise<Runner>, secrets: SecretCodec, inTransaction: boolean) {
    this.runner = runner;
    this.secrets = secrets;
    this.inTransaction = inTransaction;
  }

  // Esperar el driver puede ceder el turno. Comprobar también al despachar, antes de usar el pool o la transacción.
  private async dispatch<T>(send: (runner: Runner) => PromiseLike<T>): Promise<T> {
    assertCurrentTarget(this.target);
    const runner = await this.runner();
    assertCurrentTarget(this.target);
    return send(runner);
  }

  async all(sql: string, params: readonly SqlValue[] = []): Promise<Row[]> {
    const rows = await this.dispatch((r) => r.unsafe(toDollarParams(sql), toPg(params) as never[], ALONE).catch(rethrowWithTlsHint));
    return Array.from(rows as unknown as Row[], normalizePgRow);
  }

  async one(sql: string, params: readonly SqlValue[] = []): Promise<Row | null> {
    return (await this.all(sql, params))[0] ?? null;
  }

  async run(sql: string, params: readonly SqlValue[] = []): Promise<number> {
    const result = await this.dispatch((r) => r.unsafe(toDollarParams(sql), toPg(params) as never[], ALONE).catch(rethrowWithTlsHint));
    return result.count ?? 0;
  }

  async exec(script: string): Promise<void> {
    // El protocolo simple acepta varias sentencias juntas (y ningún parámetro).
    await this.dispatch((r) => r.unsafe(script, [], ALONE).simple());
  }

  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    const work = async (tx: Db) => {
      assertCurrentTarget(this.target);
      const result = await fn(tx);
      assertCurrentTarget(this.target); // Si cambió durante la operación, rollback en vez de commit.
      return result;
    };
    if (this.inTransaction) return work(this);
    return this.dispatch((sql) => (sql as Sql).begin(async (tx) => work(new PgRunner(async () => tx, this.secrets, true)))) as Promise<T>;
  }

  async close(): Promise<void> {
    if (this.inTransaction) return;
    await ((await this.runner()) as Sql).end({ timeout: 5 });
  }
}

/** Si la cadena apunta a esta misma máquina: ahí no hay TLS (las pruebas con el servidor local de PGlite). */
function isLocal(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * TLS con el certificado del servidor verificado de verdad: "require" a secas cifra pero no comprueba quién
 * está del otro lado, y una conexión así se puede interceptar. El pooler de Supabase presenta un certificado de
 * una autoridad pública, así que alcanza con las del sistema. Si un servidor presentara uno de una autoridad
 * propia, RUMBO_PG_CA la suma: la ruta a su archivo .crt, o el PEM entero.
 */
export function tlsOptions(url: string): false | { rejectUnauthorized: true; ca?: string } {
  if (isLocal(url)) return false;
  const ca = getEnv("RUMBO_PG_CA");
  if (!ca) return { rejectUnauthorized: true };
  return { rejectUnauthorized: true, ca: ca.includes("-----BEGIN") ? ca : fs.readFileSync(ca, "utf8") };
}

const TLS_ERRORS = new Set(["SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "DEPTH_ZERO_SELF_SIGNED_CERT", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY"]);

/** Un certificado que no se pudo verificar se explica, porque el arreglo es una variable y no un reintento. */
function rethrowWithTlsHint(error: unknown): never {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  if (!TLS_ERRORS.has(code)) throw error;
  throw new Error(
    `No se pudo verificar el certificado del servidor de la base (${code}). Si la base es Supabase, su certificado lo firma una autoridad propia (Supabase Root 2021 CA): bajá el .crt desde su panel (Database, SSL) y ponelo en RUMBO_PG_CA, la ruta al archivo o el PEM entero.`,
    { cause: error },
  );
}

/**
 * El pool de Postgres. Pocas conexiones por instancia (RUMBO_PG_POOL_MAX, cinco): en Vercel hay muchas
 * instancias y el pooler de Supabase reparte las suyas entre todas. Las que quedan quietas se cierran solas.
 */
export function openPostgres(url: string, secrets: SecretCodec): Db {
  assertRehearsalTarget(url);
  let pool: Promise<Sql> | null = null;
  const connect = (): Promise<Sql> =>
    (pool ??= import("postgres").then(({ default: postgres }) =>
      postgres(url, {
        // El pooler en modo transacción no guarda sentencias preparadas entre una transacción y otra.
        prepare: false,
        max: Number(getEnv("RUMBO_PG_POOL_MAX", "5")),
        idle_timeout: 20,
        connect_timeout: 15,
        max_lifetime: 60 * 30,
        // Supabase pide TLS, y se verifica el certificado; el servidor local de las pruebas no tiene TLS.
        ssl: tlsOptions(url),
        onnotice: () => undefined,
        // Los conteos (bigint) como número, como los da SQLite.
        types: { int8: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) } },
      }),
    ));
  return new PgRunner(connect, secrets, false);
}
