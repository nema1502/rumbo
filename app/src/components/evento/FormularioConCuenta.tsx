"use client";
// La inscripción con la cuenta propia. Se entra en /entrar, igual que para todo lo demás, y se vuelve acá con la
// sesión abierta: el nombre y el correo ya escritos, y una sola acción. Sin sesión, o si la cuenta de Pollar abierta en
// este navegador no es la de la sesión, se ofrece entrar: nadie se inscribe con la cuenta de otra persona. Al confirmar:
//   1. la cuenta prueba que es de quien entró: firma el desafío del servidor (SEP-53);
//   2. el servidor prepara la inscripción; para la entrada paga, la cuenta primero acepta el USDC de prueba;
//   3. la cuenta autoriza lo que el evento le pide (signAuthEntry), y el servidor lo manda pagando la comisión.
// Cada paso se dice en palabras simples mientras pasa. Nada de esto le pide plata a la persona por la comisión.
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { PollarClient } from "@pollar/core";
import {
  walletChallengeAction,
  walletRegisterAction,
  walletSignAction,
  type WalletFormState,
  type WalletRegistrationInput,
} from "@/app/e/[slug]/inscripcion/actions.ts";
import { Waiting } from "@/components/marca/Waiting.tsx";
import { Aviso, Boton, BotonEnlace, Campo, Tarjeta } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { cerrarSesion } from "@/lib/cerrar-sesion.ts";
import { loginHref } from "@/lib/cuenta.ts";
import { FirmaPollarCancelada } from "@/lib/pollar-confirmacion.ts";
import { ConfirmacionPollar } from "./ConfirmacionPollar.tsx";
import type { ResumenEntrada } from "./FormularioInscripcion.tsx";
import { usePollar } from "./usePollar.ts";
import { VolverAlEvento } from "./VolverAlEvento.tsx";
import { YaTenias } from "./YaTenias.tsx";
import { authorizesEnroll } from "@/lib/voto/nodo.ts";

type Paso = "prueba" | "preparando" | "usdc" | "autorizando" | "anotando";

/** Quien entró a Rumbo en este navegador, como lo sabe el servidor. */
export interface SesionAbierta {
  publicKey: string;
  name: string;
  /** El correo que confirma Pollar: vale ese y no se escribe otro. Null si no lo pudo confirmar. */
  email: string | null;
}

interface Props {
  pollarKey: string;
  sesion: SesionAbierta | null;
  /** El formulario sin cuenta, si esta entrada se puede sacar así. Recibe el ingreso, que va arriba de los campos. */
  sinCuenta: ((entrar: ReactNode) => ReactNode) | null;
  slug: string;
  eventName: string;
  when: string;
  ticket: ResumenEntrada;
  paid: boolean;
  monto: string;
  comunidad: string;
}

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Cuánto se espera a que Pollar cree la cuenta antes de dejar que la cree el servidor. */
const ESPERA_CUENTA_MS = 90_000;
/** Cuántas veces se mira si la cuenta ya acepta el USDC de prueba, una cada tres segundos. */
const INTENTOS_USDC = 8;

/** El redirect de una acción del servidor no es un error: es la navegación a la confirmación. */
function esNavegacion(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

export function FormularioConCuenta({ pollarKey, sesion, sinCuenta, slug, eventName, when, ticket, paid, monto, comunidad }: Props) {
  const t = useT();
  const router = useRouter();
  // Sin sesión no hace falta cargar Pollar: se entra en /entrar.
  const pollar = usePollar(sesion ? pollarKey : null);
  const { client, provisioning } = pollar;
  // La cuenta que firma tiene que ser la de la sesión.
  const wallet = sesion && pollar.wallet?.address === sesion.publicKey ? pollar.wallet : null;
  const [paso, setPaso] = useState<Paso | null>(null);
  const [estado, setEstado] = useState<WalletFormState>({});
  const [esperaVencida, setEsperaVencida] = useState(false);

  // Si Pollar tarda demasiado en crear la cuenta, se sigue igual: el servidor la crea.
  useEffect(() => {
    if (provisioning !== "CREATING") return;
    const id = setTimeout(() => setEsperaVencida(true), ESPERA_CUENTA_MS);
    return () => clearTimeout(id);
  }, [provisioning]);

  if (estado.existing) return <YaTenias slug={slug} credencial={estado.existing} conCuenta />;

  const ocupado = paso !== null;
  const creandoCuenta = wallet !== null && provisioning === "CREATING" && !esperaVencida;

  /** El desafío, la prueba (SEP-53) y la inscripción con esa prueba. Cada vuelta pide un desafío nuevo. */
  async function probarEInscribir(c: PollarClient, address: string, datos: Omit<WalletRegistrationInput, "wallet">): Promise<WalletFormState | undefined> {
    setPaso("prueba");
    const desafio = await walletChallengeAction(address);
    if ("error" in desafio) return { error: desafio.error };
    const prueba = await pollar.confirmar({ tipo: "prueba", address }, () => c.stellar.sep53.signMessage(desafio.message));
    if (prueba.status !== "signed" || prueba.signerAddress !== address) {
      console.warn("[pollar] La cuenta no firmó el desafío", prueba.status === "error" ? (prueba.details ?? prueba.code) : "otra cuenta");
      return { error: t("evento.cuenta.error.prueba") };
    }
    setPaso("preparando");
    return walletRegisterAction({ ...datos, wallet: { publicKey: address, challengeId: desafio.challengeId, signature: prueba.signature } });
  }

  async function inscribirme(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !wallet || ocupado) return;
    const form = new FormData(event.currentTarget);
    const datos = {
      slug,
      ticketTypeId: ticket.id,
      name: String(form.get("nombre") ?? ""),
      email: String(form.get("correo") ?? ""),
      contact: form.get("contacto") === "si",
      diet: String(form.get("dieta") ?? ""),
    };
    const values = { name: datos.name, email: datos.email, contact: datos.contact };
    setEstado({ values });
    let navegando = false;
    try {
      let r = await probarEInscribir(client, wallet.address, datos);
      // La entrada paga: la cuenta tiene que aceptar el USDC de prueba. Pollar la agrega; se espera a que llegue.
      for (let intento = 0; r?.needsTrustline && intento < INTENTOS_USDC; intento++) {
        setPaso("usdc");
        if (intento === 0) {
          const asset = { code: r.needsTrustline.code, issuer: r.needsTrustline.issuer };
          const linea = await pollar.confirmar({ tipo: "usdc", address: wallet.address, ...asset }, () => client.setTrustline(asset));
          if (linea.status === "error") {
            if (linea.code === "SDK_CONFIRMATION_DECLINED") throw new FirmaPollarCancelada();
            console.warn("[pollar] No se pudo agregar la línea de confianza", linea.details);
            setEstado({ error: t("evento.cuenta.error.usdc"), values });
            return;
          }
        } else {
          await esperar(3000);
        }
        r = await probarEInscribir(client, wallet.address, datos);
      }
      if (r?.needsTrustline) {
        setEstado({ error: t("evento.cuenta.error.usdc"), values });
        return;
      }
      if (r?.needsSignature) {
        setPaso("autorizando");
        const { authEntry, validUntilLedger } = r.needsSignature;
        // El permiso de la inscripción no puede servir para anotar a nadie en una votación.
        if (authorizesEnroll(authEntry)) {
          setEstado({ error: t("evento.cuenta.error.autorizar"), values });
          return;
        }
        const firmada = await pollar.confirmar({ tipo: "autorizacion", address: wallet.address, ...(paid ? { monto } : {}) }, () => client.signAuthEntry(authEntry, { validUntilLedger }));
        if (firmada.status !== "signed") {
          console.warn("[pollar] La cuenta no autorizó la inscripción", firmada.details ?? firmada.code);
          setEstado({ error: t("evento.cuenta.error.autorizar"), values });
          return;
        }
        setPaso("anotando");
        r = await walletSignAction({ slug, requestId: r.needsSignature.requestId, signedAuthEntry: firmada.signedAuthEntry });
      }
      // Sin respuesta: la acción llevó a la confirmación.
      if (!r) {
        navegando = true;
        return;
      }
      setEstado({ ...r, values: r.values ?? values });
    } catch (error) {
      if (esNavegacion(error)) {
        navegando = true;
        throw error;
      }
      console.warn("[pollar] La inscripción se cortó", error);
      setEstado({ error: t(error instanceof FirmaPollarCancelada ? "evento.cuenta.confirmacion.cancelada" : "evento.error.red"), values });
    } finally {
      if (!navegando) setPaso(null);
    }
  }

  async function salir() {
    const salida = await cerrarSesion(pollarKey);
    if (salida === "cerrada") router.refresh();
    else setEstado({ error: t(salida === "abierta" ? "cuenta.salir.error" : "cuenta.salir.pollarAbierta") });
  }

  const cabecera = (
    <header className="pantalla-cabecera">
      <h1>{paid ? t("evento.form.tituloPago") : t("evento.form.tituloGratis")}</h1>
      <p className="bajada">{sesion ? t("evento.form.bajada") : paid ? t("evento.cuenta.bajadaPago") : t("evento.cuenta.bajadaGratis")}</p>
    </header>
  );
  const resumen = (
    <Tarjeta className="form-resumen">
      <h2>{ticket.name}</h2>
      <span className="entrada-precio">{ticket.price}</span>
      <p>
        {eventName}. {when}.
      </p>
      {ticket.includes && <p>{ticket.includes}</p>}
      {paid && <p>{t("evento.cuenta.pagoNota")}</p>}
    </Tarjeta>
  );

  // La cuenta de la sesión se está abriendo: Pollar la retoma al cargar.
  if (sesion && !wallet && !pollar.ready && !pollar.loadFailed) {
    return (
      <section className="pantalla form-inscripcion">
        {cabecera}
        <div className="pantalla-cuerpo">{resumen}</div>
        <div className="pantalla-accion">
          <div aria-live="polite" className="cuenta-estado">
            <Waiting why={t("evento.cuenta.cargando")} />
          </div>
        </div>
      </section>
    );
  }

  // Hay que entrar primero, y después se vuelve a esta misma entrada.
  if (!wallet) {
    const error = estado.error && <Aviso tono="alerta">{estado.error}</Aviso>;
    const entrar = loginHref(`/e/${slug}/inscripcion?entrada=${encodeURIComponent(ticket.id)}`);
    if (sinCuenta) {
      return sinCuenta(
        <Tarjeta className="form-entrar">
          <h2 className="titulo-tarjeta">{t("cuenta.form.conCuentaTitulo")}</h2>
          <p>{sesion ? t("cuenta.form.otraCuenta") : t("cuenta.form.conCuenta")}</p>
          {error}
          <BotonEnlace href={entrar} variante="secundario">
            {t("cuenta.form.entrar")}
          </BotonEnlace>
        </Tarjeta>,
      );
    }
    return (
      <section className="pantalla form-inscripcion">
        {cabecera}
        <div className="pantalla-cuerpo">
          {resumen}
          <p className="secundario">{sesion ? t("cuenta.form.otraCuenta") : t("cuenta.form.entrarBajada")}</p>
          <VolverAlEvento slug={slug} />
        </div>
        <div className="pantalla-accion">
          {error}
          <BotonEnlace href={entrar} grande>
            {t("cuenta.form.entrar")}
          </BotonEnlace>
          <p className="nota">{t("evento.cuenta.custodia")}</p>
        </div>
      </section>
    );
  }

  // Ya entró: el nombre y el correo vienen de su cuenta, y una sola acción.
  const correo = sesion?.email ?? null;
  return (
    <form onSubmit={inscribirme} className="pantalla form-inscripcion" noValidate>
      {cabecera}
      <div className="pantalla-cuerpo">
        {resumen}
        <Aviso tono="listo" className="cuenta-entro">
          <span>{correo ? t("evento.cuenta.entraste", { correo }) : t("evento.cuenta.entrasteSinCorreo")}</span>
          <button type="button" className="enlace" onClick={salir} disabled={ocupado}>
            {t("evento.cuenta.salir")}
          </button>
        </Aviso>
        <fieldset disabled={ocupado}>
          <Campo
            id="nombre"
            name="nombre"
            etiqueta={t("campo.nombre")}
            autoComplete="name"
            maxLength={80}
            defaultValue={estado.values?.name ?? sesion?.name ?? ""}
            error={estado.fields?.name}
          />
          <Campo
            id="correo"
            name="correo"
            type="email"
            etiqueta={t("campo.correo")}
            autoComplete="email"
            inputMode="email"
            ayuda={correo ? t("cuenta.form.correoConfirmado") : t("cuenta.form.correoAyuda")}
            readOnly={correo !== null}
            defaultValue={correo ?? estado.values?.email ?? ""}
            error={estado.fields?.email}
          />
          <Campo id="dieta" name="dieta" etiqueta={t("kit.dieta.campo")} ayuda={t("kit.dieta.ayuda")} maxLength={120} autoComplete="off" />
          <label className="casilla" htmlFor="contacto">
            <input id="contacto" name="contacto" type="checkbox" value="si" defaultChecked={estado.values?.contact === true} />
            <span>
              {t("evento.form.contacto", { comunidad })}
              <span className="casilla-ayuda">{t("evento.form.contactoAyuda")}</span>
            </span>
          </label>
        </fieldset>
        <VolverAlEvento slug={slug} />
      </div>
      <div className="pantalla-accion">
        {/* Cada paso, junto al botón: siempre a la vista, también en el celular. */}
        {pollar.confirmacion ? (
          <ConfirmacionPollar pedido={pollar.confirmacion} />
        ) : (
          <>
            <div aria-live="polite" className="cuenta-estado">
              {paso ? (
                <Waiting why={t(`evento.cuenta.paso.${paso}`)} />
              ) : estado.error ? (
                <Aviso tono="alerta">{estado.error}</Aviso>
              ) : creandoCuenta ? (
                <Waiting why={t("evento.cuenta.creandoCuenta")} />
              ) : null}
            </div>
            <Boton type="submit" grande disabled={ocupado || creandoCuenta} aria-busy={ocupado || undefined}>
              {ocupado ? t("evento.form.enviando") : paid ? t("evento.form.confirmarPago", { monto }) : t("evento.form.confirmarGratis")}
            </Boton>
          </>
        )}
        <p className="nota">{t("evento.cuenta.custodia")}</p>
      </div>
    </form>
  );
}
