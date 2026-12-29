// El juego de /auspiciar: cualquiera pone 5 USDC de prueba desde su celular y ve adónde va cada moneda. Son cinco escenas con un gesto
// cada una, y no más de veinte palabras a la vista. Las claves llevan el prefijo "auspiciar." y existen en los dos idiomas en el mismo
// cambio.
import type { AreaDictionary } from "./types.ts";

export const auspiciar = {
  es: {
    "auspiciar.titulo": "Auspiciá un evento",
    "auspiciar.prueba": "Plata de prueba",
    "auspiciar.frasco": "Quedan {n} monedas en el frasco",
    "auspiciar.organiza": "Quien organiza",

    // 1. Poner
    "auspiciar.poner.titulo": "Esta vez pagás vos.",
    "auspiciar.poner.texto": "Auspiciás vos: una moneda por persona.",
    "auspiciar.poner.boton": "Poner {n} USDC",
    "auspiciar.poner.sinGuardar": "No cierres esta pestaña.",
    "auspiciar.guardando.titulo": "Solo tu celular lo abre.",
    "auspiciar.guardando.key": "Tu llave",
    "auspiciar.guardando.scanner": "Tu lector",
    "auspiciar.guardando.money": "Tu plata",
    "auspiciar.guardando.lento": "Stellar tiene mucha gente ahora.",

    // 2. Leer
    "auspiciar.leer.titulo": "Llegó {nombre}.",
    "auspiciar.leer.texto": "Leé su QR y sale una moneda.",
    "auspiciar.leer.boton": "Leer",
    "auspiciar.leer.hecho": "Pagaste por {nombre}.",

    // 3. La trampa
    "auspiciar.trampa.titulo": "Alguien que no vino.",
    "auspiciar.trampa.texto": "Quien organiza quiere una moneda más.",
    "auspiciar.trampa.boton": "Que pruebe",
    "auspiciar.trampa.probando": "Está probando",
    "auspiciar.trampa.no": "No",
    "auspiciar.trampa.porque": "Tu celular no la leyó.",
    "auspiciar.trampa.ver": "Stellar contestó {n}: no conoce ese celular",
    "auspiciar.trampa.seguir": "Terminar",

    // 4. Lo que vuelve
    "auspiciar.vuelve.titulo": "Lo que sobra es tuyo.",
    "auspiciar.vuelve.espera": "Volviendo a tu celular",
    "auspiciar.vuelve.listo": "Volvieron {n} USDC.",

    // 5. El final
    "auspiciar.fin.pagaste": "Pagaste por",
    "auspiciar.fin.personas": "personas",
    "auspiciar.fin.persona": "persona",
    "auspiciar.fin.pago": "Pagaste",
    "auspiciar.fin.volvio": "Te volvió",
    "auspiciar.fin.gente": "Gente inventada.",
    "auspiciar.fin.otra": "Jugar otra vez",

    // Abajo: cada cosa en el registro público
    "auspiciar.ver.titulo": "Miralo en Stellar",
    "auspiciar.ver.texto": "Es un registro público. Cada cosa que hiciste quedó ahí.",
    "auspiciar.ver.deposito": "Tu plata entró al frasco",
    "auspiciar.ver.persona": "Vino {nombre}",
    "auspiciar.ver.rechazo": "Quisieron sumar a {nombre}",
    "auspiciar.ver.rechazo.porque": "Ahí vas a leer “Successful”, porque Stellar contestó. Lo que contestó es {n}: la puerta no conoce el celular que la leyó. Por quienes vinieron contestó 0.",
    "auspiciar.ver.pago": "Quien organiza cobró {n} USDC",
    "auspiciar.ver.vuelta": "Te volvió lo que sobraba",
    "auspiciar.ver.pozo": "La página de tu auspicio",
    "auspiciar.ver.probado": "Lo que acabás de probar",
    "auspiciar.ver.probado.llave": "Tu llave nació en este celular y no salió de acá.",
    "auspiciar.ver.probado.trampa": "Sin tu celular, ni quien organiza ni Rumbo pueden sumar a nadie.",
    "auspiciar.ver.creer": "Lo que todavía hay que creernos",
    "auspiciar.ver.creer.pagina": "Esta página la sirve Rumbo: confiás en que hace lo que muestra. El código es abierto.",
    "auspiciar.ver.creer.gente": "La gente es inventada y la plata es de prueba.",
    "auspiciar.ver.detalle": "Cómo funciona, en inglés",

    // Cuando algo no se puede
    "auspiciar.falla.offline.titulo": "Te quedaste sin señal.",
    "auspiciar.falla.offline.texto": "Tu plata sigue donde la dejaste.",
    "auspiciar.falla.slow.titulo": "Stellar está tardando.",
    "auspiciar.falla.slow.texto": "No se perdió nada: seguís desde acá.",
    "auspiciar.falla.full.titulo": "Por hoy, hasta acá.",
    "auspiciar.falla.full.texto": "Se terminó la plata de prueba. Mañana hay más.",
    "auspiciar.falla.over.titulo": "Este juego ya cerró.",
    "auspiciar.falla.over.texto": "Mientras vuelve, entrá a un evento.",
    "auspiciar.falla.changed.titulo": "Tu celular no firmó.",
    "auspiciar.falla.changed.texto": "Lo que llegó no era lo que ves. Empezá de nuevo.",
    "auspiciar.falla.seguir": "Seguir",
    "auspiciar.falla.empezar": "Empezar de nuevo",
    "auspiciar.falla.muestra": "Ir a la muestra",

    // Las puertas para llegar
    "auspiciar.puerta": "Ahora pagá vos",
  },
  en: {
    "auspiciar.titulo": "Sponsor an event",
    "auspiciar.prueba": "Test money",
    "auspiciar.frasco": "{n} coins left in the jar",
    "auspiciar.organiza": "Organizer",

    "auspiciar.poner.titulo": "This time, you pay.",
    "auspiciar.poner.texto": "You are the sponsor: one coin per person.",
    "auspiciar.poner.boton": "Put in {n} USDC",
    "auspiciar.poner.sinGuardar": "Keep this tab open.",
    "auspiciar.guardando.titulo": "Only your phone opens it.",
    "auspiciar.guardando.key": "Your key",
    "auspiciar.guardando.scanner": "Your scanner",
    "auspiciar.guardando.money": "Your money",
    "auspiciar.guardando.lento": "Stellar is busy right now.",

    "auspiciar.leer.titulo": "{nombre} is here.",
    "auspiciar.leer.texto": "Scan their QR and one coin goes.",
    "auspiciar.leer.boton": "Scan",
    "auspiciar.leer.hecho": "You paid for {nombre}.",

    "auspiciar.trampa.titulo": "This one never came.",
    "auspiciar.trampa.texto": "The organizer wants one more coin.",
    "auspiciar.trampa.boton": "Let them try",
    "auspiciar.trampa.probando": "They are trying",
    "auspiciar.trampa.no": "No",
    "auspiciar.trampa.porque": "Your phone never scanned them.",
    "auspiciar.trampa.ver": "Stellar answered {n}: unknown phone",
    "auspiciar.trampa.seguir": "Finish",

    "auspiciar.vuelve.titulo": "What’s left is yours.",
    "auspiciar.vuelve.espera": "On its way back to your phone",
    "auspiciar.vuelve.listo": "{n} USDC came back.",

    "auspiciar.fin.pagaste": "You paid for",
    "auspiciar.fin.personas": "people",
    "auspiciar.fin.persona": "person",
    "auspiciar.fin.pago": "You paid",
    "auspiciar.fin.volvio": "Came back",
    "auspiciar.fin.gente": "Made-up people.",
    "auspiciar.fin.otra": "Play again",

    "auspiciar.ver.titulo": "See it on Stellar",
    "auspiciar.ver.texto": "It is a public record. Everything you did is there.",
    "auspiciar.ver.deposito": "Your money went into the jar",
    "auspiciar.ver.persona": "{nombre} came",
    "auspiciar.ver.rechazo": "They tried to add {nombre}",
    "auspiciar.ver.rechazo.porque": "That page says Successful, because Stellar did answer. The answer is {n}: the gate does not know the phone that read them. For the people who came, it is 0.",
    "auspiciar.ver.pago": "The organizer got paid {n} USDC",
    "auspiciar.ver.vuelta": "What was left came back",
    "auspiciar.ver.pozo": "The page of your sponsorship",
    "auspiciar.ver.probado": "What you just proved",
    "auspiciar.ver.probado.llave": "Your key was born on this phone and never left it.",
    "auspiciar.ver.probado.trampa": "Without your phone, neither the organizer nor Rumbo can add anyone.",
    "auspiciar.ver.creer": "What you still have to trust",
    "auspiciar.ver.creer.pagina": "Rumbo serves this page: you trust it to do what it shows. The code is open.",
    "auspiciar.ver.creer.gente": "The people are made up, and it is test money.",
    "auspiciar.ver.detalle": "How it works, in detail",

    "auspiciar.falla.offline.titulo": "You are offline.",
    "auspiciar.falla.offline.texto": "Your money is where you left it.",
    "auspiciar.falla.slow.titulo": "Stellar is taking a while.",
    "auspiciar.falla.slow.texto": "Nothing was lost: you pick up from here.",
    "auspiciar.falla.full.titulo": "That’s all for today.",
    "auspiciar.falla.full.texto": "The test money ran out. There is more tomorrow.",
    "auspiciar.falla.over.titulo": "This game is closed.",
    "auspiciar.falla.over.texto": "Until it is back, walk into an event.",
    "auspiciar.falla.changed.titulo": "Your phone did not sign.",
    "auspiciar.falla.changed.texto": "What came was not what you see. Start over.",
    "auspiciar.falla.seguir": "Keep going",
    "auspiciar.falla.empezar": "Start over",
    "auspiciar.falla.muestra": "Go to the sample",

    "auspiciar.puerta": "Now you pay",
  },
} satisfies AreaDictionary;
