"use client";
// In English: the volunteer's scanner. It opens a station once with a network, and from there it reads passes, decides on the spot
// without one, and syncs its queue when the network comes back.
//
// El escáner del voluntario. Primero abre su puesto con el código que le dio quien organiza (hace
// falta red una vez): baja la clave pública del evento, su puesto y los pases. Después lee credenciales con
// la cámara o a mano y decide en el momento, sin red: verifica la firma con WebCrypto y mira lo que
// el servidor sabía y lo que este mismo escáner registró. En el puesto Puerta, además, tiene el
// respaldo manual (Manual.tsx): buscar a alguien y marcarle la entrada, o agregarlo. Cada entrada o canje va a la cola local
// (src/lib/cola.ts) y, cuando hay red, a /api/scan/sync, que lo lleva al contrato. Cada entrada de la puerta, además,
// se avisa enseguida a /api/scan/anotar (src/lib/escaner-anotar.ts), sin esperar, para que la mesa ya la vea. Una mesa,
// con señal, pregunta ahí antes de decir "Canjeado", para que dos celulares no canjeen lo mismo ni se pasen del tope.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import "@/components/scene/scene.css";
import { Why } from "@/components/scene/Why.tsx";
import { ChargeLink } from "@/components/cobros/ChargeLink.tsx";
import { Aviso, Boton, Campo } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import {
  abrirCola,
  agruparParaSincronizar,
  listoParaReintentar,
  nuevaEntrada,
  nuevoId,
  type ColaLocal,
  type GrupoParaSincronizar,
  type QueueCounts,
  type QueueEntry,
  type ScanSession,
} from "@/lib/cola.ts";
import {
  STOCK_EXCEEDED,
  SYNC_BATCH_SIZE,
  decideVerdict,
  estacionDeOpcion,
  isRevoked,
  nextBatchSize,
  whoIs,
  type DoorMatch,
  type LocalUsage,
  type ScanSnapshot,
  type ScanStation,
  type SyncResponse,
  type Verdict,
} from "@/lib/escaner-api.ts";
import {
  anotarEntrada,
  awaitsPhone,
  canCount,
  claimsAnotherPass,
  consultaDeCanje,
  needsNewerGate,
  rereadPrinted,
  scannerKeyField,
  scannerKeyFor,
  sponsorNote,
  waitingLetters,
  withProof,
  type RespuestaCanje,
  type SponsorNote,
} from "@/lib/escaner-anotar.ts";
import { canjeSinEntrada } from "@/lib/escaner-canje-pendiente.ts";
import { stationCount } from "@/lib/escaner-conteo.ts";
import { sessionRenewal, type FreshSnapshot } from "@/lib/escaner-ficha.ts";
import { readRefreshGate } from "@/lib/escaner-refresco.ts";
import { falloDeRedAlSincronizar } from "@/lib/escaner-timeout.ts";
import { crearFiltroDeRelecturas, type QrDelPase } from "@/lib/escaner-relectura.ts";
import { avisoDeSincronizacion, dejaDeLeer, estadoDeSincronizacion, type SesionInvalida } from "@/lib/escaner-sync-estado.ts";
import type { DeviceKey } from "@/lib/presencia-lectura.ts";
import type { QrVerification } from "@/lib/qr-codec.ts";
import { OPEN_TIMEOUT_MS, READ_REFRESH_TIMEOUT_MS, RequestTimeout, SYNC_TIMEOUT_MS, postJson } from "@/lib/http.ts";
import { clockOffset } from "@/lib/qr-live.ts";
import { measureClockOffset } from "@/lib/reloj.ts";
import { isLumaCode } from "@/lib/qr-luma.ts";
import { importEventKey, verifyQrPayloadInBrowser } from "@/lib/qr-verify.ts";
import { normalizeStationCode, stationCodesExpired, type PassLink } from "@/lib/station-code.ts";
import { consumirCodigoFragmento, mantenerPantalla, mientrasVisible, urlsRecursosSeguros } from "@/lib/escaner-dispositivo.ts";
import { prepararRespaldoEd25519 } from "@/lib/ed25519.ts";
import { Camara, type CameraProblem } from "./Camara.tsx";
import { Manual } from "./Manual.tsx";
import { Opening } from "./Opening.tsx";
import { OpenStation, type ClosedNotice } from "./OpenStation.tsx";
import { ResumenStand } from "./ResumenStand.tsx";
import type { SampleMoveProps } from "./SampleMove.tsx";
import { ScanTop } from "./ScanTop.tsx";
import { Tally } from "./Tally.tsx";
import { Veredicto } from "./Veredicto.tsx";

/**
 * Lo del evento de muestra: en los demás ni se baja. Llega con la credencial de quien atiende ya abierta; `from` es de cuál salió el
 * enlace. Sin señal y sin tenerlo guardado, el puesto anda igual, con la cámara.
 */
async function loadSample({ event, station }: ScanSnapshot, from: PassLink | null) {
  try {
    const sample = await import("./SampleScan.tsx");
    await sample.reopenPass(event.id, from && { ...from, by: station.kind === "gate" ? "door" : "table" });
    return sample;
  } catch {
    return null;
  }
}

const SCANNER_ID_KEY = "rumbo.escaner";
/** Qué canje se eligió entregar la última vez en cada mesa de cada evento, para al volver a abrir quedar en el elegido. */
const MESA_CLAVE = "rumbo.escaner.mesa";
/** Cada cuánto se intenta vaciar la cola cuando hay red. */
const SYNC_EVERY_MS = 5000;
/** Cada cuánto se vuelve a pedir la foto del evento aunque no haya nada pendiente (lo que registraron otros puestos). */
const REFRESH_EVERY_MS = 60000;
/** En un stand se mira más seguido, para enterarse enseguida de quién aceptó compartir su contacto. */
const STAND_REFRESH_EVERY_MS = 10000;
/** Y un celular que espera autorización, para que la línea que lo dice se vaya apenas lo autorizan. También una mesa a la que le están cambiando el nombre. */
const WAITING_REFRESH_EVERY_MS = 10000;
/** Cuánto espera abrir un puesto a que baje la librería de respaldo de firmas antes de seguir sin ella. */
const RESPALDO_ESPERA_MS = 5000;

/** "cargando": se mira qué hay guardado en este celular. "abriendo": el puesto cuyo código vino en el enlace. */
type Fase = "cargando" | "abriendo" | "elegir" | "escanear";

const EMPTY_COUNTS: QueueCounts = { pending: 0, synced: 0, duplicate: 0, rejected: 0 };

/** Un id de este celular, para que el panel sepa qué puesto registró cada cosa. */
function deviceId(): string {
  try {
    let id = localStorage.getItem(SCANNER_ID_KEY);
    if (!id) {
      id = nuevoId().slice(0, 8);
      localStorage.setItem(SCANNER_ID_KEY, id);
    }
    return id;
  } catch {
    return nuevoId().slice(0, 8);
  }
}

/**
 * Cuánto hay que sumarle al reloj de este celular para tener la hora del servidor, medido con el viaje de ida y
 * vuelta a /api/hora cada vez que llega una foto (hay red). Un 0 medido vale (el reloj está bien). Si la medida no
 * sale (null), vale la hora de la foto, que llegó recién, sin compensar el viaje: mejor que nada.
 */
async function medirDesfase(generatedAt: string, midiendo = measureClockOffset()): Promise<number> {
  const medida = await midiendo;
  return medida ?? clockOffset(Date.parse(generatedAt), Date.now());
}

function vibrar(kind: Verdict["kind"]): void {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  try {
    navigator.vibrate(kind === "ok" ? 80 : kind === "already" ? [60, 60, 60] : [40, 40, 40, 40, 40]);
  } catch {
    /* sin vibración */
  }
}

function esCambioDeMesa(status: number, data: unknown): boolean {
  return status === 409 && (data as { error?: unknown } | null)?.error === "table_regrouping";
}

function diaMesa(s: ScanSession, at = Date.now() + (s.clockOffsetMs ?? 0)): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: s.snapshot.event.timezone }).format(at);
}

type OpcionGuardada = { id: string; dia: string };
function opcionesGuardadas(): Record<string, Record<string, OpcionGuardada | string>> {
  try {
    return JSON.parse(localStorage.getItem(MESA_CLAVE) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function guardarOpcion(s: ScanSession, id: string, dia: string): void {
  try {
    const todo = opcionesGuardadas();
    const evento = s.snapshot.event.id;
    todo[evento] = { ...todo[evento], [s.snapshot.station.id]: { id, dia } };
    localStorage.setItem(MESA_CLAVE, JSON.stringify(todo));
  } catch {
    /* sin localStorage, la elección solo vale en esta sesión */
  }
}

/**
 * Qué se entrega al abrir una mesa: lo último que se eligió hoy en este celular. La primera vez, el primer canje, pero solo hasta el día
 * en que empieza el evento: desde el segundo, el primero de la lista es la comida de ayer. Null: que elijan.
 */
function opcionAlAbrir(s: ScanSession, dia: string): string | null {
  const { event, station, generatedAt } = s.snapshot;
  const guardada = opcionesGuardadas()[event.id]?.[station.id];
  const primeraVez = !guardada && dia === diaMesa(s, Date.parse(generatedAt)) && (!event.startsAt || dia <= diaMesa(s, Date.parse(event.startsAt)));
  // Una elección guardada sin fecha no dice de qué día es: también se elige.
  const id = primeraVez ? station.options?.[0]?.id : typeof guardada === "object" && guardada.dia === dia ? guardada.id : null;
  return (station.tableChanged ? undefined : station.options?.find((o) => o.id === id))?.id ?? null;
}

/**
 * Registra el service worker con alcance /scan y le pasa todo lo que la página ya cargó (la lista
 * de recursos del navegador: scripts, estilos, fuentes), para que la próxima vez abra sin red.
 */
function registrarServiceWorker(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker
    .register("/sw.js", { scope: "/scan" })
    .then(async (registration) => {
      const lista = await navigator.serviceWorker.ready;
      const urls = new Set<string>([location.pathname + location.search, "/scan", "/scan/manifest.webmanifest", "/scan/icono-192.png"]);
      for (const entry of performance.getEntriesByType("resource")) {
        if (!entry.name.includes("/api/")) urls.add(entry.name);
      }
      document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => urls.add(s.src));
      document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet][href]").forEach((l) => urls.add(l.href));
      (registration.active ?? lista.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "warm", urls: urlsRecursosSeguros(urls, location.origin) });
    })
    .catch(() => {
      /* sin service worker la página funciona igual, pero no abre sin red */
    });
}

/** El registro de una lectura, armado antes de guardarlo: el mismo clientId va a la pregunta de la mesa y a la cola. */
function armarLectura(s: ScanSession, resultado: Extract<Verdict, { kind: "ok" }>, qr: string, at: number, stationId: string): QueueEntry {
  return nuevaEntrada({
    eventId: s.snapshot.event.id,
    stationId,
    code: s.code,
    // /open puede haber renovado la foto durante la lectura. Esa ficha, no la que
    // estaba abierta al empezar, acredita el pase tanto al anotar como al sincronizar.
    token: s.snapshot.session?.token ?? s.token,
    action: resultado.action,
    passId: resultado.passId,
    benefitId: s.snapshot.station.kind === "benefit" ? s.snapshot.station.id : null,
    scannerId: s.scannerId,
    qr,
    at,
  });
}

/**
 * `demo`: muestra el interruptor para simular que se va la conexión (/scan?demo=1). `ajustes`: el idioma, que va solo en
 * la pantalla de abrir el puesto (lo arma scan/page.tsx).
 */
export function Escaner({ demo = false, ajustes }: { demo?: boolean; ajustes?: ReactNode }) {
  const t = useT();
  const [fase, setFase] = useState<Fase>("cargando");
  const [cola, setCola] = useState<ColaLocal | null>(null);
  const [codigo, setCodigo] = useState("");
  const [errorAbrir, setErrorAbrir] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const [sesion, setSesion] = useState<ScanSession | null>(null);
  const [conteo, setConteo] = useState<QueueCounts>(EMPTY_COUNTS);
  const [veredicto, setVeredicto] = useState<Verdict | null>(null);
  /** Lo que se dice debajo del verde, si el evento tiene un auspicio que paga por persona. */
  const [auspicio, setAuspicio] = useState<SponsorNote | null>(null);
  const [online, setOnline] = useState(true);
  const [simularOffline, setSimularOffline] = useState(false);
  const [fallaRed, setFallaRed] = useState(false);
  const [sesionInvalida, setSesionInvalida] = useState<SesionInvalida | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [modoTexto, setModoTexto] = useState(false);
  const [textoCredencial, setTextoCredencial] = useState("");
  const [camara, setCamara] = useState<"ok" | CameraProblem>("ok");
  /** Solo en el evento de muestra: si en este navegador hay una credencial abierta, la cámara se prende recién si la piden. */
  const [hayAbierta, setHayAbierta] = useState(true);
  const [conCamara, setConCamara] = useState(false);
  /** Lo del evento de muestra, ya bajado. En los demás queda en null. */
  const [sample, setSample] = useState<Awaited<ReturnType<typeof loadSample>>>(null);
  const [ultima, setUltima] = useState<{ puesto: string; kind: Verdict["kind"] } | null>(null);
  const [puertaManual, setPuertaManual] = useState(false);
  /** La búsqueda se abrió sola porque la persona mostró el QR que le mandó Luma. */
  const [conQrDeLuma, setConQrDeLuma] = useState(false);
  const [usoLocal, setUsoLocal] = useState<Map<string, LocalUsage>>(new Map());
  /** El servidor avisó que con lo que esta mesa (u otra) entregó se pasó el tope del beneficio. */
  const [topesPasados, setTopesPasados] = useState<Set<string>>(new Set());
  /** Por qué se cerró solo el puesto (la clave del texto), para decirlo en la pantalla del código. */
  const [avisoCierre, setAvisoCierre] = useState<ClosedNotice | null>(null);

  const camaraRef = useRef(camara);
  camaraRef.current = camara;
  const codigoEnlaceRef = useRef<string | null | undefined>(undefined);
  /** De qué credencial salió el enlace. La toma el primer puesto de muestra que se abra, aunque haya que intentarlo dos veces. */
  const vieneDeRef = useRef<PassLink | null>(null);
  const abriendoRef = useRef(false);
  const colaRef = useRef<ColaLocal | null>(null);
  const sesionRef = useRef<ScanSession | null>(null);
  const claveRef = useRef<Uint8Array | null>(null);
  /** La llave de este celular. Solo en la puerta de un evento de dos firmas, y si el navegador la puede guardar. */
  const llaveRef = useRef<DeviceKey | null>(null);
  const enLineaRef = useRef(true);
  const sincronizandoRef = useRef(false);
  /** Cuántos registros van por pedido: lo dice el servidor en cada respuesta. */
  const porLoteRef = useRef(SYNC_BATCH_SIZE);
  const procesandoRef = useRef(false);
  // Conserva el QR y la hora que se verificaron, no lo que la cámara vea al confirmar.
  const canjePendienteRef = useRef<{ verification: QrVerification; qr: string; at: number; eventId: string; stationId: string; opcionId: string; desdeCamara: boolean } | null>(null);
  const relecturasRef = useRef<ReturnType<typeof crearFiltroDeRelecturas> | null>(null);
  const ultimoRefreshRef = useRef(0);
  /** La foto fresca que pide una lectura: una sola en vuelo por puesto y no más de una cada pocos segundos. */
  const frenoRefrescoRef = useRef(readRefreshGate());
  /** La pregunta al servidor antes de "Canjeado", con su tiempo límite y su silencio tras un pedido sin respuesta. */
  const consultaCanjeRef = useRef(consultaDeCanje());
  const renovacionRef = useRef(sessionRenewal());
  /** Tras un "ya no vale" del servidor no se vuelve a intentar solo: reintentar cada cinco segundos con una sesión muerta no sirve de nada. */
  const detenidoRef = useRef(false);
  /** Qué canje de la mesa se entrega ahora (el selector). Las lecturas leen eleccionRef, no el estado, para no quedar viejas dentro de su callback. */
  const [eleccion, setEleccion] = useState<string | null>(null);
  const eleccionRef = useRef<string | null>(null);
  const diaRef = useRef("");
  /** Cuándo dijo el servidor que la mesa cambió, con su hora: una foto de antes, que venía en camino, no la vuelve a abrir. */
  const mesaCambioRef = useRef(0);
  const [leyendoMesa, setLeyendoMesa] = useState(false);

  const puedeSincronizar = online && !simularOffline;
  enLineaRef.current = puedeSincronizar;
  const desconectado = !online || simularOffline || fallaRed;

  const refrescarLocal = useCallback(async () => {
    const c = colaRef.current;
    const s = sesionRef.current;
    if (!c || !s) return;
    const [cuentas, uso] = await Promise.all([c.counts(s.snapshot.event.id), c.usage(s.snapshot.event.id)]);
    setConteo(cuentas);
    setUsoLocal(uso);
  }, []);

  /** Deja puesto lo que toca entregar en esa mesa, o nada si hay que elegir. En los demás puestos no hay qué elegir. */
  const ponerOpcion = useCallback((s: ScanSession) => {
    let id: string | null = null;
    if (s.snapshot.station.kind === "mesa") {
      diaRef.current = diaMesa(s);
      id = opcionAlAbrir(s, diaRef.current);
      if (id) guardarOpcion(s, id, diaRef.current);
    }
    eleccionRef.current = id;
    setEleccion(id);
  }, []);

  /** false si la sesión no sirve: una guardada por una versión anterior no trae la clave pública del evento, o no trae la ficha de sesión. */
  const adoptarSesion = useCallback(
    async (nueva: ScanSession): Promise<boolean> => {
      if (!nueva.token) return false;
      let clave: Uint8Array;
      try {
        clave = importEventKey(nueva.snapshot.publicKey);
      } catch {
        return false;
      }
      // Incluso en Chrome con Ed25519 nativo: bajar el respaldo mientras todavía hay señal. Con señal mala la
      // descarga puede tardar: se espera hasta RESPALDO_ESPERA_MS y el puesto abre igual, mientras sigue bajando.
      await prepararRespaldoEd25519(RESPALDO_ESPERA_MS);
      registrarServiceWorker();
      // La pantalla de la muestra se baja antes de mostrarla: la mira aparece entera, sin un vacío en el medio.
      const [llave, muestra] = await Promise.all([scannerKeyFor(nueva.snapshot), nueva.snapshot.sampleStations ? loadSample(nueva.snapshot, vieneDeRef.current) : null]);
      if (muestra) vieneDeRef.current = null;
      setSample(muestra);
      llaveRef.current = llave;
      claveRef.current = clave;
      sesionRef.current = nueva;
      // En un puesto recién abierto no se leyó nada: el veredicto del anterior (en el evento de muestra) se va con él.
      setVeredicto(null);
      setSesion(nueva);
      ponerOpcion(nueva);
      await refrescarLocal();
      return true;
    },
    [ponerOpcion, refrescarLocal],
  );

  /**
   * Suelta el puesto de este celular: borra la sesión guardada, que lleva la lista de personas, y vuelve a la
   * pantalla del código. La cola no se toca: lo que no se mandó sigue acá.
   */
  const soltarPuesto = useCallback(async (aviso: typeof avisoCierre = null) => {
    sesionRef.current = null;
    claveRef.current = null;
    llaveRef.current = null;
    relecturasRef.current = null;
    canjePendienteRef.current = null;
    detenidoRef.current = false;
    setSesion(null);
    setConteo(EMPTY_COUNTS);
    setUsoLocal(new Map());
    setVeredicto(null);
    setPuertaManual(false);
    setSesionInvalida(null);
    setTopesPasados(new Set());
    setCodigo("");
    setAvisoCierre(aviso);
    setFase(codigoEnlaceRef.current ? "abriendo" : "elegir");
    await colaRef.current?.clearSession();
  }, []);

  /**
   * Quien organiza sacó a este celular: se corta en el acto. Sin puesto no hay cámara, ni veredicto, ni canje que
   * confirmar, y una lectura a medio decidir no se registra. Lo que ya estaba en la cola sigue acá y sale si vuelve a
   * abrir el puesto; se dice cuánto es.
   */
  const cortarPorSacado = useCallback(async () => {
    const evento = sesionRef.current?.snapshot.event.id;
    if (!evento) return;
    await soltarPuesto({ texto: "escaner.sacadoDelPuesto", sinMandar: 0 });
    const sinMandar = (await colaRef.current?.counts(evento))?.pending ?? 0;
    if (sinMandar > 0) setAvisoCierre((aviso) => aviso && { ...aviso, sinMandar });
  }, [soltarPuesto]);

  /** Con el evento terminado, los nombres y las dietas se borran ya; el puesto y la cola quedan, por lo que falte mandar o revisar. */
  const vaciarLista = useCallback(async () => {
    const s = sesionRef.current;
    if (!s) return;
    const nueva: ScanSession = { ...s, snapshot: { ...s.snapshot, passes: [], ...(s.snapshot.stand ? { stand: { visits: [] } } : {}) } };
    sesionRef.current = nueva;
    setSesion(nueva);
    await colaRef.current?.saveSession(nueva);
  }, []);

  const borrarEleccion = useCallback(() => {
    eleccionRef.current = null;
    setEleccion(null);
    canjePendienteRef.current = null;
    setVeredicto(null);
    setTextoCredencial("");
  }, []);

  // El servidor negó el acceso: a diferencia de un corte de red, la foto deja de
  // autorizar lecturas, incluso al recargar. La cola tiene sus propias fichas.
  // La puerta con la ficha vencida es la excepción: avisa y sigue leyendo.
  const detenerSesion = useCallback(async (s: ScanSession, estado: Exclude<SesionInvalida, "sacado">) => {
    const actual = sesionRef.current;
    // Lo que venció puede ser una ficha de antes: con otra ya puesta, el puesto anda.
    if (actual?.code !== s.code || (estado === "vencida" && actual.token !== s.token)) return;
    setSesionInvalida(estado);
    if (!dejaDeLeer(estado, s.snapshot.station.kind)) return;
    detenidoRef.current = true;
    borrarEleccion();
    await colaRef.current?.clearSession();
  }, [borrarEleccion]);

  const puedeLeerMesa = useCallback(() => {
    if (detenidoRef.current) return false;
    const s = sesionRef.current;
    if (!s || s.snapshot.station.kind !== "mesa") return true;
    if (eleccionRef.current && diaRef.current !== diaMesa(s)) borrarEleccion();
    return Boolean(eleccionRef.current) && !s.snapshot.station.tableChanged;
  }, [borrarEleccion]);

  const mesaCambio = useCallback(async (code: string) => {
    const s = sesionRef.current;
    if (detenidoRef.current || !s || s.code !== code || s.snapshot.station.kind !== "mesa" || s.snapshot.station.tableChanged) return;
    borrarEleccion();
    mesaCambioRef.current = Date.now() + (s.clockOffsetMs ?? 0);
    // La cola sigue trabajando con su ficha. Ni siquiera al recargar sin señal se vuelve a leer.
    const nueva = { ...s, snapshot: { ...s.snapshot, passes: [], station: { ...s.snapshot.station, tableChanged: true as const } } };
    sesionRef.current = nueva;
    setSesion(nueva);
    await colaRef.current?.saveSession(nueva);
  }, [borrarEleccion]);

  const actualizarSnapshot = useCallback(async (snapshot: ScanSnapshot, tokenOrigen?: string) => {
    if (!sesionRef.current) return;
    // La foto acaba de llegar del servidor: hay red, y es el momento de volver a medir el reloj. Si vino de abrir
    // el puesto, trae una ficha de sesión nueva (vale otras treinta y seis horas); si no, queda la de antes.
    const { session, ...foto } = snapshot;
    const clockOffsetMs = await medirDesfase(snapshot.generatedAt);
    const llave = llaveRef.current ?? (await scannerKeyFor(foto));
    // Mientras se medía, el puesto se pudo cerrar o cambiar: esa foto ya no es de nadie.
    const s = sesionRef.current;
    if (tokenOrigen && s?.token !== tokenOrigen) return;
    if (detenidoRef.current || !s || s.snapshot.event.id !== foto.event.id || s.snapshot.station.id !== foto.station.id) return;
    // Los canjes se editan de a uno: al renombrar la mesa, entre un cambio y el otro el grupo se desarma. Con los dos hechos es el mismo
    // de antes, con el mismo código, y el servidor vuelve a mandar su lista: la mesa sigue.
    const volvio = Boolean(s.snapshot.station.tableChanged);
    if (volvio && Date.parse(foto.generatedAt) <= mesaCambioRef.current) return;
    llaveRef.current = llave;
    const nueva: ScanSession = { ...s, snapshot: foto, token: session?.token ?? s.token, savedAt: new Date().toISOString(), clockOffsetMs };
    sesionRef.current = nueva;
    setSesion(nueva);
    if (volvio) ponerOpcion(nueva);
    await colaRef.current?.saveSession(nueva);
  }, [ponerOpcion]);

  /**
   * La ficha venció: este celular pide otra con el código que ya tiene (escaner-ficha.ts), sin apagar la cámara ni molestar a quien
   * atiende. Devuelve la foto nueva, o cómo quedó el puesto; "vencida", si esta vez no se pudo. En la puerta, cada lectura espera lo suyo
   * aunque ese pedido ya estuviera en camino con más tiempo: sin la ficha sigue igual. Una mesa no puede seguir, y lo espera entero.
   */
  const renovarFicha = useCallback(
    async (s: ScanSession, timeoutMs: number): Promise<FreshSnapshot | SesionInvalida> => {
      const nueva = await renovacionRef.current.renew(
        () => postJson<ScanSnapshot>("/api/scan/open", { code: s.code, scannerId: s.scannerId, ...scannerKeyField(llaveRef.current) }, timeoutMs),
        s.snapshot.station.kind === "gate" ? timeoutMs : undefined,
      );
      if (typeof nueva === "string") return nueva;
      await actualizarSnapshot(nueva, s.token);
      ultimoRefreshRef.current = Date.now();
      setSesionInvalida(null);
      // Tampoco queda el motivo de un toque que no salió: el puesto ya anda.
      setErrorAbrir(null);
      return nueva;
    },
    [actualizarSnapshot],
  );

  /**
   * Vacía la cola contra el servidor, de a pocos: cada registro es una transacción. Lo que vuelve
   * como "retry" espera a la próxima vuelta. Cada registro viaja con el código del puesto en que se
   * hizo: primero lo del puesto abierto, después lo que quedó de otros puestos de este celular. La foto
   * fresca del evento (lo que registraron los otros puestos) se pide con el primer lote del puesto abierto
   * solo cada tanto, no en cada vuelta: armarla le cuesta al servidor, y lo que este celular registró ya lo
   * sabe por su propia cola. En un stand se pide siempre, para ver enseguida quién aceptó compartir su contacto.
   */
  const sincronizar = useCallback(
    async (forzarRefresh = false) => {
      const c = colaRef.current;
      const s = sesionRef.current;
      if (!c || !s || sincronizandoRef.current || !enLineaRef.current || detenidoRef.current) return;
      const sesionActual = { code: s.code, token: s.token ?? null, eventId: s.snapshot.event.id, stationId: s.snapshot.station.id };
      const hechos = new Set<string>();
      const listos = async () =>
        agruparParaSincronizar(
          (await c.listPendingAll()).filter((e) => !hechos.has(e.clientId) && listoParaReintentar(e)),
          sesionActual,
        );
      const rechazarVencidos = async (esDelGrupo: (grupo: GrupoParaSincronizar) => boolean) => {
        const grupo = agruparParaSincronizar(await c.listPendingAll(), sesionActual).find(esDelGrupo);
        for (const e of grupo?.entries ?? []) {
          await c.update(e.clientId, { status: "rejected", lastError: avisoDeSincronizacion.eventoVencido.motivoRechazo });
        }
      };
      const grupos = await listos();
      const esStand = s.snapshot.station.kind === "stand";
      const esperaAlgo = s.snapshot.station.tableChanged || waitingLetters(s.snapshot.gate, llaveRef.current) !== null;
      const cadaCuanto = esStand ? STAND_REFRESH_EVERY_MS : esperaAlgo ? WAITING_REFRESH_EVERY_MS : REFRESH_EVERY_MS;
      const necesitaRefresh = forzarRefresh || Date.now() - ultimoRefreshRef.current > cadaCuanto;
      if (grupos.length === 0 && !necesitaRefresh) return;
      sincronizandoRef.current = true;
      setSincronizando(true);

      /**
       * Manda un lote con la ficha de sesión de su puesto (o con su código, si es de una versión anterior), y pide la
       * foto si `conFoto`. "cerrado": ese código ya no es de ningún puesto (se cambió, o no existe). "vencida": la
       * ficha venció y hay que volver a abrir ese puesto con su código; lo suyo espera. "eventoVencido": el
       * evento terminó y ya no se puede abrir ningún puesto con ese código. "sacado": quien organiza
       * sacó a este celular del puesto (los demás siguen); lo suyo espera a que lo vuelva a abrir.
       */
      const enviar = async (grupo: Pick<GrupoParaSincronizar, "code" | "token">, lote: QueueEntry[], conFoto: boolean): Promise<"ok" | "reagrupando" | SesionInvalida> => {
        const mesaIds = lote[0]?.mesaIds ?? (grupo.code === s.code ? s.snapshot.station.options?.map((o) => o.id) : undefined);
        const { status, data } = await postJson<SyncResponse & { error?: string }>(
          "/api/scan/sync",
          {
            ...(grupo.token ? { token: grupo.token } : { code: grupo.code }),
            snapshot: conFoto,
            ...(mesaIds ? { mesaIds } : {}),
            ...scannerKeyField(grupo.code === sesionActual.code ? llaveRef.current : null),
            items: lote.map(({ clientId, action, passId, benefitId, scannedAt, scannerId, qr, via, proof }) => ({ clientId, action, passId, benefitId, scannedAt, scannerId, ...(qr ? { qr } : {}), ...(via ? { via } : {}), ...(proof ? { proof } : {}) })),
          },
          SYNC_TIMEOUT_MS,
        );
        // El grupo de canjes no coincide mientras lo editan. No hay acceso ni rechazo
        // definitivo: probar de nuevo en la próxima vuelta, sin frenar los demás puestos.
        if (esCambioDeMesa(status, data)) {
          await mesaCambio(grupo.code);
          return "reagrupando";
        }
        const invalida = estadoDeSincronizacion(status, data?.error);
        if (invalida) return invalida;
        if (!data || status !== 200) throw new Error(`HTTP ${status}`);
        if (data.tableChanged) await mesaCambio(grupo.code);
        porLoteRef.current = nextBatchSize(porLoteRef.current, data);
        for (const result of data.results) {
          hechos.add(result.clientId);
          if (result.status === "retry") {
            const entry = lote.find((e) => e.clientId === result.clientId);
            // Queda anotado con el código y la ficha con que acaba de viajar: si son los nuevos de su puesto (quien
            // organiza cambió el código), el próximo intento sale con ellos aunque este celular abra otro puesto antes.
            await c.update(result.clientId, { attempts: (entry?.attempts ?? 0) + 1, lastError: result.error, code: grupo.code, ...(grupo.token ? { token: grupo.token } : {}) });
          } else {
            await c.update(result.clientId, { status: result.status, txHash: result.txHash, lastError: result.error });
          }
          if (result.error === STOCK_EXCEEDED) {
            const id = lote.find((e) => e.clientId === result.clientId)?.benefitId;
            if (id) setTopesPasados((prev) => new Set(prev).add(id));
          }
        }
        if (conFoto && data.snapshot) {
          await actualizarSnapshot(data.snapshot, s.token);
          ultimoRefreshRef.current = Date.now();
        }
        return "ok";
      };

      try {
        // El puesto abierto, aunque no tenga nada pendiente si toca pedir la foto fresca.
        let lote = grupos.find((g) => g.actual)?.entries ?? [];
        let conFoto = necesitaRefresh || esStand;
        let terminado = false;
        do {
          let estado = await enviar(sesionActual, lote.slice(0, porLoteRef.current), conFoto);
          if (estado === "vencida") {
            const nueva = await renovarFicha(s, OPEN_TIMEOUT_MS);
            // Con la ficha nueva, lo pendiente sale en la próxima vuelta.
            if (typeof nueva !== "string") break;
            estado = nueva;
          }
          if (estado === "reagrupando") break;
          if (estado !== "ok") {
            // Si vence el evento, lo pendiente queda para revisar. Si solo cambió el código, o venció la ficha y no
            // hubo otra, puede salir cuando se vuelva a abrir este puesto.
            if (estado === "sacado") {
              // Solo si sigue con esa ficha: mientras viajaba el pedido pudo volver a abrir. Si no, lo dice la próxima vuelta.
              if (sesionRef.current?.token === s.token) await cortarPorSacado();
              break;
            }
            if (sesionRef.current?.code !== s.code) break;
            if (estado !== "eventoVencido") await detenerSesion(s, estado);
            else {
              detenidoRef.current = true;
              setSesionInvalida(estado);
              borrarEleccion();
              await rechazarVencidos((g) => g.actual);
              await vaciarLista();
              terminado = true;
            }
            break;
          }
          if (detenidoRef.current) break;
          conFoto = esStand;
          setSesionInvalida(null);
          await refrescarLocal();
          lote = (await listos()).find((g) => g.actual)?.entries ?? [];
        } while (lote.length > 0 && enLineaRef.current);

        // Lo que quedó de otros puestos, cada cosa con la ficha (o el código) del suyo.
        for (const grupo of (await listos()).filter((g) => !g.actual)) {
          const mismoGrupo = (g: GrupoParaSincronizar) => !g.actual && g.code === grupo.code && g.token === grupo.token;
          let pendientes = grupo.entries;
          while (pendientes.length > 0 && enLineaRef.current) {
            const estado = await enviar(grupo, pendientes.slice(0, porLoteRef.current), false);
            if (estado === "eventoVencido") {
              await rechazarVencidos(mismoGrupo);
              break;
            }
            if (estado === "cerrado") {
              // Ese código ya no es de ningún puesto (se cambió, o el puesto no existe) y este celular tiene abierto
              // otro: con ese código lo suyo no va a entrar nunca, y queda a la vista para revisar. Si el puesto
              // sigue existiendo, abrirlo acá con su código nuevo antes que otro lo habría mandado.
              for (const e of pendientes) await c.update(e.clientId, { status: "rejected", lastError: "puesto cerrado" });
              break;
            }
            // Única excepción para una ficha anterior del mismo código: venció y ya
            // reabrimos la mesa con una foto que incluye ese pase y ese canje. Si lo
            // sacaron, no se cambia la ficha. El servidor vuelve a comprobar cada QR.
            if (estado === "vencida" && grupo.code === s.code && s.token && !detenidoRef.current) {
              const foto = sesionRef.current?.token === s.token ? sesionRef.current.snapshot : null;
              if (foto?.station.kind === "mesa" && !foto.station.tableChanged) {
                for (const e of pendientes) {
                  if (e.eventId !== foto.event.id || e.stationId !== foto.station.id || e.scannerId !== s.scannerId) continue;
                  if (foto.passes.some((p) => p.id === e.passId && e.benefitId && p.benefits.includes(e.benefitId))) {
                    await c.update(e.clientId, { token: s.token });
                  }
                }
              }
            }
            // Lo de otro puesto espera a que se vuelva a abrir.
            if (estado !== "ok") break;
            pendientes = (await listos()).find(mismoGrupo)?.entries ?? [];
          }
        }
        // El evento terminó: si en este celular no queda nada por mandar ni por revisar, el puesto se cierra solo. Con
        // algo pendiente de otro puesto o sin registrar, sigue a la vista (ya sin la lista) para que no se pierda.
        if (terminado && sesionRef.current?.code === s.code && (await c.counts(sesionActual.eventId)).rejected === 0 && (await c.listPendingAll()).length === 0) {
          await soltarPuesto({ texto: "escaner.eventoTerminado", sinMandar: 0 });
        }
        setFallaRed(false);
      } catch (error) {
        setFallaRed(await falloDeRedAlSincronizar(error));
        // No terminó a tiempo: con la red lenta, uno grande puede no terminar nunca. Se vuelve a empezar de a pocos.
        if (error instanceof RequestTimeout) porLoteRef.current = SYNC_BATCH_SIZE;
      } finally {
        sincronizandoRef.current = false;
        setSincronizando(false);
        await refrescarLocal();
      }
    },
    [actualizarSnapshot, borrarEleccion, cortarPorSacado, detenerSesion, mesaCambio, refrescarLocal, renovarFicha, soltarPuesto, vaciarLista],
  );

  // Al cargar: la cola, y la sesión guardada si la hay (así abre sin red).
  useEffect(() => {
    let activo = true;
    if (codigoEnlaceRef.current === undefined) {
      const enlace = consumirCodigoFragmento(location, history);
      codigoEnlaceRef.current = enlace?.code ?? null;
      vieneDeRef.current = enlace?.from ?? null;
    }
    registrarServiceWorker();
    void (async () => {
      const c = await abrirCola();
      if (!activo) return;
      colaRef.current = c;
      setCola(c);
      const guardada = await c.getSession();
      if (!activo) return;
      // Si el evento ya terminó lo dice el servidor, en la primera sincronización: ahí se borra la lista y se cierra
      // el puesto. Este celular solo no alcanza: puede tener mal la fecha, o no saber que quien organiza la corrió, y
      // sin señal no podría volver a abrir.
      const evento = guardada?.snapshot.event;
      // Un enlace no reemplaza el puesto que ya estaba abierto, salvo que sea de un evento de muestra: ahí la misma persona va de un
      // puesto a otro, de un evento de muestra a otro, y después al suyo.
      const cedeAlEnlace = Boolean(codigoEnlaceRef.current) && guardada?.code !== codigoEnlaceRef.current && guardada?.snapshot.sampleStations !== undefined;
      const pareceTerminado = evento?.endsAt !== undefined && stationCodesExpired({ startsAt: evento.startsAt, endsAt: evento.endsAt }, Date.now() + (guardada?.clockOffsetMs ?? 0));
      if (guardada && !cedeAlEnlace && (await adoptarSesion(guardada))) {
        if (!activo) return;
        // Si ese puesto parece de un evento que terminó, el enlace espera a que se cierre.
        if (!pareceTerminado) codigoEnlaceRef.current = null;
        setFase("escanear");
      } else {
        if (guardada) await c.clearSession();
        setFase(codigoEnlaceRef.current ? "abriendo" : "elegir");
      }
    })();
    return () => {
      activo = false;
    };
  }, [adoptarSesion]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // La sincronización periódica, mientras el puesto está abierto y hay red.
  useEffect(() => {
    if (fase !== "escanear" || !puedeSincronizar) return;
    void sincronizar(true);
    const id = setInterval(() => void sincronizar(), SYNC_EVERY_MS);
    return () => clearInterval(id);
  }, [fase, puedeSincronizar, sincronizar]);

  useEffect(() => {
    if (fase !== "escanear") return;
    const soltar = mantenerPantalla();
    const dejarDeRecuperar = mientrasVisible(() => {
      // No pisar un error nuevo del efecto de Camara (por ejemplo, API no disponible).
      if (camaraRef.current !== "ok") setCamara("ok");
    });
    return () => { soltar(); dejarDeRecuperar(); };
  }, [fase]);

  useEffect(() => {
    if (sesion?.snapshot.station.kind !== "mesa" || !eleccion) return;
    const id = setInterval(puedeLeerMesa, SYNC_EVERY_MS);
    const dejar = mientrasVisible(() => { puedeLeerMesa(); });
    return () => { clearInterval(id); dejar(); };
  }, [sesion, eleccion, puedeLeerMesa]);

  const abrirCodigo = useCallback(async (codigo: string) => {
    if (abriendoRef.current || !codigo.trim()) return;
    abriendoRef.current = true;
    setAbriendo(true);
    setErrorAbrir(null);
    const code = normalizeStationCode(codigo);
    /** El que ya está abierto acá, si es ese mismo: venció su ficha y tocaron para volver a abrirlo. */
    const abierto = sesionRef.current?.code === code ? sesionRef.current : null;
    const noSeAbrio = (motivo: string) => {
      // Si mientras tanto este celular consiguió otra ficha solo, el puesto ya anda y no hay nada que avisar.
      if (!abierto || sesionRef.current?.token === abierto.token) setErrorAbrir(t(motivo));
    };
    try {
      const scannerId = deviceId();
      // La hora se pide a la vez que el puesto: así se espera un solo viaje.
      const midiendo = measureClockOffset();
      // Con su llave, que el servidor ya conoce: si no, un celular autorizado diría que espera que lo autoricen.
      const { status, data } = await postJson<ScanSnapshot & { error?: string }>("/api/scan/open", { code, scannerId, ...scannerKeyField(abierto && llaveRef.current) }, OPEN_TIMEOUT_MS);
      if (esCambioDeMesa(status, data)) return noSeAbrio("escaner.mesaCambio");
      if (status === 401) return noSeAbrio(data?.error === "expired" ? "escaner.codigoVencido" : "escaner.codigoMal");
      if (status === 429) return noSeAbrio("escaner.demasiadosIntentos");
      if (!data || status !== 200 || !data.session?.token) return noSeAbrio("escaner.errorRed");
      const { session, ...foto } = data;
      const nueva: ScanSession = {
        code,
        token: session.token,
        scannerId,
        snapshot: foto,
        savedAt: new Date().toISOString(),
        clockOffsetMs: await medirDesfase(data.generatedAt, midiendo),
      };
      await colaRef.current?.saveSession(nueva);
      if (!(await adoptarSesion(nueva))) return noSeAbrio("escaner.errorRed");
      ultimoRefreshRef.current = Date.now();
      detenidoRef.current = false;
      setSesionInvalida(null);
      setAvisoCierre(null);
      setFase("escanear");
    } catch {
      noSeAbrio("escaner.errorRed");
    } finally {
      abriendoRef.current = false;
      setAbriendo(false);
    }
  }, [adoptarSesion, t]);

  // El código del enlace se abre solo. La pantalla para escribirlo aparece recién si no se pudo, con el código puesto y el motivo.
  useEffect(() => {
    const code = codigoEnlaceRef.current;
    if (fase !== "abriendo" || !code) return;
    codigoEnlaceRef.current = null;
    setCodigo(code);
    void abrirCodigo(code).then(() => setFase((ahora) => (ahora === "abriendo" ? "elegir" : ahora)));
  }, [fase, abrirCodigo]);

  /** Al puesto que sigue, en el evento de muestra. Lo que falte mandar del anterior sale igual: va con su propia ficha. */
  async function pasarAPuesto(code: string) {
    canjePendienteRef.current = null;
    relecturasRef.current = null;
    setPuertaManual(false);
    setTopesPasados(new Set());
    await abrirCodigo(code);
    // Si no se pudo abrir, el motivo está abajo del veredicto.
    setVeredicto(null);
  }

  async function cerrarPuesto() {
    // Antes de cerrar, con conexión, se intenta mandar lo pendiente. Lo que quede se guarda en este
    // celular con el código de su puesto y se manda solo la próxima vez que haya un puesto abierto acá.
    if (conteo.pending > 0 && enLineaRef.current) await sincronizar();
    const quedan = sesionRef.current && colaRef.current ? (await colaRef.current.counts(sesionRef.current.snapshot.event.id)).pending : 0;
    if (quedan > 0 && !window.confirm(quedan === 1 ? t("escaner.salirConPendiente1") : t("escaner.salirConPendientes", { n: quedan }))) return;
    await soltarPuesto();
  }

  /**
   * Una entrada de la puerta, ya en la cola, se avisa al servidor en segundo plano (POST /api/scan/anotar) para que
   * la mesa la vea enseguida. No se espera: el veredicto sale igual. Sin red (o simulándola) o con la sesión
   * detenida no se manda nada; la cola la sube después.
   */
  const avisarEntrada = useCallback((entrada: QueueEntry) => {
    if (!enLineaRef.current || detenidoRef.current) return;
    anotarEntrada(entrada, postJson);
  }, []);

  /** Una sola vía de escritura para el canje normal y el confirmado antes de la entrada. */
  const guardarLectura = useCallback(async (entrada: QueueEntry) => {
    const c = colaRef.current;
    if (!c) return;
    const mesa = sesionRef.current?.snapshot.station;
    if (mesa?.kind === "mesa" && mesa.id === entrada.stationId) entrada.mesaIds = mesa.options?.map((o) => o.id);
    await c.add(entrada);
    avisarEntrada(entrada);
    await refrescarLocal();
    setTimeout(() => void sincronizar(), 250);
  }, [avisarEntrada, refrescarLocal, sincronizar]);

  const registrarLectura = useCallback(
    async (s: ScanSession, resultado: Extract<Verdict, { kind: "ok" }>, qr: string, at: number, stationId: string) => guardarLectura(armarLectura(s, resultado, qr, at, stationId)),
    [guardarLectura],
  );

  /**
   * La foto fresca que pide una lectura. "sacado": quien organiza sacó a este celular. Null: no llegó, o hubo otra hace un
   * momento, y se decide con la que hay. Con poco tiempo de espera y con el freno: una fila de lecturas seguidas no
   * dispara un pedido por QR.
   */
  const pedirFoto = useCallback(
    async (s: ScanSession): Promise<ScanSnapshot | "sacado" | null> => {
      try {
        const { event, station } = s.snapshot;
        const fresca = await frenoRefrescoRef.current.run(`${event.id}:${station.id}`, () =>
          postJson<ScanSnapshot>("/api/scan/open", { token: s.token, scannerId: s.scannerId, ...scannerKeyField(llaveRef.current) }, READ_REFRESH_TIMEOUT_MS),
        );
        if (fresca && esCambioDeMesa(fresca.status, fresca.data)) await mesaCambio(s.code);
        if (fresca) {
          let estado = estadoDeSincronizacion(fresca.status, (fresca.data as { error?: string } | null)?.error);
          if (estado === "vencida") {
            const nueva = await renovarFicha(s, READ_REFRESH_TIMEOUT_MS);
            if (typeof nueva !== "string") return nueva;
            estado = nueva;
          }
          if (estado === "sacado") return "sacado";
          if (estado) await detenerSesion(s, estado);
        }
        if (fresca?.status !== 200 || !fresca.data) return null;
        await actualizarSnapshot(fresca.data);
        ultimoRefreshRef.current = Date.now();
        return fresca.data;
      } catch {
        return null;
      }
    },
    [actualizarSnapshot, detenerSesion, mesaCambio, renovarFicha],
  );

  /**
   * Una lectura, de la cámara o escrita: se verifica, se decide y, si corresponde, se encola.
   * La cámara ve la misma credencial muchos cuadros seguidos: esas repeticiones se ignoran un rato.
   */
  const procesarLectura = useCallback(
    async (texto: string, desdeCamara = false) => {
      const s = sesionRef.current;
      const c = colaRef.current;
      const key = claveRef.current;
      const limpio = texto.trim();
      if (!s || !c || !key || !limpio || !puedeLeerMesa() || procesandoRef.current || canjePendienteRef.current) return;
      const relecturas = (relecturasRef.current ??= crearFiltroDeRelecturas());
      procesandoRef.current = true;
      const esMesa = s.snapshot.station.kind === "mesa";
      if (esMesa) setLeyendoMesa(true);
      try {
        // El QR que manda Luma no dice quién es. En la puerta se abre la búsqueda por nombre, que anda también sin conexión.
        if (isLumaCode(limpio)) {
          if (s.snapshot.station.kind !== "gate") {
            vibrar("no");
            return setVeredicto({ kind: "no", reason: "luma", passId: null, name: null, credential: null, team: null, diet: null });
          }
          setUsoLocal(await c.usage(s.snapshot.event.id));
          setConQrDeLuma(true);
          return setPuertaManual(true);
        }
        // La hora del servidor, si este celular tiene la suya desfasada: el QR que rota vale por su ventana de tiempo.
        const at = Date.now() + (s.clockOffsetMs ?? 0);
        let snapshot = s.snapshot;
        let verification = await verifyQrPayloadInBrowser(limpio, key, at, snapshot.gate);
        // El QR que firma el celular se comprueba con lo que la foto dice de la puerta: antes de decir que no, se mira si
        // hay una foto más nueva.
        if (needsNewerGate(verification, limpio) && enLineaRef.current) {
          const fresca = await pedirFoto(s);
          if (fresca === "sacado") return await cortarPorSacado();
          if (fresca) {
            snapshot = fresca;
            verification = await verifyQrPayloadInBrowser(limpio, key, at, snapshot.gate);
          }
        }
        // El mismo pase recién visto en verde o amarillo, aunque el QR haya rotado: la cámara lo ignora en silencio. Salvo que se haya
        // visto la credencial impresa y ahora sea la del celular, que cuenta para el auspicio.
        const puedeContar = canCount(snapshot.gate, llaveRef.current);
        const signed = verification.ok ? verification.signed : undefined;
        const conQue: QrDelPase = puedeContar && signed ? "firmado" : verification.ok && verification.via === "printed" ? "impresa" : "celular";
        if (verification.ok && relecturas.ignorar(verification.passId, desdeCamara, performance.now(), conQue)) return;
        // El pase de quien es el QR; también el de uno vencido, para decir de quién es.
        const deQuien = verification.ok || verification.reason === "expired" ? verification.passId : null;
        let pass = deQuien ? snapshot.passes.find((p) => p.id === deQuien) : undefined;
        // Un stand no baja la lista de asistentes (solo sus propias visitas), así que no tiene sentido pedirla.
        // En una mesa de canje, un pase que no trae el beneficio puede haberlo ganado hace un rato (el premio
        // de la ruta), o su entrada puede estar llegando desde la puerta: se mira una sola vez antes del aviso.
        const previo = verification.ok ? (await c.usage(snapshot.event.id)).get(verification.passId) : undefined;
        const elegido = snapshot.station.kind === "mesa" ? estacionDeOpcion(snapshot.station, eleccionRef.current) : snapshot.station;
        const faltaAlgo = !pass || (elegido?.kind === "benefit" && (!pass.benefits.includes(elegido.id) || !(pass.checkedInAt ?? previo?.checkedInAt)));
        if (verification.ok && faltaAlgo && snapshot.station.kind !== "stand" && enLineaRef.current) {
          // Un pase que no estaba al abrir el puesto: con red, se pide la foto fresca una vez. Si no llega, se decide
          // con lo que hay (en la puerta alcanza la firma).
          const fresca = await pedirFoto(s);
          if (fresca === "sacado") return await cortarPorSacado();
          if (fresca) {
            snapshot = fresca;
            const { passId } = verification;
            pass = fresca.passes.find((p) => p.id === passId);
          }
        }
        // Si se cerró o cambió el puesto durante la lectura, no se registra en otra sesión.
        if (sesionRef.current?.snapshot.event.id !== snapshot.event.id || sesionRef.current?.snapshot.station.id !== snapshot.station.id) return;
        // Con la elección actual: en una mesa entera, el puesto de canje del canje que se está entregando (su
        // nombre en grande arriba); en la puerta y en un puesto de canje, el mismo de la foto. El veredicto y el
        // registro se deciden igual que siempre; en la cola el puesto es la mesa, porque su código abre juntos
        // los canjes de ella, y el canje viaja con el id del beneficio elegido.
        if (!puedeLeerMesa()) return;
        const cruda = snapshot.station;
        const station = cruda.kind === "mesa" ? estacionDeOpcion(cruda, eleccionRef.current) : cruda;
        if (!station) return;
        const opcionDeMesa = cruda.kind === "mesa" ? (cruda.options ?? []).find((o) => o.id === station.id)?.stock ?? null : undefined;
        const foto = station === cruda ? snapshot : { ...snapshot, station, stock: opcionDeMesa };
        if (verification.ok && verification.signed && claimsAnotherPass(verification, snapshot, await c.list(snapshot.event.id))) verification = { ok: false, reason: "bad_signature" };
        const local = verification.ok ? (await c.usage(snapshot.event.id)).get(verification.passId) : undefined;
        let resultado = decideVerdict(verification, station, pass, local);
        const pendiente = canjeSinEntrada(verification, foto, local);
        if (pendiente?.kind === "already") resultado = pendiente;
        else if (pendiente?.kind === "ok") canjePendienteRef.current = { verification, qr: limpio, at, eventId: snapshot.event.id, stationId: cruda.id, opcionId: station.id, desdeCamara };
        // Un beneficio con tope (150 poleras): quedan las que el servidor contaba al abrir menos las que este
        // escáner ya entregó sin subir. Si no queda ninguna, no corresponde, y no se anota nada.
        if (resultado.kind === "ok" && station.kind === "benefit" && foto.stock) {
          const usos = await c.usage(foto.event.id);
          let propios = 0;
          for (const [id, uso] of usos) if (uso.redeemed[station.id] && !isRevoked(station, id) && !snapshot.passes.find((p) => p.id === id)?.redeemed[station.id]) propios++;
          const quedan = Math.max(0, foto.stock.left - propios);
          resultado =
            quedan === 0
              ? { kind: "no", reason: "sold_out", passId: resultado.passId, name: resultado.name, credential: resultado.credential, team: resultado.team, diet: null }
              : { ...resultado, left: quedan - 1 };
        }
        let nota: SponsorNote | null = null;
        /** Entró con la impresa, y para que cuente falta leer la de su celular. */
        let falta = false;
        if (resultado.kind === "already" && resultado.action === "checkin") {
          const leidas = snapshot.gate ? await c.list(snapshot.event.id) : [];
          const lectura = await rereadPrinted({ ...s, snapshot }, verification, limpio, at, llaveRef.current, leidas);
          if (sesionRef.current?.snapshot.event.id !== snapshot.event.id || sesionRef.current?.snapshot.station.id !== snapshot.station.id) return;
          if (lectura) {
            nota = sponsorNote(snapshot.gate, signed, lectura);
            await guardarLectura(lectura);
          } else if (puedeContar && conQue !== "firmado") {
            const espera = awaitsPhone(resultado.passId, snapshot.passes, leidas);
            falta = espera !== null;
            // Esta pantalla pidió la de su celular, y lo que muestra no trae la firma: sin señal, o en un navegador que no guarda llaves.
            if (espera === "here" && conQue === "celular") nota = "noCuentaPersona";
          }
        } else if (resultado.kind === "ok") {
          const entrada = await withProof(armarLectura({ ...s, snapshot: foto }, resultado, limpio, at, cruda.id), snapshot.gate, signed, llaveRef.current);
          nota = sponsorNote(snapshot.gate, signed, entrada, resultado.via === "printed" && puedeContar);
          falta = nota === "releer";
          // Con señal, un canje en verde se pregunta al servidor antes de mostrarlo, con el registro ya armado. Si no
          // contesta a tiempo (o no decide), sigue como sin red: verde, a la cola, y el sync decide después.
          const preguntar = () => consultaCanjeRef.current.preguntar(entrada, async <T,>(url: string, body: unknown, ms: number) => {
            const reply = await postJson<T>(url, body, ms);
            if (esCambioDeMesa(reply.status, reply.data)) await mesaCambio(s.code);
            return reply;
          });
          let servidor: RespuestaCanje = resultado.action === "redeem" && enLineaRef.current && !detenidoRef.current ? await preguntar() : { kind: "seguir" };
          if (servidor.kind === "invalida" && servidor.estado === "vencida") {
            // La ficha venció justo en esta lectura: con la nueva se pregunta otra vez, una sola.
            const nueva = await renovarFicha(s, READ_REFRESH_TIMEOUT_MS);
            if (typeof nueva !== "string") {
              entrada.token = nueva.session.token;
              servidor = await preguntar();
            } else servidor = nueva === "sacado" ? { kind: "sacado" } : { kind: "invalida", estado: nueva };
          }
          if (sesionRef.current?.snapshot.event.id !== snapshot.event.id || sesionRef.current?.snapshot.station.id !== snapshot.station.id) return;
          if (servidor.kind === "sacado") return await cortarPorSacado();
          if (servidor.kind === "invalida") return await detenerSesion(s, servidor.estado);
          if (!puedeLeerMesa()) {
            // Si la mesa se cerró durante la consulta, no perder una admisión ya escrita.
            if (servidor.kind === "ok") await guardarLectura(entrada);
            return;
          }
          if (servidor.kind === "revoked") {
            resultado = { kind: "no", reason: "revoked", passId: resultado.passId, name: null, credential: null, team: null, diet: null };
          } else if (servidor.kind === "already") {
            const { kind: _ok, left: _left, ...resto } = resultado;
            resultado = { ...resto, kind: "already", at: servidor.at };
          } else if (servidor.kind === "sold_out") {
            resultado = { kind: "no", reason: "sold_out", passId: resultado.passId, name: resultado.name, credential: resultado.credential, team: resultado.team, diet: null };
          } else {
            await guardarLectura(entrada);
          }
        }
        if (!puedeLeerMesa()) return;
        // Solo verde o amarillo; el "No corresponde" con "Entregar igual" se anota recién si se confirma.
        if (resultado.kind !== "no") {
          relecturas.registrar(resultado.passId, resultado.kind, desdeCamara, performance.now(), conQue, falta);
        }
        vibrar(resultado.kind);
        setAuspicio(nota);
        setVeredicto(resultado);
        setUltima({ puesto: station.id, kind: resultado.kind });
      } finally {
        procesandoRef.current = false;
        if (esMesa) setLeyendoMesa(false);
      }
    },
    [cortarPorSacado, detenerSesion, guardarLectura, mesaCambio, pedirFoto, puedeLeerMesa, renovarFicha],
  );

  const entregarIgual = useCallback(async () => {
    const lectura = canjePendienteRef.current;
    let s = sesionRef.current;
    const c = colaRef.current;
    if (!lectura || !s || !c || procesandoRef.current) return;
    procesandoRef.current = true;
    try {
      const local = (await c.usage(lectura.eventId)).get(lectura.verification.ok ? lectura.verification.passId : "");
      // Si la foto se renovó mientras tanto, se revalida con la de ahora en vez de ignorar el toque.
      s = sesionRef.current;
      if (!puedeLeerMesa() || canjePendienteRef.current !== lectura || !s || s.snapshot.event.id !== lectura.eventId || s.snapshot.station.id !== lectura.stationId) return;
      // Revalida inclusión, tope y uso con la foto actual y la opción de la lectura (incluso si el selector cambió
      // mientras tanto); nunca confirma un canje ahora limitado.
      const crudaConfirmar = s.snapshot.station;
      const stationConfirmar = crudaConfirmar.kind === "mesa" ? estacionDeOpcion(crudaConfirmar, lectura.opcionId) : crudaConfirmar.kind === "benefit" ? crudaConfirmar : null;
      if (!stationConfirmar) {
        canjePendienteRef.current = null;
        setVeredicto(null);
        return;
      }
      const stockConfirmar = crudaConfirmar.kind === "mesa" ? (crudaConfirmar.options ?? []).find((o) => o.id === stationConfirmar.id)?.stock ?? null : s.snapshot.stock ?? null;
      const fotoConfirmar = stationConfirmar === crudaConfirmar ? s.snapshot : { ...s.snapshot, station: stationConfirmar, stock: stockConfirmar };
      if (stationConfirmar.kind !== "benefit" || fotoConfirmar.stock !== null) {
        canjePendienteRef.current = null;
        setVeredicto(null);
        return;
      }
      const pass = fotoConfirmar.passes.find((p) => lectura.verification.ok && p.id === lectura.verification.passId);
      const resultado = canjeSinEntrada(lectura.verification, fotoConfirmar, local) ?? decideVerdict(lectura.verification, stationConfirmar, pass, local);
      if (resultado.kind === "ok") await registrarLectura({ ...s, snapshot: fotoConfirmar }, resultado, lectura.qr, lectura.at, s.snapshot.station.id);
      canjePendienteRef.current = null;
      if (!puedeLeerMesa()) return;
      if (resultado.kind !== "no") {
        (relecturasRef.current ??= crearFiltroDeRelecturas()).registrar(resultado.passId, resultado.kind, lectura.desdeCamara, performance.now());
      }
      vibrar(resultado.kind);
      setVeredicto(resultado);
    } finally {
      procesandoRef.current = false;
    }
  }, [puedeLeerMesa, registrarLectura]);

  const cerrarVeredicto = useCallback(() => {
    if (procesandoRef.current) return;
    canjePendienteRef.current = null;
    setVeredicto(null);
  }, []);

  /** El respaldo manual: antes de abrirlo se mira lo que ya registró este celular, para no volver a marcar a quien ya entró. */
  async function abrirManual() {
    const s = sesionRef.current;
    if (s && colaRef.current) setUsoLocal(await colaRef.current.usage(s.snapshot.event.id));
    setConQrDeLuma(false);
    setPuertaManual(true);
  }

  /**
   * Marca la entrada de alguien a mano, desde el buscador de la puerta: entra a la misma cola que una lectura,
   * sin QR y marcada como manual (el servidor le pone el id de escáner "manual:puerta:<celular>", que la deja
   * marcada como manual en el espejo) y se sincroniza igual. Quien ya había entrado no se marca otra vez.
   */
  const marcarAMano = useCallback(
    async (match: DoorMatch) => {
      const s = sesionRef.current;
      const c = colaRef.current;
      if (!s || !c || s.snapshot.station.kind !== "gate") return;
      const snapshot = s.snapshot;
      const pass = snapshot.passes.find((p) => p.id === match.passId);
      const local = (await c.usage(snapshot.event.id)).get(match.passId);
      const entro = match.checkedInAt ?? pass?.checkedInAt ?? local?.checkedInAt ?? null;
      const name = match.name || pass?.name || null;
      const who = whoIs(pass, snapshot.station);
      setPuertaManual(false);
      setAuspicio(null);
      if (isRevoked(snapshot.station, match.passId)) {
        vibrar("no");
        setVeredicto({ kind: "no", reason: "revoked", passId: match.passId, name: null, ...who });
        return;
      }
      if (entro) {
        vibrar("already");
        setVeredicto({ kind: "already", action: "checkin", passId: match.passId, name, at: entro, ...who });
        return;
      }
      const entrada = nuevaEntrada({
        eventId: snapshot.event.id,
        stationId: snapshot.station.id,
        code: s.code,
        token: s.token,
        action: "checkin",
        passId: match.passId,
        benefitId: null,
        scannerId: s.scannerId,
        via: "manual",
        at: Date.now() + (s.clockOffsetMs ?? 0),
      });
      await c.add(entrada);
      avisarEntrada(entrada);
      await refrescarLocal();
      setTimeout(() => void sincronizar(), 250);
      vibrar("ok");
      setAuspicio(sponsorNote(snapshot.gate, undefined, entrada));
      const characterCode = match.characterCode ?? pass?.characterCode;
      setVeredicto({ kind: "ok", action: "checkin", passId: match.passId, name, via: "manual", ...who, characterCode });
    },
    [avisarEntrada, refrescarLocal, sincronizar],
  );

  /** Solo en el evento de muestra: de la cámara, o de escribir un código, a la credencial que estaba en la mira. */
  function volverALaMira() {
    setConCamara(false);
    setModoTexto(false);
  }

  function fallaCamara(problema: CameraProblem) {
    setCamara(problema);
    if (!sample || !hayAbierta) return;
    // Con una credencial abierta en este mismo navegador la cámara no hace falta: se dice, y se vuelve a ella.
    setErrorAbrir(t("escaner.sinCamara"));
    volverALaMira();
  }

  function enviarTexto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const texto = textoCredencial;
    setTextoCredencial("");
    // El teclado del celular tapa la parte de abajo del resultado, donde dice la hora: se cierra antes de mostrarlo.
    event.currentTarget.querySelector("input")?.blur();
    void procesarLectura(texto);
  }

  const nombrePuesto = (station: ScanStation) =>
    station.kind === "gate" ? t("escaner.puerta") : station.kind === "stand" ? t("stands.escaner.titulo", { nombre: station.name }) : station.name;

  if (fase === "cargando" || fase === "abriendo") return <Opening />;

  if (fase === "elegir" || !sesion) {
    return (
      <OpenStation
        code={codigo}
        isOpening={abriendo}
        isOffline={!online}
        error={errorAbrir}
        closed={avisoCierre}
        settings={ajustes}
        onCode={setCodigo}
        onOpen={() => void abrirCodigo(codigo)}
      />
    );
  }

  const { snapshot } = sesion;
  // En una mesa entera, el puesto en pantalla es el del canje elegido en el selector (su nombre en grande:
  // lo que se está entregando ahora). La mesa queda como el lugar, debajo.
  const mesaCruda = snapshot.station.kind === "mesa" ? snapshot.station : null;
  const faltaOpcion = Boolean(mesaCruda && !eleccion);
  const detenida = sesionInvalida !== null && dejaDeLeer(sesionInvalida, snapshot.station.kind);
  const sinLecturas = detenida || faltaOpcion;
  const puesto = (mesaCruda && eleccion ? estacionDeOpcion(mesaCruda, eleccion) : null) ?? snapshot.station;
  const buscando = puertaManual && puesto.kind === "gate";
  const sinPrender = sample !== null && hayAbierta && !conCamara;
  /** Un solo aparato: por la mira se ve la credencial abierta en este navegador, y la cámara queda guardada en el menú. */
  const soloAbierta = sinPrender && !modoTexto && !buscando;
  const sinCamara = camara !== "ok" && !soloAbierta;
  const escribiendo = (modoTexto || sinCamara) && !buscando;
  const letras = waitingLetters(snapshot.gate, llaveRef.current);
  const stockElegida = mesaCruda ? mesaCruda.options?.find((o) => o.id === puesto.id)?.stock : snapshot.stock;
  const sobreTope = puesto.kind === "benefit" && (topesPasados.has(puesto.id) || (stockElegida?.over ?? 0) > 0);
  const cuenta = stationCount(snapshot, usoLocal, eleccion ?? "");
  const pasoDeMuestra: SampleMoveProps = {
    snapshot,
    last: ultima?.puesto === puesto.id ? ultima.kind : null,
    isOpening: abriendo,
    isSaving: conteo.pending > 0 && !desconectado,
    clockOffsetMs: sesion.clockOffsetMs ?? 0,
    onRead: (qr) => void procesarLectura(qr),
    onStation: ({ code }) => void pasarAPuesto(code),
    // El puesto de muestra se suelta: el próximo que se abra acá puede ser el de su propio evento.
    onLeave: () => colaRef.current?.clearSession(),
  };
  const paso = sample && soloAbierta ? <sample.SampleMove {...pasoDeMuestra} /> : undefined;
  const onEntregar = canjePendienteRef.current && !soloAbierta ? entregarIgual : undefined;

  return (
    <>
      {/* Mientras el veredicto espera una decisión, lo de atrás no se toca ni se lee. */}
      <section className="esc-pantalla" data-light="night" data-puesto={puesto.kind} inert={Boolean(veredicto && (paso || onEntregar))}>
        {!escribiendo && !buscando && !soloAbierta && (
          <Camara activa={!veredicto && !sinLecturas} etiqueta={t("escaner.apunta")} onLectura={(texto) => void procesarLectura(texto, true)} onError={fallaCamara} />
        )}
        <ScanTop
          event={snapshot.event.name}
          station={nombrePuesto(puesto)}
          scannerId={sample ? null : sesion.scannerId}
          isStationSaid={soloAbierta}
          place={puesto.place}
          counts={conteo}
          isOffline={desconectado}
          isSyncing={sincronizando}
          letters={letras}
          isSponsorDeciding={snapshot.gate?.sponsorDecides}
        >
          {soloAbierta && (
            <Boton variante="secundario" onClick={() => { setErrorAbrir(null); setConCamara(true); }}>
              {t("escaner.usarCamara")}
            </Boton>
          )}
          {sample && conCamara && (
            <Boton variante="secundario" onClick={volverALaMira}>
              {t("muestra.escaner.leer")}
            </Boton>
          )}
          {!sinCamara && !soloAbierta && !buscando && (
            <Boton variante="secundario" onClick={() => { if (modoTexto) setConCamara(true); setModoTexto(!modoTexto); }}>
              {modoTexto ? t("escaner.usarCamara") : t("escaner.escribir")}
            </Boton>
          )}
          {demo && (
            <label className="esc-switch">
              <input type="checkbox" role="switch" checked={simularOffline} onChange={(e) => setSimularOffline(e.target.checked)} />
              <span className="esc-switch-pista" aria-hidden="true" />
              <span>{t("escaner.simular")}</span>
            </label>
          )}
          {!sinPrender && (
            <Boton variante="secundario" onClick={() => void cerrarPuesto()}>
              {t("escaner.salir")}
            </Boton>
          )}
        </ScanTop>

        <div className="esc-cuerpo">
          {mesaCruda?.tableChanged && <Aviso tono="alerta">{t("escaner.mesaCambio")}</Aviso>}
          {mesaCruda && (
            <Campo id="esc-mesa-opcion" etiqueta={t("escaner.mesaEntrega")}>
              <select
                id="esc-mesa-opcion"
                value={eleccion ?? ""}
                disabled={Boolean(sesionInvalida) || mesaCruda.tableChanged || leyendoMesa || Boolean(canjePendienteRef.current)}
                onChange={(e) => {
                  // También cubre el toque que llega antes de que se dibuje el selector deshabilitado.
                  if (procesandoRef.current || canjePendienteRef.current) return;
                  const s = sesionRef.current;
                  if (detenidoRef.current || !s || s.snapshot.station.tableChanged || s.snapshot.station.id !== mesaCruda.id || !mesaCruda.options?.some((o) => o.id === e.target.value)) return;
                  cerrarVeredicto();
                  // Es otro canje: la cámara lee enseguida a quien acaba de leer con el anterior.
                  relecturasRef.current = null;
                  diaRef.current = diaMesa(s);
                  eleccionRef.current = e.target.value;
                  setEleccion(e.target.value);
                  guardarOpcion(s, e.target.value, diaRef.current);
                }}
              >
                {faltaOpcion && <option value="" disabled>{t("escaner.mesaElegir")}</option>}
                {(mesaCruda.options ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Campo>
          )}
          {sesionInvalida && (
            <Aviso tono="alerta">
              {t(detenida ? avisoDeSincronizacion[sesionInvalida].texto : "escaner.sesionVencidaPuerta")}{" "}
              {avisoDeSincronizacion[sesionInvalida].reabrir && (
                // Con la ficha vencida el código sigue siendo bueno, y este celular lo tiene: alcanza con el toque.
                <button type="button" className="enlace" disabled={abriendo} onClick={() => void (sesionInvalida === "vencida" ? abrirCodigo(sesion.code) : cerrarPuesto())}>
                  {t("escaner.volverAAbrir")}
                </button>
              )}
            </Aviso>
          )}
          {sobreTope && <Aviso tono="alerta">{t("kit.escaner.topePasado", { beneficio: puesto.name })}</Aviso>}
          {/* El de muestra espera a que todo llegue antes de volver: ahí no hay nada que se pueda perder */}
          {cola && !cola.persistent && !soloAbierta && <Aviso>{t("escaner.sinPersistencia")}</Aviso>}
          {errorAbrir && <Aviso tono="alerta">{errorAbrir}</Aviso>}

          {buscando && (
            <Manual
              token={sesion.token ?? ""}
              enLinea={puedeSincronizar && !fallaRed}
              snapshot={snapshot}
              local={usoLocal}
              conQrDeLuma={conQrDeLuma}
              onMarcar={(match) => void marcarAMano(match)}
              onVolver={() => setPuertaManual(false)}
              onSacado={() => void cortarPorSacado()}
              onVencida={() => void renovarFicha(sesion, OPEN_TIMEOUT_MS)}
            />
          )}
          {escribiendo && (
            <form className="esc-texto" onSubmit={enviarTexto}>
              {sinCamara && (
                <div className="esc-sin-camara" role="alert">
                  {t("escaner.sinCamara")}
                  <Why title={t("escaner.sinCamara")}>{t(camara === "permiso" ? "escaner.camaraPermiso" : "escaner.camaraNo")}</Why>
                </div>
              )}
              <Campo
                id="esc-credencial"
                etiqueta={t("escaner.codigoCredencial")}
                value={textoCredencial}
                onChange={(e) => setTextoCredencial(e.target.value)}
                autoFocus={!sample || modoTexto}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <Boton type="submit" grande disabled={sinLecturas || !textoCredencial.trim()}>
                {t("escaner.verificar")}
              </Boton>
              {sinCamara && (
                <Boton variante="secundario" onClick={() => { setCamara("ok"); setModoTexto(false); }}>
                  {t("escaner.reintentarCamara")}
                </Boton>
              )}
            </form>
          )}
          {sample && !buscando && !conCamara && !modoTexto && (
            <sample.SampleScan key={puesto.id} snapshot={snapshot} clockOffsetMs={sesion.clockOffsetMs ?? 0} onLent={setHayAbierta}>
              <Tally count={cuenta} />
              <div className="esc-accion">
                <sample.SampleMove {...pasoDeMuestra} />
              </div>
            </sample.SampleScan>
          )}
        </div>

        {!buscando && !soloAbierta && (
          <footer className="esc-pie">
            <Tally count={cuenta} />
            {puesto.kind === "gate" && (
              <Boton variante="secundario" onClick={() => void abrirManual()}>
                {t("escaner.puerta.abrir")}
              </Boton>
            )}
            {puesto.kind === "stand" && !desconectado && <ChargeLink code={sesion.code} />}
          </footer>
        )}

        {puesto.kind === "stand" && <ResumenStand snapshot={snapshot} code={desconectado ? null : sesion.code} />}
      </section>

      {veredicto && (
        <Veredicto
          veredicto={veredicto}
          puesto={puesto}
          timezone={snapshot.event.timezone}
          auspicio={auspicio}
          count={cuenta}
          onCerrar={cerrarVeredicto}
          onEntregar={onEntregar}
          step={paso}
        />
      )}
    </>
  );
}
