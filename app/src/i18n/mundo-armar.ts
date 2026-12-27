// Armar la isla de un evento: elegir el tipo, tocar los lugares, vestirla y publicar. Las claves llevan el prefijo
// "mundo.armar." y existen en los dos idiomas en el mismo cambio. Lo que comparte con las otras pantallas, en mundo.ts.
import type { AreaDictionary } from "./types.ts";

export const mundoArmar = {
  es: {
    // Los nombres que se proponen para cada tipo de evento (nameKeys, en src/world/templates.ts)
    "mundo.nombre.hackaton.1": "Hackatón {ciudad}",
    "mundo.nombre.hackaton.2": "Dos días para crear",
    "mundo.nombre.hackaton.3": "De la idea a la demo",
    "mundo.nombre.meetup.1": "Meetup {ciudad}",
    "mundo.nombre.meetup.2": "Noche de comunidad",
    "mundo.nombre.meetup.3": "Charlas y algo rico",
    "mundo.nombre.taller.1": "Taller {ciudad}",
    "mundo.nombre.taller.2": "Manos a la obra",
    "mundo.nombre.taller.3": "Aprender haciendo",
    "mundo.nombre.devfest.1": "DevFest {ciudad}",
    "mundo.nombre.devfest.2": "Un día de charlas",
    "mundo.nombre.devfest.3": "La comunidad se encuentra",
    "mundo.nombre.build-with-ai.1": "Build with AI {ciudad}",
    "mundo.nombre.build-with-ai.2": "Un día para construir",
    "mundo.nombre.build-with-ai.3": "Probar, romper, aprender",
    "mundo.nombre.iwd.1": "Día de la Mujer {ciudad}",
    "mundo.nombre.iwd.2": "Ellas construyen",
    "mundo.nombre.iwd.3": "Tecnología con todas",
  },
  en: {
    "mundo.nombre.hackaton.1": "{ciudad} Hackathon",
    "mundo.nombre.hackaton.2": "Two days to build",
    "mundo.nombre.hackaton.3": "From idea to demo",
    "mundo.nombre.meetup.1": "{ciudad} Meetup",
    "mundo.nombre.meetup.2": "Community night",
    "mundo.nombre.meetup.3": "Talks and good snacks",
    "mundo.nombre.taller.1": "{ciudad} Workshop",
    "mundo.nombre.taller.2": "Hands on",
    "mundo.nombre.taller.3": "Learn by doing",
    "mundo.nombre.devfest.1": "DevFest {ciudad}",
    "mundo.nombre.devfest.2": "A day of talks",
    "mundo.nombre.devfest.3": "The community meets",
    "mundo.nombre.build-with-ai.1": "Build with AI {ciudad}",
    "mundo.nombre.build-with-ai.2": "A day to build",
    "mundo.nombre.build-with-ai.3": "Try, break, learn",
    "mundo.nombre.iwd.1": "Women's Day {ciudad}",
    "mundo.nombre.iwd.2": "Built by her",
    "mundo.nombre.iwd.3": "Tech for all of us",
  },
} satisfies AreaDictionary;
