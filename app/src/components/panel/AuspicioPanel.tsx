"use client";
// El auspicio que paga por persona, en el panel: que la plata la ponga quien auspicia desde su celular, o probarlo con una cuenta de
// prueba; cuánta gente contó y cuánto se pagó, y los celulares de la puerta con sus seis letras. Esos los autoriza quien puso la plata:
// desde acá, solo si es la cuenta de prueba. Los números salen del registro público. Donde el evento no nació con esa opción, no aparece.
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Aviso, Boton, Campo, Chip, Tarjeta } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount, formatDate } from "@/i18n/index.ts";
import type { SponsorshipState } from "@/server/presencia/pozo-evento.ts";
import type { PanelProposal } from "@/server/world/after-publish.ts";
import { SponsorInvite, SponsorLink } from "./SponsorInvite.tsx";
import "./auspicio.css";

const REFRESCO_MS = 15_000;
const ERRORES = new Set(["amounts", "closed", "organizer", "usdc", "busy", "blocked", "invited", "taken", "sponsor"]);

interface Montos {
  perPerson: string;
  maxPeople: number;
  advance: string;
}
/** open: la pone una cuenta de prueba. invite: la va a poner quien auspicia, con un enlace. */
type Abrir = "open" | "invite";
type Pedido = ({ action: Abrir } & Montos) | { action: "uninvite" | "close" } | { action: "authorize" | "retire" | "discard"; key: string };

interface Props {
  slug: string;
  /** El nombre del evento, para el mensaje que se manda con el enlace. */
  evento: string;
  initial: SponsorshipState;
  timezone: string;
  /** El cupo del evento, para proponer hasta cuánta gente paga. */
  capacity: number | null;
  /** Los montos que se eligieron al armar la isla. Null si no se eligieron. */
  proposal: PanelProposal["sponsor"];
  /** Cuánta gente entró, cuente o no. */
  entered: number;
  onVencida: () => void;
}

export function AuspicioPanel({ slug, evento, initial, timezone, capacity, proposal, entered, onVencida }: Props) {
  const t = useT();
  const lang = useLang();
  const cierre = lang === "es" ? {
    boton: "Cerrar pozo de prueba", durante: "Cerrando…",
    confirmar: "¿Pagar lo pendiente y devolver el resto a la cuenta de prueba? No se puede deshacer.",
    esperar: "Todavía no llegó la hora de cierre. Probá en un minuto.",
  } : {
    boton: "Close test pool", durante: "Closing…",
    confirmar: "Pay the outstanding amount and return the rest to the test account? This cannot be undone.",
    esperar: "It is not closing time yet. Try again in a minute.",
  };
  const [state, setState] = useState(initial);
  /** Lo que se está pidiendo: la acción, o la llave del celular. */
  const [enCurso, setEnCurso] = useState<string | null>(null);
  /** Lo que no salió, y de qué pedido. */
  const [error, setError] = useState<{ action: Pedido["action"]; texto: string } | null>(null);
  const url = `/api/admin/${slug}/auspicio`;

  const traer = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const data = res.ok ? ((await res.json()) as { state: SponsorshipState | null }) : null;
      // Si esta vez la red no contestó, quedan los últimos números que sí se leyeron.
      if (data?.state) setState((antes) => ({ ...data.state!, numbers: data.state!.numbers ?? antes.numbers }));
    } catch {
      /* sin conexión: el panel ya lo avisa */
    }
  }, [url]);
  useEffect(() => {
    void traer();
    const timer = setInterval(() => {
      if (!document.hidden) void traer();
    }, REFRESCO_MS);
    return () => clearInterval(timer);
  }, [traer]);

  async function pedir(pedido: Pedido) {
    const avisar = (texto: string) => setError({ action: pedido.action, texto });
    setEnCurso("key" in pedido ? pedido.key : pedido.action);
    setError(null);
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(pedido) });
      if (res.status === 401) return onVencida();
      const data = (await res.json()) as { state?: SponsorshipState; error?: string };
      if (data.state) return setState(data.state);
      avisar(data.error === "too_early" ? cierre.esperar : t(ERRORES.has(data.error ?? "") ? `panel.auspicio.error.${data.error}` : "panel.auspicio.error.red"));
      // Lo que llegó a hacerse queda: la tarjeta dice desde dónde sigue.
      await traer();
    } catch {
      avisar(t("panel.auspicio.error.red"));
    } finally {
      setEnCurso(null);
    }
  }

  const { numbers, scanners, invite } = state;
  const isOpen = state.status === "open";
  // Con la plata de quien auspicia, el panel no puede autorizar a nadie: esa llave está en el celular de esa persona.
  const isSponsors = state.authorizedBy === "sponsor";
  const monto = (valor: number) => t("panel.auspicio.monto", { n: formatAmount(lang, valor) });
  const cierra = formatDate(lang, state.closesAt, timezone, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  const vencido = Date.parse(state.closesAt) <= Date.now();
  // El cierre pudo entrar aunque se haya perdido la respuesta: si la tarjeta ya lo muestra, no hay nada que avisar.
  const aviso = error && !(error.action === "close" && numbers?.closed) ? error.texto : null;
  const estado = vencido || numbers?.closed ? "terminado" : numbers && numbers.people >= numbers.maxPeople ? "completo" : "abierto";

  return (
    <Tarjeta className="auspicio">
      <div className="auspicio-cabeza">
        <h2>{t("panel.auspicio.titulo")}</h2>
        {isOpen && <Chip estado={estado === "abierto" ? "listo" : "neutro"}>{t(`panel.auspicio.${estado}`)}</Chip>}
        {!isOpen && invite && <Chip estado="pendiente">{t("panel.auspicio.falta")}</Chip>}
      </div>
      {isOpen ? <p className="chico">{t(isSponsors ? "panel.auspicio.puso" : "panel.auspicio.prueba")}</p> : !invite && <p className="chico">{t("panel.auspicio.bajada")}</p>}
      {!isOpen && invite && state.terms ? (
        <SponsorInvite invite={invite} terms={state.terms} event={evento} isCancelling={enCurso === "uninvite"} onCancel={() => void pedir({ action: "uninvite" })} />
      ) : !isOpen ? (
        <FormularioAuspicio key={state.status} state={state} capacity={capacity} proposal={proposal} pidiendo={enCurso} onAbrir={(action, montos) => void pedir({ action, ...montos })} />
      ) : (
        <>
          {numbers ? (
            <dl className="auspicio-numeros">
              <div>
                <dt>{t("panel.auspicio.contadas")}</dt>
                <dd>{t("panel.auspicio.de", { n: numbers.people, maximo: numbers.maxPeople })}</dd>
              </div>
              <div>
                <dt>{t("panel.auspicio.pagado")}</dt>
                <dd>{monto(numbers.released)}</dd>
              </div>
              <div>
                <dt>{t(numbers.closed ? "panel.auspicio.volvio" : "panel.auspicio.queda")}</dt>
                <dd>{monto(numbers.refund)}</dd>
              </div>
            </dl>
          ) : (
            <p className="apagado chico">{t("panel.auspicio.leyendo")}</p>
          )}
          {numbers && entered > numbers.people && <p className="chico">{t("panel.auspicio.entraron", { n: entered })}</p>}
          {state.counting > 0 && <p className="chico">{t("panel.auspicio.contando", { n: state.counting })}</p>}
          {state.waiting > 0 && (
            <Aviso>{t(isSponsors ? "panel.auspicio.esperanAQuien" : state.waiting === 1 ? "panel.auspicio.esperaUna" : "panel.auspicio.esperan", { n: state.waiting })}</Aviso>
          )}
          <h3>{t("panel.auspicio.celulares")}</h3>
          <p className="chico">{t(state.autoAuthorize ? "panel.auspicio.solos" : isSponsors ? "panel.auspicio.celularesDeQuien" : "panel.auspicio.celularesAyuda")}</p>
          {scanners.length === 0 ? (
            <p className="apagado chico">{t("panel.auspicio.sinCelulares")}</p>
          ) : (
            <ul className="auspicio-celulares">
              {scanners.map(({ key, letters, status }) => (
                <li key={key}>
                  <strong className="codigo">{letters}</strong>
                  <Chip estado={status === "active" ? "listo" : status === "waiting" ? "pendiente" : "neutro"}>{t(`panel.auspicio.celular.${status}`)}</Chip>
                  {!vencido && !isSponsors && (
                    <Boton
                      variante={status === "waiting" ? "primario" : "secundario"}
                      className="boton-chico"
                      disabled={enCurso !== null}
                      aria-busy={enCurso === key}
                      aria-label={t(status === "active" ? "panel.auspicio.retirarAria" : "panel.auspicio.autorizarAria", { letras: letters })}
                      onClick={() => {
                        if (status !== "active") void pedir({ action: "authorize", key });
                        else if (window.confirm(t("panel.auspicio.confirmarRetirar", { letras: letters }))) void pedir({ action: "retire", key });
                      }}
                    >
                      {t(enCurso === key ? "panel.auspicio.guardando" : status === "active" ? "panel.auspicio.retirar" : "panel.auspicio.autorizar")}
                    </Boton>
                  )}
                  {status === "waiting" && (
                    <Boton
                      variante="secundario"
                      className="boton-chico"
                      disabled={enCurso !== null}
                      aria-label={t("panel.auspicio.descartarAria", { letras: letters })}
                      onClick={() => window.confirm(t("panel.auspicio.confirmarDescartar", { letras: letters })) && void pedir({ action: "discard", key })}
                    >
                      {t("panel.auspicio.descartar")}
                    </Boton>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="auspicio-acciones">
            <Link className="boton boton-secundario boton-chico" href={state.path!} prefetch={false}>
              {t("panel.auspicio.ver")}
            </Link>
            {!isSponsors && vencido && numbers && !numbers.closed && (
              <Boton
                variante="secundario"
                className="boton-chico"
                disabled={enCurso !== null}
                aria-busy={enCurso === "close"}
                onClick={() => window.confirm(cierre.confirmar) && void pedir({ action: "close" })}
              >
                {enCurso === "close" ? cierre.durante : cierre.boton}
              </Boton>
            )}
            {invite && <SponsorLink path={invite.path} label={t("panel.auspicio.enlace.deQuien")} />}
          </div>
        </>
      )}
      {aviso && <Aviso tono="alerta">{aviso}</Aviso>}
      <p className="apagado chico">{t("panel.auspicio.cierra", { fecha: cierra })}</p>
    </Tarjeta>
  );
}

interface FormularioProps extends Pick<Props, "capacity" | "proposal"> {
  state: SponsorshipState;
  /** Lo que se está pidiendo. */
  pidiendo: string | null;
  onAbrir: (como: Abrir, montos: Montos) => void;
}

function FormularioAuspicio({ state, capacity, proposal, pidiendo, onAbrir }: FormularioProps) {
  const t = useT();
  const lang = useLang();
  const empezado = state.status === "opening";
  const abriendo = pidiendo === "open";
  // Primero lo que ya se mandó, después lo que se eligió en la isla y, si no hay nada, un monto para empezar.
  const terms = state.terms ?? proposal ?? { perPerson: 1, maxPeople: Math.min(capacity ?? 50, 50) };
  const [porPersona, setPorPersona] = useState(String(terms.perPerson));
  const [maximo, setMaximo] = useState(String(terms.maxPeople));
  const [anticipo, setAnticipo] = useState(String(state.terms?.advance ?? 0));
  const total = Number(porPersona.trim().replace(",", ".")) * Number(maximo);

  function abrir(e: FormEvent) {
    e.preventDefault();
    // Con Enter vale el primer botón, que es el de quien auspicia.
    const como = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "invite" ? "invite" : "open";
    onAbrir(como, { perPerson: porPersona, maxPeople: Number(maximo), advance: anticipo.trim() || "0" });
  }

  return (
    <form className="auspicio-form" onSubmit={abrir}>
      {empezado && !abriendo && <Aviso>{t("panel.auspicio.aMedias")}</Aviso>}
      <div className="auspicio-campos">
        <Campo id="auspicio-monto" etiqueta={t("panel.auspicio.porPersona")} inputMode="decimal" required value={porPersona} onChange={(e) => setPorPersona(e.target.value)} disabled={pidiendo !== null} />
        <Campo id="auspicio-maximo" etiqueta={t("panel.auspicio.maximo")} type="number" inputMode="numeric" min={1} max={1000} required value={maximo} onChange={(e) => setMaximo(e.target.value)} disabled={pidiendo !== null} />
      </div>
      {/* Casi nadie lo usa: queda a un toque. Si ya hay uno, a la vista. */}
      <details className="auspicio-anticipo" open={Number(state.terms?.advance ?? 0) > 0}>
        <summary>{t("panel.auspicio.conAnticipo")}</summary>
        <Campo id="auspicio-anticipo" etiqueta={t("panel.auspicio.anticipo")} ayuda={t("panel.auspicio.anticipoAyuda")} inputMode="decimal" value={anticipo} onChange={(e) => setAnticipo(e.target.value)} disabled={pidiendo !== null} />
      </details>
      {Number.isFinite(total) && <p className="chico">{t("panel.auspicio.total", { n: formatAmount(lang, total) })}</p>}
      {state.canInvite && (
        <div className="auspicio-quien">
          <Boton type="submit" value="invite" disabled={pidiendo !== null} aria-busy={pidiendo === "invite"}>
            {t("panel.auspicio.invitar")}
          </Boton>
          <p className="chico">{t("panel.auspicio.invitarAyuda")}</p>
        </div>
      )}
      <div className="auspicio-quien">
        <Boton type="submit" value="open" variante={state.canInvite ? "secundario" : "primario"} disabled={pidiendo !== null} aria-busy={abriendo}>
          {t(abriendo ? "panel.auspicio.abriendo" : empezado ? "panel.auspicio.seguir" : "panel.auspicio.abrir")}
        </Boton>
        <p className="chico">{t(abriendo ? "panel.auspicio.tarda" : "panel.auspicio.abrirAyuda")}</p>
      </div>
    </form>
  );
}
