"use client";
// El formulario de inscripción: nombre y correo, y una sola acción. Mientras la red confirma (unos
// segundos) el botón espera y lo dice. Los errores vuelven de la acción del servidor, ya traducidos, y se muestran
// junto al botón: en un celular, debajo de los campos quedaban fuera de la pantalla y no se veía que algo pasó.
// Con Pollar prendido (llega su clave publicable), es FormularioConCuenta: primero se entra, y la credencial queda en
// la cuenta propia de la persona. Si además se puede sacar sin cuenta, el formulario de acá va con el ingreso arriba.
import { useActionState, useState, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { Waiting } from "@/components/marca/Waiting.tsx";
import { Aviso, Boton, Campo, Tarjeta } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { FormularioConCuenta, type SesionAbierta } from "./FormularioConCuenta.tsx";
import { VolverAlEvento } from "./VolverAlEvento.tsx";
import { YaTenias } from "./YaTenias.tsx";

export interface ResumenEntrada {
  id: string;
  name: string;
  /** Ya formateado: "Gratis" o "10 USDC de prueba". */
  price: string;
  /** "Incluye el almuerzo y la polera", o null. */
  includes: string | null;
}

interface Props {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  slug: string;
  eventName: string;
  when: string;
  ticket: ResumenEntrada;
  paid: boolean;
  /** El monto ya formateado, para "Pagar 10 USDC de prueba". */
  monto: string;
  /** Quien organiza, para la casilla opcional de contacto. */
  comunidad: string;
  /** La clave publicable de Pollar, si está prendido: entonces se entra con Google o con el correo. */
  pollarKey?: string | null;
  /** Quien ya entró a Rumbo en este navegador. */
  sesion?: SesionAbierta | null;
  /** Con Pollar prendido, si esta entrada se puede sacar también sin cuenta. */
  sinCuenta?: boolean;
}

function Campos({ state, comunidad, ayudaCorreo }: { state: FormState; comunidad: string; ayudaCorreo: string }) {
  const { pending } = useFormStatus();
  const t = useT();
  // Un error vale hasta que la persona toca ese campo o vuelve a mandar: al lado de "Creando tu credencial", parecía que falló.
  const [tocados, setTocados] = useState<{ de: FormState; campos: string[] }>({ de: state, campos: [] });
  const campos = tocados.de === state ? tocados.campos : [];
  const alEscribir = (e: FormEvent<HTMLFieldSetElement>) => {
    const campo = (e.target as HTMLInputElement).name;
    if (!campos.includes(campo)) setTocados({ de: state, campos: [...campos, campo] });
  };
  const error = (campo: string, texto?: string) => (pending || campos.includes(campo) ? undefined : texto);
  return (
    <fieldset disabled={pending} onInput={alEscribir}>
      <Campo id="nombre" name="nombre" etiqueta={t("campo.nombre")} autoComplete="name" maxLength={80} defaultValue={state.values?.name ?? ""} error={error("nombre", state.fields?.name)} />
      <Campo
        id="correo"
        name="correo"
        type="email"
        etiqueta={t("campo.correo")}
        autoComplete="email"
        inputMode="email"
        ayuda={ayudaCorreo}
        defaultValue={state.values?.email ?? ""}
        error={error("correo", state.fields?.email)}
      />
      <Campo id="dieta" name="dieta" etiqueta={t("kit.dieta.campo")} ayuda={t("kit.dieta.ayuda")} maxLength={120} autoComplete="off" />
      {/* Opcional y desmarcada: solo quien la marca entra en la lista de contactos de la comunidad. */}
      <label className="casilla" htmlFor="contacto">
        <input id="contacto" name="contacto" type="checkbox" value="si" defaultChecked={state.values?.contact === true} />
        <span>
          {t("evento.form.contacto", { comunidad })}
          <span className="casilla-ayuda">{t("evento.form.contactoAyuda")}</span>
        </span>
      </label>
    </fieldset>
  );
}

/** La espera o el error, junto al botón: siempre a la vista, también en el celular (como en FormularioConCuenta). */
function Estado({ error }: { error?: string }) {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <div aria-live="polite" className="cuenta-estado">
      {pending ? <Waiting why={t("evento.form.esperando")} /> : error ? <Aviso tono="alerta">{error}</Aviso> : null}
    </div>
  );
}

function Enviar({ label }: { label: string }) {
  const { pending } = useFormStatus();
  const t = useT();
  return (
    <Boton type="submit" grande disabled={pending} aria-busy={pending || undefined}>
      {pending ? t("evento.form.enviando") : label}
    </Boton>
  );
}

export function FormularioInscripcion(props: Props) {
  if (!props.pollarKey) return <FormularioDePrueba {...props} />;
  return (
    <FormularioConCuenta
      {...props}
      pollarKey={props.pollarKey}
      sesion={props.sesion ?? null}
      sinCuenta={props.sinCuenta ? (entrar) => <FormularioDePrueba {...props} entrar={entrar} /> : null}
    />
  );
}

/** El modo de prueba: la cuenta la crea y la guarda el servidor. Con `entrar`, arriba va el ingreso con cuenta. */
function FormularioDePrueba({ action, slug, eventName, when, ticket, paid, monto, comunidad, entrar }: Props & { entrar?: ReactNode }) {
  const t = useT();
  const [state, formAction] = useActionState(action, {} as FormState);

  if (state.existing) return <YaTenias slug={slug} credencial={state.existing} conCuenta={Boolean(entrar)} />;

  return (
    <form action={formAction} className="pantalla form-inscripcion" noValidate>
      <header className="pantalla-cabecera">
        <h1>{paid ? t("evento.form.tituloPago") : t("evento.form.tituloGratis")}</h1>
        <p className="bajada">{t("evento.form.bajada")}</p>
      </header>
      <div className="pantalla-cuerpo">
        <input type="hidden" name="evento" value={slug} />
        <input type="hidden" name="entrada" value={ticket.id} />
        <Tarjeta className="form-resumen">
          <h2>{ticket.name}</h2>
          <span className="entrada-precio">{ticket.price}</span>
          <p>
            {eventName}. {when}.
          </p>
          {ticket.includes && <p>{ticket.includes}</p>}
          {paid && <p>{t("evento.form.pagoNota")}</p>}
        </Tarjeta>
        {entrar}
        <Campos state={state} comunidad={comunidad} ayudaCorreo={entrar ? t("cuenta.form.correoAyuda") : t("evento.form.correoAyuda")} />
        <VolverAlEvento slug={slug} />
      </div>
      <div className="pantalla-accion">
        <Estado error={state.error} />
        <Enviar label={paid ? t("evento.form.confirmarPago", { monto }) : t("evento.form.confirmarGratis")} />
        <p className="nota">{entrar ? t("cuenta.form.sinCuentaNota") : t("cuenta.modoPrueba")}</p>
      </div>
    </form>
  );
}
