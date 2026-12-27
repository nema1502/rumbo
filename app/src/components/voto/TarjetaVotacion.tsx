"use client";
// La votación en la credencial. Dos pasos separados a propósito: anotarse va con la credencial (es público que esa
// persona se anotó) y votar va sin ella (nadie sabe de quién es el voto). Los secretos que unen las dos cosas nacen
// en este navegador, no salen de acá y se borran apenas la red muestra el voto contado, o cerrada la votación sin él.
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { DancingMark } from "@/components/marca/DancingMark.tsx";
import { Waiting } from "@/components/marca/Waiting.tsx";
import { Aviso, Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { prefetchProofFiles } from "@/lib/voto/archivos.ts";
import { proveInWorker } from "@/lib/voto/correr-prueba.ts";
import { isMixed, opensAtFrom } from "@/lib/voto/mezcla.ts";
import { insideAnotherApp } from "@/lib/voto/navegador.ts";
import { castVote, confirmVote, enroll, fetchBallot, isUncertain, peopleAfter, voteOnChain, type EnrollResult, type VoteStep } from "@/lib/voto/pedidos.ts";
import { ContractChanged, dropSecrets, forgetSecrets, getOrCreateSecrets, pinContract, readLocalVote, saveProgress } from "@/lib/voto/secretos.ts";
import type { BallotView, VoterSecrets } from "@/lib/voto/tipos.ts";
import { Tilde } from "./Tilde.tsx";
import "./voto.css";

// Solo para quien tiene la credencial a nombre de su propia cuenta: trae el ingreso con Google, que pesa.
const AnotarConCuenta = dynamic(() => import("./AnotarConCuenta.tsx").then((m) => m.AnotarConCuenta), { ssr: false });

/**
 * "antes": todavía no entró al evento. "cuenta": su cuenta propia tiene que dar el permiso para anotarse. "otro": se
 * anotó desde otro navegador, y su voto solo puede salir de ahí.
 */
type Fase = "cargando" | "sinConexion" | "antes" | "anotarse" | "cuenta" | "otro" | "votar" | "listo" | "cerrada" | "nada";

const AVANCE: VoteStep[] = ["downloading", "building", "sending", "confirming"];
const REVISAR_MS = 15_000;
/** Pasado esto hay fila: anotarse y votar salen de a ocho (canales.ts), y cuando lo piden por el micrófono lo hacen todos juntos. */
const LENTO_MS = 12_000;

interface Props {
  ballotId: string;
  question: string;
  status: "open" | "closed";
  passId: string;
  accessKey: string;
  checkedIn: boolean;
  pollarKey: string | null;
  /** Solo en el evento de muestra: la espera se saltea sin vueltas, y al votar se vuelve a la guía. */
  muestra?: true;
  /** Ya no hay nada que hacer desde acá: votó, o se anotó desde otro navegador. */
  onResuelta: () => void;
}

export function TarjetaVotacion({ ballotId, question, status, passId, accessKey, checkedIn, pollarKey, muestra, onResuelta }: Props) {
  const t = useT();
  const id = useId();
  const [fase, setFase] = useState<Fase>(checkedIn ? "cargando" : "antes");
  const [ballot, setBallot] = useState<BallotView | null>(null);
  /** El contrato de esta votación: el guardado al anotarse, y antes de eso el que dice el servidor. */
  const [contrato, setContrato] = useState<string | null>(null);
  const [opcion, setOpcion] = useState<number | null>(null);
  const [anotando, setAnotando] = useState(false);
  const [avance, setAvance] = useState<VoteStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lento, setLento] = useState(false);
  /** Ya pasó la espera que mezcla su voto con el de otras personas, o eligió no esperar. */
  const [mezclado, setMezclado] = useState(false);
  /** El voto pudo haber llegado: la opción queda fija y solo se puede mandar de nuevo la misma. */
  const [fija, setFija] = useState(false);
  /** Hubo otro intento antes, quizás con otra opción, y no se sabe cuál de los dos contó. */
  const [yaHabia, setYaHabia] = useState(false);
  const [adentroDeOtra, setAdentroDeOtra] = useState(false);
  const intentoAnterior = useRef(false);
  const entro = useRef(checkedIn);
  const onVotada = useRef(onResuelta);
  onVotada.current = onResuelta;
  // useT da otra función en cada vuelta: `ubicar` la toma de acá para no volver a empezar.
  const texto = useRef(t);
  texto.current = t;
  const titulo = useRef<HTMLHeadingElement>(null);

  /** En qué paso está esta persona, según lo que guarda este navegador y la lista pública. */
  const ubicar = useCallback(async () => {
    try {
      const local = leer(ballotId, passId);
      // Por el contrato y no por el id: el id lo dio el servidor con esta credencial, y podría ser solo de ella.
      const actual = await fetchBallot(local?.contractId ?? ballotId);
      if (!actual) {
        if (!local || local.voted) return setFase("nada");
        setError(texto.current("voto.error.mismatch"));
        return setFase("sinConexion");
      }
      setBallot(actual);
      if (local?.voted) {
        setContrato(local.contractId ?? null);
        return setFase("listo");
      }
      const contractId = local ? pinContract(window.localStorage, ballotId, passId, actual.contractId) : actual.contractId;
      setContrato(contractId);
      const cerro = actual.status === "closed";
      if (local && (cerro || local.sent)) {
        // Quedó un voto en duda, o Rumbo dice que cerró: las dos cosas las dice la red.
        const estado = await enLaRed(ballotId, passId, contractId, local, cerro);
        if (estado === "counted") {
          setYaHabia(local.twice === true);
          onVotada.current();
          return setFase("listo");
        }
        if (estado === "closed") {
          setError(null);
          return setFase("cerrada");
        }
        if (cerro) {
          setError(texto.current(estado === "open" ? "voto.error.mismatch" : "voto.error.leer"));
          return setFase("sinConexion");
        }
      }
      if (cerro) return setFase("cerrada");
      if (local) {
        const { after, chain } = await peopleAfter(contractId, local, local.opensAt);
        if (chain) setBallot({ ...actual, enrolled: chain.enrolled, minEnrolled: chain.minEnrolled });
        if (after !== null) {
          const opensAt = local.opensAt ?? opensAtFrom(Date.now());
          if (local.opensAt === undefined) saveProgress(window.localStorage, ballotId, passId, { opensAt });
          if (isMixed(opensAt, after, Date.now())) setMezclado(true);
          return setFase("votar");
        }
      }
      setFase(entro.current ? "anotarse" : "antes");
    } catch {
      // Si ya se veía algo, un pedido perdido no lo borra: se vuelve a preguntar.
      setFase((antes) => (antes === "cargando" ? "sinConexion" : antes));
    }
  }, [ballotId, passId]);

  // También cuando se cierra: quien la tiene abierta ve que cerró y el camino al resultado.
  useEffect(() => {
    void ubicar();
  }, [ubicar, status]);

  useEffect(() => setAdentroDeOtra(insideAnotherApp(navigator.userAgent, window.matchMedia("(display-mode: standalone)").matches)), []);

  // Los archivos que hacen falta para votar se bajan mientras espera, no cuando todos tocan el botón.
  useEffect(() => {
    if (fase === "votar") void prefetchProofFiles();
  }, [fase]);

  const enCola = anotando || avance === "sending";
  useEffect(() => {
    if (!enCola) return setLento(false);
    const timer = setTimeout(() => setLento(true), LENTO_MS);
    return () => clearTimeout(timer);
  }, [enCola]);

  // Mientras espera (entrar al evento, o gente en la lista) la tarjeta se pone al día sola.
  const faltaGente = ballot !== null && ballot.enrolled < ballot.minEnrolled;
  const esperando = fase === "antes" || (fase === "votar" && (faltaGente || !mezclado));
  useEffect(() => {
    if (!esperando) return;
    const revisar = async () => {
      if (document.hidden) return;
      if (fase === "antes") {
        entro.current ||= await yaEntro(passId, accessKey);
        if (!entro.current) return;
      }
      void ubicar();
    };
    const timer = setInterval(() => void revisar(), REVISAR_MS);
    const alVolver = () => void revisar();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [esperando, fase, passId, accessKey, ubicar]);

  /** Cambia de paso y lleva ahí a quien usa un lector de pantalla o el teclado. */
  function pasarA(siguiente: Fase) {
    setFase(siguiente);
    requestAnimationFrame(() => titulo.current?.focus({ preventScroll: true }));
  }

  /** Cerró mientras esta persona se anotaba o votaba. `seguro`: ya lo dijo la red, y no solo el servidor. */
  async function cerrar(contractId: string, seguro: boolean) {
    const local = leer(ballotId, passId);
    if (!local || local.voted) return pasarA("cerrada");
    const estado = await enLaRed(ballotId, passId, contractId, local, true);
    if (estado === "counted") {
      onResuelta();
      pasarA("listo");
    } else if (estado === "closed" || seguro) pasarA("cerrada");
    else setError(t(estado === "open" ? "voto.error.mismatch" : "voto.error.leer"));
  }

  /** Se anota. Devuelve lo que contestó el servidor para que AnotarConCuenta siga con el permiso de `account`. */
  async function anotarme(account?: string, signedAuthEntry?: string): Promise<EnrollResult | null> {
    if (!ballot) return null;
    setError(null);
    let secrets;
    try {
      secrets = getOrCreateSecrets(window.localStorage, ballotId, passId, ballot.contractId);
    } catch (e) {
      setError(t(e instanceof ContractChanged ? "voto.error.mismatch" : "voto.error.guardar"));
      return null;
    }
    setAnotando(true);
    const { contractId } = ballot;
    const result = await enroll({ passId, accessKey, ballotId, contractId, secrets, account, signedAuthEntry });
    if (result.ok) {
      saveProgress(window.localStorage, ballotId, passId, { opensAt: opensAtFrom(Date.now()), question });
      setBallot((await fetchBallot(contractId).catch(() => null)) ?? ballot);
      pasarA("votar");
    } else if (result.problem === "closed") await cerrar(contractId, false);
    else if (result.problem === "other_device") {
      onResuelta();
      pasarA("otro");
    }
    else if (result.problem === "sign_required") {
      if (fase !== "cuenta") pasarA("cuenta");
    } else setError(t(result.problem === "general" ? "voto.error.anotar" : result.problem === "busy" ? "voto.error.anotar_busy" : `voto.error.${result.problem}`));
    setAnotando(false);
    return result;
  }

  async function votar(e: FormEvent) {
    e.preventDefault();
    if (avance) return;
    if (opcion === null) return setError(t("voto.error.elegir"));
    const local = leer(ballotId, passId);
    if (!local || local.voted || !ballot) return void ubicar();
    // Un intento de antes de recargar la página pudo haber llegado, quizás con otra opción (no se guarda cuál era).
    if (!fija && local.sent) intentoAnterior.current = true;
    setError(null);
    setAvance("downloading");
    const alAvanzar = (paso: VoteStep) => {
      if (paso === "sending") saveProgress(window.localStorage, ballotId, passId, { sent: true, ...(intentoAnterior.current && { twice: true }) });
      setAvance(paso);
    };
    const contractId = pinContract(window.localStorage, ballotId, passId, ballot.contractId);
    const result = await castVote({ contractId, secrets: local, choice: opcion, options: ballot.options.map((o) => o.label), onStep: alAvanzar, prove: proveInWorker });
    setAvance(null);
    if (result === "ok" || result === "already") {
      // Solo este navegador puede armar este voto. Si no hubo otro intento antes, es este mismo. Si lo hubo, el servidor
      // tuvo los dos y pudo mandar cualquiera, aunque conteste que mandó este.
      setYaHabia(intentoAnterior.current);
      forgetSecrets(window.localStorage, ballotId, passId);
      setOpcion(null);
      onResuelta();
      return pasarA("listo");
    }
    if (result === "closed") return void cerrar(contractId, true);
    if (isUncertain(result)) setFija(true);
    // Seguro que no entró, y no había otro: el próximo intento empieza de cero, con la opción que quiera.
    else if (!fija && !intentoAnterior.current) saveProgress(window.localStorage, ballotId, passId, { sent: false });
    setError(t(`voto.error.${result}`));
  }

  if (fase === "nada") return null;
  const paso = fase === "votar" ? 2 : fase === "anotarse" || fase === "cuenta" ? 1 : null;
  const cerrada = status === "closed" || ballot?.status === "closed";
  const resultado = { href: `/votacion/${encodeURIComponent(contrato ?? ballotId)}`, ...(muestra ? { target: "_blank", rel: "noopener" } : {}) };

  return (
    <section id={`voto-${ballotId}`} className="tarjeta voto-tarjeta" aria-labelledby={`${id}-titulo`}>
      <p className="voto-ante">{t("voto.tarjeta.titulo")}</p>
      <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className="voto-pregunta a-la-vista">
        {ballot?.question ?? question}
      </h2>

      {paso !== null && (
        <ol className="voto-pasos" aria-label={t("voto.tarjeta.paso", { n: paso })}>
          <li data-estado={paso === 1 ? "ahora" : "listo"} aria-current={paso === 1 ? "step" : undefined}>
            {paso === 2 && <Tilde />}
            {paso === 1 ? `1. ${t("voto.tarjeta.anotarme")}` : t("voto.tarjeta.enLista")}
          </li>
          <li data-estado={paso === 2 ? "ahora" : "falta"} aria-current={paso === 2 ? "step" : undefined}>
            2. {t("voto.tarjeta.votar")}
          </li>
        </ol>
      )}

      {fase === "cargando" && <p role="status">{t("voto.tarjeta.cargando")}</p>}

      {fase === "sinConexion" && (
        <>
          {!error && <p role="status">{t("voto.tarjeta.sinConexion")}</p>}
          <Boton variante="secundario" onClick={() => (setError(null), setFase("cargando"), void ubicar())}>
            {t("voto.tarjeta.reintentar")}
          </Boton>
        </>
      )}

      {fase === "antes" && <p>{t("voto.tarjeta.alEntrar")}</p>}

      {(fase === "anotarse" || fase === "cuenta") && (
        <>
          <p>{t("voto.tarjeta.porque")}</p>
          <Aviso tono={adentroDeOtra ? "alerta" : undefined}>{t(adentroDeOtra ? "voto.tarjeta.adentroDeOtra" : "voto.tarjeta.celular")}</Aviso>
          {fase === "cuenta" && pollarKey ? (
            <AnotarConCuenta pollarKey={pollarKey} anotando={anotando} anotarme={anotarme} />
          ) : (
            <Boton grande onClick={() => void anotarme()} disabled={anotando}>
              {anotando ? t("voto.tarjeta.anotando") : t("voto.tarjeta.anotarme")}
            </Boton>
          )}
          <div className="espera-zona" role="status">
            {anotando && <Waiting why={t(lento ? "voto.tarjeta.lento" : "voto.tarjeta.anotandoNota")} />}
          </div>
        </>
      )}

      {fase === "otro" && <p>{t("voto.tarjeta.otro")}</p>}

      {fase === "votar" && ballot && faltaGente && <p role="status">{t("voto.tarjeta.esperando", { min: ballot.minEnrolled, n: ballot.enrolled })}</p>}

      {fase === "votar" && ballot && !faltaGente && !mezclado && (
        <>
          <p role="status">{t("voto.tarjeta.mezclando")}</p>
          <p className="apagado chico">{t("voto.tarjeta.mezclandoNota")}</p>
          {muestra && <p>{t("muestra.voto.ya")}</p>}
          <Boton variante={muestra ? "primario" : "secundario"} grande={muestra} onClick={() => setMezclado(true)}>
            {t("voto.tarjeta.ahoraIgual")}
          </Boton>
        </>
      )}

      {fase === "votar" && ballot && !faltaGente && mezclado && (
        <form className="voto-accion" onSubmit={(e) => void votar(e)}>
          <fieldset className="voto-opciones" disabled={avance !== null}>
            <legend className="oculto-visual">{question}</legend>
            {ballot.options.map((o, i) => (
              <label key={i} className="voto-opcion">
                <input type="radio" name={`${id}-opcion`} value={i} checked={opcion === i} disabled={fija && opcion !== i} onChange={() => (setOpcion(i), setError(null))} />
                <span>{o.label}</span>
              </label>
            ))}
          </fieldset>
          <div className="espera-zona" role="status">
            {avance && (
              <Waiting why={t(`voto.tarjeta.avance.${avance}`)}>
                <div className="voto-barra" aria-hidden="true">
                  <span style={{ width: `${((AVANCE.indexOf(avance) + 1) / (AVANCE.length + 1)) * 100}%` }} />
                </div>
                <span className="apagado chico">{t(lento ? "voto.tarjeta.lento" : "voto.tarjeta.avanceNota")}</span>
              </Waiting>
            )}
          </div>
          {!avance && (
            <>
              <Boton type="submit" grande>
                {t(fija ? "voto.tarjeta.mandarDeNuevo" : "voto.tarjeta.votar")}
              </Boton>
              <p className="apagado chico">{fija ? t("voto.tarjeta.fija") : `${t("voto.tarjeta.unaVez")} ${t("voto.tarjeta.sinApuro")}`}</p>
            </>
          )}
        </form>
      )}

      {fase === "listo" && (
        <>
          <p className="voto-listo">
            <DancingMark dancing={false} size={44} /> {t("voto.tarjeta.listo")}
          </p>
          <p>{t(yaHabia ? "voto.tarjeta.yaHabia" : "voto.tarjeta.listoTexto")}</p>
          {muestra && (
            <Boton grande onClick={() => document.getElementById("guia")?.scrollIntoView()}>
              {t("muestra.voto.volver")}
            </Boton>
          )}
          <BotonEnlace {...resultado} variante="secundario" prefetch={false}>
            {t(cerrada ? "voto.tarjeta.resultado" : "voto.tarjeta.comoVa")}
          </BotonEnlace>
        </>
      )}

      {fase === "cerrada" && (
        <>
          <p>{t("voto.tarjeta.cerrada")}</p>
          <BotonEnlace {...resultado} variante="secundario" prefetch={false}>
            {t("voto.tarjeta.resultado")}
          </BotonEnlace>
        </>
      )}

      {error && <Aviso tono="alerta">{error}</Aviso>}

      {contrato && (paso !== null || fase === "listo") && (
        <details className="voto-misma">
          <summary>{t("voto.tarjeta.misma")}</summary>
          <p>{t("voto.tarjeta.mismaTexto")}</p>
          <code>{contrato}</code>
        </details>
      )}
    </section>
  );
}

/** Lo guardado en este navegador, o null si no deja leer (cookies bloqueadas, ventana privada estricta). */
function leer(ballotId: string, passId: string) {
  try {
    return readLocalVote(window.localStorage, ballotId, passId);
  } catch {
    return null;
  }
}

/**
 * Le pregunta a la red qué pasó con el voto de esta persona y borra los secretos si ya no sirven: porque el voto está
 * contado, o porque la votación cerró sin él. Si la red no contesta (null) quedan, y se vuelve a mirar al abrir la
 * credencial. `insistir`: el servidor dice que cerró, y el nodo podría ir unos segundos atrás.
 */
async function enLaRed(ballotId: string, passId: string, contractId: string, secrets: VoterSecrets, insistir: boolean): Promise<"counted" | "closed" | "open" | null> {
  const mirar = insistir ? confirmVote(contractId, secrets) : voteOnChain(contractId, secrets).then((r) => r.state);
  const estado = await mirar.catch(() => null);
  if (estado === "counted") forgetSecrets(window.localStorage, ballotId, passId);
  if (estado === "closed") dropSecrets(window.localStorage, ballotId, passId);
  return estado;
}

/** Si la puerta ya la dejó entrar. Es el mismo pedido con el que la credencial se pone al día. */
async function yaEntro(passId: string, accessKey: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/pase/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}&fuente=base`, { cache: "no-store" });
    return res.ok && ((await res.json()) as { checkedIn?: boolean }).checkedIn === true;
  } catch {
    return false;
  }
}
