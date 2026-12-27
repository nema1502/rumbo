"use client";
// La votación en la credencial. Dos pasos separados a propósito: anotarse va con la credencial (es público que esa
// persona se anotó) y votar va sin ella (nadie sabe de quién es el voto). Los secretos que unen las dos cosas nacen
// en este navegador, no salen de acá y se borran apenas el voto queda contado.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Aviso, Boton, BotonEnlace } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { proveInWorker } from "@/lib/voto/correr-prueba.ts";
import { castVote, enroll, fetchBallot, isEnrolled, type EnrollResult, type VoteStep } from "@/lib/voto/pedidos.ts";
import { forgetSecrets, getOrCreateSecrets, readLocalVote } from "@/lib/voto/secretos.ts";
import type { BallotView } from "@/lib/voto/tipos.ts";
import { Tilde } from "./Tilde.tsx";
import "./voto.css";

// Solo para quien tiene la credencial a nombre de su propia cuenta: trae el ingreso con Google, que pesa.
const AnotarConCuenta = dynamic(() => import("./AnotarConCuenta.tsx").then((m) => m.AnotarConCuenta), { ssr: false });

/** "antes": todavía no entró al evento. "cuenta": su cuenta propia tiene que dar el permiso para anotarse. */
type Fase = "cargando" | "sinConexion" | "antes" | "anotarse" | "cuenta" | "votar" | "listo" | "cerrada" | "nada";

const AVANCE: VoteStep[] = ["downloading", "building", "sending"];
const REVISAR_MS = 15_000;

interface Props {
  ballotId: string;
  question: string;
  passId: string;
  accessKey: string;
  checkedIn: boolean;
  pollarKey: string | null;
}

export function TarjetaVotacion({ ballotId, question, passId, accessKey, checkedIn, pollarKey }: Props) {
  const t = useT();
  const id = useId();
  const [fase, setFase] = useState<Fase>(checkedIn ? "cargando" : "antes");
  const [ballot, setBallot] = useState<BallotView | null>(null);
  const [opcion, setOpcion] = useState<number | null>(null);
  const [anotando, setAnotando] = useState(false);
  const [avance, setAvance] = useState<VoteStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const entro = useRef(checkedIn);
  const titulo = useRef<HTMLHeadingElement>(null);

  /** En qué paso está esta persona, según lo que guarda este navegador y la lista pública. */
  const ubicar = useCallback(async () => {
    try {
      const actual = await fetchBallot(ballotId);
      if (!actual) return setFase("nada");
      setBallot(actual);
      const local = leer(ballotId, passId);
      if (local?.voted) return setFase("listo");
      if (actual.status === "closed") return setFase("cerrada");
      if (local && (await isEnrolled(ballotId, local))) return setFase("votar");
      setFase(entro.current ? "anotarse" : "antes");
    } catch {
      setFase("sinConexion");
    }
  }, [ballotId, passId]);

  useEffect(() => {
    void ubicar();
  }, [ubicar]);

  // Mientras espera (entrar al evento, o que haya gente suficiente en la lista) la tarjeta se pone al día sola.
  const faltaGente = ballot !== null && ballot.enrolled < ballot.minEnrolled;
  const esperando = fase === "antes" || (fase === "votar" && faltaGente);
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

  /** Se anota. Devuelve lo que contestó el servidor para que AnotarConCuenta siga con el permiso de la cuenta. */
  async function anotarme(signedAuthEntry?: string): Promise<EnrollResult | null> {
    setError(null);
    let secrets;
    try {
      secrets = getOrCreateSecrets(window.localStorage, ballotId, passId);
    } catch {
      setError(t("voto.error.guardar"));
      return null;
    }
    setAnotando(true);
    const result = await enroll({ passId, accessKey, ballotId, secrets, signedAuthEntry });
    if (result.ok) {
      setBallot((await fetchBallot(ballotId).catch(() => null)) ?? ballot);
      pasarA("votar");
    } else if (result.problem === "closed") pasarA("cerrada");
    else if (result.problem === "sign_required") {
      if (fase !== "cuenta") pasarA("cuenta");
    } else setError(t(result.problem === "general" ? "voto.error.anotar" : `voto.error.${result.problem}`));
    setAnotando(false);
    return result;
  }

  async function votar(e: FormEvent) {
    e.preventDefault();
    if (avance) return;
    if (opcion === null) return setError(t("voto.error.elegir"));
    const local = leer(ballotId, passId);
    if (!local || local.voted) return void ubicar();
    setError(null);
    setAvance("downloading");
    const result = await castVote({ ballotId, secrets: { nullifier: local.nullifier, trapdoor: local.trapdoor }, choice: opcion, onStep: setAvance, prove: proveInWorker });
    setAvance(null);
    if (result === "ok") {
      forgetSecrets(window.localStorage, ballotId, passId);
      setOpcion(null);
      return pasarA("listo");
    }
    if (result === "closed") return pasarA("cerrada");
    setError(t(`voto.error.${result}`));
  }

  if (fase === "nada") return null;
  const paso = fase === "votar" ? 2 : fase === "anotarse" || fase === "cuenta" ? 1 : null;
  const resultado = `/votacion/${encodeURIComponent(ballotId)}`;

  return (
    <section className="tarjeta voto-tarjeta" aria-labelledby={`${id}-titulo`} aria-busy={anotando || avance !== null}>
      <p className="voto-ante">{t("voto.tarjeta.titulo")}</p>
      <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className="voto-pregunta a-la-vista">
        {question}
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
          <p role="status">{t("voto.tarjeta.sinConexion")}</p>
          <Boton variante="secundario" onClick={() => (setFase("cargando"), void ubicar())}>
            {t("voto.tarjeta.reintentar")}
          </Boton>
        </>
      )}

      {fase === "antes" && <p>{t("voto.tarjeta.alEntrar")}</p>}

      {(fase === "anotarse" || fase === "cuenta") && (
        <>
          <p>{t("voto.tarjeta.porque")}</p>
          <Aviso>{t("voto.tarjeta.celular")}</Aviso>
          {fase === "cuenta" && pollarKey ? (
            <AnotarConCuenta pollarKey={pollarKey} anotando={anotando} anotarme={anotarme} />
          ) : (
            <Boton grande onClick={() => void anotarme()} disabled={anotando}>
              {anotando ? t("voto.tarjeta.anotando") : t("voto.tarjeta.anotarme")}
            </Boton>
          )}
        </>
      )}

      {fase === "votar" && ballot && faltaGente && <p role="status">{t("voto.tarjeta.esperando", { min: ballot.minEnrolled, n: ballot.enrolled })}</p>}

      {fase === "votar" && ballot && !faltaGente && (
        <form className="voto-accion" onSubmit={(e) => void votar(e)}>
          <fieldset className="voto-opciones" disabled={avance !== null}>
            <legend className="oculto-visual">{question}</legend>
            {ballot.options.map((o, i) => (
              <label key={i} className="voto-opcion">
                <input type="radio" name={`${id}-opcion`} value={i} checked={opcion === i} onChange={() => (setOpcion(i), setError(null))} />
                <span>{o.label}</span>
              </label>
            ))}
          </fieldset>
          {avance ? (
            <div className="voto-avance" role="status">
              <strong>{t(`voto.tarjeta.avance.${avance}`)}</strong>
              <div className="voto-barra" aria-hidden="true">
                <span style={{ width: `${((AVANCE.indexOf(avance) + 1) / (AVANCE.length + 1)) * 100}%` }} />
              </div>
              <span className="apagado chico">{t("voto.tarjeta.avanceNota")}</span>
            </div>
          ) : (
            <>
              <Boton type="submit" grande>
                {t("voto.tarjeta.votar")}
              </Boton>
              <p className="apagado chico">
                {t("voto.tarjeta.unaVez")} {t("voto.tarjeta.sinApuro")}
              </p>
            </>
          )}
        </form>
      )}

      {fase === "listo" && (
        <>
          <p className="voto-listo">
            <Tilde /> {t("voto.tarjeta.listo")}
          </p>
          <p>{t("voto.tarjeta.listoTexto")}</p>
          <BotonEnlace href={resultado} variante="secundario" prefetch={false}>
            {t("voto.tarjeta.resultado")}
          </BotonEnlace>
        </>
      )}

      {fase === "cerrada" && (
        <>
          <p>{t("voto.tarjeta.cerrada")}</p>
          <Link className="enlace" href={resultado} prefetch={false}>
            {t("voto.tarjeta.resultado")}
          </Link>
        </>
      )}

      {error && <Aviso tono="alerta">{error}</Aviso>}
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

/** Si la puerta ya la dejó entrar. Es el mismo pedido con el que la credencial se pone al día. */
async function yaEntro(passId: string, accessKey: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/pase/${encodeURIComponent(passId)}?k=${encodeURIComponent(accessKey)}&fuente=base`, { cache: "no-store" });
    return res.ok && ((await res.json()) as { checkedIn?: boolean }).checkedIn === true;
  } catch {
    return false;
  }
}
