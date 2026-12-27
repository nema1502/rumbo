// Las escenas (components/aura) y la entrada a un evento (components/entry): su página, el personaje de muestra y la espera. Una
// pantalla no lleva más de veinte palabras: lo que hay que explicar va detrás de un "?".
import type { AreaDictionary } from "./types.ts";

export const aura = {
  es: {
    "aura.menu": "Idioma, tema e ingreso",
    "aura.espera": "Preparando tu lugar",

    "aura.evento.ahora": "Ahora",
    "aura.evento.sumarme": "Sumarme",
    "aura.evento.enEquipo": "En equipo",

    "aura.muestra.entrar": "Entrar",
    "aura.muestra.otro": "Darme otro personaje",
    "aura.muestra.verdad": "Nombre inventado. Plata de prueba.",
    "aura.muestra.inventate": "Inventate un nombre. Plata de prueba.",
    "aura.muestra.porque": "¿Por qué inventado?",
    "aura.muestra.volver": "Volver a {nombre}",
  },
  en: {
    "aura.menu": "Language, theme and sign in",
    "aura.espera": "Saving your spot",

    "aura.evento.ahora": "On now",
    "aura.evento.sumarme": "Join",
    "aura.evento.enEquipo": "As a team",

    "aura.muestra.entrar": "Walk in",
    "aura.muestra.otro": "Give me another character",
    "aura.muestra.verdad": "Made-up name. Test money.",
    "aura.muestra.inventate": "Make up a name. Test money.",
    "aura.muestra.porque": "Why made up?",
    "aura.muestra.volver": "Back to {nombre}",
  },
} satisfies AreaDictionary;
