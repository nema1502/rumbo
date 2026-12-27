// El stand cobra: la caja del stand, la pantalla de quien paga, su comprobante, y lo que ven quien organiza y quien
// auspicia. Toda pantalla con un monto dice que son dólares de prueba. Las claves llevan el prefijo "cobros." y existen en
// los dos idiomas en el mismo cambio.
import type { AreaDictionary } from "./types.ts";

export const cobros = {
  es: {
    "cobros.linea": "{n} {nombre}",
    "cobros.suelto": "Monto suelto",

    // La planilla que baja el stand
    "cobros.planilla.dia": "día",
    "cobros.planilla.hora": "hora",
    "cobros.planilla.que": "qué se llevó",
    "cobros.planilla.monto": "dólares de prueba",
    "cobros.planilla.comprobante": "comprobante",
  },
  en: {
    "cobros.linea": "{n} {nombre}",
    "cobros.suelto": "Other amount",

    // The spreadsheet the booth downloads
    "cobros.planilla.dia": "day",
    "cobros.planilla.hora": "time",
    "cobros.planilla.que": "what they took",
    "cobros.planilla.monto": "test dollars",
    "cobros.planilla.comprobante": "receipt",
  },
} satisfies AreaDictionary;
