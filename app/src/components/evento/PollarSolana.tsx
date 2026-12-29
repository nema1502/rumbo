"use client";
import { registrationDone } from "../../../public/contar.js";
import { useTurnstile } from "@/components/entry/Turnstile.tsx";
// Entrar con Pollar en la edición de Solana: la persona entra con Google o con su correo, Pollar le da su cuenta de
// Solana (la custodia Pollar, sin frase semilla) y la credencial queda a nombre de esa cuenta. Inscribir lo firma el
// servidor (POST /api/evento/<slug>/inscripcion/pollar), así que la persona no necesita saldo ni firmar nada.
// Usa @pollar/core 0.12 (con el alias @pollar/core-next), que trae Solana; la versión de Stellar sigue con la suya.
// Sin clave (la cadena no es Solana o falta Pollar) no dibuja nada.
import { useEffect, useState } from "react";
import type { AuthState, PollarClient } from "@pollar/core-next";
import { Waiting } from "@/components/marca/Waiting.tsx";
import { Aviso, Boton, BotonEnlace, Campo, Tarjeta } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { AccionesIngreso, FormulariosCorreo, useIngresoPollar } from "./IngresoPollar.tsx";
import type { PollarState } from "./usePollar.ts";

let shared: { apiKey: string; client: Promise<PollarClient> } | null = null;

/** Un solo cliente por pestaña (dos se pisan la sesión), cargado recién en el navegador. */
function loadPollarSolana(apiKey: string): Promise<PollarClient> {
  if (shared?.apiKey === apiKey) return shared.client;
  const client = import("@pollar/core-next").then(
    ({ PollarClient: Client }) => new Client({ apiKey, stellarNetwork: "testnet", oauthRedirectUri: `${window.location.origin}/`, deviceLabel: "Rumbo" }),
  );
  shared = { apiKey, client };
  client.catch(() => {
    if (shared?.client === client) shared = null;
  });
  return client;
}

/** La cuenta de Solana de quien entró, o null si Pollar todavía no la dio. */
function solanaAddress(client: PollarClient | null): string | null {
  if (!client) return null;
  const wallet = client.getWallets().find((w) => w.chain === "SOLANA");
  return wallet?.address ?? null;
}

interface Estado {
  client: PollarClient | null;
  ready: boolean;
  loadFailed: boolean;
  auth: AuthState;
  address: string | null;
  profile: { name: string; email: string } | null;
}

function usePollarSolana(apiKey: string | null): Estado {
  const [client, setClient] = useState<PollarClient | null>(null);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [auth, setAuth] = useState<AuthState>({ step: "idle" });
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    if (!apiKey) return;
    let alive = true;
    const off: Array<() => void> = [];
    loadPollarSolana(apiKey)
      .then(async (c) => {
        if (!alive) return;
        setClient(c);
        off.push(c.onAuthStateChange((state) => alive && setAuth(state)));
        off.push(c.onWalletStateChange(() => alive && setAddress(solanaAddress(c))));
        await c.ready();
        if (!alive) return;
        setAuth(c.getAuthState());
        setReady(true);
      })
      .catch((error: unknown) => {
        console.warn("[pollar-solana] No se pudo cargar el ingreso", error);
        if (alive) setLoadFailed(true);
      });
    return () => {
      alive = false;
      for (const stop of off) stop();
    };
  }, [apiKey]);

  // Al entrar, la cuenta de Solana puede tardar: se pregunta unas veces y, si no llega, se le pide a Pollar que la cree.
  const authenticated = auth.step === "authenticated";
  useEffect(() => {
    if (!client || !authenticated) {
      setAddress(null);
      return;
    }
    let alive = true;
    void (async () => {
      for (let i = 0; i < 6 && alive; i++) {
        const found = solanaAddress(client);
        if (found) return setAddress(found);
        if (i === 2) await client.createWallet().catch(() => null);
        else await client.refreshWalletState().catch(() => null);
        await new Promise((r) => setTimeout(r, 1500));
      }
      if (alive) setAddress(solanaAddress(client));
    })();
    return () => {
      alive = false;
    };
  }, [client, authenticated]);

  const raw = client && authenticated ? client.getUserProfile() : null;
  const name = raw ? [raw.first_name, raw.last_name].filter(Boolean).join(" ").trim() : "";
  const email = raw ? raw.mail || raw.providers?.email?.address || "" : "";
  return { client, ready, loadFailed, auth, address, profile: raw && (name || email) ? { name, email } : null };
}

type Resultado = { kind: "created"; url: string } | { kind: "existing" } | { kind: "error"; key: string };

const ERRORES: Record<string, string> = {
  not_pollar_account: "evento.pollarSolana.error.cuenta",
  invalid_address: "evento.pollarSolana.error.cuenta",
  turnstile: "turnstile.error",
  turnstile_limit: "turnstile.limit",
  list_only: "evento.pollarSolana.error.porLista",
  sold_out: "evento.pollarSolana.error.lleno",
  too_many: "evento.pollarSolana.error.muchos",
};

export function PollarSolana({ siteKey, pollarKey, slug, ticketId, paid }: { siteKey: string | null; pollarKey: string | null; slug: string; ticketId: string; paid: boolean }) {
  // La entrada paga todavía no se cobra con Pollar en Solana: sigue por el formulario de siempre.
  if (!pollarKey || paid) return null;
  return <IngresoSolana siteKey={siteKey} pollarKey={pollarKey} slug={slug} ticketId={ticketId} />;
}

function IngresoSolana({ siteKey, pollarKey, slug, ticketId }: { siteKey: string | null; pollarKey: string; slug: string; ticketId: string }) {
  const t = useT();
  const check = useTurnstile(siteKey);
  const lang = useLang();
  const estado = usePollarSolana(pollarKey);
  // IngresoPollar trabaja con el estado de la versión de Stellar; los métodos que usa (login, verifyEmailCode,
  // cancelLogin) y los pasos del ingreso son los mismos en las dos versiones del SDK.
  const pollar = { client: estado.client, ready: estado.ready, loadFailed: estado.loadFailed, auth: estado.auth, wallet: null, provisioning: null, profile: estado.profile } as unknown as PollarState;
  const ingreso = useIngresoPollar(pollar);
  const [nombre, setNombre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const entro = estado.auth.step === "authenticated";

  useEffect(() => {
    if (estado.profile?.name && !nombre) setNombre(estado.profile.name);
  }, [estado.profile?.name, nombre]);

  async function inscribir() {
    if (!estado.address || enviando) return;
    setEnviando(true);
    setResultado(null);
    try {
      const res = await fetch(`/api/evento/${encodeURIComponent(slug)}/inscripcion/pollar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticketTypeId: ticketId, address: estado.address, name: nombre.trim(), lang, turnstileToken: check.take() }),
      });
      const body = (await res.json().catch(() => ({}))) as { status?: string; url?: string; error?: string };
      if (body.status === "created" && body.url) {
        registrationDone(slug);
        setResultado({ kind: "created", url: body.url });
      } else if (body.status === "existing") setResultado({ kind: "existing" });
      else setResultado({ kind: "error", key: ERRORES[body.error ?? ""] ?? "evento.pollarSolana.error.red" });
    } catch {
      setResultado({ kind: "error", key: "evento.pollarSolana.error.red" });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tarjeta className="pollar-solana">
      <h2>{t("evento.pollarSolana.titulo")}</h2>
      <p>{t("evento.pollarSolana.bajada")}</p>
      {resultado?.kind === "created" ? (
        <>
          <Aviso tono="listo">{t("evento.pollarSolana.listo")}</Aviso>
          <BotonEnlace href={resultado.url} grande>
            {t("evento.pollarSolana.abrir")}
          </BotonEnlace>
        </>
      ) : resultado?.kind === "existing" ? (
        <Aviso tono="listo">{t("evento.pollarSolana.yaTenias")}</Aviso>
      ) : entro ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void inscribir();
          }}
        >
          <p>{estado.profile?.email ? t("evento.cuenta.entraste", { correo: estado.profile.email }) : t("evento.cuenta.entrasteSinCorreo")}</p>
          <Campo id="pollar-solana-nombre" etiqueta={t("evento.pollarSolana.nombre")} autoComplete="name" value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={enviando} />
          <div aria-live="polite">
            {!estado.address && <Aviso>{t("evento.pollarSolana.buscandoCuenta")}</Aviso>}
            {enviando && <Waiting why={t("evento.pollarSolana.enviando")} />}
            {resultado?.kind === "error" && <Aviso tono="alerta">{t(resultado.key)}</Aviso>}
          </div>
          {check.widget}
          <div className="fila">
            <Boton type="submit" grande disabled={!estado.address || enviando || !nombre.trim()} aria-busy={enviando || undefined}>
              {t("evento.pollarSolana.confirmar")}
            </Boton>
            <a className="enlace" href="/privacidad" target="_blank" rel="noopener">{t("nav.privacidad")}</a>
            <button
              type="button"
              className="enlace"
              onClick={() => {
                estado.client?.logout();
                ingreso.reiniciar();
                setResultado(null);
              }}
            >
              {t("evento.cuenta.salir")}
            </button>
          </div>
        </form>
      ) : (
        <>
          <FormulariosCorreo ingreso={ingreso} pollar={pollar} />
          <AccionesIngreso ingreso={ingreso} pollar={pollar} />
        </>
      )}
    </Tarjeta>
  );
}
