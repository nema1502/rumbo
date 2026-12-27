// El evento de muestra: su página, la guía de la credencial y los botones del escáner para hacer los dos lados con un solo
// aparato. En los demás eventos no sale nada de esto. Las claves llevan el prefijo "muestra." y existen en los dos idiomas en el
// mismo cambio.
import type { AreaDictionary } from "./types.ts";

export const muestra = {
  es: {
    // La página del evento
    "muestra.evento.titulo": "Hackatón de muestra",
    "muestra.evento.nombre": "Acá cualquiera atiende la puerta y ve los nombres: por eso nadie usa el suyo.",
    "muestra.evento.plata": "Los USDC de prueba los ponemos nosotros: no te cuesta nada.",
    "muestra.probalo": "Probalo en el evento",
    "muestra.evento.codigos": "Los códigos de los puestos",
    "muestra.evento.codigosTexto": "Son públicos solo en este evento. Sirven para atender un puesto desde otro celular, en el escáner.",
    "muestra.evento.escaner": "Abrir el escáner",

    // Los pasos de la guía, uno por cada luz del aro: los oye quien no las ve. Antes de hacerlo, y después
    "muestra.puerta.titulo": "Atendé la puerta",
    "muestra.puerta.hecho": "Entraste, una sola vez",
    "muestra.mesa.titulo": "Atendé la mesa: {mesa}",
    "muestra.mesa.hecho": "{mesa}: retirada, una sola vez",
    "muestra.auspicio.titulo": "El auspicio paga por tu visita",
    "muestra.auspicio.hecho": "Tu visita contó: el auspicio paga {monto} USDC de prueba",
    "muestra.voto.titulo": "Votá el premio del público",
    "muestra.voto.hecho": "Votaste",
    "muestra.informe.titulo": "Abrí el informe",
    "muestra.informe.hecho": "Abriste el informe de quien auspicia",

    // El escáner
    "muestra.escaner.puerta": "Ahora atendés vos",
    "muestra.escaner.leer": "Leer la credencial",
    "muestra.escaner.colarse": "Intentá colarte",
    "muestra.escaner.pedirOtra": "Pedir otra vez",
    "muestra.escaner.sigue": "Sigue: {puesto}",
    "muestra.escaner.volver": "Volver a tu credencial",
    "muestra.escaner.anotando": "Anotando",
    "muestra.escaner.ninguna": "Acá no hay ninguna credencial abierta",
    "muestra.escaner.inscribirme": "Inscribirme",
  },
  en: {
    "muestra.evento.titulo": "Sample hackathon",
    "muestra.evento.nombre": "Here anyone can run the door and see the names, so nobody uses their own.",
    "muestra.evento.plata": "We put in the test USDC: it costs you nothing.",
    "muestra.probalo": "Try it in the event",
    "muestra.evento.codigos": "The codes of the stations",
    "muestra.evento.codigosTexto": "They are public only in this event. Use them to run a station from another phone, in the scanner.",
    "muestra.evento.escaner": "Open the scanner",

    "muestra.puerta.titulo": "Run the gate",
    "muestra.puerta.hecho": "You are in, only once",
    "muestra.mesa.titulo": "Run the table: {mesa}",
    "muestra.mesa.hecho": "{mesa}: picked up, only once",
    "muestra.auspicio.titulo": "The sponsor pays for your visit",
    "muestra.auspicio.hecho": "Your visit counted: the sponsor pays {monto} test USDC",
    "muestra.voto.titulo": "Vote for the audience award",
    "muestra.voto.hecho": "You voted",
    "muestra.informe.titulo": "Open the report",
    "muestra.informe.hecho": "You opened the sponsor’s report",

    "muestra.escaner.puerta": "Your turn at the gate",
    "muestra.escaner.leer": "Scan the pass",
    "muestra.escaner.colarse": "Try to sneak in",
    "muestra.escaner.pedirOtra": "Ask for another",
    "muestra.escaner.sigue": "Next: {puesto}",
    "muestra.escaner.volver": "Back to your pass",
    "muestra.escaner.anotando": "Saving",
    "muestra.escaner.ninguna": "No pass is open here",
    "muestra.escaner.inscribirme": "Sign up",
  },
} satisfies AreaDictionary;
