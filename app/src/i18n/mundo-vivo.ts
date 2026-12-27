// La isla el día del evento: la pantalla en vivo, los avisos de lo que va pasando y "El día otra vez". Las claves llevan
// el prefijo "mundo.vivo." y existen en los dos idiomas en el mismo cambio. Lo compartido, en mundo.ts.
//
// La pared se mira desde el fondo de la sala: quieta no pasa de veinte palabras, y cada número está una sola vez. Lo demás que
// hay acá lo escucha quien usa un lector de pantalla. Lo cuida tests/mundo-textos.test.mjs.
import type { AreaDictionary } from "./types.ts";

export const mundoVivo = {
  es: {
    "mundo.vivo.isla": "La isla de {evento}. Cada figura es una persona: adentro, quienes ya entraron, y en el borde, quienes todavía no llegaron.",

    // El número, que es lo que se lee de lejos
    "mundo.vivo.adentro": "adentro",
    "mundo.vivo.de": "de {n}",
    "mundo.vivo.enVivo": "En vivo",
    "mundo.vivo.entregas": "También se entregó",
    "mundo.vivo.mas": "Y {n} más",
    "mundo.vivo.cruza": "Cruzá el puente",
    "mundo.vivo.qr": "Código para abrir con la cámara del celular: {que}",

    // El auspicio
    "mundo.vivo.auspicio": "Auspicio",
    "mundo.vivo.auspicio.puso": "Puso",
    "mundo.vivo.auspicio.pago": "Pagó",
    "mundo.vivo.auspicio.vuelve": "Vuelve",
    "mundo.vivo.auspicio.volvio": "Volvió",
    "mundo.vivo.auspicio.prueba": "De prueba",

    // La votación
    "mundo.vivo.voto": "La votación",
    "mundo.vivo.voto.credencial": "En tu credencial",
    "mundo.vivo.voto.abierta": "¡A votar!",
    "mundo.vivo.voto.secretos": "votos secretos",
    "mundo.vivo.voto.gano": "Ganó",
    "mundo.vivo.voto.empate": "Empate",
    "mundo.vivo.voto.votos": "{nombre}: {n} votos",
    "mundo.vivo.voto.comprobar": "Comprobalo",

    // Cómo terminó
    "mundo.vivo.vinieron": "vinieron",
    "mundo.vivo.vino": "vino",
    "mundo.vivo.final.auspicio": "pagó el auspicio",
    "mundo.vivo.final.gano": "ganó",
    "mundo.vivo.final.empate": "empataron",
    "mundo.vivo.final.premio": "ganó el sorteo",
    "mundo.vivo.credencial": "Credencial",

    // La cinta: lo que pasa una sola vez, y cada tanto lo que el número no cuenta
    "mundo.vivo.cinta.nadie": "La puerta está abierta",
    "mundo.vivo.cinta.hito": "¡Ya son {n}!",
    "mundo.vivo.cinta.counted": "Entró alguien: el auspicio paga {monto}",
    "mundo.vivo.cinta.voteOpened": "Se abrió la votación",
    "mundo.vivo.cinta.voteClosed": "Se cerró la votación",
    "mundo.vivo.cinta.raffleLocked": "Lista cerrada: participan {n}",
    "mundo.vivo.cinta.sponsorClosed": "Cerró el auspicio: vuelven {monto}",
    "mundo.vivo.cinta.volvio": "Volvió la señal",
    // Lo que se dice en voz alta y no se escribe: ya está en la isla
    "mundo.vivo.cinta.adentro": "{n} adentro, de {total}.",
    "mundo.vivo.cinta.handed": "{nombre}: {n}.",
    "mundo.vivo.cinta.stamp": "Sellos de la ruta de stands: {n}.",
    "mundo.vivo.cinta.voted": "{n} votos.",
    "mundo.vivo.cinta.raffleWinner": "El premio es para la credencial {n}.",
    "mundo.vivo.cinta.ended": "El evento terminó. Vinieron {n}, de {total}.",
    "mundo.vivo.cinta.dia": "Así fue el día, con sus horas de verdad.",

    // Los botones y lo que pasa con la conexión
    "mundo.vivo.opciones": "Opciones de la pantalla",
    "mundo.vivo.cifras": "Las cifras",
    "mundo.vivo.sorteo": "El sorteo",
    "mundo.vivo.proyector": "Proyector",
    "mundo.vivo.completa": "Pantalla completa",
    "mundo.vivo.salirCompleta": "Salir de pantalla completa",
    "mundo.vivo.panel": "Panel",
    "mundo.vivo.cerrar": "Cerrar",
    "mundo.vivo.sinSenal": "Sin señal desde las {hora}",
    "mundo.vivo.reintenta": "Se conecta sola",

    // El día otra vez
    "mundo.vivo.dia": "El día otra vez",
    "mundo.vivo.dia.cargando": "Buscando las horas del día",
    "mundo.vivo.dia.error": "No se pudieron traer las horas del día. Probá de nuevo.",
    "mundo.vivo.dia.momento": "Momento del día",
    "mundo.vivo.dia.seguir": "Seguir",
    "mundo.vivo.dia.pausar": "Pausar",
    "mundo.vivo.dia.deNuevo": "Verlo otra vez",
    "mundo.vivo.dia.salir": "Volver al vivo",
    "mundo.vivo.dia.doors": "Puertas",
    "mundo.vivo.dia.food": "Comida",
    "mundo.vivo.dia.vote": "Votación",
    "mundo.vivo.dia.raffle": "Sorteo",
    "mundo.vivo.dia.end": "Cierre",

    // La isla mientras se publica
    "mundo.vivo.publicar.cerrada": "La isla de {evento}, con la puerta cerrada hasta que abra la inscripción.",
    "mundo.vivo.publicar.abierta": "La isla de {evento}, con la puerta abierta: ya se pueden inscribir.",
    "mundo.vivo.publicar.lista": "{nombre}: lista",
    "mundo.vivo.publicar.ahora": "{nombre}: se está preparando",
    "mundo.vivo.publicar.falta": "{nombre}: falta",
  },
  en: {
    "mundo.vivo.isla": "The island of {evento}. Each figure is one person: inside, those who came in, and on the rim, those who haven't arrived yet.",

    "mundo.vivo.adentro": "inside",
    "mundo.vivo.de": "of {n}",
    "mundo.vivo.enVivo": "Live",
    "mundo.vivo.entregas": "Also handed out",
    "mundo.vivo.mas": "And {n} more",
    "mundo.vivo.cruza": "Cross the bridge",
    "mundo.vivo.qr": "Code to open with your phone's camera: {que}",

    "mundo.vivo.auspicio": "Sponsor",
    "mundo.vivo.auspicio.puso": "Put in",
    "mundo.vivo.auspicio.pago": "Paid",
    "mundo.vivo.auspicio.vuelve": "Back",
    "mundo.vivo.auspicio.volvio": "Back",
    "mundo.vivo.auspicio.prueba": "Test money",

    "mundo.vivo.voto": "The vote",
    "mundo.vivo.voto.credencial": "On your pass",
    "mundo.vivo.voto.abierta": "Vote now!",
    "mundo.vivo.voto.secretos": "secret votes",
    "mundo.vivo.voto.gano": "Winner",
    "mundo.vivo.voto.empate": "Tie",
    "mundo.vivo.voto.votos": "{nombre}: {n} votes",
    "mundo.vivo.voto.comprobar": "Check it",

    "mundo.vivo.vinieron": "came",
    "mundo.vivo.vino": "came",
    "mundo.vivo.final.auspicio": "paid by the sponsor",
    "mundo.vivo.final.gano": "won",
    "mundo.vivo.final.empate": "tied",
    "mundo.vivo.final.premio": "won the raffle",
    "mundo.vivo.credencial": "Pass",

    "mundo.vivo.cinta.nadie": "The gate is open",
    "mundo.vivo.cinta.hito": "{n} already!",
    "mundo.vivo.cinta.counted": "Someone came in: the sponsor pays {monto}",
    "mundo.vivo.cinta.voteOpened": "The vote is open",
    "mundo.vivo.cinta.voteClosed": "The vote is closed",
    "mundo.vivo.cinta.raffleLocked": "List locked: {n} take part",
    "mundo.vivo.cinta.sponsorClosed": "Sponsorship closed: {monto} go back",
    "mundo.vivo.cinta.volvio": "The signal is back",
    "mundo.vivo.cinta.adentro": "{n} inside, of {total}.",
    "mundo.vivo.cinta.handed": "{nombre}: {n}.",
    "mundo.vivo.cinta.stamp": "Stamps on the booth route: {n}.",
    "mundo.vivo.cinta.voted": "{n} votes.",
    "mundo.vivo.cinta.raffleWinner": "The prize goes to pass {n}.",
    "mundo.vivo.cinta.ended": "The event is over. {n} came, of {total}.",
    "mundo.vivo.cinta.dia": "This is how the day went, at its real times.",

    "mundo.vivo.opciones": "Screen options",
    "mundo.vivo.cifras": "The numbers",
    "mundo.vivo.sorteo": "The raffle",
    "mundo.vivo.proyector": "Projector",
    "mundo.vivo.completa": "Full screen",
    "mundo.vivo.salirCompleta": "Leave full screen",
    "mundo.vivo.panel": "Panel",
    "mundo.vivo.cerrar": "Close",
    "mundo.vivo.sinSenal": "No signal since {hora}",
    "mundo.vivo.reintenta": "It reconnects by itself",

    "mundo.vivo.dia": "Replay the day",
    "mundo.vivo.dia.cargando": "Getting the times of the day",
    "mundo.vivo.dia.error": "The times of the day didn't load. Try again.",
    "mundo.vivo.dia.momento": "Moment of the day",
    "mundo.vivo.dia.seguir": "Play",
    "mundo.vivo.dia.pausar": "Pause",
    "mundo.vivo.dia.deNuevo": "Watch it again",
    "mundo.vivo.dia.salir": "Back to live",
    "mundo.vivo.dia.doors": "Doors",
    "mundo.vivo.dia.food": "Food",
    "mundo.vivo.dia.vote": "Vote",
    "mundo.vivo.dia.raffle": "Raffle",
    "mundo.vivo.dia.end": "Close",

    "mundo.vivo.publicar.cerrada": "The island of {evento}, with its gate closed until sign-ups open.",
    "mundo.vivo.publicar.abierta": "The island of {evento}, with its gate open: people can sign up.",
    "mundo.vivo.publicar.lista": "{nombre}: ready",
    "mundo.vivo.publicar.ahora": "{nombre}: being set up",
    "mundo.vivo.publicar.falta": "{nombre}: to do",
  },
} satisfies AreaDictionary;
