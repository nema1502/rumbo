// La pantalla en vivo para quien organiza: las cifras, el sorteo y el enlace del proyector. Lo que ve la sala está en
// mundo-vivo.ts. Las claves llevan el prefijo "vivo." y existen en los dos idiomas en el mismo cambio.
import type { AreaDictionary } from "./types.ts";

export const vivo = {
  es: {
    "vivo.enlace": "Pantalla en vivo",
    "vivo.titulo": "Pantalla en vivo",
    "vivo.sesionVencida": "La sesión venció. Volvé a entrar al panel.",
    "vivo.entraron": "Entraron",

    "vivo.ruta.titulo": "Ruta de stands",
    "vivo.ruta.avance": "{n} de {meta}",
    "vivo.ruta.completaron": "{n} completas",
    "vivo.anonimo": "Anónimo",

    "vivo.sorteo.participan": "participan",
    "vivo.sorteo.participa1": "participa",
    "vivo.sorteo.todos": "Incluir al equipo",
    "vivo.sorteo.cerrar": "Cerrar la lista",
    "vivo.sorteo.cerrada": "Cerrada a las {hora}",
    "vivo.sorteo.abrir": "Abrirla de nuevo",
    "vivo.sorteo.exportar": "Bajar la lista",
    "vivo.sorteo.csv": "Como planilla",
    "vivo.sorteo.como": "Cómo se comprueba",
    "vivo.sorteo.nota":
      "Participa quien entró. Al cerrarla, quien entre después ya no suma: la lista que se ve es la que se sortea. Lleva solo códigos de credencial, sin nombres ni correos, y una huella para comprobar que es la misma.",
    "vivo.sorteo.huella": "Huella",
    "vivo.sorteo.ganador": "Ya se anotó un ganador. La lista no se puede cambiar.",
    "vivo.sorteo.error": "No se pudo cambiar la lista. Probá de nuevo.",

    "vivo.proyector.ayuda": "Abrilo en la otra computadora.",
    "vivo.proyector.copiar": "Copiar el enlace",
    "vivo.proyector.copiado": "Copiado",
    "vivo.proyector.copiarAria": "Copiar el enlace para el proyector",
    "vivo.proyector.cambiar": "Cambiarlo",
    "vivo.proyector.confirmarCambiar": "¿Cambiar el enlace del proyector? El de ahora deja de servir en el acto.",
    "vivo.proyector.vencido": "Este enlace ya no sirve. Pedile el nuevo a quien organiza.",
    "vivo.proyector.error": "No se pudo cambiar el enlace. Probá de nuevo.",
  },
  en: {
    "vivo.enlace": "Live screen",
    "vivo.titulo": "Live screen",
    "vivo.sesionVencida": "Your session expired. Enter the panel again.",
    "vivo.entraron": "Came in",

    "vivo.ruta.titulo": "Booth route",
    "vivo.ruta.avance": "{n} of {meta}",
    "vivo.ruta.completaron": "{n} finished",
    "vivo.anonimo": "Anonymous",

    "vivo.sorteo.participan": "take part",
    "vivo.sorteo.participa1": "takes part",
    "vivo.sorteo.todos": "Include the crew",
    "vivo.sorteo.cerrar": "Lock the list",
    "vivo.sorteo.cerrada": "Locked at {hora}",
    "vivo.sorteo.abrir": "Open it again",
    "vivo.sorteo.exportar": "Download the list",
    "vivo.sorteo.csv": "As a spreadsheet",
    "vivo.sorteo.como": "How to check it",
    "vivo.sorteo.nota":
      "Whoever came in takes part. Once it's locked, people who come in later don't count: the list you see is the one raffled. It has only pass codes, no names or emails, and a fingerprint to check it's the same one.",
    "vivo.sorteo.huella": "Fingerprint",
    "vivo.sorteo.ganador": "A winner has already been recorded. The list can’t be changed.",
    "vivo.sorteo.error": "The list couldn't be changed. Try again.",

    "vivo.proyector.ayuda": "Open it on the other computer.",
    "vivo.proyector.copiar": "Copy the link",
    "vivo.proyector.copiado": "Copied",
    "vivo.proyector.copiarAria": "Copy the projector link",
    "vivo.proyector.cambiar": "Change it",
    "vivo.proyector.confirmarCambiar": "Change the projector link? The current one stops working right away.",
    "vivo.proyector.vencido": "This link no longer works. Ask the organizer for the new one.",
    "vivo.proyector.error": "The link couldn't be changed. Try again.",
  },
} satisfies AreaDictionary;
