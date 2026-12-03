"use client";
// El escáner del voluntario. Primero abre su puesto con el código que le dio quien organiza (hace
// falta red una vez): baja la clave pública del evento, su puesto y los pases. Después lee credenciales con
// la cámara o a mano y decide en el momento, sin red: verifica la firma con WebCrypto y mira lo que
// el servidor sabía y lo que este mismo escáner registró. En el puesto Puerta, además, tiene el
// respaldo manual (Manual.tsx): buscar a alguien y marcarle la entrada, o agregarlo. Cada entrada o canje va a la cola local
// (src/lib/cola.ts) y, cuando hay red, a /api/scan/sync, que lo lleva al contrato.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Aviso, Boton, Campo, Chip, Pantalla } from "@/components/ui.tsx";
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
  whoIs,
  type DoorMatch,
  type LocalUsage,
  type ScanSnapshot,
  type ScanStation,
  type SyncResponse,
  type Verdict,
} from "@/lib/escaner-api.ts";
import { canjeSinEntrada } from "@/lib/escaner-canje-pendiente.ts";
import { readRefreshGate } from "@/lib/escaner-refresco.ts";
import type { QrVerification } from "@/lib/qr-codec.ts";
import { OPEN_TIMEOUT_MS, READ_REFRESH_TIMEOUT_MS, SYNC_TIMEOUT_MS, postJson } from "@/lib/http.ts";
import { clockOffset } from "@/lib/qr-live.ts";
import { measureClockOffset } from "@/lib/reloj.ts";
import { importEventKey, verifyQrPayloadInBrowser } from "@/lib/qr-verify.ts";
import { STATION_CODE_LENGTH, normalizeStationCode } from "@/lib/station-code.ts";
import { Camara, type CameraProblem } from "./Camara.tsx";
import { Manual } from "./Manual.tsx";
import { ResumenStand } from "./ResumenStand.tsx";
import { Veredicto } from "./Veredicto.tsx";

const SCANNER_ID_KEY = "rumbo.escaner";
/** Qué canje se eligió entregar la última vez en cada mesa de cada evento, para al volver a abrir quedar en el elegido. */
const MESA_CLAVE = "rumbo.escaner.mesa";
/** Cada cuánto se intenta vaciar la cola cuando hay red. */
const SYNC_EVERY_MS = 5000;
/** Cada cuánto se vuelve a pedir la foto del evento aunque no haya nada pendiente (lo que registraron otros puestos). */
const REFRESH_EVERY_MS = 60000;
/** En un stand se mira más seguido, para enterarse enseguida de quién aceptó compartir su contacto. */
const STAND_REFRESH_EVERY_MS = 10000;
/** Dos lecturas iguales de la cámara dentro de este tiempo son la misma credencial frente al lente. */
const SAME_READ_MS = 4000;

type Fase = "cargando" | "elegir" | "escanear";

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
async function medirDesfase(generatedAt: string): Promise<number> {
  const medida = await measureClockOffset();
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

/** El canje elegido la última vez en esa mesa de ese evento, para al volver a abrir el puesto quedar en él. */
function leerOpcion(eventId: string, mesaId: string): string | null {
  try {
    const todo = JSON.parse(localStorage.getItem(MESA_CLAVE) ?? "{}") as Record<string, Record<string, string>>;
    return todo[eventId]?.[mesaId] ?? null;
  } catch {
    return null;
  }
}

function guardarOpcion(eventId: string, mesaId: string, opcionId: string): void {
  try {
    const todo = JSON.parse(localStorage.getItem(MESA_CLAVE) ?? "{}") as Record<string, Record<string, string>>;
    localStorage.setItem(MESA_CLAVE, JSON.stringify({ ...todo, [eventId]: { ...(todo[eventId] ?? {}), [mesaId]: opcionId } }));
  } catch {
    /* sin localStorage, la próxima vez arranca con la primera */
  }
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
      await navigator.serviceWorker.ready;
      const urls = new Set<string>([location.pathname + location.search, "/scan", "/scan/manifest.webmanifest", "/scan/icono-192.png"]);
      for (const entry of performance.getEntriesByType("resource")) {
        if (!entry.name.includes("/api/")) urls.add(entry.name);
      }
      document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => urls.add(s.src));
      document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet][href]").forEach((l) => urls.add(l.href));
      (registration.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "warm", urls: [...urls] });
    })
    .catch(() => {
      /* sin service worker la página funciona igual, pero no abre sin red */
    });
}

/** `demo`: muestra el interruptor para simular que se va la conexión (/scan?demo=1). */
export function Escaner({ demo = false }: { demo?: boolean }) {
  const t = useT();
  const [fase, setFase] = useState<Fase>("cargando");
  const [cola, setCola] = useState<ColaLocal | null>(null);
  const [codigo, setCodigo] = useState("");
  const [errorAbrir, setErrorAbrir] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const [sesion, setSesion] = useState<ScanSession | null>(null);
  const [conteo, setConteo] = useState<QueueCounts>(EMPTY_COUNTS);
  const [veredicto, setVeredicto] = useState<Verdict | null>(null);
  const [online, setOnline] = useState(true);
  const [simularOffline, setSimularOffline] = useState(false);
  const [fallaRed, setFallaRed] = useState(false);
  /** El servidor ya no acepta la sesión: el código se cambió o no existe ("cerrado"), o la ficha venció ("vencida"). */
  const [sesionInvalida, setSesionInvalida] = useState<"cerrado" | "vencida" | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [modoTexto, setModoTexto] = useState(false);
  const [textoCredencial, setTextoCredencial] = useState("");
  const [camara, setCamara] = useState<"ok" | CameraProblem>("ok");
  const [puertaManual, setPuertaManual] = useState(false);
  const [usoLocal, setUsoLocal] = useState<Map<string, LocalUsage>>(new Map());
  /** El servidor avisó que con lo que esta mesa (u otra) entregó se pasó el tope del beneficio. */
  const [topePasado, setTopePasado] = useState(false);

  const colaRef = useRef<ColaLocal | null>(null);
  const sesionRef = useRef<ScanSession | null>(null);
  const claveRef = useRef<Uint8Array | null>(null);
  const enLineaRef = useRef(true);
  const sincronizandoRef = useRef(false);
  const procesandoRef = useRef(false);
  // Conserva el QR y la hora que se verificaron, no lo que la cámara vea al confirmar.
  const canjePendienteRef = useRef<{ verification: QrVerification; qr: string; at: number; eventId: string; stationId: string; opcionId: string | null } | null>(null);
  const ultimaLecturaRef = useRef<{ texto: string; at: number } | null>(null);
  const ultimoRefreshRef = useRef(0);
  /** La foto fresca que pide una lectura: una sola en vuelo por puesto y no más de una cada pocos segundos. */
  const frenoRefrescoRef = useRef(readRefreshGate());
  /** Tras un "ya no vale" del servidor no se vuelve a intentar solo: reintentar cada cinco segundos con una sesión muerta no sirve de nada. */
  const detenidoRef = useRef(false);
  /** Qué canje de la mesa se entrega ahora (el selector). Las lecturas leen eleccionRef, no el estado, para no quedar viejas dentro de su callback. */
  const [eleccion, setEleccion] = useState<string | null>(null);
  const eleccionRef = useRef<string | null>(null);

  const puedeSincronizar = online && !simularOffline;
  enLineaRef.current = puedeSincronizar;
  const desconectado = !online || simularOffline || fallaRed;

  const refrescarLocal = useCallback(async () => {
    const c = colaRef.current;
    const s = sesionRef.current;
    if (!c || !s) return;
    setConteo(await c.counts(s.snapshot.event.id));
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
      claveRef.current = clave;
      sesionRef.current = nueva;
      setSesion(nueva);
      if (nueva.snapshot.station.kind === "mesa") {
        const mesa = nueva.snapshot.station;
        const guardada = leerOpcion(nueva.snapshot.event.id, mesa.id);
        const opcionId = mesa.options?.some((o) => o.id === guardada) ? guardada : mesa.options?.[0]?.id ?? null;
        eleccionRef.current = opcionId;
        setEleccion(opcionId);
      } else {
        eleccionRef.current = null;
        setEleccion(null);
      }
      await refrescarLocal();
      return true;
    },
    [refrescarLocal],
  );

  const actualizarSnapshot = useCallback(async (snapshot: ScanSnapshot) => {
    const s = sesionRef.current;
    if (!s) return;
    // La foto acaba de llegar del servidor: hay red, y es el momento de volver a medir el reloj. Si vino de abrir
    // el puesto, trae una ficha de sesión nueva (vale otras treinta y seis horas); si no, queda la de antes.
    const { session, ...foto } = snapshot;
    const nueva: ScanSession = { ...s, snapshot: foto, token: session?.token ?? s.token, savedAt: new Date().toISOString(), clockOffsetMs: await medirDesfase(snapshot.generatedAt) };
    sesionRef.current = nueva;
    setSesion(nueva);
    await colaRef.current?.saveSession(nueva);
  }, []);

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
      const grupos = await listos();
      const esStand = s.snapshot.station.kind === "stand";
      const cadaCuanto = esStand ? STAND_REFRESH_EVERY_MS : REFRESH_EVERY_MS;
      const necesitaRefresh = forzarRefresh || Date.now() - ultimoRefreshRef.current > cadaCuanto;
      if (grupos.length === 0 && !necesitaRefresh) return;
      sincronizandoRef.current = true;
      setSincronizando(true);

      /**
       * Manda un lote con la ficha de sesión de su puesto (o con su código, si es de una versión anterior), y pide la
       * foto si `conFoto`. "cerrado": ese código ya no es de ningún puesto (se cambió, o no existe). "vencida": la
       * ficha venció y hay que volver a abrir ese puesto con su código; lo suyo espera.
       */
      const enviar = async (grupo: Pick<GrupoParaSincronizar, "code" | "token">, lote: QueueEntry[], conFoto: boolean): Promise<"ok" | "cerrado" | "vencida"> => {
        const { status, data } = await postJson<SyncResponse & { error?: string }>(
          "/api/scan/sync",
          {
            ...(grupo.token ? { token: grupo.token } : { code: grupo.code }),
            snapshot: conFoto,
            items: lote.map(({ clientId, action, passId, benefitId, scannedAt, scannerId, qr, via }) => ({ clientId, action, passId, benefitId, scannedAt, scannerId, ...(qr ? { qr } : {}), ...(via ? { via } : {}) })),
          },
          SYNC_TIMEOUT_MS,
        );
        if (status === 401 && data?.error === "session_expired") return "vencida";
        if (status === 401 || status === 404) return "cerrado";
        if (!data || status !== 200) throw new Error(`HTTP ${status}`);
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
          if (result.error === STOCK_EXCEEDED) setTopePasado(true);
        }
        if (conFoto && data.snapshot) {
          await actualizarSnapshot(data.snapshot);
          ultimoRefreshRef.current = Date.now();
        }
        return "ok";
      };

      try {
        // El puesto abierto, aunque no tenga nada pendiente si toca pedir la foto fresca.
        let lote = grupos.find((g) => g.actual)?.entries ?? [];
        let conFoto = necesitaRefresh || esStand;
        do {
          const estado = await enviar(sesionActual, lote.slice(0, SYNC_BATCH_SIZE), conFoto);
          if (estado !== "ok") {
            // Este puesto ya no se puede sincronizar: se avisa y no se insiste solo. Lo pendiente queda en este
            // celular y sale la próxima vez que se abra este mismo puesto con su código (el nuevo, si se cambió:
            // agruparParaSincronizar lo manda con la sesión del mismo evento y puesto).
            setSesionInvalida(estado);
            detenidoRef.current = true;
            break;
          }
          conFoto = esStand;
          setSesionInvalida(null);
          await refrescarLocal();
          lote = (await listos()).find((g) => g.actual)?.entries ?? [];
        } while (lote.length > 0 && enLineaRef.current);

        // Lo que quedó de otros puestos, cada cosa con la ficha (o el código) del suyo.
        for (const grupo of (await listos()).filter((g) => !g.actual)) {
          let pendientes = grupo.entries;
          while (pendientes.length > 0 && enLineaRef.current) {
            const estado = await enviar(grupo, pendientes.slice(0, SYNC_BATCH_SIZE), false);
            if (estado === "cerrado") {
              // Ese código ya no es de ningún puesto (se cambió, o el puesto no existe) y este celular tiene abierto
              // otro: con ese código lo suyo no va a entrar nunca, y queda a la vista para revisar. Si el puesto
              // sigue existiendo, abrirlo acá con su código nuevo antes que otro lo habría mandado.
              for (const e of grupo.entries) await c.update(e.clientId, { status: "rejected", lastError: "puesto cerrado" });
              break;
            }
            // La ficha de ese puesto venció: lo suyo espera a que se vuelva a abrir ese puesto.
            if (estado === "vencida") break;
            pendientes = (await listos()).find((g) => g.code === grupo.code)?.entries ?? [];
          }
        }
        setFallaRed(false);
      } catch {
        setFallaRed(true);
      } finally {
        sincronizandoRef.current = false;
        setSincronizando(false);
        await refrescarLocal();
      }
    },
    [actualizarSnapshot, refrescarLocal],
  );

  // Al cargar: la cola, y la sesión guardada si la hay (así abre sin red).
  useEffect(() => {
    let activo = true;
    registrarServiceWorker();
    void (async () => {
      const c = await abrirCola();
      if (!activo) return;
      colaRef.current = c;
      setCola(c);
      const guardada = await c.getSession();
      if (guardada && (await adoptarSesion(guardada))) {
        setFase("escanear");
      } else {
        if (guardada) await c.clearSession();
        setFase("elegir");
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

  async function abrirPuesto(event: FormEvent) {
    event.preventDefault();
    if (abriendo || !codigo.trim()) return;
    setAbriendo(true);
    setErrorAbrir(null);
    try {
      const code = normalizeStationCode(codigo);
      const scannerId = deviceId();
      const { status, data } = await postJson<ScanSnapshot & { error?: string }>("/api/scan/open", { code, scannerId }, OPEN_TIMEOUT_MS);
      if (status === 401) return setErrorAbrir(t(data?.error === "expired" ? "escaner.codigoVencido" : "escaner.codigoMal"));
      if (status === 429) return setErrorAbrir(t("escaner.demasiadosIntentos"));
      if (!data || status !== 200 || !data.session?.token) return setErrorAbrir(t("escaner.errorRed"));
      const { session, ...foto } = data;
      const nueva: ScanSession = {
        code,
        token: session.token,
        scannerId,
        snapshot: foto,
        savedAt: new Date().toISOString(),
        clockOffsetMs: await medirDesfase(data.generatedAt),
      };
      await colaRef.current?.saveSession(nueva);
      if (!(await adoptarSesion(nueva))) return setErrorAbrir(t("escaner.errorRed"));
      ultimoRefreshRef.current = Date.now();
      detenidoRef.current = false;
      setSesionInvalida(null);
      setFase("escanear");
    } catch {
      setErrorAbrir(t("escaner.errorRed"));
    } finally {
      setAbriendo(false);
    }
  }

  async function cerrarPuesto() {
    // Antes de cerrar, con conexión, se intenta mandar lo pendiente. Lo que quede se guarda en este
    // celular con el código de su puesto y se manda solo la próxima vez que haya un puesto abierto acá.
    if (conteo.pending > 0 && enLineaRef.current) await sincronizar();
    const quedan = sesionRef.current && colaRef.current ? (await colaRef.current.counts(sesionRef.current.snapshot.event.id)).pending : 0;
    if (quedan > 0 && !window.confirm(t("escaner.salirConPendientes", { n: quedan }))) return;
    await colaRef.current?.clearSession();
    sesionRef.current = null;
    claveRef.current = null;
    detenidoRef.current = false;
    setSesion(null);
    canjePendienteRef.current = null;
    setConteo(EMPTY_COUNTS);
    setVeredicto(null);
    setPuertaManual(false);
    setSesionInvalida(null);
    setTopePasado(false);
    setCodigo("");
    setFase("elegir");
  }

  /** Una sola vía de escritura para el canje normal y el confirmado antes de la entrada. `stationId` es el id del puesto con que se registró en la cola: la mesa, no el canje elegido de ella. */
  const registrarLectura = useCallback(async (s: ScanSession, resultado: Extract<Verdict, { kind: "ok" }>, qr: string, at: number, stationId: string = s.snapshot.station.id) => {
    const c = colaRef.current;
    if (!c) return;
    await c.add(nuevaEntrada({
      eventId: s.snapshot.event.id,
      stationId,
      code: s.code,
      token: s.token,
      action: resultado.action,
      passId: resultado.passId,
      benefitId: s.snapshot.station.kind === "benefit" ? s.snapshot.station.id : null,
      scannerId: s.scannerId,
      qr,
      at,
    }));
    await refrescarLocal();
    setTimeout(() => void sincronizar(), 250);
  }, [refrescarLocal, sincronizar]);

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
      if (!s || !c || !key || !limpio || procesandoRef.current || canjePendienteRef.current) return;
      const ahora = Date.now();
      const ultima = ultimaLecturaRef.current;
      if (desdeCamara && ultima && ultima.texto === limpio && ahora - ultima.at < SAME_READ_MS) return;
      ultimaLecturaRef.current = { texto: limpio, at: ahora };
      procesandoRef.current = true;
      try {
        // La hora del servidor, si este celular tiene la suya desfasada: el QR que rota vale por su ventana de tiempo.
        const at = Date.now() + (s.clockOffsetMs ?? 0);
        const verification = await verifyQrPayloadInBrowser(limpio, key, at);
        let snapshot = s.snapshot;
        // El pase de quien es el QR; también el de uno vencido, para decir de quién es.
        const deQuien = verification.ok || verification.reason === "expired" ? verification.passId : null;
        let pass = deQuien ? snapshot.passes.find((p) => p.id === deQuien) : undefined;
        // Un stand no baja la lista de asistentes (solo sus propias visitas), así que no tiene sentido pedirla.
        // En una mesa de canje, un pase que no trae el beneficio puede haberlo ganado hace un rato (el premio
        // de la ruta), o su entrada puede estar llegando desde la puerta: se mira una sola vez antes del aviso.
        const previo = verification.ok ? (await c.usage(snapshot.event.id)).get(verification.passId) : undefined;
        // En una mesa entera, cualquiera de sus canjes: el selector elige cuál se entrega.
        const canjeIds = snapshot.station.kind === "mesa" ? (snapshot.station.options ?? []).map((o) => o.id) : snapshot.station.kind === "benefit" ? [snapshot.station.id] : [];
        const faltaAlgo = !pass || (canjeIds.length > 0 && (!canjeIds.some((id) => pass?.benefits.includes(id)) || !(pass.checkedInAt ?? previo?.checkedInAt)));
        if (verification.ok && faltaAlgo && snapshot.station.kind !== "stand" && enLineaRef.current) {
          // Un pase que no estaba al abrir el puesto: con red, se pide la foto fresca una vez, con poco
          // tiempo de espera. Si no llega, se decide con lo que hay (en la puerta alcanza la firma). Con el freno,
          // una fila de lecturas seguidas no dispara un pedido por QR: la que no lo pide decide con la foto de hace un momento.
          try {
            const fresca = await frenoRefrescoRef.current.run(`${snapshot.event.id}:${snapshot.station.id}`, () =>
              postJson<ScanSnapshot>("/api/scan/open", { token: s.token, scannerId: s.scannerId }, READ_REFRESH_TIMEOUT_MS),
            );
            if (fresca?.status === 200 && fresca.data) {
              const data = fresca.data;
              await actualizarSnapshot(data);
              ultimoRefreshRef.current = Date.now();
              snapshot = data;
              pass = data.passes.find((p) => p.id === verification.passId);
            }
          } catch {
            /* sin red, o no contestó a tiempo: se decide con lo que hay */
          }
        }
        // Si se cerró o cambió el puesto durante la lectura, no se registra en otra sesión.
        if (sesionRef.current?.snapshot.event.id !== snapshot.event.id || sesionRef.current?.snapshot.station.id !== snapshot.station.id) return;
        // Con la elección actual: en una mesa entera, el puesto de canje del canje que se está entregando (su
        // nombre en grande arriba); en la puerta y en un puesto de canje, el mismo de la foto. El veredicto y el
        // registro se deciden igual que siempre; en la cola el puesto es la mesa, porque su código abre juntos
        // los canjes de ella, y el canje viaja con el id del beneficio elegido.
        const cruda = snapshot.station;
        const station = cruda.kind === "mesa" ? estacionDeOpcion(cruda, eleccionRef.current) : cruda;
        if (!station) return;
        const opcionDeMesa = cruda.kind === "mesa" ? (cruda.options ?? []).find((o) => o.id === station.id)?.stock ?? null : undefined;
        const foto = station === cruda ? snapshot : { ...snapshot, station, stock: opcionDeMesa };
        const local = verification.ok ? (await c.usage(snapshot.event.id)).get(verification.passId) : undefined;
        let resultado = decideVerdict(verification, station, pass, local);
        const pendiente = canjeSinEntrada(verification, foto, local);
        if (pendiente?.kind === "already") resultado = pendiente;
        else if (pendiente?.kind === "ok") canjePendienteRef.current = { verification, qr: limpio, at, eventId: snapshot.event.id, stationId: cruda.id, opcionId: station.id };
        // Un beneficio con tope (150 poleras): quedan las que el servidor contaba al abrir menos las que este
        // escáner ya entregó sin subir. Si no queda ninguna, no corresponde, y no se anota nada.
        if (resultado.kind === "ok" && station.kind === "benefit" && foto.stock) {
          const usos = await c.usage(foto.event.id);
          let propios = 0;
          for (const [id, uso] of usos) if (uso.redeemed[station.id] && !foto.passes.find((p) => p.id === id)?.redeemed[station.id]) propios++;
          const quedan = Math.max(0, foto.stock.left - propios);
          resultado =
            quedan === 0
              ? { kind: "no", reason: "sold_out", passId: resultado.passId, name: resultado.name, credential: resultado.credential, team: resultado.team, diet: null }
              : { ...resultado, left: quedan - 1 };
        }
        if (resultado.kind === "ok") await registrarLectura({ ...s, snapshot: foto }, resultado, limpio, at, cruda.id);
        vibrar(resultado.kind);
        setVeredicto(resultado);
      } finally {
        procesandoRef.current = false;
      }
    },
    [actualizarSnapshot, registrarLectura],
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
      if (canjePendienteRef.current !== lectura || !s || s.snapshot.event.id !== lectura.eventId || s.snapshot.station.id !== lectura.stationId) return;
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
      vibrar(resultado.kind);
      setVeredicto(resultado);
    } finally {
      procesandoRef.current = false;
    }
  }, [registrarLectura]);

  const cerrarVeredicto = useCallback(() => {
    if (procesandoRef.current) return;
    canjePendienteRef.current = null;
    setVeredicto(null);
  }, []);

  /** El respaldo manual: antes de abrirlo se mira lo que ya registró este celular, para no volver a marcar a quien ya entró. */
  async function abrirManual() {
    const s = sesionRef.current;
    if (s && colaRef.current) setUsoLocal(await colaRef.current.usage(s.snapshot.event.id));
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
      if (entro) {
        vibrar("already");
        setVeredicto({ kind: "already", action: "checkin", passId: match.passId, name, at: entro, ...who });
        return;
      }
      await c.add(
        nuevaEntrada({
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
        }),
      );
      await refrescarLocal();
      setTimeout(() => void sincronizar(), 250);
      vibrar("ok");
      setVeredicto({ kind: "ok", action: "checkin", passId: match.passId, name, via: "manual", ...who });
    },
    [refrescarLocal, sincronizar],
  );

  function enviarTexto(event: FormEvent) {
    event.preventDefault();
    const texto = textoCredencial;
    setTextoCredencial("");
    void procesarLectura(texto);
  }

  const nombrePuesto = (station: ScanStation) =>
    station.kind === "gate" ? t("escaner.puerta") : station.kind === "stand" ? t("stands.escaner.titulo", { nombre: station.name }) : station.name;

  if (fase === "cargando") {
    return (
      <Pantalla titulo={t("escaner.titulo")}>
        <p className="apagado">{t("estado.cargando")}</p>
      </Pantalla>
    );
  }

  if (fase === "elegir" || !sesion) {
    return (
      <form onSubmit={abrirPuesto}>
        <Pantalla
          titulo={t("escaner.titulo")}
          bajada={t("escaner.bajada")}
          accion={
            <Boton type="submit" grande disabled={abriendo || !codigo.trim()}>
              {abriendo ? t("escaner.abriendo") : t("escaner.abrir")}
            </Boton>
          }
          nota={t("escaner.codigoAyuda")}
        >
          {!online && <Aviso tono="alerta">{t("escaner.sinRedParaAbrir")}</Aviso>}
          <Campo
            id="esc-codigo"
            className="esc-campo-codigo"
            etiqueta={t("escaner.codigo")}
            error={errorAbrir ?? undefined}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            autoFocus
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            inputMode="text"
            maxLength={STATION_CODE_LENGTH + 4}
            required
          />
        </Pantalla>
      </form>
    );
  }

  const { snapshot } = sesion;
  // En una mesa entera, el puesto en pantalla es el del canje elegido en el selector (su nombre en grande:
  // lo que se está entregando ahora). La mesa queda como el lugar, debajo.
  const mesaCruda = snapshot.station.kind === "mesa" ? snapshot.station : null;
  const puesto = (mesaCruda && estacionDeOpcion(mesaCruda, eleccion)) ?? snapshot.station;
  const sinCamara = camara !== "ok";
  const escribiendo = modoTexto || sinCamara;
  const stockElegida = mesaCruda ? (mesaCruda.options ?? []).find((o) => o.id === puesto.id)?.stock ?? null : (snapshot.stock ?? null);
  const sobreTope = puesto.kind === "benefit" && (topePasado || (stockElegida?.over ?? 0) > 0);

  return (
    <section className="pantalla esc-pantalla">
      <header className="esc-cabecera">
        <p className="esc-evento-nombre chico apagado">{snapshot.event.name}</p>
        <h1 className="esc-puesto-titulo">{nombrePuesto(puesto)}</h1>
        {puesto.place && <p className="esc-puesto-lugar chico">{puesto.place}</p>}
        <div className="fila esc-chips" aria-live="polite">
          {desconectado && <Chip estado="alerta">{t("estado.sinConexion")}</Chip>}
          {conteo.pending > 0 ? (
            <Chip estado="pendiente">{t(conteo.pending === 1 ? "escaner.pendiente1" : "escaner.pendientes", { n: conteo.pending })}</Chip>
          ) : (
            !desconectado && <Chip estado="listo">{t("escaner.alDia")}</Chip>
          )}
          {conteo.duplicate > 0 && <Chip estado="ganado">{t(conteo.duplicate === 1 ? "escaner.doble1" : "escaner.dobles", { n: conteo.duplicate })}</Chip>}
          {conteo.rejected > 0 && <Chip estado="alerta">{t(conteo.rejected === 1 ? "escaner.rechazado1" : "escaner.rechazados", { n: conteo.rejected })}</Chip>}
          {sincronizando && <span className="chico apagado">{t("escaner.sincronizando")}</span>}
        </div>
      </header>

      <div className={`pantalla-cuerpo esc-cuerpo${puesto.kind === "stand" ? " esc-cuerpo-stand" : ""}`}>
        {sesionInvalida && (
          <Aviso tono="alerta">
            {t(sesionInvalida === "vencida" ? "escaner.sesionVencida" : "escaner.puestoCerrado")}{" "}
            <button type="button" className="enlace" onClick={() => void cerrarPuesto()}>
              {t("escaner.volverAAbrir")}
            </button>
          </Aviso>
        )}
        {sobreTope && <Aviso tono="alerta">{t("kit.escaner.topePasado", { beneficio: puesto.name })}</Aviso>}
        {mesaCruda && (
          <Campo id="esc-mesa-opcion" etiqueta={t("escaner.mesaEntrega")} className="esc-campo-mesa">
            <select
              id="esc-mesa-opcion"
              value={eleccion ?? ""}
              onChange={(e) => {
                eleccionRef.current = e.target.value;
                setEleccion(e.target.value);
                guardarOpcion(sesionRef.current?.snapshot.event.id ?? snapshot.event.id, mesaCruda.id, e.target.value);
              }}
            >
              {(mesaCruda.options ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Campo>
        )}
        {puertaManual && puesto.kind === "gate" ? (
          <Manual
            token={sesion.token ?? ""}
            enLinea={puedeSincronizar && !fallaRed}
            snapshot={snapshot}
            local={usoLocal}
            onMarcar={(match) => void marcarAMano(match)}
            onVolver={() => setPuertaManual(false)}
          />
        ) : escribiendo ? (
          <form className="esc-texto" onSubmit={enviarTexto}>
            {sinCamara && <Aviso tono="alerta">{t(camara === "permiso" ? "escaner.camaraPermiso" : "escaner.camaraNo")}</Aviso>}
            <Campo
              id="esc-credencial"
              etiqueta={t("escaner.codigoCredencial")}
              ayuda={t("escaner.codigoCredencialAyuda")}
              value={textoCredencial}
              onChange={(e) => setTextoCredencial(e.target.value)}
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
            <Boton type="submit" grande disabled={!textoCredencial.trim()}>
              {t("escaner.verificar")}
            </Boton>
          </form>
        ) : (
          <>
            <Camara activa={!veredicto} etiqueta={t("escaner.apunta")} onLectura={(texto) => void procesarLectura(texto, true)} onError={setCamara} />
            <p className="esc-ayuda apagado chico">{t("escaner.apunta")}</p>
          </>
        )}

        <div className="esc-acciones" style={puertaManual ? { display: "none" } : undefined}>
          {puesto.kind === "gate" && (
            <Boton variante="secundario" onClick={() => void abrirManual()}>
              {t("escaner.puerta.abrir")}
            </Boton>
          )}
          {!sinCamara && (
            <Boton variante="secundario" onClick={() => setModoTexto((m) => !m)}>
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
        </div>

        {puesto.kind === "stand" && sesion && <ResumenStand snapshot={snapshot} code={sesion.code} />}

        {cola && !cola.persistent && <Aviso>{t("escaner.sinPersistencia")}</Aviso>}

        <div className="fila esc-pie">
          <button type="button" className="enlace" onClick={() => void cerrarPuesto()}>
            {t("escaner.salir")}
          </button>
        </div>
      </div>

      {veredicto && <Veredicto veredicto={veredicto} puesto={puesto} timezone={snapshot.event.timezone} onCerrar={cerrarVeredicto} onEntregar={canjePendienteRef.current ? entregarIgual : undefined} />}
    </section>
  );
}
