// La escena de la credencial: la noche, la llegada, el día y el final (components/pass). Pocas palabras y grandes: lo que se
// puede mostrar no se explica. Las claves llevan el prefijo "pase." y existen en los dos idiomas en el mismo cambio.
import type { AreaDictionary } from "./types.ts";

export const pase = {
  es: {
    // Cuántas personas hay, antes y después de entrar
    "pase.adentro": "Ya hay {n}",
    "pase.yaHay": "Ya hay",
    "pase.somos": "Con vos somos",
    "pase.primera": "Abriste la puerta",

    // El único botón, o lo que se hace en la puerta de un evento de verdad
    "pase.puerta": "Mostrala en la puerta",
    "pase.boton.door": "Abrir la puerta",
    "pase.boton.table": "Retirar mi {mesa}",
    "pase.boton.sponsor": "Ver el auspicio",
    "pase.boton.vote": "Votar",
    "pase.boton.report": "Ver el informe",

    // Lo que pagó el auspicio porque vino, al lado de la moneda
    "pase.moneda": "El auspicio pagó por vos",
    // Debajo del número, apenas la red confirma la entrada: abre la transacción
    "pase.enStellar": "En Stellar",
    "pase.enStellar.aria": "Tu entrada quedó en Stellar. Ver la transacción.",
    "pase.moneda.aria": "El auspicio pagó {monto} USDC de prueba porque viniste. Ver el auspicio.",

    // El final: la credencial encendida, y la historia que se comparte. Quien la manda habla en primera persona
    "pase.fin": "Un QR.\nTodo el evento.",
    "pase.armar": "Armar el mío",
    "pase.compartir": "Compartir",
    "pase.conmigo": "Conmigo somos",
    "pase.imagen": "Tu historia para compartir. No lleva tu QR.",
    "pase.imagen.error": "No se pudo armar la imagen.",
    "pase.guardar": "Guardar",
    "pase.espera": "Un momento",
    "pase.video": "Se está armando el video. La imagen ya se puede compartir.",
    "pase.cerrar": "Cerrar",
    // Las fichas para cambiarle el acabado: a la vista no dicen nada, esto lo lee el lector de pantalla
    "pase.acabado": "Acabado de tu credencial",
    "pase.acabado.black": "Negra",
    "pase.acabado.color": "Del color del evento",
    "pase.acabado.chrome": "De cromo",

    // Las doce de fin de año en la mano, y el afiche que queda (pass/midnight). «Llegamos 15» y «Ensayo» son los de la pared
    "pase.anio.arriba": "Levantalo",
    "pase.anio.en": "en",
    "pase.anio.real": "Basada en una noche real",
    "pase.anio.afiche": "Tu afiche de esta noche. No lleva tu QR.",

    // El QR, siempre a un toque
    "pase.verQr": "Mostrar mi QR",
    "pase.verIsla": "Cruzar a la isla",

    // La hoja que asoma debajo de la escena
    "pase.hoja.guardar": "Abrila sin señal",
    "pase.hoja.senal": "Sin señal",
    "pase.hoja.whatsapp": "A mi WhatsApp",
    "pase.hoja.imprimir": "Imprimir",
    "pase.hoja.certificado": "Certificado",
    "pase.hoja.comprobar": "Comprobalo vos",

    // Lo que la persona se manda a su propio chat, para no perder la credencial
    "pase.whatsapp": "Mi credencial para {evento}. Es personal: quien tiene este enlace la abre.\n{enlace}",

    // Lo que se escucha cuando pasa algo
    "pase.pasos": "Tus pasos",
    "pase.aviso.entraste": "Entraste. Con vos somos {n}.",
    "pase.aviso.adentro": "Entraste.",
    "pase.luz.on": "Listo",
    "pase.luz.next": "Ahora",
    "pase.luz.off": "Después",
  },
  en: {
    "pase.adentro": "{n} inside",
    "pase.yaHay": "Already in",
    "pase.somos": "With you, we’re",
    "pase.primera": "You opened the gate",

    "pase.puerta": "Show it at the gate",
    "pase.boton.door": "Open the gate",
    "pase.boton.table": "Get your {mesa}",
    "pase.boton.sponsor": "See the sponsor",
    "pase.boton.vote": "Vote",
    "pase.boton.report": "See the report",

    "pase.moneda": "The sponsor paid for you",
    "pase.enStellar": "On Stellar",
    "pase.enStellar.aria": "Your check-in is on Stellar. See the transaction.",
    "pase.moneda.aria": "The sponsor paid {monto} test USDC because you came. See the sponsorship.",

    "pase.fin": "One QR.\nThe whole event.",
    "pase.armar": "Build yours",
    "pase.compartir": "Share",
    "pase.conmigo": "With me, we’re",
    "pase.imagen": "Your story to share. Your QR code is not in it.",
    "pase.imagen.error": "The image could not be made.",
    "pase.guardar": "Save",
    "pase.espera": "One moment",
    "pase.video": "The video is being made. You can share the image already.",
    "pase.cerrar": "Close",
    "pase.acabado": "Finish of your pass",
    "pase.acabado.black": "Black",
    "pase.acabado.color": "In the event color",
    "pase.acabado.chrome": "Chrome",

    "pase.anio.arriba": "Hold it up",
    "pase.anio.en": "in",
    "pase.anio.real": "Based on a true night",
    "pase.anio.afiche": "Your poster of tonight. Your QR code is not in it.",

    "pase.verQr": "Show my QR code",
    "pase.verIsla": "Cross to the island",

    "pase.hoja.guardar": "Open it offline",
    "pase.hoja.senal": "Offline",
    "pase.hoja.whatsapp": "To my WhatsApp",
    "pase.hoja.imprimir": "Print",
    "pase.hoja.certificado": "Certificate",
    "pase.hoja.comprobar": "Check it yourself",

    "pase.whatsapp": "My pass for {evento}. It is personal: whoever has this link can open it.\n{enlace}",

    "pase.pasos": "Your steps",
    "pase.aviso.entraste": "You are in. With you, we are {n}.",
    "pase.aviso.adentro": "You are in.",
    "pase.luz.on": "Done",
    "pase.luz.next": "Now",
    "pase.luz.off": "Later",
  },
} satisfies AreaDictionary;
