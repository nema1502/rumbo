// El camino de quien asiste, debajo de su QR, y las tapas de los eventos. Las claves llevan el prefijo "mundo.camino." y
// existen en los dos idiomas en el mismo cambio. Lo compartido, en mundo.ts.
import type { AreaDictionary } from "./types.ts";

export const mundoCamino = {
  es: {
    "mundo.camino.titulo": "Tu camino",
    "mundo.camino.avance": "{n} de {total}",
    "mundo.camino.pintada": "Listo: {lugar}.",

    // Cómo está cada parada
    "mundo.camino.estado.next": "Te espera",
    "mundo.camino.estado.done": "Listo",
    "mundo.camino.estado.started": "{n} de {total}",
    "mundo.camino.estado.ready": "Te falta",
    "mundo.camino.estado.idle": "Más adelante",
    "mundo.camino.estado.joined": "Participás",
    "mundo.camino.estado.won": "Ganaste",
    "mundo.camino.estado.over": "Ya pasó",

    // Qué hay en cada una
    "mundo.camino.antes": "Te toca cuando entres.",
    "mundo.camino.gate.antes": "Mostrá tu QR y entrás.",
    "mundo.camino.gate.listo": "Ya entraste.",
    "mundo.camino.gate.cuenta": "Ya entraste, y tu visita cuenta para el auspicio.",
    "mundo.camino.booths.sellos": "Llevás {n} de {total} sellos. Mostrá tu QR en cada stand.",
    "mundo.camino.booths.ver": "Ver los stands",
    "mundo.camino.teams.falta": "Armá tu equipo, o sumate a uno con su código.",
    "mundo.camino.teams.listo": "Estás en {equipo}.",
    "mundo.camino.teams.ver": "Ir a tu equipo",
    "mundo.camino.vote.waiting": "Se abre durante el evento. Cuando pase, aparece acá.",
    "mundo.camino.vote.antes": "Ya está abierta. Votás cuando entres.",
    "mundo.camino.vote.open": "Ya podés votar.",
    "mundo.camino.vote.voted": "Ya votaste.",
    "mundo.camino.vote.elsewhere": "Te anotaste desde otro celular. Votás desde ese.",
    "mundo.camino.vote.closed": "Ya cerró.",
    "mundo.camino.vote.ver": "Ir a votar",
    "mundo.camino.raffle.antes": "Participan quienes entran.",
    "mundo.camino.raffle.adentro": "Participás porque entraste. Si sale tu credencial, lo vas a ver acá.",
    "mundo.camino.raffle.gano": "Salió tu credencial.",

    // La isla de tapa de cada evento, para quien la escucha
    "mundo.camino.tapa.isla": "La isla del evento: {lugares}.",
    "mundo.camino.tapa.persona": "Ya se inscribió una persona.",
    "mundo.camino.tapa.personas": "Ya se inscribieron {n} personas.",
  },
  en: {
    "mundo.camino.titulo": "Your path",
    "mundo.camino.avance": "{n} of {total}",
    "mundo.camino.pintada": "Done: {lugar}.",

    "mundo.camino.estado.next": "Up next",
    "mundo.camino.estado.done": "Done",
    "mundo.camino.estado.started": "{n} of {total}",
    "mundo.camino.estado.ready": "To go",
    "mundo.camino.estado.idle": "Later",
    "mundo.camino.estado.joined": "You're in",
    "mundo.camino.estado.won": "You won",
    "mundo.camino.estado.over": "It's over",

    "mundo.camino.antes": "It's yours once you come in.",
    "mundo.camino.gate.antes": "Show your QR code and come in.",
    "mundo.camino.gate.listo": "You're inside.",
    "mundo.camino.gate.cuenta": "You're inside, and your visit counts for the sponsor.",
    "mundo.camino.booths.sellos": "You have {n} of {total} stamps. Show your QR code at each booth.",
    "mundo.camino.booths.ver": "See the booths",
    "mundo.camino.teams.falta": "Start your team, or join one with its code.",
    "mundo.camino.teams.listo": "You are in {equipo}.",
    "mundo.camino.teams.ver": "Go to your team",
    "mundo.camino.vote.waiting": "It opens during the event. You will see it here.",
    "mundo.camino.vote.antes": "It is open. You can vote once you come in.",
    "mundo.camino.vote.open": "You can vote now.",
    "mundo.camino.vote.voted": "You voted.",
    "mundo.camino.vote.elsewhere": "You signed up on another phone. Vote from that one.",
    "mundo.camino.vote.closed": "It is closed now.",
    "mundo.camino.vote.ver": "Go vote",
    "mundo.camino.raffle.antes": "Everyone who comes in takes part.",
    "mundo.camino.raffle.adentro": "You are in because you came. If your pass is drawn, you will see it here.",
    "mundo.camino.raffle.gano": "Your pass was drawn.",

    "mundo.camino.tapa.isla": "The event's island: {lugares}.",
    "mundo.camino.tapa.persona": "One person has registered.",
    "mundo.camino.tapa.personas": "{n} people have registered.",
  },
} satisfies AreaDictionary;
