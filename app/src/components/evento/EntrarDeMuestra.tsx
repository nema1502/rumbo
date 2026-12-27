"use client";
// Inscribirse en el evento de muestra sin escribir nada: el nombre viene inventado y se cambia con un toque, se elige la entrada
// tocándola, y un botón lleva derecho a la credencial, donde empieza la guía.
import { useActionState, useState } from "react";
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { Waiting } from "@/components/marca/Waiting.tsx";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { passHref } from "@/lib/credencial-prestada.ts";
import { SAMPLE_NAMES, sampleEmail, sampleName } from "@/lib/nombres-muestra.ts";
import { useLastPass } from "./VolverACredencial.tsx";

export interface EntradaDeMuestra {
  id: string;
  name: string;
  /** Ya formateado: "Gratis" o "10 USDC de prueba". */
  price: string;
  includes: string | null;
  /** El texto del botón con esta entrada elegida. */
  action: string;
  free: boolean;
}

interface Props {
  eventId: string;
  slug: string;
  tickets: EntradaDeMuestra[];
  /** Con qué nombre se empieza: lo elige el servidor, así la página no cambia al terminar de cargar. */
  start: number;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
}

export function EntrarDeMuestra({ eventId, slug, tickets, start, action }: Props) {
  const t = useT();
  const anterior = useLastPass(eventId);
  const [n, setN] = useState(start);
  const [elegida, setElegida] = useState(tickets[0]!);
  const [state, inscribir, esperando] = useActionState(async (prev: FormState, form: FormData) => {
    form.set("correo", sampleEmail(sampleName(n)));
    return action(prev, form);
  }, {} as FormState);
  return (
    <form action={inscribir} className="tarjeta tarjeta-alzada entrar-muestra">
      <h2>{t("muestra.evento.titulo")}</h2>
      <p>{t("muestra.evento.texto")}</p>
      {anterior && (
        <a className="boton boton-secundario" href={passHref(anterior)}>
          {t("muestra.volverA", { nombre: anterior.name })}
        </a>
      )}
      <input type="hidden" name="evento" value={slug} />
      <input type="hidden" name="entrada" value={elegida.id} />
      <input type="hidden" name="nombre" value={sampleName(n)} />
      <div className="muestra-nombre">
        <span className="chico">{t("muestra.evento.entras")}</span>
        <strong key={n} aria-live="polite">
          {sampleName(n)}
        </strong>
        <button type="button" className="boton boton-secundario boton-chico" disabled={esperando} onClick={() => setN((n + 1) % SAMPLE_NAMES)}>
          {t("muestra.evento.otro")}
        </button>
      </div>
      {tickets.length > 1 && (
        <fieldset className="muestra-entradas" disabled={esperando}>
          <legend className="oculto-visual">{t("evento.entradas")}</legend>
          {tickets.map((ticket) => (
            <label key={ticket.id}>
              <input type="radio" name="cual" className="oculto-visual" checked={ticket.id === elegida.id} onChange={() => setElegida(ticket)} />
              <span className="entrada-nombre">{ticket.name}</span>
              <span className={ticket.free ? "entrada-precio entrada-precio-gratis" : "entrada-precio"}>{ticket.price}</span>
              {ticket.includes && <span className="chico">{ticket.includes}</span>}
            </label>
          ))}
        </fieldset>
      )}
      {!elegida.free && <p className="chico">{t("muestra.evento.plata")}</p>}
      {state.error && !esperando && <Aviso tono="alerta">{state.error}</Aviso>}
      <div className="espera-zona" role="status">
        {esperando && <Waiting why={t("evento.form.esperando")} />}
      </div>
      <Boton type="submit" grande disabled={esperando}>
        {esperando ? t("evento.form.enviando") : elegida.action}
      </Boton>
      {!esperando && <p className="chico apagado">{t("muestra.evento.nombre")}</p>}
    </form>
  );
}
