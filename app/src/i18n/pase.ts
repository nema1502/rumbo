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
    "pase.boton.table": "Abrir la mesa",
    "pase.boton.vote": "Votar",
    "pase.boton.report": "Ver el informe",

    // Lo que pagó el auspicio porque vino, al lado de la moneda
    "pase.moneda": "USDC de prueba",
    "pase.moneda.aria": "El auspicio pagó {monto} USDC de prueba porque viniste. Ver el auspicio.",

    // El final: la credencial encendida, y la imagen que se comparte. Quien la manda habla en primera persona
    "pase.fin": "Hiciste los dos lados.",
    "pase.armar": "Armar el mío",
    "pase.compartir": "Compartir",
    "pase.conmigo": "Conmigo somos",
    "pase.imagen": "La imagen para compartir. No lleva tu QR.",
    "pase.guardarImagen": "Guardar la imagen",
    "pase.cerrar": "Cerrar",

    // El QR, siempre a un toque
    "pase.verQr": "Mostrar mi QR",
    "pase.verIsla": "Cruzar a la isla",

    // La hoja que asoma debajo de la escena
    "pase.hoja.guardar": "Abrila sin señal",
    "pase.hoja.guardada": "Lista",
    "pase.hoja.imprimir": "Imprimila",
    "pase.hoja.codigo": "Para un escáner sin cámara",
    "pase.hoja.comprobar": "Comprobalo vos",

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
    "pase.boton.table": "Open the table",
    "pase.boton.vote": "Vote",
    "pase.boton.report": "See the report",

    "pase.moneda": "test USDC",
    "pase.moneda.aria": "The sponsor paid {monto} test USDC because you came. See the sponsorship.",

    "pase.fin": "You played both sides.",
    "pase.armar": "Build yours",
    "pase.compartir": "Share",
    "pase.conmigo": "With me, we’re",
    "pase.imagen": "The image to share. Your QR code is not in it.",
    "pase.guardarImagen": "Save the image",
    "pase.cerrar": "Close",

    "pase.verQr": "Show my QR code",
    "pase.verIsla": "Cross to the island",

    "pase.hoja.guardar": "Open it offline",
    "pase.hoja.guardada": "Ready",
    "pase.hoja.imprimir": "Print it",
    "pase.hoja.codigo": "For a scanner without a camera",
    "pase.hoja.comprobar": "Check it yourself",

    "pase.pasos": "Your steps",
    "pase.aviso.entraste": "You are in. With you, we are {n}.",
    "pase.aviso.adentro": "You are in.",
    "pase.luz.on": "Done",
    "pase.luz.next": "Now",
    "pase.luz.off": "Later",
  },
} satisfies AreaDictionary;
