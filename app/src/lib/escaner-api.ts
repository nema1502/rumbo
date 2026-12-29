// In English: what the scanner and the server say to each other, and the verdict of each scan, which the phone decides without a
// network.
//
// Lo que comparten el servidor y el escáner del voluntario: la forma de lo que viaja por /api/scan
// y el veredicto de cada lectura, que se decide en el navegador, sin red.
//
// El voluntario abre su puesto con red una vez, con el código que le dio quien organiza (uno por
// puesto: la puerta, la mesa del almuerzo; los emite el panel, src/server/panel.ts). Recibe la
// clave pública del evento (para verificar las credenciales), su puesto y la lista de pases con lo que trae
// cada uno y lo que ya se usó. Después decide solo. Lo que registra va a una cola local
// (src/lib/cola.ts) y, cuando hay red, a /api/scan/sync, que lo lleva al contrato con la cuenta de puerta.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { CredentialKind } from "./credential-kinds.ts";
import type { SampleStation } from "./guia-muestra.ts";
import type { ScanProof } from "./presencia-lectura.ts";
import type { QrVerification } from "./qr-codec.ts";
import type { QrGate } from "./qr-verify.ts";

export type StationKind = "gate" | "benefit" | "stand" | "mesa";

/** Un canje que se puede entregar en una mesa, tal como lo muestra el selector del escáner. */
export interface ScanMesaOption {
  /** El id del beneficio: el canje que el escáner registra va con este id (items.benefitId). */
  id: string;
  /** El nombre del canje: en grande en el escáner mientras es el que se entrega. */
  name: string;
  /** Si es comida (isFoodBenefit): desde esa opción se ve la dieta de quien la trae. */
  food?: boolean;
  /** El tope del canje (150 poleras): cuántos quedan según el servidor y, si se pasó, por cuántos. Null si no tiene tope. */
  stock?: { total: number; left: number; over?: number } | null;
}

/** Un puesto: la puerta (check-in), la mesa de un beneficio (canje), el stand de quien auspicia (visita) o una mesa entera (un código para los canjes que comparten mesa). */
export interface ScanStation {
  /** Solo local: esta mesa dejó de admitir lecturas. */
  tableChanged?: true;
  /** Solo en la foto del puesto: huellas de bajas, nunca los ids o datos personales. */
  revoked?: string[];
  /** La opción usa las huellas calculadas con el id de la mesa, no el del canje. */
  revocationScope?: string;
  /** "gate" para la puerta; el id del beneficio para un puesto de canje; el id del stand para un stand; en una mesa compartida, la clave estable del grupo. */
  id: string;
  kind: StationKind;
  /** El nombre del beneficio, de quien auspicia o de la mesa. Para la puerta va vacío: el escáner lo traduce. */
  name: string;
  /** Dónde está el puesto ("Mesa del almuerzo"), si quien organizó lo dijo. */
  place: string | null;
  /** Si es un puesto de comida (almuerzo, refrigerio, cena): ahí se muestra la dieta de cada persona, en grande. */
  food?: boolean;
  /** Solo en una mesa entera: lo que se puede entregar ahí. El escáner elige con el selector qué se entrega ahora. */
  options?: ScanMesaOption[];
}

export const GATE_STATION: ScanStation = { id: "gate", kind: "gate", name: "", place: null };

export interface ScanEvent {
  id: string;
  slug: string;
  name: string;
  startsAt: string;
  /** Cuándo termina el evento, o null si no se puso. Una foto guardada antes de #68 no lo trae: ahí no se sabe. */
  endsAt?: string | null;
  timezone: string;
  place: string;
  /** Todos los puestos del evento, para mostrar; el del voluntario es el de la foto. */
  stations: ScanStation[];
}

/** Un pase, visto desde el escáner: quién es, qué trae y qué ya usó. Nunca el correo. */
export interface ScanPassInfo {
  /** Solo para la puerta, si la persona eligió un personaje. */
  characterCode?: string;
  id: string;
  name: string;
  /** Los ids de los beneficios que trae el pase. */
  benefits: string[];
  checkedInAt: string | null;
  /** Id del beneficio ya canjeado y cuándo. */
  redeemed: Record<string, string>;
  /** Quién es en el evento (jurado, mentoría...). Una foto vieja no lo trae: se toma como asistente. */
  credential?: CredentialKind;
  /** El equipo, si el evento se inscribe por equipos. */
  team?: string | null;
  /** La restricción de dieta. Solo viaja a los puestos de comida, no a la puerta ni a los demás. */
  diet?: string | null;
  /**
   * Los stands que ya visitó y cuándo. En el escáner de un stand viene solo el suyo: quien auspicia nunca se
   * entera de qué otros stands visitó la persona. Las fotos viejas, guardadas antes de los stands, no lo traen.
   */
  visited?: Record<string, string>;
  /** Solo en un evento con puerta: el final de la cuenta de esta entrada. El QR que firma el celular tiene que ser de esa (claimsAnotherPass). */
  accountTag?: string;
  /** Solo en la puerta de dos firmas: se puede releer para el auspicio sin volver a dar entrada. */
  printedEntry?: true;
}

/** Cuántas letras de la cuenta viajan en la foto: alcanzan para que la de otra persona no coincida. */
const ACCOUNT_TAG_LENGTH = 12;
export const accountTag = (account: string): string => account.slice(-ACCOUNT_TAG_LENGTH);

/**
 * La puerta del evento, si tiene. Viaja en todos los puestos desde que se publica, aunque no haya pozo: el QR firmado
 * por el celular se muestra igual en la puerta, en las mesas y en los stands, y todos tienen que poder comprobarlo.
 */
export interface ScanGate extends QrGate {
  /** El puesto que cuenta a la gente para el auspicio. Null si no hay pozo, y siempre en las mesas y los stands. */
  station: number | null;
  /**
   * Cómo está la llave de este celular. "none": no mandó ninguna; "waiting": espera que la autoricen;
   * "active": sus lecturas cuentan; "retired": ya no cuentan. Con cualquiera de las cuatro, la gente entra igual.
   */
  key: "none" | "waiting" | "active" | "retired";
  /** Si el auspicio ya llegó a su tope de personas: desde ahí la gente entra igual y no se paga por ella. */
  full?: boolean;
  /** Los celulares los autoriza quien auspicia, con su llave, y no quien organiza. */
  sponsorDecides?: true;
  /** Solo en el evento de muestra. */
  sample?: true;
}

/** Cómo contestó una persona a "¿querés compartir tu contacto con este stand?". */
export type ConsentState = "pending" | "granted" | "declined";

/** Una visita al stand, como la ve su escáner: el nombre solo aparece si la persona aceptó compartir su contacto. */
export interface ScanStandVisit {
  passId: string;
  at: string;
  consent: ConsentState;
  name: string | null;
}

/** Lo que el escáner de un stand muestra de su propio stand. */
export interface ScanStandInfo {
  visits: ScanStandVisit[];
}

/** La foto del evento que baja el escáner al abrir el puesto y cada vez que sincroniza. */
export interface ScanSnapshot {
  event: ScanEvent;
  /** El puesto que abre el código del voluntario. */
  station: ScanStation;
  /** La clave pública del evento en base64url: con ella el escáner verifica cada credencial sin red. La privada no sale del servidor. */
  publicKey: string;
  passes: ScanPassInfo[];
  /** Solo en el escáner de un stand: sus visitas y quién aceptó compartir su contacto. */
  stand?: ScanStandInfo;
  generatedAt: string;
  /**
   * Si el beneficio del puesto tiene tope (150 poleras): cuántos hay, cuántos quedan según el servidor y, si
   * dos mesas sin red entregaron de más, por cuántas se pasó (`over`; una foto vieja no lo trae).
   */
  stock?: { total: number; left: number; over?: number } | null;
  /** Solo si el evento tiene puerta. */
  gate?: ScanGate;
  /** Solo en el evento de muestra: sus puestos con sus códigos, para pasar de uno a otro sin escribirlos. */
  sampleStations?: SampleStation[];
  /**
   * Solo al abrir el puesto: la ficha de sesión firmada por el servidor, atada al código y a este celular, que el
   * escáner manda desde ahí en vez del código (sync, buscar, agregar), y hasta cuándo vale (treinta y seis horas).
   */
  session?: { token: string; expiresAt: string };
}

type VerdictAction = "checkin" | "redeem" | "visit";
/** presence: solo la relectura para el auspicio, nunca una entrada. */
export type ScanAction = VerdictAction | "presence";

/**
 * Cómo se leyó la credencial, según lo comprobó el servidor: el QR del celular ("live"), el QR fijo de la
 * credencial impresa ("printed") o marcada a mano en la puerta ("manual", sin QR). Queda en el espejo.
 */
export type ScanVia = "live" | "printed" | "manual";

/** Lo que el escáner registró y manda a sincronizar. */
export interface ScanItem {
  /** En la cola local, la composición comprobable de una mesa anterior a 050. */
  mesaIds?: string[];
  /** El id que le puso el escáner: con el mismo id el servidor no registra dos veces. */
  clientId: string;
  action: ScanAction;
  passId: string;
  /** El beneficio canjeado, solo en un canje. */
  benefitId: string | null;
  scannedAt: string;
  scannerId: string;
  /**
   * El texto del QR que se leyó (el del celular o el impreso). Toda lectura lo lleva: el servidor vuelve a
   * comprobar la firma con la clave del evento y que sea de este mismo pase antes de registrarla, así con un
   * código de puesto no se registran entradas, canjes ni visitas de credenciales que nunca pasaron por ahí.
   * La ventana de tiempo no se exige, porque la cola puede subir mucho después de la lectura. Solo falta en
   * una entrada marcada a mano en la puerta (`via: "manual"`).
   */
  qr?: string;
  /**
   * "manual": la entrada la marcó a mano el voluntario de la puerta, desde el buscador, sin QR. Solo vale con
   * el código (o la sesión) de la Puerta. El id de escáner lo marca el servidor ("manual:puerta:<celular>").
   */
  via?: "manual";
  /** En la puerta, si el QR lo firmó el celular y este también tiene su llave: la firma de esta lectura. */
  proof?: ScanProof;
}

/**
 * Qué pasó con cada registro: llegó al contrato (synced), el contrato dijo que ya estaba hecho
 * (duplicate, "doble, revisar"), hay que volver a intentar (retry: sin red, o un canje antes de que
 * llegue la entrada de otro puesto) o no va a entrar nunca (rejected: un pase que no es del evento,
 * o un registro que no es de este puesto).
 */
export type ScanItemStatus = "synced" | "duplicate" | "retry" | "rejected";

/** Un canje que entró, pero con él se pasó el tope del beneficio (dos mesas sin red lo entregaron de más). */
export const STOCK_EXCEEDED = "stock_exceeded";

export interface ScanItemResult {
  clientId: string;
  status: ScanItemStatus;
  txHash: string | null;
  /** Por qué no entró; o, con `synced`, un aviso como STOCK_EXCEEDED. */
  error: string | null;
}

/**
 * Con qué llega cada pedido del escáner: la ficha de sesión que dio open (lo normal), o el código del puesto, como
 * lo escribió el voluntario ("ABCD-EFGH-JKLM", con o sin guiones). Con el código pasa por el freno de códigos
 * equivocados; con la ficha, no. Si vienen los dos, manda la ficha.
 */
export interface OpenRequest {
  code?: string;
  token?: string;
  /** Al abrir: el id de este celular, que queda en la ficha. */
  scannerId?: string;
  /** En la puerta de un evento que tiene puerta: la llave pública de este celular, en base64url. Va al abrir y al sincronizar. */
  scannerKey?: string;
}

export interface SyncRequest extends OpenRequest {
  items: ScanItem[];
  /**
   * Si el escáner quiere la foto fresca del evento con la respuesta. Armarla cuesta varias consultas por
   * pedido, y el escáner sincroniza cada pocos segundos: la pide cada tanto, no en cada vuelta. Un escáner de
   * una versión anterior no manda el campo, y entonces la foto va siempre, como antes.
   */
  snapshot?: boolean;
}

export interface SyncResponse {
  tableChanged?: true;
  results: ScanItemResult[];
  /**
   * Cuántos registros puede mandar el escáner la próxima vez: los que este servidor lleva a la red a la vez. No viene
   * si no se mandó nada, ni en un stand, ni de un servidor anterior: ahí sigue con lo que sabía (SYNC_BATCH_SIZE).
   */
  batch?: number;
  /** La foto fresca, si se pidió (o si el pedido no dijo nada). */
  snapshot: ScanSnapshot | null;
}

/**
 * Lo que se manda a `POST /api/scan/anotar`. La puerta, apenas muestra "Entró" y sin esperar la respuesta: una entrada
 * (leída con el QR o marcada a mano), para que el servidor la anote en el espejo sin ir a la cadena y la mesa la vea
 * enseguida. Una mesa, con señal, antes de mostrar "Canjeado": el canje, para que el servidor lo admita de una sola
 * vez (que nadie más haya canjeado ese beneficio con ese pase y que queden unidades). El registro va a la cola y el
 * sync lo lleva al contrato después, con el mismo clientId.
 */
export interface NoteRequest extends OpenRequest {
  item: ScanItem;
}

/**
 * noted: quedó anotada (o ya lo estaba); rejected: el sync tampoco la registraría; retry: falló el servidor, la lleva
 * el sync. Solo para un canje: already, ese pase ya canjeó ese beneficio (con la hora, en `at`); sold_out, no quedan.
 */
export type NoteStatus = "noted" | "rejected" | "retry" | "already" | "sold_out";

export interface NoteResult {
  clientId: string;
  status: NoteStatus;
  /** Rechazo definitivo para una mesa que aún tiene la foto anterior. */
  revoked?: boolean;
  error: string | null;
  /** Con `already`: la hora de lectura del canje que ya estaba. */
  at?: string;
}

/**
 * Cuántos registros manda el escáner por vez mientras el servidor no le diga otra cosa (`batch`). Cada uno es una
 * transacción en la red de prueba, y con una sola cuenta van de a una: con más, el pedido no terminaría a tiempo.
 */
export const SYNC_BATCH_SIZE = 2;

/**
 * Cuántos van en el próximo pedido. Si algo quedó sin confirmar, la red está lenta y no se sube: así, después de un
 * pedido que se cortó por tiempo, el celular sigue de a pocos hasta que uno salga entero.
 */
export function nextBatchSize(current: number, { results, batch = current }: Pick<SyncResponse, "results" | "batch">): number {
  return results.some((r) => r.status === "retry") ? Math.min(current, batch) : batch;
}

// ---------- La puerta, a mano ----------
// Solo el código del puesto Puerta abre estas dos rutas (src/server/puerta.ts). Lo que se marca a mano va por
// la cola de siempre; lo que lo distingue es el id del escáner.

/** Lo que lleva adelante el id de escáner de una entrada marcada a mano en la puerta: "manual:puerta:<celular>". */
export const MANUAL_SCANNER_PREFIX = "manual:puerta:";

export function manualScannerId(deviceId: string): string {
  return `${MANUAL_SCANNER_PREFIX}${deviceId}`.slice(0, 64);
}

export function isManualScannerId(scannerId: string | null | undefined): boolean {
  return Boolean(scannerId?.startsWith(MANUAL_SCANNER_PREFIX));
}

/** Una persona encontrada en la puerta. El correo viene tapado ("a***@example.com"), nunca entero. */
export interface DoorMatch {
  characterCode?: string;
  passId: string;
  name: string;
  emailHint: string;
  /** Cuándo entró, si ya entró. */
  checkedInAt: string | null;
  /** El nombre de su entrada. */
  ticket: string;
}

export interface DoorSearchRequest extends OpenRequest {
  query: string;
}

export interface DoorSearchResponse {
  matches: DoorMatch[];
}

export interface DoorAddRequest extends OpenRequest {
  name: string;
  email: string;
}

export type DoorAddError = "revoked" | "invalid_name" | "invalid_email" | "no_free_ticket" | "sold_out" | "too_many" | "wallet_required" | "ticket_mismatch" | "failed";

export type DoorAddResponse = { kind: "added" | "existing"; match: DoorMatch } | { kind: "error"; error: DoorAddError };

// ---------- El veredicto ----------

/** Lo que el propio escáner registró de un pase y todavía puede no estar en el servidor. */
export interface LocalUsage {
  checkedInAt: string | null;
  redeemed: Record<string, string>;
  /** Los stands que este escáner ya sumó a la visita de la persona. */
  visited?: Record<string, string>;
}

// Puerta y stands aceptan firmas válidas incluso sin ficha local. Para distinguir una baja
// de un alta reciente, llevan huellas por puesto (sin revelar el listado a los stands).
export function revocationTag(stationId: string, passId: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(`rumbo.baja:${stationId}:${passId}`)));
}

export function isRevoked(station: ScanStation, passId: string): boolean {
  return station.revoked?.includes(revocationTag(station.revocationScope ?? station.id, passId)) ?? false;
}

export type NoReason = "revoked" | "invalid" | "not_a_code" | "luma" | "expired" | "unknown" | "not_included" | "not_checked_in" | "sold_out";

/**
 * Cómo se leyó la credencial, cuando no es la lectura de siempre del QR del celular: la impresa (el QR fijo,
 * que vale siempre y se puede copiar) o marcada a mano en la puerta.
 */
export type ReadVia = "printed" | "manual";

/** Lo que el veredicto dice de la persona, además de su nombre: quién es en el evento, su equipo y, en la comida, su dieta. */
export interface VerdictWho {
  credential: CredentialKind | null;
  team: string | null;
  /** Solo en un puesto de comida y solo si la persona dijo algo. */
  diet: string | null;
  /** El personaje que eligió, solo en la puerta y al entrar. */
  characterCode?: string;
}

/** Los tres veredictos: verde (entró, canjeado), amarillo (ya entró, ya canjeado) y rojo (no corresponde). */
export type Verdict =
  | ({ kind: "ok"; action: VerdictAction; passId: string; name: string | null; left?: number | null; via?: ReadVia } & VerdictWho)
  | ({ kind: "already"; action: VerdictAction; passId: string; name: string | null; at: string; via?: ReadVia } & VerdictWho)
  | ({ kind: "no"; reason: NoReason; passId: string | null; name: string | null } & VerdictWho);

const NOBODY: VerdictWho = { credential: null, team: null, diet: null };

/**
 * En una mesa entera (kind "mesa", un código para los canjes que comparten mesa), el puesto de canje que abre
 * la opción elegida: un puesto de canje normal con el nombre del canje elegido, la mesa como dónde y la
 * comida (o no) de esa opción. Así el veredicto, la dieta y el tope se deciden igual que siempre, con lo que
 * el voluntario eligió entregar. Sin elección, la primera. Null si no es una mesa, si no trae opciones o si
 * la elección no es de esa mesa.
 */
export function estacionDeOpcion(mesa: ScanStation, opcionId: string | null | undefined): ScanStation | null {
  if (mesa.kind !== "mesa" || !mesa.options?.length) return null;
  const opcion = opcionId === undefined || opcionId === null ? mesa.options[0] : mesa.options.find((o) => o.id === opcionId);
  if (!opcion) return null;
  return { id: opcion.id, kind: "benefit", name: opcion.name, place: mesa.place ?? mesa.name, ...(mesa.revoked ? { revoked: mesa.revoked, revocationScope: mesa.id } : {}), ...(opcion.food ? { food: true } : {}) };
}

/** Quién es la persona para el veredicto: su credencial, su equipo y, solo en un puesto de comida, su dieta. */
export function whoIs(pass: ScanPassInfo | undefined, station: ScanStation): VerdictWho {
  if (!pass) return NOBODY;
  return { credential: pass.credential ?? "attendee", team: pass.team ?? null, diet: station.kind === "benefit" && station.food ? (pass.diet ?? null) : null };
}

/**
 * Decide qué pasa con una lectura, sin red: la firma de la credencial, lo que el servidor sabía del
 * pase al abrir el puesto y lo que este escáner registró después. La firma se comprueba antes, con la
 * función de verificación de src/lib/qr-verify.ts, y llega acá ya resuelta en `verification`.
 *
 * En un stand alcanza con que la credencial sea auténtica: cada persona suma un sello por stand, y si
 * ya lo tenía, el veredicto es "ya visitó". No hace falta que haya pasado por la puerta.
 *
 * En la puerta, una credencial auténtica de un pase que el escáner no tiene cargado entra igual:
 * la firma prueba que es del evento, y el servidor la revisa al sincronizar. En un puesto de canje
 * no alcanza, porque no se sabe qué trae: el escáner la actualiza con red y, sin red, no corresponde.
 */
export function decideVerdict(
  verification: QrVerification,
  station: ScanStation,
  pass: ScanPassInfo | undefined,
  local: LocalUsage | undefined,
): Verdict {
  if (!verification.ok) {
    // Un QR que venció (por ejemplo una captura de pantalla) es de alguien: se dice de quién.
    if (verification.reason === "expired") return { kind: "no", reason: "expired", passId: verification.passId, name: pass?.name ?? null, ...NOBODY };
    // Un enlace pegado, el número del pase o el QR de otra cosa no son "de otro evento": no son una credencial.
    return { kind: "no", reason: verification.reason === "malformed" ? "not_a_code" : "invalid", passId: null, name: null, ...NOBODY };
  }
  const passId = verification.passId;
  if (isRevoked(station, passId)) return { kind: "no", reason: "revoked", passId, name: null, ...NOBODY };
  const name = pass?.name ?? null;
  const checkedInAt = pass?.checkedInAt ?? local?.checkedInAt ?? null;
  const via: { via?: ReadVia } = verification.via === "printed" ? { via: "printed" } : {};
  const who = whoIs(pass, station);

  if (station.kind === "gate") {
    if (checkedInAt) return { kind: "already", action: "checkin", passId, name, at: checkedInAt, ...via, ...who };
    return { kind: "ok", action: "checkin", passId, name, ...via, ...who, ...(pass?.characterCode ? { characterCode: pass.characterCode } : {}) };
  }

  // En un stand, quien auspicia ve el nombre (si la persona aceptó) y nada más: ni su credencial ni su equipo.
  // Sí ve que la credencial es la impresa, como en la puerta y en las mesas: una impresa se puede copiar.
  if (station.kind === "stand") {
    const visitedAt = pass?.visited?.[station.id] ?? local?.visited?.[station.id] ?? null;
    if (visitedAt) return { kind: "already", action: "visit", passId, name, at: visitedAt, ...via, ...NOBODY };
    return { kind: "ok", action: "visit", passId, name, ...via, ...NOBODY };
  }

  if (!pass) return { kind: "no", reason: "unknown", passId, name: null, ...NOBODY };
  if (!pass.benefits.includes(station.id)) return { kind: "no", reason: "not_included", passId, name, ...who };
  if (!checkedInAt) return { kind: "no", reason: "not_checked_in", passId, name, ...who };
  const redeemedAt = pass.redeemed[station.id] ?? local?.redeemed[station.id] ?? null;
  if (redeemedAt) return { kind: "already", action: "redeem", passId, name, at: redeemedAt, ...via, ...who };
  return { kind: "ok", action: "redeem", passId, name, ...via, ...who };
}
