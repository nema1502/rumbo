"use client";
// Inscribirse con la cuenta propia. Se entra en /entrar, igual que para todo lo demás, y se vuelve con la sesión abierta. Al confirmar:
//   1. la cuenta prueba que es de quien entró: firma el desafío del servidor (SEP-53);
//   2. el servidor prepara la inscripción; para la entrada paga, la cuenta primero acepta el USDC de prueba;
//   3. la cuenta autoriza lo que el evento le pide (signAuthEntry), y el servidor lo manda pagando la comisión.
// Cada paso se dice en palabras simples mientras pasa (WaitingScene.tsx). Nada de esto le pide plata a la persona por la comisión.
import type { PollarClient } from "@pollar/core";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { walletChallengeAction, walletRegisterAction, walletSignAction, type WalletFormState, type WalletRegistrationInput } from "@/app/e/[slug]/inscripcion/actions.ts";
import { usePollar } from "@/components/evento/usePollar.ts";
import { useT } from "@/i18n/client.tsx";
import { cerrarSesion } from "@/lib/cerrar-sesion.ts";
import { FirmaPollarCancelada, type Confirmacion } from "@/lib/pollar-confirmacion.ts";
import { authorizesEnroll } from "@/lib/voto/nodo.ts";
import { registrationDone } from "../../../public/contar.js";
import { isNavigation } from "./asking.ts";

export type WalletStep = "prueba" | "preparando" | "usdc" | "autorizando" | "anotando";
/** Lo que contestó la persona. La entrada y el evento los pone el hook. */
export type WalletAnswers = Pick<WalletRegistrationInput, "name" | "email" | "contact" | "diet" | "turnstileToken">;

/** Quien entró a Rumbo en este navegador, como lo sabe el servidor. */
export interface OpenSession {
  publicKey: string;
  name: string;
  /** El correo que confirma Pollar: vale ese y no se escribe otro. Null si no lo pudo confirmar. */
  email: string | null;
}

interface WalletSignUpOptions {
  siteKey: string | null;
  pollarKey: string;
  session: OpenSession | null;
  slug: string;
  ticketId: string;
  /** Lo que cuesta la entrada, ya escrito, para decirlo al pedir la autorización. Null: es gratis. */
  amount: string | null;
}

export interface WalletSignUp {
  /** La cuenta de la sesión está abierta en este navegador: puede firmar. */
  hasWallet: boolean;
  /** Pollar todavía está retomando la sesión. */
  isLoading: boolean;
  /** Pollar está creando la cuenta: hay que esperarla. */
  isCreating: boolean;
  step: WalletStep | null;
  /** Lo que la persona tiene que autorizar para seguir. */
  confirmation: Confirmacion | null;
  result: WalletFormState;
  retryCheck: ((token: string | null) => void) | null;
  signUp(answers: WalletAnswers): Promise<void>;
  signOut(): Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Cuánto se espera a que Pollar cree la cuenta antes de dejar que la cree el servidor. */
const ACCOUNT_WAIT_MS = 90_000;
/** Cuántas veces se mira si la cuenta ya acepta el USDC de prueba, y cada cuánto. */
const USDC_TRIES = 8;
const USDC_EVERY_MS = 3000;

export function useWalletSignUp({ siteKey, pollarKey, session, slug, ticketId, amount }: WalletSignUpOptions): WalletSignUp {
  const t = useT();
  const router = useRouter();
  // Sin sesión no hace falta cargar Pollar: se entra en /entrar.
  const pollar = usePollar(session ? pollarKey : null);
  const { client, provisioning } = pollar;
  // La cuenta que firma tiene que ser la de la sesión: nadie se inscribe con la de otra persona.
  const wallet = session && pollar.wallet?.address === session.publicKey ? pollar.wallet : null;
  const [step, setStep] = useState<WalletStep | null>(null);
  const [retryCheck, setRetryCheck] = useState<WalletSignUp["retryCheck"]>(null);
  const [result, setResult] = useState<WalletFormState>({});
  const [isLate, setLate] = useState(false);

  // Sin botón en esta pantalla: si el cuadro no carga seguimos por el límite estricto.
  useEffect(() => {
    if (!retryCheck) return;
    const timer = setTimeout(() => retryCheck(null), 8000);
    return () => clearTimeout(timer);
  }, [retryCheck]);

  // Si Pollar tarda demasiado en crear la cuenta, se sigue igual: el servidor la crea.
  useEffect(() => {
    if (provisioning !== "CREATING") return;
    const timer = setTimeout(() => setLate(true), ACCOUNT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [provisioning]);

  /** El desafío, la prueba (SEP-53) y la inscripción con esa prueba. Cada vuelta pide un desafío nuevo. */
  async function proveAndRegister(from: PollarClient, address: string, answers: WalletAnswers): Promise<WalletFormState | undefined> {
    setStep("prueba");
    const challenge = await walletChallengeAction(address);
    if ("error" in challenge) return { error: challenge.error };
    const proof = await pollar.confirmar({ tipo: "prueba", address }, () => from.stellar.sep53.signMessage(challenge.message));
    if (proof.status !== "signed" || proof.signerAddress !== address) {
      console.warn("[pollar] La cuenta no firmó el desafío", proof.status === "error" ? (proof.details ?? proof.code) : "otra cuenta");
      return { error: t("evento.cuenta.error.prueba") };
    }
    setStep("preparando");
    return walletRegisterAction({ ...answers, slug, ticketTypeId: ticketId, wallet: { publicKey: address, challengeId: challenge.challengeId, signature: proof.signature } });
  }

  /** La entrada paga: la cuenta tiene que aceptar el USDC de prueba. Pollar lo agrega, y se espera a que llegue. */
  async function acceptUsdc(from: PollarClient, address: string, asset: { code: string; issuer: string }): Promise<WalletFormState | null> {
    const line = await pollar.confirmar({ tipo: "usdc", address, ...asset }, () => from.setTrustline(asset));
    if (line.status !== "error") return null;
    if (line.code === "SDK_CONFIRMATION_DECLINED") throw new FirmaPollarCancelada();
    console.warn("[pollar] No se pudo agregar la línea de confianza", line.details);
    return { error: t("evento.cuenta.error.usdc") };
  }

  async function authorize(from: PollarClient, address: string, request: NonNullable<WalletFormState["needsSignature"]>): Promise<WalletFormState | undefined> {
    setStep("autorizando");
    const { authEntry, validUntilLedger, requestId } = request;
    // El permiso de la inscripción no puede servir para anotar a nadie en una votación.
    if (authorizesEnroll(authEntry)) return { error: t("evento.cuenta.error.autorizar") };
    const signed = await pollar.confirmar({ tipo: "autorizacion", address, ...(amount === null ? {} : { monto: amount }) }, () => from.signAuthEntry(authEntry, { validUntilLedger }));
    if (signed.status !== "signed") {
      console.warn("[pollar] La cuenta no autorizó la inscripción", signed.details ?? signed.code);
      return { error: t("evento.cuenta.error.autorizar") };
    }
    setStep("anotando");
    return walletSignAction({ slug, requestId, signedAuthEntry: signed.signedAuthEntry });
  }

  /** Todos los pasos. Sin respuesta, la acción llevó a la credencial. */
  async function register(from: PollarClient, address: string, answers: WalletAnswers): Promise<WalletFormState | undefined> {
    let answer = await proveAndRegister(from, address, answers);
    for (let turn = 0; answer?.needsTrustline && turn < USDC_TRIES; turn++) {
      setStep("usdc");
      if (turn === 0) {
        const { code, issuer } = answer.needsTrustline;
        const refused = await acceptUsdc(from, address, { code, issuer });
        if (refused) return refused;
      } else {
        await wait(USDC_EVERY_MS);
      }
      // Siteverify ya consumió la respuesta anterior. La espera muestra un cuadro nuevo por vuelta.
      let turnstileToken;
      if (siteKey) {
        const fresh = await new Promise<string | null>((resolve) => setRetryCheck(() => resolve));
        setRetryCheck(null);
        turnstileToken = fresh ?? undefined;
      }
      answer = await proveAndRegister(from, address, { ...answers, turnstileToken });
    }
    if (answer?.needsTrustline) return { error: t("evento.cuenta.error.usdc") };
    return answer?.needsSignature ? authorize(from, address, answer.needsSignature) : answer;
  }

  return {
    hasWallet: wallet !== null,
    isLoading: session !== null && !wallet && !pollar.ready && !pollar.loadFailed,
    isCreating: wallet !== null && provisioning === "CREATING" && !isLate,
    step,
    confirmation: pollar.confirmacion,
    result,
    retryCheck,

    async signUp(answers) {
      if (!client || !wallet || step !== null) return;
      setResult({});
      let isLeaving = false;
      try {
        const answer = await register(client, wallet.address, answers);
        isLeaving = !answer;
        if (answer) setResult(answer);
      } catch (error) {
        if (isNavigation(error)) {
          registrationDone(slug);
          isLeaving = true;
          throw error;
        }
        console.warn("[pollar] La inscripción se cortó", error);
        setResult({ error: t(error instanceof FirmaPollarCancelada ? "evento.cuenta.confirmacion.cancelada" : "evento.error.red") });
      } finally {
        if (!isLeaving) setStep(null);
      }
    },

    async signOut() {
      const ending = await cerrarSesion(pollarKey);
      if (ending === "cerrada") router.refresh();
      else setResult({ error: t(ending === "abierta" ? "cuenta.salir.error" : "cuenta.salir.pollarAbierta") });
    },
  };
}
