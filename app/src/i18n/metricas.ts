// Los textos de /metricas, que solo abre el equipo. El nombre de cada cifra dice lo que cuenta src/server/metricas.ts: si allá cambia la
// cuenta, acá cambia el nombre.
import type { AreaDictionary, Lang } from "./types.ts";

export const metricas = {
  es: {
    title: "Rumbo en números", today: "Eventos creados hoy en horario de Bolivia", days: "días", period: "Período",
    comparison: "Cambio frente a los días anteriores", missing: "sin dato", since: "Las páginas se cuentan desde",
    signal: "Es una cuenta aproximada. Un celular y una computadora son dos navegadores, y cuántos distintos hubo se estima por día, no para todo el período.",
    views: "Páginas abiertas", browsers: "Navegadores distintos", logins: "Ingresos con cuenta", organizers: "Cuentas nuevas", creators: "Crearon su primer evento",
    events: "Eventos creados", issued: "Inscripciones", checkedIn: "Entradas por la puerta", raffleEvents: "Eventos que sortearon un premio",
    selfRegistered: "En la web o en la puerta", imported: "Con una lista", daily: "Cifras por día", date: "Fecha",
    journey: "Recorrido de los asistentes", step: "Paso", count: "Cantidad", share: "Del paso anterior",
    note: "Comparamos cantidades del mismo período, sin seguir a cada persona. Por eso se puede superar el 100 %.",
    eventViews: "Página del evento abierta", opened: "Formulario abierto", completed: "Inscripción terminada",
    finished: "Eventos terminados", download: "Bajar tabla en CSV", event: "Evento", signed: "Inscritos", attendees: "Asistentes",
    ratio: "Asistencia", draft: "Borrador", empty: "No terminó ningún evento en estos días.",
  },
  en: {
    title: "Rumbo in numbers", today: "Events created today in Bolivia time", days: "days", period: "Period",
    comparison: "Change from the previous days", missing: "no data", since: "Pages are counted since",
    signal: "This count is approximate. A phone and a computer are two browsers, and how many distinct ones there were is estimated per day, not across the whole period.",
    views: "Pages opened", browsers: "Distinct browsers", logins: "Sign-ins with an account", organizers: "New accounts", creators: "Created their first event",
    events: "Events created", issued: "Registrations", checkedIn: "Door check-ins", raffleEvents: "Events that raffled a prize",
    selfRegistered: "On the web or at the door", imported: "From a list", daily: "Daily figures", date: "Date",
    journey: "Attendee journey", step: "Step", count: "Count", share: "Of previous step",
    note: "We compare counts from the same period without tracking individuals. Rates can exceed 100%.",
    eventViews: "Event page opened", opened: "Form opened", completed: "Registration finished",
    finished: "Completed events", download: "Download table as CSV", event: "Event", signed: "Sign-ups", attendees: "Attended",
    ratio: "Rate", draft: "Draft", empty: "No events ended during this period.",
  },
} satisfies AreaDictionary;

export function attendanceLabels(lang: Lang) {
  const t = metricas[lang];
  return [t.event, t.signed, t.attendees, t.ratio];
}

export function percent(lang: Lang, ratio: number | null) {
  return ratio === null ? metricas[lang].missing : new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }).format(ratio);
}
