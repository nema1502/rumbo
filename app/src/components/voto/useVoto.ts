"use client";
// Lo que decide la votación de una credencial: en qué paso está la persona, anotarla y mandar su voto. No dibuja nada: eso lo hace
// TarjetaVotacion.tsx con lo que sale de acá.
//
// Anotarse va con la credencial (es público que esa persona se anotó) y votar va sin ella (nadie sabe de quién es el voto). Los
// secretos que unen las dos cosas nacen en este navegador, no salen de acá y se borran apenas la red muestra el voto contado, o
// cerrada la votación sin él.
import { useCallback, useEffect, useRef, useState } from "react";
import { prefetchProofFiles } from "@/lib/voto/archivos.ts";
import { proveInWorker } from "@/lib/voto/correr-prueba.ts";
import type { Busy, Fase, VoteError } from "@/lib/voto/escena.ts";
import { isMixed, opensAtFrom } from "@/lib/voto/mezcla.ts";
import { castVote, enroll, fetchBallot, isUncertain, peopleAfter, type EnrollResult, type VoteStep } from "@/lib/voto/pedidos.ts";
import { ContractChanged, forgetSecrets, getOrCreateSecrets, pinContract, saveProgress } from "@/lib/voto/secretos.ts";
import type { BallotView, VoterSecrets } from "@/lib/voto/tipos.ts";
import { enLaRed, leer, yaEntro } from "./comprobar-voto.ts";

const REVISAR_MS = 15_000;
/** Pasado esto hay fila: anotarse y votar salen de a ocho (canales.ts), y cuando lo piden por el micrófono lo hacen todos juntos. */
const LENTO_MS = 12_000;

export interface VotoOptions {
  ballotId: string;
  question: string;
  status: "open" | "closed";
  passId: string;
  accessKey: string;
  checkedIn: boolean;
  /** El evento de muestra: la app anota a la persona sola y sigue con su voto. */
  isSample: boolean;
  /** Ya no hay nada que hacer desde acá: votó, o se anotó desde otro navegador. */
  onResuelta: () => void;
  /** Cambió de paso: quien usa un lector de pantalla o el teclado tiene que ir ahí. */
  onPaso: () => void;
}

export interface Voto {
  fase: Fase;
  ballot: BallotView | null;
  /** El contrato de esta votación: el guardado al anotarse, y antes de eso el que dice el servidor. */
  contrato: string | null;
  busy: Busy;
  /** Qué falló: el final de la clave de su texto (voto.error.<problema>). */
  error: VoteError | null;
  /** Está tardando de más: hay mucha gente a la vez. */
  isSlow: boolean;
  needsPeople: boolean;
  isMixed: boolean;
  /** Desde cuándo se puede votar aunque no se anote nadie más. */
  opensAt: number | null;
  /** El voto pudo haber llegado: solo se puede mandar de nuevo el mismo. */
  isUncertain: boolean;
  /** Hubo otro intento antes, quizás con otra opción, y no se sabe cuál de los dos contó. */
  hadAnother: boolean;
  retry: () => void;
  /** Vuelve a mirar en qué paso está. */
  check: () => void;
  dontWait: () => void;
  /** Tocó una opción. En el evento de muestra, además, empieza a anotarla. */
  choose: () => void;
  enrollMe: (account?: string, signedAuthEntry?: string) => Promise<EnrollResult | null>;
  vote: (choice: number | null) => Promise<void>;
}

export function useVoto({ ballotId, question, status, passId, accessKey, checkedIn, isSample, onResuelta, onPaso }: VotoOptions): Voto {
  const [fase, setFase] = useState<Fase>(checkedIn ? "cargando" : "antes");
  const [ballot, setBallot] = useState<BallotView | null>(null);
  const [contrato, setContrato] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<VoteError | null>(null);
  const [isSlow, setSlow] = useState(false);
  const [mezclado, setMezclado] = useState(false);
  const [opensAt, setOpensAt] = useState<number | null>(null);
  /** La opción que salió y no se sabe si llegó: es la única que se puede mandar de nuevo. */
  const [sent, setSent] = useState<number | null>(null);
  const [yaHabia, setYaHabia] = useState(false);
  const intentoAnterior = useRef(false);
  /** Si quedó anotada mientras elegía. Solo en el evento de muestra. */
  const anotadaAntes = useRef<Promise<boolean> | null>(null);
  const entro = useRef(checkedIn);
  const onVotada = useRef(onResuelta);
  onVotada.current = onResuelta;

  /** En qué paso está esta persona, según lo que guarda este navegador y la lista pública. */
  const ubicar = useCallback(async () => {
    try {
      const local = leer(ballotId, passId);
      // Por el contrato y no por el id: el id lo dio el servidor con esta credencial, y podría ser solo de ella.
      const actual = await fetchBallot(local?.contractId ?? ballotId);
      if (!actual) {
        if (!local || local.voted) return setFase("nada");
        setError("mismatch");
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
          setError(estado === "open" ? "mismatch" : "leer");
          return setFase("sinConexion");
        }
      }
      if (cerro) return setFase("cerrada");
      if (local) {
        const { after, chain } = await peopleAfter(contractId, local, local.opensAt);
        if (chain) setBallot({ ...actual, enrolled: chain.enrolled, minEnrolled: chain.minEnrolled });
        if (after !== null) {
          const abre = local.opensAt ?? opensAtFrom(Date.now());
          if (local.opensAt === undefined) saveProgress(window.localStorage, ballotId, passId, { opensAt: abre });
          setOpensAt(abre);
          if (isMixed(abre, after, Date.now())) setMezclado(true);
          return setFase("votar");
        }
      }
      setFase(entro.current ? "anotarse" : "antes");
    } catch {
      // Si ya se veía algo, un pedido perdido no lo borra: se vuelve a preguntar.
      setFase((antes) => (antes === "cargando" ? "sinConexion" : antes));
    }
  }, [ballotId, passId]);

  const check = useCallback(() => void ubicar(), [ubicar]);

  // También cuando la puerta la lee, y cuando se cierra: quien la tiene abierta ve que cerró y el camino al resultado.
  useEffect(() => {
    entro.current ||= checkedIn;
    void ubicar();
  }, [ubicar, status, checkedIn]);

  // Los archivos que hacen falta para votar se bajan mientras espera, no cuando todos tocan el botón.
  const vaAVotar = fase === "votar" || (isSample && fase === "anotarse");
  useEffect(() => {
    if (vaAVotar) void prefetchProofFiles();
  }, [vaAVotar]);

  const enCola = busy === "enrolling" || busy === "sending";
  useEffect(() => {
    if (!enCola) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), LENTO_MS);
    return () => clearTimeout(timer);
  }, [enCola]);

  // Mientras espera (entrar al evento, o gente en la lista) la votación se pone al día sola.
  const needsPeople = ballot !== null && ballot.enrolled < ballot.minEnrolled;
  const esperando = busy === null && (fase === "antes" || (fase === "votar" && (needsPeople || !mezclado)));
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

  function pasarA(siguiente: Fase) {
    setFase(siguiente);
    onPaso();
  }

  /** Cerró mientras esta persona se anotaba o votaba. `seguro`: ya lo dijo la red, y no solo el servidor. */
  async function cerrar(contractId: string, seguro: boolean) {
    // Desde ahora lo que se mira es el resultado.
    const conResultado = await fetchBallot(contractId).catch(() => null);
    if (conResultado) setBallot(conResultado);
    const local = leer(ballotId, passId);
    if (!local || local.voted) return pasarA("cerrada");
    const estado = await enLaRed(ballotId, passId, contractId, local, true);
    if (estado === "counted") {
      onResuelta();
      pasarA("listo");
    } else if (estado === "closed" || seguro) pasarA("cerrada");
    else setError(estado === "open" ? "mismatch" : "leer");
  }

  /** Pide su lugar en la lista y, si se lo dan, guarda desde cuándo puede votar. No cambia lo que se ve. */
  async function pedirLugar({ contractId }: BallotView, secrets: VoterSecrets, permiso: { account?: string; signedAuthEntry?: string } = {}): Promise<EnrollResult> {
    const result = await enroll({ passId, accessKey, ballotId, contractId, secrets, ...permiso });
    if (!result.ok) return result;
    const abre = opensAtFrom(Date.now());
    saveProgress(window.localStorage, ballotId, passId, { opensAt: abre, question });
    setOpensAt(abre);
    const conLugar = await fetchBallot(contractId).catch(() => null);
    if (conLugar) setBallot(conLugar);
    return result;
  }

  /**
   * En el evento de muestra la app la anota apenas toca una bandera, y no cuando toca Votar: esos segundos pasan mientras decide. Que
   * alguien se anotó es público, y cuál tocó no sale de acá. Si no se pudo no se dice nada, porque todavía no pidió votar: al tocar
   * Votar se intenta de nuevo, y ahí sí.
   */
  function anotarMientrasElige(votacion: BallotView) {
    const anotar = async () => {
      const { ok } = await pedirLugar(votacion, getOrCreateSecrets(window.localStorage, ballotId, passId, votacion.contractId));
      if (ok) setFase("votar");
      return ok;
    };
    anotadaAntes.current ??= anotar().catch(() => false);
  }

  /** Se anota. Devuelve lo que contestó el servidor para que AnotarConCuenta siga con el permiso de `account`. */
  async function anotarme(account?: string, signedAuthEntry?: string): Promise<EnrollResult | null> {
    if (!ballot || busy !== null) return null;
    setError(null);
    let secrets;
    try {
      secrets = getOrCreateSecrets(window.localStorage, ballotId, passId, ballot.contractId);
    } catch (e) {
      setError(e instanceof ContractChanged ? "mismatch" : "guardar");
      return null;
    }
    setBusy("enrolling");
    const { contractId } = ballot;
    const result = await pedirLugar(ballot, secrets, { account, signedAuthEntry });
    if (result.ok) pasarA("votar");
    else if (result.problem === "closed") await cerrar(contractId, false);
    else if (result.problem === "other_device") {
      onResuelta();
      pasarA("otro");
    } else if (result.problem === "sign_required") {
      if (fase !== "cuenta") pasarA("cuenta");
    } else setError(result.problem === "general" ? "anotar" : result.problem === "busy" ? "anotar_busy" : result.problem);
    setBusy(null);
    return result;
  }

  async function mandar(choice: number) {
    const local = leer(ballotId, passId);
    if (!local || local.voted || !ballot) return void ubicar();
    // Un intento de antes de recargar la página pudo haber llegado, quizás con otra opción (no se guarda cuál era).
    if (sent === null && local.sent) intentoAnterior.current = true;
    setError(null);
    setBusy("downloading");
    const alAvanzar = (paso: VoteStep) => {
      if (paso === "sending") saveProgress(window.localStorage, ballotId, passId, { sent: true, ...(intentoAnterior.current && { twice: true }) });
      setBusy(paso);
    };
    const contractId = pinContract(window.localStorage, ballotId, passId, ballot.contractId);
    const result = await castVote({
      contractId, secrets: local, choice, options: ballot.options.map((o) => o.label), onStep: alAvanzar, prove: proveInWorker,
      // En el de muestra se anota y vota de corrido, y el "?" lo dice: no hay ninguna hora que disimular.
      ...(isSample && { jitterMs: 0 }),
    });
    setBusy(null);
    if (result === "ok" || result === "already") {
      // Solo este navegador puede armar este voto. Si no hubo otro intento antes, es este mismo. Si lo hubo, el servidor
      // tuvo los dos y pudo mandar cualquiera, aunque conteste que mandó este.
      setYaHabia(intentoAnterior.current);
      forgetSecrets(window.localStorage, ballotId, passId);
      setSent(null);
      onResuelta();
      return pasarA("listo");
    }
    if (result === "closed") return void cerrar(contractId, true);
    if (isUncertain(result)) setSent(choice);
    // Seguro que no entró, y no había otro: el próximo intento empieza de cero, con la opción que quiera.
    else if (sent === null && !intentoAnterior.current) saveProgress(window.localStorage, ballotId, passId, { sent: false });
    setError(result);
  }

  /** Vota. En el evento de muestra, si todavía no está en la lista la anota y sigue: para la persona es un solo gesto. */
  async function votar(choice: number | null) {
    if (busy) return;
    const elegida = sent ?? choice;
    if (elegida === null) return setError("elegir");
    if (isSample && fase === "anotarse") {
      setError(null);
      setBusy("enrolling");
      const yaEsta = await anotadaAntes.current;
      setBusy(null);
      if (!yaEsta && !(await anotarme())?.ok) return;
    }
    await mandar(elegida);
  }

  function retry() {
    setError(null);
    setFase("cargando");
    void ubicar();
  }

  return {
    fase, ballot, contrato, busy, error, isSlow, needsPeople, opensAt, check, retry,
    isMixed: mezclado,
    isUncertain: sent !== null,
    hadAnother: yaHabia,
    dontWait: () => setMezclado(true),
    choose: () => {
      setError((antes) => (antes === "elegir" ? null : antes));
      if (isSample && fase === "anotarse" && ballot) anotarMientrasElige(ballot);
    },
    enrollMe: anotarme,
    vote: votar,
  };
}
