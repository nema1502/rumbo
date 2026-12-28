import { z } from "zod";
import { isEmailShaped } from "../../lib/correo.ts";
import { getMailer } from "../mailer.ts";
import { pollarPerson } from "../pollar-persona.ts";
import { getRepo } from "../repo.ts";

// La cuenta no guarda idioma. Un solo aviso en los dos idiomas, sin datos de asistentes.
const motivos = {
  dieta: ["los datos de dieta", "dietary information"],
  datos: ["los datos personales sujetos al plazo de conservación", "personal data subject to the retention period"],
  solicitud: ["los datos incluidos en una solicitud de borrado", "the data covered by a deletion request"],
} as const;
const fechaUTC = z.iso.datetime();

/** Solo un envío confirmado cuenta. Hasta que #60 implemente Resend, el resultado real es false. */
export async function avisarRetencion(eventId: string, etapa: keyof typeof motivos, fecha: string, titularEsperado?: string): Promise<boolean> {
  try {
    if (!fechaUTC.safeParse(fecha).success || !Object.hasOwn(motivos, etapa)) return false;
    const correo = getMailer();
    // DevMailer también devuelve «sent», pero solo escribe un archivo.
    if (correo.kind !== "resend") return false;

    const repo = getRepo();
    const evento = await repo.getEventById(eventId);
    if (!evento?.organizerId || (titularEsperado !== undefined && titularEsperado !== evento.organizerId)) return false;
    const titular = await repo.getOrganizerById(evento.organizerId);
    if (!titular) return false;
    const persona = await pollarPerson(titular.publicKey);
    if (persona.kind !== "confirmed" || !isEmailShaped(persona.email) || /[\p{Cc}\p{Cf},;<>]/u.test(persona.email)) return false;

    const [es, en] = motivos[etapa];
    const resultado = await correo.send({
      to: persona.email,
      subject: "Rumbo: aviso de borrado de datos / Data deletion notice",
      text: [
        `Evento / Event: ${evento.slug}`,
        `Rumbo borrará ${es} a partir de ${fecha} (UTC). Si necesitás la planilla, bajala antes desde el panel.`,
        `Rumbo will delete ${en} no earlier than ${fecha} (UTC). If you need the data, download the spreadsheet from the dashboard before then.`,
      ].join("\n\n"),
    });
    return resultado?.outcome === "sent" && typeof resultado.id === "string" && resultado.id.trim() !== "";
  } catch {
    // Un error del proveedor puede incluir el destinatario. No registrar ni propagar.
    return false;
  }
}
