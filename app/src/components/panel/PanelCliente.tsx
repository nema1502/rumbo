"use client";
// El panel en vivo: pinta el estado que le dio el servidor y lo vuelve a pedir cada cinco segundos
// (cuando la pestaña está a la vista). "Verificar el registro del evento" contrasta el espejo con el
// contrato y trae lo que falte.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Recibo } from "@/components/verificacion/Recibo.tsx";
import { Comprobar } from "@/components/Comprobar.tsx";
import { Aviso, Boton, BotonEnlace, Campo, Chip, Tarjeta } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import type { Lang } from "@/i18n/index.ts";
import { kindLabelKey } from "@/lib/credential-kinds.ts";
import { normalizeSearch } from "@/lib/busqueda.ts";
import { isManualScannerId } from "@/lib/escaner-api.ts";
import { formatStationCode, stationCodesExpired } from "@/lib/station-code.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import type { ChainSyncSummary, PanelAction, PanelBenefitRow, PanelDuplicate, PanelPass, PanelRaffle, PanelState, PanelTicketTypeRow } from "@/server/panel.ts";
import type { Gift } from "@/server/vales.ts";
import type { EventTeam } from "@/server/coorganizar.ts";
import type { PanelVia } from "@/server/panel-sesion.ts";
import type { SponsorshipState } from "@/server/presencia/pozo-evento.ts";
import type { PanelProposal } from "@/server/world/after-publish.ts";
import { AuspicioPanel } from "./AuspicioPanel.tsx";
import { BotonCopiar } from "./BotonCopiar.tsx";
import { Recordatorio } from "./Recordatorio.tsx";
import { CerrarSesion } from "./CerrarSesion.tsx";
import { CompartirPanel } from "./CompartirPanel.tsx";
import { EditarEvento } from "./EditarEvento.tsx";
import { EnlaceDelEvento } from "./EnlaceDelEvento.tsx";
import { Contador } from "./Contador.tsx";
import { CasillaImpresion, ImprimirElegidas } from "./ImprimirPases.tsx";
import { DarVale } from "@/components/vales/DarVale.tsx";
import { requestPersonLink } from "./person-link.ts";
import { SendOnWhatsApp } from "./SendOnWhatsApp.tsx";
import { TuEquipo } from "./TuEquipo.tsx";
import { VentasStands } from "@/components/cobros/VentasStands.tsx";
import { VotacionPanel } from "@/components/voto/VotacionPanel.tsx";
import type { EventSales } from "@/server/cobros/ventas.ts";

const POLL_MS = 5000;
const LOCALES: Record<Lang, string> = { es: "es-BO", en: "en-US" };

type Conexion = "ok" | "sinConexion" | "vencida";

interface EstadoCadena {
  busy: boolean;
  result: ChainSyncSummary | null;
  error: string | null;
}

// Las horas van en la zona del evento, no en la del reloj de quien mira: el servidor (en Vercel, en UTC) y el
// navegador tienen que escribir lo mismo, y quien organiza piensa en la hora de su ciudad.

/** La hora, con segundos, en la zona del evento. */
function hora(lang: Lang, timeZone: string, iso: string): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: lang === "es" ? "h23" : "h12", timeZone }).format(new Date(iso));
}

/** Día y hora cortos, en la zona del evento. */
function fechaHora(lang: Lang, timeZone: string, iso: string): string {
  return new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: lang === "es" ? "h23" : "h12", timeZone }).format(new Date(iso));
}

export function PanelCliente({
  slug,
  initial,
  canSendMail = false,
  publicado = false,
  porPreparar = [],
  recienSumado = false,
  via = "key",
  pollarKey = null,
  equipo = null,
  auspicio = null,
  propuesta = null,
  ventas = null,
}: {
  slug: string;
  initial: PanelState;
  canSendMail?: boolean;
  publicado?: boolean;
  /** Los nombres de los tipos de credencial del equipo que quedan por preparar (se cerró la pestaña de publicar antes de terminar). */
  porPreparar?: string[];
  /** Quien coorganiza acaba de sumarse con una invitación (?equipo=1). */
  recienSumado?: boolean;
  via?: PanelVia;
  /** Con la cuenta: la clave publicable de Pollar, para cerrar también su sesión en este navegador. */
  pollarKey?: string | null;
  /** Para la dueña del evento: su equipo, con lo que hace falta para sumar y sacar personas. Para el resto, null. */
  equipo?: EventTeam | null;
  /** El auspicio que paga por persona, si el evento nació con esa opción. */
  auspicio?: SponsorshipState | null;
  /** Lo que se dejó elegido al armar la isla: la votación y los montos del auspicio. */
  propuesta?: PanelProposal | null;
  /** Lo que vendieron los stands, si el evento tiene stands. */
  ventas?: EventSales | null;
}) {
  const t = useT();
  const lang = useLang();
  const [state, setState] = useState<PanelState>(initial);
  const [conexion, setConexion] = useState<Conexion>("ok");
  const [cadena, setCadena] = useState<EstadoCadena>({ busy: false, result: initial.lastChainSync, error: null });
  const [query, setQuery] = useState("");
  const [elegidas, setElegidas] = useState(() => new Set<string>());
  const [origin, setOrigin] = useState("");
  /** El código de puesto que se está cambiando, y si el último cambio falló. */
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [errorPuesto, setErrorPuesto] = useState(false);
  /** "Reintentar" el aviso de las credenciales que todavía no aceptan cuentas con Google o con el correo. */
  const [reintento, setReintento] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  /** El celular que se está sacando de su puesto, y si el último intento falló. */
  const [sacando, setSacando] = useState<string | null>(null);
  const [errorSacar, setErrorSacar] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const refetch = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/${slug}`, { cache: "no-store" });
      if (res.status === 401) {
        setConexion("vencida");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setState((await res.json()) as PanelState);
      setConexion("ok");
    } catch {
      setConexion((actual) => (actual === "vencida" ? actual : "sinConexion"));
    }
  }, [slug]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void refetch();
    }, POLL_MS);
    const alVolver = () => {
      if (!document.hidden) void refetch();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [refetch]);

  async function actualizarDesdeCadena() {
    setCadena((actual) => ({ ...actual, busy: true, error: null }));
    try {
      const res = await fetch(`/api/admin/${slug}/cadena`, { method: "POST" });
      if (res.status === 401) {
        setConexion("vencida");
        setCadena((actual) => ({ ...actual, busy: false }));
        return;
      }
      if (res.status === 409) {
        // Otra persona, u otra pestaña, ya la está corriendo: no se lanza una segunda.
        setCadena((actual) => ({ ...actual, busy: false, error: t("panel.cadena.enCurso") }));
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { sync: ChainSyncSummary; state: PanelState };
      setState(data.state);
      setCadena({ busy: false, result: data.sync, error: null });
    } catch {
      setCadena((actual) => ({ ...actual, busy: false, error: t("panel.cadena.error") }));
    }
  }

  async function reintentarCuentas() {
    setReintento({ busy: true, error: null });
    try {
      const res = await fetch(`/api/admin/${slug}/pollar`, { method: "POST" });
      if (res.status === 401) {
        setConexion("vencida");
        setReintento({ busy: false, error: null });
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { state: PanelState };
      setState(data.state);
      setReintento({ busy: false, error: (data.state.pollarRejected?.length ?? 0) > 0 ? t("panel.cuentas.sigue") : null });
    } catch {
      setReintento({ busy: false, error: t("panel.cuentas.error") });
    }
  }

  /** Un código de puesto nuevo: el de ahora deja de abrir el escáner en el acto. */
  async function cambiarCodigo(code: string, puesto: string) {
    if (!window.confirm(t("panel.puestos.confirmarCambiar", { puesto }))) return;
    setCambiando(code);
    setErrorPuesto(false);
    try {
      const res = await fetch(`/api/admin/${slug}/puestos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
      if (res.status === 401) {
        setConexion("vencida");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setState(((await res.json()) as { state: PanelState }).state);
    } catch {
      setErrorPuesto(true);
    } finally {
      setCambiando(null);
    }
  }

  /** Saca a un celular de un puesto: su ficha deja de valer en el acto y los demás celulares del puesto siguen. */
  async function sacarCelular(code: string, scannerId: string, puesto: string) {
    if (!window.confirm(t("panel.puestos.confirmarSacar", { celular: scannerId, puesto }))) return;
    setSacando(`${code}:${scannerId}`);
    setErrorSacar(false);
    try {
      const res = await fetch(`/api/admin/${slug}/escaneres`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, scannerId }) });
      if (res.status === 401) {
        setConexion("vencida");
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setState(((await res.json()) as { state: PanelState }).state);
    } catch {
      setErrorSacar(true);
    } finally {
      setSacando(null);
    }
  }

  function elegirPase(id: string, marcada: boolean) {
    setElegidas((antes) => {
      const nuevas = new Set(antes);
      if (marcada) nuevas.add(id);
      else nuevas.delete(id);
      return nuevas;
    });
  }

  const q = normalizeSearch(query);
  const visibles = useMemo(
    () => (q ? state.passes.filter((p) => normalizeSearch(p.name).includes(q) || p.id.toLowerCase().includes(q)) : state.passes),
    [state.passes, q],
  );
  const nombreDe = (passId: string) => state.passes.find((p) => p.id === passId)?.name ?? passId;

  const { counters, event } = state;
  const when = formatEventWhen(lang, event);
  const lugar = formatEventWhere(event);

  // Dónde se registró un doble: el puesto, no el id del celular. Un canje trae la mesa de su beneficio; una
  // entrada es la puerta, con el escáner o marcada a mano; si no se sabe, "en otro escáner". Y con qué se leyó
  // la credencial (el QR del celular o el impreso), si el servidor lo comprobó.
  const dondeDoble = (d: PanelDuplicate) => {
    if (d.via === "manual" || isManualScannerId(d.scannerId)) return t("panel.dobles.aMano");
    const donde = d.kind === "checkin" ? t("panel.dobles.puesto", { puesto: t("panel.puestos.puerta") }) : d.station ? t("panel.dobles.puesto", { puesto: d.station }) : t("panel.dobles.otroEscaner");
    return d.via ? `${donde}, ${t(`panel.dobles.via.${d.via}`)}` : donde;
  };

  return (
    <section className="panel">
      <header className="panel-cabecera">
        {via === "organizer" && (
          <Link className="enlace panel-mis-eventos" href="/admin">
            {t("panel.cuenta.misEventos")}
          </Link>
        )}
        <p className="panel-sobre">
          <span>{t("panel.titulo")}</span>
          {conexion === "ok" && <Chip estado="listo">{t("panel.enVivo")}</Chip>}
          {conexion === "sinConexion" && <Chip estado="alerta">{t("estado.sinConexion")}</Chip>}
          {conexion === "vencida" && <Chip estado="alerta">{t("panel.sesionVencidaCorta")}</Chip>}
          <span className="apagado chico" suppressHydrationWarning>
            {t("panel.actualizado", { hora: hora(lang, state.event.timezone, state.generatedAt) })}
          </span>
          {state.pendingSync > 0 && <Chip estado="pendiente">{t("panel.porSincronizar", { n: state.pendingSync })}</Chip>}
        </p>
        {state.syncDelayed && <p className="chico">{t("panel.demoraServidor")}</p>}
        <h1>{event.name}</h1>
        <p className="bajada">
          {when.date}, {when.time}, {lugar}. {t("panel.bajada")}
        </p>
      </header>

      {/* El enlace para compartir, siempre a mano: para la dueña, quien coorganiza y quien entra con la clave. */}
      <EnlaceDelEvento slug={slug} className="panel-enlace-evento" />
      <EditarEvento state={state} refetch={refetch} />

      {/* "Ya recibe inscripciones" no vale para un evento que entra solo por lista: ese lleva su propia línea. */}
      {publicado && !state.listOnly && <Aviso tono="listo">{t("kit.armar.publicado")}</Aviso>}
      {state.listOnly && <Aviso>{t("panel.porLista")}</Aviso>}
      {recienSumado && <Aviso tono="listo">{t("panel.equipo.yaSos", { evento: event.name })}</Aviso>}
      {porPreparar.length > 0 && (
        <div className="aviso panel-por-preparar" role="status">
          <span>{porPreparar.length === 1 ? t("kit.panel.faltaUna", { tipos: porPreparar[0] }) : t("kit.panel.faltan", { n: porPreparar.length, tipos: porPreparar.join(", ") })}</span>
          <BotonEnlace href={`/admin/${encodeURIComponent(slug)}/publicando`} variante="secundario" className="boton-chico">
            {t("kit.panel.terminar")}
          </BotonEnlace>
        </div>
      )}
      {(state.pollarRejected?.length ?? 0) > 0 && (
        <div className="aviso aviso-alerta panel-por-preparar" role="status">
          <span>
            {t("panel.cuentas.noAceptadas", { tipos: state.pollarRejected.map((r) => r.name).join(", ") })}
            {reintento.error && ` ${reintento.error}`}
          </span>
          <Boton onClick={reintentarCuentas} disabled={reintento.busy} aria-busy={reintento.busy} variante="secundario" className="boton-chico">
            {reintento.busy ? t("panel.cuentas.reintentando") : t("panel.cuentas.reintentar")}
          </Boton>
        </div>
      )}
      {conexion === "vencida" && (
        <Aviso tono="alerta">
          {via === "organizer" ? t("panel.sesionVencidaCuenta") : t("panel.sesionVencida")}{" "}
          {/* Con la cuenta, la vuelta es entrar como organizador y caer de nuevo acá; con la clave, la puerta del panel. */}
          <Link className="enlace" href={via === "organizer" ? `/admin?volver=${encodeURIComponent(`/admin/${slug}`)}` : `/admin/${slug}`}>
            {via === "organizer" ? t("panel.cuenta.titulo") : t("panel.volverAEntrar")}
          </Link>
        </Aviso>
      )}
      {conexion === "sinConexion" && <Aviso tono="alerta">{t("panel.sinConexion")}</Aviso>}

      <div className="contadores">
        <Contador
          etiqueta={t("panel.contador.credenciales")}
          valor={counters.issued}
          progreso={counters.occupied}
          total={counters.capacity}
          detalle={counters.capacity ? t("panel.contador.deCupo", { ocupados: counters.occupied, total: counters.capacity }) : t("panel.contador.sinCupo")}
          extra={
            counters.pendingPayment > 0 || counters.pendingSetup > 0 ? (
              <>
                {/* Una entrada gratis no debe nada: lo suyo es que falta preparar la cuenta, no el pago. */}
                {counters.pendingPayment > 0 && t("panel.contador.pendientesDePago", { n: counters.pendingPayment })}
                {counters.pendingPayment > 0 && counters.pendingSetup > 0 && <br />}
                {counters.pendingSetup > 0 && t("panel.contador.sinTerminarDePreparar", { n: counters.pendingSetup })}
              </>
            ) : undefined
          }
        />
        <Contador
          etiqueta={t("panel.contador.entraron")}
          valor={counters.checkedIn}
          total={counters.issued}
          detalle={t("panel.contador.de", { total: counters.issued })}
          tono="verde"
        />
        <Contador
          etiqueta={t("panel.contador.almuerzos")}
          valor={counters.lunch.redeemed}
          total={counters.lunch.granted}
          detalle={counters.lunch.granted > 0 ? t("panel.contador.de", { total: counters.lunch.granted }) : t("panel.contador.ninguno")}
          tono="verde"
        />
        <Contador
          etiqueta={t("panel.contador.premios")}
          valor={counters.prizes.redeemed}
          total={counters.prizes.granted}
          detalle={counters.prizes.granted > 0 ? t("panel.contador.de", { total: counters.prizes.granted }) : t("panel.contador.ninguno")}
          tono="amarillo"
        />
      </div>

      {state.benefits.length > 0 && (
        <Tarjeta>
          <h2>{t("kit.panel.franjas")}</h2>
          <p className="chico">{t("kit.panel.franjasAyuda")}</p>
          <ul className="panel-franjas">
            {state.benefits.map((b) => (
              <FilaCanje key={b.id} benefit={b} slug={slug} onGuardado={setState} onVencida={() => setConexion("vencida")} />
            ))}
          </ul>
          <SumarCanje slug={slug} tipos={state.ticketTypes} conEquipos={(state.teams?.length ?? 0) > 0} onGuardado={setState} onVencida={() => setConexion("vencida")} />
        </Tarjeta>
      )}

      {(state.teams?.length ?? 0) > 0 && <EquiposPanel state={state} slug={slug} onGuardado={setState} onVencida={() => setConexion("vencida")} />}

      {auspicio && <AuspicioPanel slug={slug} evento={event.name} initial={auspicio} timezone={event.timezone} capacity={counters.capacity} proposal={propuesta?.sponsor ?? null} entered={counters.checkedIn} onVencida={() => setConexion("vencida")} />}

      {ventas && <VentasStands slug={slug} initial={ventas} />}

      <VotacionPanel slug={slug} equipos={(state.teams ?? []).map((e) => e.name)} tema={propuesta?.topic ?? null} onVencida={() => setConexion("vencida")} />

      {state.raffle && <SorteoPanel raffle={state.raffle} slug={slug} onGuardado={setState} onVencida={() => setConexion("vencida")} />}

      <div className="panel-columnas">
        <Tarjeta>
          <h2>{t("panel.puestos.titulo")}</h2>
          <p className="chico">{t("panel.puestos.bajada")}</p>
          {stationCodesExpired(event) && <Aviso>{t("panel.puestos.vencidos")}</Aviso>}
          {errorPuesto && <Aviso tono="alerta">{t("panel.puestos.errorCambiar")}</Aviso>}
          {errorSacar && <Aviso tono="alerta">{t("panel.puestos.errorSacar")}</Aviso>}
          <ul className="puestos">
            {state.stations.map((station) => {
              const puesto = station.kind === "gate" ? t("panel.puestos.puerta") : station.kind === "stand" ? t("stands.escaner.titulo", { nombre: station.standName ?? "" }) : (station.benefitName ?? "");
              const codigo = formatStationCode(station.code);
              return (
                <li key={station.code} className="puesto">
                  <div>
                    <span className="puesto-nombre">{puesto}</span>
                    {station.station && <span className="puesto-donde">{station.station}</span>}
                  </div>
                  <span className="codigo">{codigo}</span>
                  <BotonCopiar
                    texto={t("panel.puestos.mensaje", { puesto, evento: event.name, url: `${origin}/scan`, codigo })}
                    etiqueta={t("panel.puestos.copiar")}
                    listo={t("panel.puestos.copiado")}
                    aria-label={t("panel.puestos.copiarAria", { puesto })}
                  />
                  <Boton variante="secundario" className="boton-chico" onClick={() => void cambiarCodigo(station.code, puesto)} disabled={cambiando !== null} aria-label={t("panel.puestos.cambiarAria", { puesto })}>
                    {cambiando === station.code ? t("panel.puestos.cambiando") : t("panel.puestos.cambiar")}
                  </Boton>
                  {station.scanners.length > 0 && (
                    <div className="puesto-celulares">
                      <span className="chico apagado">{t("panel.puestos.celulares")}</span>
                      <ul>
                        {station.scanners.map((celular) => (
                          <li key={celular.scannerId} className="puesto-celular">
                            <span className="puesto-celular-id">{celular.scannerId}</span>
                            <span className="apagado chico" suppressHydrationWarning>
                              {t("panel.puestos.vista", { hora: hora(lang, state.event.timezone, celular.lastSeenAt) })}
                            </span>
                            {celular.revokedAt ? (
                              <Chip estado="alerta">{t("panel.puestos.sacado")}</Chip>
                            ) : (
                              <Boton
                                variante="secundario"
                                className="boton-chico"
                                onClick={() => void sacarCelular(station.code, celular.scannerId, puesto)}
                                disabled={sacando !== null}
                                aria-label={t("panel.puestos.sacarAria", { celular: celular.scannerId, puesto })}
                              >
                                {sacando === `${station.code}:${celular.scannerId}` ? t("panel.puestos.sacando") : t("panel.puestos.sacar")}
                              </Boton>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Tarjeta>

        <Tarjeta>
          <h2>
            {t("panel.dobles.titulo")}
            {state.duplicates.length > 0 && ` (${state.duplicates.length})`}
          </h2>
          <p className="chico">{t("panel.dobles.bajada")}</p>
          {state.duplicates.length === 0 ? (
            <p className="apagado chico">{t("panel.dobles.vacio")}</p>
          ) : (
            <ul className="dobles">
              {state.duplicates.map((d) => (
                <li key={d.id} className="doble">
                  <Chip estado="alerta">{t("estado.doble")}</Chip>
                  <span className="doble-quien">{d.name}</span>
                  <span className="doble-que">{d.kind === "checkin" ? t("panel.dobles.entrada") : d.benefitName}</span>
                  <span className="apagado chico" suppressHydrationWarning>
                    {fechaHora(lang, state.event.timezone, d.scannedAt)}
                    {d.scannerId ? `, ${dondeDoble(d)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>

      <LoQueSeHizo acciones={state.actions ?? []} timezone={state.event.timezone} />

      {/* Sumar o sacar personas es de la dueña: quien coorganiza o entró con la clave no ve esto. */}
      {equipo && <TuEquipo slug={slug} initial={equipo} />}
      {equipo && <CompartirPanel slug={slug} />}

      <section className="panel-seccion">
        <div className="pases-cabecera">
          <h2>
            {t("panel.pases.titulo")} ({state.passes.length})
          </h2>
          <div className="campo">
            <label className="oculto-visual" htmlFor="buscar-pase">
              {t("panel.pases.buscar")}
            </label>
            <input id="buscar-pase" type="search" placeholder={t("panel.pases.buscar")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="fila">
            <a className="boton boton-secundario boton-chico" href={`/api/admin/${slug}/csv`} download>
              {t("panel.pases.exportar")}
            </a>
            <a className="boton boton-secundario boton-chico" href={`/api/admin/${slug}/canjes-csv`} download>
              {t("panel.pases.exportarCanjes")}
            </a>
            <a className="boton boton-secundario boton-chico" href={`/api/admin/${slug}/enlaces`} download>
              {t("panel.pases.todosLosEnlaces")}
            </a>
            <a className="boton boton-secundario boton-chico" href={`/api/admin/${slug}/credenciales`} target="_blank" rel="noopener">
              {t("panel.pases.imprimirCredenciales")}
            </a>
            <a className="boton boton-secundario boton-chico" href={`/api/admin/${slug}/asistencia`} download>
              {t("kit.panel.asistencia")}
            </a>
            <BotonEnlace variante="secundario" className="boton-chico" href={`/admin/${slug}/importar`}>
              {t("kit.panel.importar")}
            </BotonEnlace>
            <BotonEnlace variante="secundario" className="boton-chico" href={`/admin/${slug}/informe`}>
              {t("panel.pases.informe")}
            </BotonEnlace>
            <BotonEnlace variante="secundario" className="boton-chico" href={`/admin/${slug}/stands`}>
              {t("stands.admin.enlace")}
            </BotonEnlace>
            <BotonEnlace variante="secundario" className="boton-chico" href={`/vivo/${slug}`}>
              {t("vivo.enlace")}
            </BotonEnlace>
          </div>
        </div>
        {canSendMail && state.passes.length > 0 && <Recordatorio slug={slug} />}
        {state.passes.length === 0 ? (
          <Aviso>{t("panel.pases.vacio")}</Aviso>
        ) : visibles.length === 0 ? (
          <p className="apagado">{t("panel.pases.sinResultados")}</p>
        ) : (
          <ul className="tabla-pases">
            {visibles.map((pass) => (
              <FilaPase key={pass.id} pass={pass} gifts={state.gifts ?? []} slug={slug} evento={event.name} elegida={elegidas.has(pass.id)} onElegir={elegirPase} onVencida={() => setConexion("vencida")} />
            ))}
          </ul>
        )}
        <ImprimirElegidas slug={slug} passes={state.passes} elegidas={elegidas} onDesmarcar={() => setElegidas(new Set())} />
      </section>

      {/* Con la clave se sale de este panel; con la cuenta se cierra la sesión en este navegador (Mis eventos queda arriba). */}
      {via === "organizer" ? (
        <CerrarSesion pollarKey={pollarKey} />
      ) : (
        <form className="panel-salir" method="post" action={`/api/admin/${slug}/salir`}>
          <button type="submit" className="enlace">
            {t("panel.acceso.salir")}
          </button>
        </form>
      )}

      {/* Lo que contestó la verificación, pegado a su botón: arriba, junto a los contadores, no se veía que había contestado. */}
      {state.archivedReceipt ? (
        <Tarjeta className="cadena-detalle">
          <p>{t("panel.cadena.reinicio")}</p>
          <Recibo receipt={state.archivedReceipt} lang={lang} timezone={state.event.timezone} />
        </Tarjeta>
      ) : (
        <>
          <div role="status">
            <DetalleCadena cadena={cadena} nombreDe={nombreDe} timezone={state.event.timezone} />
          </div>
          <div className="panel-accion">
            <p className="panel-accion-estado" suppressHydrationWarning>
              {cadena.result ? t("panel.cadena.ultima", { fecha: fechaHora(lang, state.event.timezone, cadena.result.syncedAt) }) : t("panel.cadena.nunca")}
            </p>
            <Boton onClick={actualizarDesdeCadena} disabled={cadena.busy} aria-busy={cadena.busy}>
              {cadena.busy ? t("panel.cadena.trabajando") : t("panel.cadena.boton")}
            </Boton>
          </div>
        </>
      )}
    </section>
  );
}

/** Cuántos quedan de un canje con tope. Un premio se da y después se retira: acá va lo que falta dar, y la cifra de al lado dice cuántos se retiraron. */
function Quedan({ benefit: { kind, stock, remaining, exceeded } }: { benefit: PanelBenefitRow }) {
  const t = useT();
  if (stock === null || remaining === null) return null;
  const cuantos = { n: remaining, total: stock };
  if (exceeded > 0) return <Chip estado="alerta">{t("kit.panel.pasadas", { n: exceeded })}</Chip>;
  if (kind === "prize") return <Chip>{remaining === 0 ? t("kit.panel.todosDados") : t("kit.panel.paraDar", cuantos)}</Chip>;
  if (remaining === 0) return <Chip estado="alerta">{t("kit.panel.agotado")}</Chip>;
  return <Chip estado={remaining <= Math.ceil(stock / 10) ? "pendiente" : "neutro"}>{t("kit.panel.quedan", cuantos)}</Chip>;
}

function FilaCanje({ benefit: b, slug, onGuardado, onVencida }: { benefit: PanelBenefitRow; slug: string; onGuardado: (state: PanelState) => void; onVencida: () => void }) {
  const t = useT();
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(b.name);
  const [mesa, setMesa] = useState(b.station ?? "");
  const [tope, setTope] = useState(b.stock === null ? "" : String(b.stock));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<"stock" | "general" | null>(null);
  const porcentaje = b.granted > 0 ? Math.min(100, Math.round((b.redeemed / b.granted) * 100)) : 0;
  const topeNuevo = tope.trim() === "" ? null : Number(tope);
  const debajo = topeNuevo !== null && Number.isFinite(topeNuevo) && topeNuevo < b.redeemed;

  function abrir() {
    setNombre(b.name);
    setMesa(b.station ?? "");
    setTope(b.stock === null ? "" : String(b.stock));
    setError(null);
    setEditando(true);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (topeNuevo !== null && !Number.isInteger(topeNuevo)) {
      setError("stock");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/${slug}/canjes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "edit", benefitId: b.id, name: nombre, station: mesa, stock: topeNuevo }),
      });
      if (res.status === 401) {
        onVencida();
        return;
      }
      if (!res.ok) {
        setError(((await res.json().catch(() => ({}))) as { error?: string }).error === "stock" ? "stock" : "general");
        return;
      }
      onGuardado(((await res.json()) as { state: PanelState }).state);
      setEditando(false);
    } catch {
      setError("general");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <li className="panel-franja">
      <span className="panel-franja-nombre">{b.name}</span>
      <span className="panel-franja-cifra">{t("kit.panel.canjeados", { canjeados: b.redeemed, otorgados: b.granted })}</span>
      <div className="barra barra-verde" role="img" aria-label={`${b.name}: ${porcentaje}%`}>
        <span style={{ width: `${porcentaje}%` }} />
      </div>
      <span className="panel-franja-stock">
        <Quedan benefit={b} />
        {!editando && (
          <Boton variante="secundario" className="boton-chico" onClick={abrir} aria-label={t("kit.panel.cambiarCanje", { canje: b.name })}>
            {t("panel.puestos.cambiar")}
          </Boton>
        )}
      </span>
      {editando && (
        <form className="panel-franja-editar" onSubmit={(e) => void guardar(e)}>
          <Campo id={`canje-nombre-${b.id}`} etiqueta={t("kit.armar.benNombre")} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} required />
          <Campo id={`canje-mesa-${b.id}`} etiqueta={t("kit.armar.benPuesto")} value={mesa} onChange={(e) => setMesa(e.target.value)} maxLength={60} />
          <Campo
            id={`canje-tope-${b.id}`}
            etiqueta={t("kit.armar.benStock")}
            type="number"
            inputMode="numeric"
            min={1}
            max={100000}
            value={tope}
            onChange={(e) => setTope(e.target.value)}
            placeholder={t("kit.panel.sinTope")}
            error={error === "stock" ? t("kit.panel.errorTope") : undefined}
          />
          {debajo && <Aviso tono="alerta">{t("kit.panel.topeDebajo", { tope: topeNuevo, entregados: b.redeemed })}</Aviso>}
          {error === "general" && <Aviso tono="alerta">{t("kit.panel.errorCanje")}</Aviso>}
          <div className="panel-franja-acciones">
            <Boton type="submit" className="boton-chico" disabled={guardando}>
              {t("accion.guardar")}
            </Boton>
            <Boton variante="secundario" className="boton-chico" onClick={() => setEditando(false)} disabled={guardando}>
              {t("accion.cancelar")}
            </Boton>
          </div>
        </form>
      )}
    </li>
  );
}

/** `conEquipos`: ya hay alguno armado, y con él la tarjeta desde donde se le da un premio entero. */
export function SumarCanje({ slug, tipos, conEquipos, onGuardado, onVencida }: { slug: string; tipos: PanelTicketTypeRow[]; conEquipos: boolean; onGuardado: (state: PanelState) => void; onVencida: () => void }) {
  const t = useT();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [mesa, setMesa] = useState("");
  const [tope, setTope] = useState("");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [premio, setPremio] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function abrir() {
    setNombre("");
    setMesa("");
    setTope("");
    setElegidos([]);
    setError(null);
    setAbierto(true);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const stock = tope.trim() === "" ? null : Number(tope);
    if (stock !== null && !Number.isInteger(stock)) return setError(t("kit.panel.errorTope"));
    if (elegidos.length === 0) return setError(t("kit.panel.sumarSinTipos"));
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/${slug}/canjes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "add", name: nombre, station: mesa, stock, ticketTypeIds: elegidos, prize: premio }),
      });
      if (res.status === 401) return onVencida();
      if (!res.ok) {
        const cuerpo = (await res.json().catch(() => ({}))) as { error?: string; ticketTypeName?: string };
        const mensajes: Record<string, string> = {
          name: t("kit.panel.sumarSinNombre"),
          stock: t("kit.panel.errorTope"),
          types: t("kit.panel.sumarSinTipos"),
          full: t("kit.panel.sumarSinLugar", { tipo: cuerpo.ticketTypeName ?? "" }),
          busy: t("kit.panel.sumarOcupado"),
        };
        return setError(mensajes[cuerpo.error ?? ""] ?? t("kit.panel.errorCanje"));
      }
      onGuardado(((await res.json()) as { state: PanelState }).state);
      setAbierto(false);
    } catch {
      setError(t("kit.panel.errorCanje"));
    } finally {
      setGuardando(false);
    }
  }

  if (!abierto) {
    return (
      <Boton variante="secundario" className="boton-chico panel-sumar-canje" onClick={abrir}>
        {t("kit.panel.sumarCanje")}
      </Boton>
    );
  }
  return (
    <form className="panel-franja-editar" onSubmit={(e) => void guardar(e)}>
      <h3>{t("kit.panel.sumarCanje")}</h3>
      <Campo id="sumar-nombre" etiqueta={t("kit.armar.benNombre")} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} required />
      <Campo id="sumar-mesa" etiqueta={t("kit.armar.benPuesto")} value={mesa} onChange={(e) => setMesa(e.target.value)} maxLength={60} />
      <Campo id="sumar-tope" etiqueta={t("kit.armar.benStock")} type="number" inputMode="numeric" min={1} max={100000} value={tope} onChange={(e) => setTope(e.target.value)} placeholder={t("kit.panel.sinTope")} />
      <fieldset className="armar-trae">
        <legend>{t("kit.panel.sumarQuienes")}</legend>
        {tipos.map((tipo) => (
          <label key={tipo.id}>
            <input
              type="checkbox"
              checked={elegidos.includes(tipo.id)}
              onChange={(e) => setElegidos((antes) => (e.target.checked ? [...antes, tipo.id] : antes.filter((id) => id !== tipo.id)))}
            />
            <span>{tipo.name}</span>
          </label>
        ))}
      </fieldset>
      <label className="chico">
        <input type="checkbox" checked={premio} onChange={(e) => setPremio(e.target.checked)} /> {t("kit.panel.sumarPremio")}
      </label>
      <p className="chico apagado">{t(!premio ? "kit.panel.sumarAyuda" : conEquipos ? "kit.panel.sumarPremioEquipos" : "kit.panel.sumarPremioAyuda")}</p>
      {error && <Aviso tono="alerta">{error}</Aviso>}
      <div className="panel-franja-acciones">
        <Boton type="submit" className="boton-chico" disabled={guardando}>
          {t("kit.panel.sumarGuardar")}
        </Boton>
        <Boton variante="secundario" className="boton-chico" onClick={() => setAbierto(false)} disabled={guardando}>
          {t("accion.cancelar")}
        </Boton>
      </div>
    </form>
  );
}

function FilaPase({ pass, gifts, slug, evento, elegida, onElegir, onVencida }: {
  pass: PanelPass;
  /** Lo que hoy se puede dar en el evento. A cada quien se le ofrece lo de su tipo de credencial que todavía no tiene. */
  gifts: Gift[];
  slug: string;
  evento: string;
  elegida: boolean;
  onElegir: (id: string, marcada: boolean) => void;
  onVencida: () => void;
}) {
  const t = useT();
  const [baja, setBaja] = useState<"lista" | "enviando" | "hecha" | "error">("lista");
  const porDar = gifts.filter((gift) => gift.ticketTypeIds.includes(pass.ticketTypeId) && !pass.benefits.some((b) => b.benefitId === gift.id));
  const pedirEnlace = () => requestPersonLink(slug, pass.id, onVencida);

  async function darDeBaja() {
    if (!window.confirm(t("panel.pase.confirmarBaja", { nombre: pass.name, codigo: pass.id }))) return;
    setBaja("enviando");
    try {
      const res = await fetch(`/api/admin/${slug}/baja`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passId: pass.id }),
      });
      if (res.status === 401) onVencida();
      if (res.ok) onElegir(pass.id, false);
      setBaja(res.ok ? "hecha" : "error");
    } catch {
      setBaja("error");
    }
  }

  return (
    <li className="pase-fila">
      <label className="pase-nombre">
        {baja !== "hecha" && <CasillaImpresion pass={pass} elegida={elegida} onElegir={onElegir} />}
        <span>{pass.name} <small className="apagado">{pass.id}</small></span>
      </label>
      <span className="pase-entrada">
        {pass.kind === "attendee" ? pass.ticketTypeName : t(kindLabelKey(pass.kind))}
        {pass.team && <span className="apagado chico"> {t("kit.panel.equipo", { nombre: pass.team })}</span>}
      </span>
      <span className="pase-estado">
        {pass.status === "checked_in" ? (
          <Chip estado="listo">{t("panel.pase.entro")}</Chip>
        ) : pass.status === "active" ? (
          <Chip estado="neutro">{t("panel.pase.activo")}</Chip>
        ) : (
          <Chip estado="pendiente">{t("panel.pase.pendiente")}</Chip>
        )}
      </span>
      <span className="pase-canjes">
        {pass.benefits.map((b) => {
          const estado = b.redeemed ? "listo" : b.source === "raffle" ? "ganado" : "pendiente";
          const clave = b.redeemed ? "panel.pase.canje.canjeado" : b.source === "raffle" ? "panel.pase.canje.ganado" : "panel.pase.canje.pendiente";
          return (
            <Chip key={b.benefitId} estado={estado}>
              {t(clave, { beneficio: b.name })}
            </Chip>
          );
        })}
      </span>
      {pass.status !== "pending" && (
        <span className="pase-accion" aria-live="polite">
          {pass.revokedAt || baja === "hecha" ? (
            <Chip estado="pendiente">{t("panel.pase.baja")}</Chip>
          ) : (
            <>
              <SendOnWhatsApp name={pass.name} event={evento} requestLink={pedirEnlace} />
              <CopiarEnlace nombre={pass.name} pedirEnlace={pedirEnlace} />
              {pass.revokedAt === null && (
                <Boton variante="secundario" className="boton-chico" disabled={baja === "enviando"} onClick={() => void darDeBaja()}>
                  {t("panel.pase.darBaja")}
                </Boton>
              )}
              {baja === "error" && <span role="alert">{t("panel.pase.errorBaja")}</span>}
            </>
          )}
        </span>
      )}
      {pass.status !== "pending" && pass.onChain && !pass.revokedAt && baja !== "hecha" && porDar.length > 0 && <DarVale slug={slug} pass={pass} gifts={porDar} onVencida={onVencida} />}
    </li>
  );
}

function CopiarEnlace({ nombre, pedirEnlace }: { nombre: string; pedirEnlace: () => Promise<string> }) {
  const t = useT();
  const [estado, setEstado] = useState<"listo" | "copiando" | "copiado" | "error">("listo");

  async function copiar() {
    setEstado("copiando");
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = pedirEnlace().then((url) => new Blob([url], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        await navigator.clipboard.writeText(await pedirEnlace());
      }
      setEstado("copiado");
      setTimeout(() => setEstado("listo"), 1800);
    } catch {
      setEstado("error");
    }
  }

  return (
    <Boton variante="secundario" className="boton-chico" onClick={() => void copiar()} disabled={estado === "copiando"} aria-live="polite" aria-label={estado === "listo" ? t("panel.pase.copiarEnlaceAria", { nombre }) : undefined}>
      {estado === "copiado" ? t("panel.pase.enlaceCopiado") : estado === "error" ? t("panel.pase.enlaceError") : t("panel.pase.copiarEnlace")}
    </Boton>
  );
}

/** Lo que trajo el último contraste con la cadena, con las diferencias para revisar. */
function DetalleCadena({ cadena, nombreDe, timezone }: { cadena: EstadoCadena; nombreDe: (passId: string) => string; timezone: string }) {
  const t = useT();
  const lang = useLang();
  if (cadena.error) return <Aviso tono="alerta">{cadena.error}</Aviso>;
  const result = cadena.result;
  if (!result) return null;
  // "Coincide" solo si se pudo leer todo y no quedó nada afuera: con una consulta fallida o con entradas del
  // contrato que no son de este panel, decirlo sería mentir.
  const puertas = result.contracts.filter((c) => c.error === "gate_mismatch").length;
  const parcial = result.errors.length > puertas || result.contracts.some((c) => c.error !== null && c.error !== "gate_mismatch");
  const coincide =
    !parcial &&
    puertas === 0 &&
    result.unknownOnChain === 0 &&
    result.checkInsAdded === 0 &&
    result.redemptionsAdded === 0 &&
    result.passesFixed === 0 &&
    result.pendingSync === 0 &&
    result.mismatches.length === 0;
  return (
    <Tarjeta className="cadena-detalle">
      <p suppressHydrationWarning>
        <strong>{t("panel.cadena.ultima", { fecha: fechaHora(lang, timezone, result.syncedAt) })}</strong>
      </p>
      <p>
        {parcial
          ? t("panel.cadena.parcial")
          : coincide
          ? t("panel.cadena.coincide")
          : t("panel.cadena.resumen", {
              entradas: result.checkInsAdded,
              canjes: result.redemptionsAdded,
              pendientes: result.pendingSync,
              diferencias: result.mismatches.length + puertas,
            })}
      </p>
      <ul>
        {result.contracts.map((c) => (
          <li key={c.contractId}>
            {c.error && c.error !== "gate_mismatch" ? `${c.label}: ${t("panel.cadena.error")}` : t("panel.cadena.contrato", { nombre: c.label, emitidos: c.issued, entraron: c.checkedIn })}
            {c.error === "gate_mismatch" && <strong> {t("panel.cadena.puerta")}</strong>}
          </li>
        ))}
        <li>{t("panel.cadena.consultados", { n: result.passesChecked })}</li>
        {result.unknownOnChain > 0 && <li>{t("panel.cadena.desconocidos", { n: result.unknownOnChain })}</li>}
      </ul>
      <Comprobar
        t={t}
        texto={t("comprobar.evento")}
        enlaces={result.contracts.flatMap((c) => (c.url ? [{ url: c.url, etiqueta: t("comprobar.abrir", { nombre: c.label }), canjes: c.benefits }] : []))}
      />
      {result.mismatches.length > 0 && (
        <>
          <h3>{t("panel.cadena.diferencias")}</h3>
          <ul>
            {result.mismatches.map((m, i) => (
              <li key={`${m.passId}-${i}`}>
                {nombreDe(m.passId)}: {t(`panel.cadena.diferencia.${m.reason}`, { detalle: m.detail ?? "" })}
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}

/** Los equipos de la hackatón: de más dinámicas canjeadas a menos, con quién está en cada uno y su código. */
export function EquiposPanel({ state, slug, onGuardado, onVencida }: { state: PanelState; slug: string; onGuardado: (state: PanelState) => void; onVencida: () => void }) {
  const t = useT();
  const [sacando, setSacando] = useState<string | null>(null);
  const [error, setError] = useState<"panel.equipos.error" | "panel.equipos.noAlcanza" | null>(null);
  const [premioDe, setPremioDe] = useState<Record<string, string>>({});
  const nombreDinamica = new Map(state.dynamics.map((d) => [d.id, d.name] as const));
  const premios = state.benefits.filter((b) => b.kind === "prize" && b.id !== state.raffle?.prize.id);

  async function darPremio(teamId: string, equipo: string) {
    const benefitId = premioDe[teamId] ?? premios[0]?.id;
    const premio = premios.find((b) => b.id === benefitId);
    if (!premio || !window.confirm(t("panel.equipos.darPremioConfirmar", { premio: premio.name, equipo }))) return;
    setSacando(teamId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/${slug}/equipos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "prize", teamId, benefitId }) });
      if (res.status === 401) return onVencida();
      if (!res.ok) return setError(res.status === 409 ? "panel.equipos.noAlcanza" : "panel.equipos.error");
      onGuardado(((await res.json()) as { state: PanelState }).state);
    } catch {
      setError("panel.equipos.error");
    } finally {
      setSacando(null);
    }
  }

  async function sacar(passId: string, nombre: string, equipo: string) {
    if (!window.confirm(t("panel.equipos.sacarConfirmar", { nombre, equipo }))) return;
    setSacando(passId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/${slug}/equipos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "remove", passId }) });
      if (res.status === 401) return onVencida();
      if (!res.ok) return setError("panel.equipos.error");
      onGuardado(((await res.json()) as { state: PanelState }).state);
    } catch {
      setError("panel.equipos.error");
    } finally {
      setSacando(null);
    }
  }

  return (
    <Tarjeta className="panel-equipos">
      <h2>{t("panel.equipos.titulo", { n: state.teams.length })}</h2>
      <p className="chico">{state.dynamics.length > 0 ? t("panel.equipos.ayuda") : t("panel.equipos.sinDinamicas")}</p>
      {error && <Aviso tono="alerta">{t(error)}</Aviso>}
      <ol className="panel-equipos-lista">
        {state.teams.map((team) => {
          const detalle = Object.entries(team.byDynamic)
            .filter(([, n]) => n > 0)
            .map(([id, n]) => `${nombreDinamica.get(id) ?? ""} ${n}`)
            .join(", ");
          return (
            <li key={team.id} className="panel-equipo">
              <div className="panel-equipo-cabeza">
                <strong>{team.name}</strong>
                <Chip estado={team.dynamicsWon > 0 ? "ganado" : "neutro"}>{t("panel.equipos.dinamicas", { n: team.dynamicsWon })}</Chip>
                <span className="apagado chico">{t("panel.equipos.codigo", { codigo: team.code })}</span>
              </div>
              {detalle && <p className="chico panel-equipo-detalle">{detalle}</p>}
              {team.prizes.length > 0 && <p className="chico panel-equipo-detalle">{t("panel.equipos.premios", { premios: team.prizes.join(", ") })}</p>}
              {premios.length > 0 && (
                <div className="panel-equipo-premio">
                  <select aria-label={t("panel.equipos.elegirPremio", { equipo: team.name })} value={premioDe[team.id] ?? premios[0].id} onChange={(e) => setPremioDe({ ...premioDe, [team.id]: e.target.value })}>
                    {premios.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <Boton variante="secundario" className="boton-chico" onClick={() => void darPremio(team.id, team.name)} disabled={sacando !== null}>
                    {t("panel.equipos.darPremio")}
                  </Boton>
                </div>
              )}
              <ul className="panel-equipo-integrantes">
                {team.members.map((m) => (
                  <li key={m.passId}>
                    <span>{m.name}</span>
                    <Boton variante="secundario" className="boton-chico" onClick={() => void sacar(m.passId, m.name, team.name)} disabled={sacando !== null} aria-label={t("panel.equipos.sacarA", { nombre: m.name })}>
                      {t("panel.equipos.sacar")}
                    </Boton>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </Tarjeta>
  );
}

/** "Anotar ganador": el código de la credencial que salió en el sorteo y el enlace al comprobante (src/server/sorteo.ts). */
function SorteoPanel({ raffle, slug, onGuardado, onVencida }: { raffle: PanelRaffle; slug: string; onGuardado: (state: PanelState) => void; onVencida: () => void }) {
  const t = useT();
  const [codigo, setCodigo] = useState("");
  const [comprobante, setComprobante] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completo = raffle.winners.length >= (raffle.prize.stock ?? 1);

  async function anotar(e: FormEvent) {
    e.preventDefault();
    if (!codigo.trim()) return setError(t("panel.sorteo.errorCodigo"));
    if (!window.confirm(t("panel.sorteo.confirmar", { codigo: codigo.trim().toUpperCase(), premio: raffle.prize.name }))) return;
    setGuardando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/${slug}/sorteo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: codigo, proofUrl: comprobante }) });
      if (res.status === 401) return onVencida();
      if (!res.ok) {
        const cuerpo = (await res.json().catch(() => ({}))) as { error?: string };
        const mensajes: Record<string, string> = {
          code: t("panel.sorteo.errorCodigo"),
          proof: t("panel.sorteo.errorComprobante"),
          not_in_list: t("panel.sorteo.errorFueraDeLista"),
          not_frozen: t("panel.sorteo.sinLista"),
          no_prize: t("panel.sorteo.errorSinPremio"),
          already: t("panel.sorteo.errorYaGano"),
          sold_out: t("panel.sorteo.errorAgotado"),
          full: t("panel.sorteo.errorSinLugar"),
          busy: t("panel.sorteo.errorOcupado"),
        };
        return setError(mensajes[cuerpo.error ?? ""] ?? t("panel.sorteo.error"));
      }
      onGuardado(((await res.json()) as { state: PanelState }).state);
      setCodigo("");
      setComprobante("");
    } catch {
      setError(t("panel.sorteo.error"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Tarjeta className="panel-sorteo">
      <h2>{t("panel.sorteo.titulo", { premio: raffle.prize.name })}</h2>
      <p className="chico">{t("panel.sorteo.ayuda")}</p>
      {raffle.winners.length > 0 && (
        <>
          <h3>{t("panel.sorteo.ganadores")}</h3>
          <ul className="panel-equipo-integrantes">
            {raffle.winners.map((w) => (
              <li key={w.passId}>
                <span>
                  {w.name} <span className="apagado chico">{w.passId}</span>
                </span>
                <Chip estado={w.redeemed ? "listo" : "ganado"}>{w.redeemed ? t("panel.sorteo.retirado") : t("panel.sorteo.porRetirar")}</Chip>
                <a href={w.proofUrl} target="_blank" rel="noopener noreferrer" className="chico">
                  {t("panel.sorteo.verComprobante")}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {!raffle.frozen ? (
        <Aviso tono="alerta">{t("panel.sorteo.sinLista")}</Aviso>
      ) : completo ? (
        <p className="chico">{t("panel.sorteo.completo")}</p>
      ) : (
        <form className="panel-franja-editar" onSubmit={(e) => void anotar(e)}>
          <Campo id="sorteo-codigo" etiqueta={t("panel.sorteo.codigo")} value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={40} autoComplete="off" spellCheck={false} required />
          <Campo id="sorteo-comprobante" etiqueta={t("panel.sorteo.comprobante")} type="url" inputMode="url" value={comprobante} onChange={(e) => setComprobante(e.target.value)} maxLength={500} placeholder="https://" required />
          {error && <Aviso tono="alerta">{error}</Aviso>}
          <Boton type="submit" disabled={guardando}>
            {guardando ? t("panel.sorteo.anotando") : t("panel.sorteo.anotar")}
          </Boton>
        </form>
      )}
    </Tarjeta>
  );
}

/** Lo que se hizo en el panel: qué, quién (la cuenta, o "con la clave") y cuándo. Nunca nombra a quien asiste. */
function LoQueSeHizo({ acciones, timezone }: { acciones: PanelAction[]; timezone: string }) {
  const t = useT();
  const lang = useLang();
  const quien = (a: PanelAction) => (a.via === "key" ? t("panel.actividad.conClave") : (a.by || t("panel.actividad.cuentaSinNombre")));
  return (
    <Tarjeta>
      <h2>{t("panel.actividad.titulo")}</h2>
      <p className="chico">{t("panel.actividad.bajada")}</p>
      {acciones.length === 0 ? (
        <p className="apagado chico">{t("panel.actividad.vacio")}</p>
      ) : (
        <ul className="dobles">
          {acciones.map((a) => (
            <li key={a.id} className="doble">
              <span className="doble-que">{t(`panel.actividad.${a.action}`)}</span>
              <span className="doble-quien">{quien(a)}</span>
              <span className="apagado chico" suppressHydrationWarning>
                {fechaHora(lang, timezone, a.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}
