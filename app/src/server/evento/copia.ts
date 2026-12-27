// Lo que un celular guarda de una credencial para abrirla sin señal y para firmar con ella (lib/credencial-local.ts). Es
// una lista explícita: ni la clave del enlace, ni el correo, ni el QR impreso.
import type { Lang } from "../../i18n/types.ts";
import type { Copia } from "../../lib/credencial-local.ts";
import type { CredentialView } from "./credencial.ts";
import { formatEventWhen, formatEventWhere } from "./fecha.ts";

export function localCopy(view: CredentialView, lang: Lang): Copia {
  const when = formatEventWhen(lang, view.event);
  return {
    lang,
    evento: view.event.name,
    detalle: `${when.date}, ${when.time}. ${formatEventWhere(view.event)}.`,
    live: view.live,
    view: {
      pass: { id: view.pass.id },
      person: { name: view.person.name },
      ticketType: { name: view.ticketType.name },
      kind: view.kind,
      number: view.number,
      total: view.total,
      paid: view.paid,
      checkedIn: view.checkedIn,
      benefits: view.benefits,
    },
  };
}
