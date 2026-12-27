"use client";
// La guía del evento de muestra, arriba de la credencial: quien llega hace los dos lados, y cada paso se tilda solo cuando pasa
// de verdad. Qué pasos hay y cuál toca lo dice src/lib/guia-muestra.ts; acá solo se dibujan. Mientras está a la vista, la
// credencial se pone al día más seguido. Además le presta la credencial al escáner de este navegador (credencial-prestada.ts).
import { useEffect, useRef, useState } from "react";
import { Boton } from "@/components/ui.tsx";
import { Tilde } from "@/components/voto/Tilde.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { lendPass, takeBackPass } from "@/lib/credencial-prestada.ts";
import { guideSteps, guideTable, isGuideOver, type GuideStep, type GuideStepId } from "@/lib/guia-muestra.ts";
import type { LiveGrant } from "@/lib/qr-live.ts";
import { readLocalVote } from "@/lib/voto/secretos.ts";
import { useEstadoCredencial, useSeguirDeCerca } from "./CredencialAlDia.tsx";
import "./guia.css";

/** Lo que se acuerda este navegador de cada credencial. */
interface Notas {
  cerrada?: boolean;
  informe?: boolean;
}
const claveNotas = (passId: string) => `rumbo.muestra.guia.${passId}`;

function leerNotas(passId: string): Notas {
  try {
    return (JSON.parse(localStorage.getItem(claveNotas(passId)) ?? "null") as Notas | null) ?? {};
  } catch {
    return {};
  }
}

function yaVoto(ballotId: string | null | undefined, passId: string): boolean {
  try {
    return Boolean(ballotId) && readLocalVote(localStorage, ballotId as string, passId)?.voted === true;
  } catch {
    return false;
  }
}

/** El final de las claves de texto de cada paso. */
const TEXTO: Record<GuideStepId, string> = { door: "puerta", table: "mesa", sponsor: "auspicio", vote: "voto", report: "informe" };

export function GuiaMuestra({ eventId, name, grant, accessKey }: { eventId: string; name: string; grant: LiveGrant; accessKey: string }) {
  const t = useT();
  const lang = useLang();
  const { checkedIn, benefits, guide, gate = grant.gate, consulta } = useEstadoCredencial();
  const seguirDeCerca = useSeguirDeCerca();
  const { passId } = grant;
  const [notas, setNotas] = useState<Notas>({});
  const [voted, setVoted] = useState(false);

  const steps = guide ? guideSteps(guide, { checkedIn, benefits, voted, reportSeen: notas.informe === true }) : [];
  /** Los que ya estaban hechos al abrir la página: se muestran quietos. */
  const [deAntes, setDeAntes] = useState(() => steps.filter((s) => s.status === "done").map((s) => s.id));

  // Lo que sabe solo este navegador se mira recién acá: el servidor no lo conoce.
  const ballot = guide?.ballot;
  const abierta = useRef(false);
  useEffect(() => {
    const voto = yaVoto(ballot, passId);
    setVoted(voto);
    if (abierta.current) return;
    abierta.current = true;
    // Se llega desde el botón de la inscripción, que queda más abajo: sin esto, el primer paso quedaba fuera de la vista.
    if (!location.hash) window.scrollTo(0, 0);
    const guardadas = leerNotas(passId);
    setNotas(guardadas);
    setDeAntes((antes) => [...antes, ...(voto ? ["vote" as const] : []), ...(guardadas.informe ? ["report" as const] : [])]);
    // Con cada consulta: el voto lo anota la tarjeta de más abajo.
  }, [ballot, passId, consulta]);

  // Se presta con cada consulta y se devuelve solo al irse: si se devolviera entre una y otra, un escáner a la vista en otra
  // ventana creería que se cerró y prendería la cámara.
  useEffect(() => {
    const prestar = () => lendPass(localStorage, { eventId, passId, name, accessKey, benefits: benefits.map((b) => b.id), grant: { ...grant, ...(gate ? { gate } : {}) } });
    prestar();
    window.addEventListener("pageshow", prestar);
    return () => window.removeEventListener("pageshow", prestar);
  }, [eventId, passId, name, accessKey, benefits, grant, gate]);
  useEffect(() => {
    const devolver = () => takeBackPass(localStorage, passId);
    window.addEventListener("pagehide", devolver);
    return () => {
      window.removeEventListener("pagehide", devolver);
      devolver();
    };
  }, [passId]);

  const terminada = isGuideOver(steps);
  const siguiendo = !notas.cerrada && !terminada;
  const caja = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!siguiendo || !caja.current) return;
    const observer = new IntersectionObserver(([entry]) => seguirDeCerca(entry?.isIntersecting === true));
    observer.observe(caja.current);
    return () => {
      observer.disconnect();
      seguirDeCerca(false);
    };
  }, [siguiendo, seguirDeCerca]);

  if (!guide) return null;

  function anotar(cambio: Notas) {
    const nuevas = { ...notas, ...cambio };
    setNotas(nuevas);
    try {
      localStorage.setItem(claveNotas(passId), JSON.stringify(nuevas));
    } catch {
      /* vale mientras la página esté abierta */
    }
  }

  if (notas.cerrada) {
    return (
      <Boton id="guia" variante="secundario" className="guia-abrir a-la-vista" onClick={() => anotar({ cerrada: false })}>
        {t("muestra.guia.abrir")}
      </Boton>
    );
  }

  const { sponsor } = guide;
  const datos = { monto: formatAmount(lang, sponsor?.perPerson ?? 0), mesa: guideTable(guide.stations, benefits)?.name ?? "" };

  /** Lo que se lee debajo del nombre del paso, o null. */
  const detalle = ({ id, status }: GuideStep): string | null => {
    if (status === "counting") return t("muestra.auspicio.contando");
    if (status === "missed") return t(`muestra.auspicio.${sponsor?.closed}`);
    if (id === "sponsor" && status === "later") return t("muestra.auspicio.texto", datos);
    if (status !== "now" && status !== "open") return null;
    return t(id === "door" && !sponsor ? "muestra.puerta.sinAuspicio" : `muestra.${TEXTO[id]}.texto`);
  };

  return (
    <section ref={caja} id="guia" className="tarjeta tarjeta-alzada guia a-la-vista" aria-labelledby="guia-titulo">
      <header className="guia-cabeza">
        <h2 id="guia-titulo">{t(terminada ? "muestra.guia.fin" : "muestra.guia.titulo")}</h2>
        <button type="button" className="guia-cerrar" aria-label={t("muestra.guia.cerrar")} title={t("muestra.guia.cerrar")} onClick={() => anotar({ cerrada: true })}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <ol className="guia-pasos" aria-live="polite">
        {steps.map((step, i) => {
          const { id, status, href } = step;
          const hecho = status === "done";
          const texto = detalle(step);
          const conBoton = status === "now" || status === "open" || (id === "sponsor" && (hecho || status === "missed"));
          return (
            <li key={id} data-estado={status} data-nuevo={hecho && !deAntes.includes(id) ? "" : undefined} aria-current={status === "now" ? "step" : undefined}>
              <span className="guia-marca" aria-hidden="true">
                {hecho ? <Tilde /> : i + 1}
              </span>
              <div className="guia-paso">
                <strong>{t(`muestra.${TEXTO[id]}.${hecho ? "hecho" : "titulo"}`, datos)}</strong>
                {texto && <p>{texto}</p>}
                {hecho && id === "sponsor" && sponsor?.place && <Pago monto={datos.monto} place={sponsor.place} />}
                {conBoton && id === "vote" && (
                  // Sin cambiar la dirección: con un #ancla de por medio, Atrás no volvía a mostrar la credencial.
                  <Boton onClick={() => document.getElementById(href.slice(1))?.scrollIntoView()}>{t("muestra.voto.boton")}</Boton>
                )}
                {conBoton && id !== "vote" && (
                  <a
                    className={`boton ${status === "now" ? "boton-primario" : "boton-secundario"}`}
                    href={href}
                    target="_blank"
                    rel="noopener"
                    onClick={id === "report" ? () => anotar({ informe: true }) : undefined}
                  >
                    {t(`muestra.${TEXTO[id]}.boton`, datos)}
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {terminada && (
        <div className="guia-fin">
          <p>{t("muestra.guia.finTexto")}</p>
          <a className="boton boton-primario" href="/admin/nuevo">
            {t("muestra.guia.finBoton")}
          </a>
        </div>
      )}
    </section>
  );
}

/** Lo que paga el auspicio por esta persona: la moneda cae, y la cuenta de gente pasa de la de antes a la de ahora. */
function Pago({ monto, place }: { monto: string; place: number }) {
  const t = useT();
  return (
    <p className="guia-pago">
      <span className="guia-moneda" aria-hidden="true">
        {monto}
      </span>
      <span className="oculto-visual">{t("muestra.auspicio.gente", { antes: place - 1, ahora: place })}</span>
      <span className="guia-gente" aria-hidden="true">
        <span className="chico">{t("muestra.auspicio.personas")}</span>
        <span className="guia-cuenta">
          <s>{place - 1}</s>
          <b>{place}</b>
        </span>
      </span>
    </p>
  );
}
