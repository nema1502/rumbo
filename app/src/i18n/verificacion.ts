// La página pública que verifica un certificado de asistencia (/v/<pase>?c=<código>): si esa persona
// entró al evento, cuándo, y el enlace a su entrada en el registro público. Lo técnico va plegado.
// Las claves llevan el prefijo "verificacion." y existen en los dos idiomas en el mismo cambio.
import type { AreaDictionary } from "./types.ts";

export const verificacion = {
  es: {
    "verificacion.titulo": "Asistencia verificada",
    "verificacion.nombre": "Nombre en el certificado",
    "verificacion.nombreAyuda": "El nombre tiene que ser el mismo que dice el certificado que tenés en la mano.",
    "verificacion.organiza": "Organiza {comunidad}",
    "verificacion.ver": "Ver la entrada en el registro público",
    "verificacion.confirmando": "Su anotación pública se está confirmando. Volvé en un rato.",
    "verificacion.reinicio": "El registro público se reinició. Rumbo guardó la entrada.",
    "verificacion.reinicioTexto":
      "La puerta del evento anotó esta entrada en Stellar, en un registro público de prueba que cada tanto se reinicia. Desde el último reinicio ya no aparece allí. Esta es la copia que guardó Rumbo.",
    "verificacion.recibo": "Registro n.º {numero}, {fecha}. Resultado de la operación: {resultado}.",
    "verificacion.aceptada": "aceptada",
    "verificacion.fallida": "fallida",
    "verificacion.como": "Cómo se comprueba",
    "verificacion.comoTexto":
      "La puerta del evento anotó esta entrada en Stellar, un registro público, una sola vez por persona. El enlace abre esa anotación en stellar.expert, un explorador que no depende de Rumbo ni de quien organiza. Ahí no hay nombres ni correos: el nombre está solo en el certificado y en esta página.",
    "verificacion.noHay.titulo": "No hay registro de entrada",
    "verificacion.noHay.texto": "Este enlace no corresponde a ninguna entrada registrada. Revisá que esté completo, tal como aparece en el certificado.",
    "verificacion.volver": "Ir al inicio",

    // El certificado que se abre desde la credencial: dice lo mismo que el PDF (informes/textos.json)
    "verificacion.certificado.sobre": "Certificado de asistencia",
    "verificacion.certificado.certifica": "{comunidad} certifica que",
    "verificacion.certificado.rol.attendee": "asistió a",
    "verificacion.certificado.rol.speaker": "dio una charla en",
    "verificacion.certificado.rol.mentor": "participó como parte del equipo de mentoría de",
    "verificacion.certificado.rol.judge": "integró el jurado de",
    "verificacion.certificado.rol.volunteer": "participó como parte del equipo de voluntariado de",
    "verificacion.certificado.rol.organizer": "formó parte del equipo organizador de",
    "verificacion.certificado.rol.sponsor": "participó como auspiciante de",
    "verificacion.certificado.cuando": "el {dia}, en {lugar}.",
    "verificacion.certificado.verificar": "Verificá este certificado",
    "verificacion.certificado.verificar.texto": "Escaneá el código o abrí el enlace: la entrada quedó registrada en Stellar, sin datos personales.",
  },
  en: {
    "verificacion.titulo": "Verified attendance",
    "verificacion.nombre": "Name on the certificate",
    "verificacion.nombreAyuda": "The name has to be the same as on the certificate in your hands.",
    "verificacion.organiza": "By {comunidad}",
    "verificacion.ver": "View the check-in on the public record",
    "verificacion.confirmando": "Its public entry is being confirmed. Come back soon.",
    "verificacion.reinicio": "The public record was reset. Rumbo kept the check-in.",
    "verificacion.reinicioTexto":
      "The event's gate recorded this check-in on Stellar, in a public test record that is reset from time to time. Since the last reset it no longer appears there. This is the copy Rumbo saved.",
    "verificacion.recibo": "Record no. {numero}, {fecha}. Operation result: {resultado}.",
    "verificacion.aceptada": "accepted",
    "verificacion.fallida": "failed",
    "verificacion.como": "How it is checked",
    "verificacion.comoTexto":
      "The event's gate recorded this check-in on Stellar, a public record, once per person. The link opens that entry on stellar.expert, an explorer that does not depend on Rumbo or the organizer. There are no names or emails there: the name is only on the certificate and on this page.",
    "verificacion.noHay.titulo": "No check-in on record",
    "verificacion.noHay.texto": "This link does not match any recorded check-in. Check that it is complete, exactly as it appears on the certificate.",
    "verificacion.volver": "Go home",

    "verificacion.certificado.sobre": "Certificate of attendance",
    "verificacion.certificado.certifica": "{comunidad} certifies that",
    "verificacion.certificado.rol.attendee": "attended",
    "verificacion.certificado.rol.speaker": "gave a talk at",
    "verificacion.certificado.rol.mentor": "took part as a mentor at",
    "verificacion.certificado.rol.judge": "served as a judge at",
    "verificacion.certificado.rol.volunteer": "took part as a volunteer at",
    "verificacion.certificado.rol.organizer": "helped organize",
    "verificacion.certificado.rol.sponsor": "sponsored",
    "verificacion.certificado.cuando": "on {dia}, at {lugar}.",
    "verificacion.certificado.verificar": "Verify this certificate",
    "verificacion.certificado.verificar.texto": "Scan the code or open the link: the check-in was recorded on Stellar, with no personal data.",
  },
} satisfies AreaDictionary;
