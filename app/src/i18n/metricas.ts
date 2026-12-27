import type { AreaDictionary, Lang } from "./types.ts";

export const metricas = {
  es: {
    title: "Rumbo en números", today: "Eventos creados hoy en horario de Bolivia", days: "días", period: "Período",
    comparison: "Cambio frente a los días anteriores", missing: "sin dato", since: "Primera visita registrada",
    signal: "Las visitas son aproximadas. Un celular y una computadora cuentan como dos navegadores. Solo podemos estimarlos por día, no para todo el período.",
    views: "Visitas", browsers: "Navegadores distintos", logins: "Ingresos de organizadores", organizers: "Organizadores nuevos",
    events: "Eventos creados", issued: "Inscripciones", checkedIn: "Entradas por la puerta", raffleEvents: "Eventos con sorteo",
    selfRegistered: "Propias", imported: "Importadas", daily: "Cifras por día", date: "Fecha",
    journey: "Recorrido de los asistentes", step: "Paso", count: "Cantidad", share: "Del paso anterior",
    note: "Comparamos cantidades del mismo período, sin seguir a cada persona. Por eso se puede superar el 100 %.",
    eventViews: "Abrió la página del evento", opened: "Abrió el formulario", completed: "Terminó la inscripción", attended: "Fue al evento",
    finished: "Eventos terminados", download: "Bajar tabla en CSV", event: "Evento", signed: "Inscritos", attendees: "Asistentes",
    ratio: "Asistencia", draft: "Borrador", empty: "No terminó ningún evento en estos días.",
  },
  en: {
    title: "Rumbo in numbers", today: "Events created today in Bolivia time", days: "days", period: "Period",
    comparison: "Change from the previous days", missing: "no data", since: "First recorded visit",
    signal: "Visits are estimates. A phone and a computer count as two browsers. We can only estimate distinct browsers per day, not across the whole period.",
    views: "Visits", browsers: "Distinct browsers", logins: "Organizer sign-ins", organizers: "New organizers",
    events: "Events created", issued: "Registrations", checkedIn: "Door check-ins", raffleEvents: "Events with a raffle",
    selfRegistered: "Self-registered", imported: "Imported", daily: "Daily figures", date: "Date",
    journey: "Attendee journey", step: "Step", count: "Count", share: "Of previous step",
    note: "We compare counts from the same period without tracking individuals. Rates can exceed 100%.",
    eventViews: "Opened the event page", opened: "Opened the form", completed: "Finished registration", attended: "Attended the event",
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
