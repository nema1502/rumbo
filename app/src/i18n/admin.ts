// Los textos de la página del panel que no son del panel en sí: el enlace a la guía para quien organiza
// (docs/guia, un archivo por idioma). La página los lee con su idioma; las claves llevan el prefijo "admin.".
import type { AreaDictionary } from "./types.ts";

export const admin = {
  es: {
    "admin.guia": "Guía para organizar tu evento",
    "admin.guia.url": "https://github.com/nema1502/rumbo/blob/main/docs/guia/organizar.md",
  },
  en: {
    "admin.guia": "Guide to running your event",
    "admin.guia.url": "https://github.com/nema1502/rumbo/blob/main/docs/guia/organize.md",
  },
} satisfies AreaDictionary;
