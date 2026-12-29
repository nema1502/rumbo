// In English: the data. One interface, Repo, and one implementation, with the same SQL for SQLite and Postgres. Names and
// emails live here and never go on the chain. The code is in repo/, one file per subject, and the rest of the app imports
// it from here.
//
// Los datos del evento. Repo es la interfaz; SqlRepo la implementación, sobre la capa de src/server/base, con
// las mismas sentencias para los dos motores: SQLite en el desarrollo y las pruebas, Postgres (Supabase) en
// producción. Nombres y correos viven acá, nunca en la cadena.
//
// El código está en repo/, un archivo por tema, y esta es la puerta: el resto de la app importa de acá y no de las
// piezas. Lo que una pieza exporta y no figura en esta lista es solo para las demás.
import { getDb } from "./base/index.ts";
import type { Repo } from "./repo/interfaz.ts";
import { SqlRepo } from "./repo/sql.ts";

// Todo lo que se les puede pedir a los datos, y quien lo cumple.
export type { Repo } from "./repo/interfaz.ts";
export { SqlRepo, SqliteRepo, checkedScannedAt, lockPassForScan } from "./repo/sql.ts";
export { GUIDED_CAPACITY, GUIDED_SAMPLE, SEED_SLUG, SEED_SAMPLE } from "./repo/sql.ts";

// La forma de cada dato.
export type {
  Benefit,
  BenefitKind,
  BenefitPatch,
  CheckIn,
  DevAccount,
  EventAction,
  EventActionKind,
  EventActionVia,
  EventPatch,
  EventRecord,
  EventStats,
  GrantSource,
  ImportRun,
  IssueReservation,
  NewBenefit,
  NewCheckIn,
  NewEvent,
  NewEventAction,
  NewPass,
  NewRedemption,
  NewTicketType,
  Organizer,
  OrganizerSession,
  Pass,
  PassBenefit,
  PassPatch,
  PassStatus,
  PassView,
  Person,
  PollarNotice,
  RecordedRedemption,
  Redemption,
  RedemptionAdmission,
  SyncMark,
  Team,
  TicketType,
  TicketTypeBenefit,
  TicketTypePatch,
  WalletAuthRequest,
  WalletChallenge,
  WalletLink,
  WalletProvider,
} from "./repo/tipos.ts";

// Los tipos de credencial (quién es la persona en el evento) viven en src/lib/credential-kinds.ts.
export { CREDENTIAL_KINDS, isCredentialKind, type CredentialKind } from "../lib/credential-kinds.ts";

// Cuánto dura la reserva de una credencial que se está emitiendo.
export { ISSUE_EXPIRES_MS } from "./repo/filas.ts";

// Por qué se rechaza una lectura, y cuándo dos correos son la misma persona.
export { ClientIdTaken, InvalidScannedAt, RevokedPass } from "./repo/errores.ts";
export { emailKey, normalizeEmail } from "./repo/correos.ts";

// ---------- La instancia ----------

declare global {
  // Sobrevive a las recargas en caliente de next dev: un solo repo por proceso, sobre la base del proceso.
  var __rumboRepo: Repo | undefined;
}

/** El repo de la base que pide RUMBO_REPO (src/server/base): SQLite, Postgres o PGlite. */
export function getRepo(): Repo {
  const db = getDb();
  if (globalThis.__rumboRepo) return globalThis.__rumboRepo;
  const repo = new SqlRepo(db);
  globalThis.__rumboRepo = repo;
  return repo;
}
