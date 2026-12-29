// Los textos de /privacidad. No van en los diccionarios de la app, que viajan a todas las pantallas: estos se mandan solo ahí.
// Cuentan lo que el código hace hoy. Si cambia qué se guarda, quién lo ve o con qué servicios se trabaja, cambian con él, y también
// la fecha, que está en la página.
import type { ViewerText } from "../components/privacy/WhoSees.tsx";
import type { Viewer } from "../components/privacy/who-sees.ts";
import type { Lang } from "./types.ts";

/** Lo que se abre en la hoja: un título y sus frases. */
type Part = "profile" | "keeps" | "seen" | "record" | "partners" | "phone" | "time";

interface PrivacyText {
  question: string;
  viewers: Record<Viewer, ViewerText>;
  parts: Record<Part, readonly [title: string, ...lines: string[]]>;
  /** El dato que se ve sin abrirla. */
  cloudflare: string;
  deadlines: string;
  task: string;
  write: string;
  updated: string;
}

export const privacidad: Record<Lang, PrivacyText> = {
  es: {
    question: "¿Quién ve qué?",
    viewers: {
      organizer: { who: "Quien organiza", sees: "Quien organiza ve", line: "Y a qué hora entraste." },
      gate: { who: "Puerta", sees: "La puerta ve", line: "Y si ya entraste." },
      food: { who: "Comida", sees: "La mesa de comida ve" },
      booth: { who: "Stand", sees: "Un stand ve", instead: "Una visita", line: "Quién sos, solo si querés." },
      record: { who: "Cualquiera", sees: "Cualquiera ve", line: "Tu cuenta, sin tu nombre. No la podemos borrar." },
    },
    parts: {
      keeps: [
        "Qué guarda Rumbo",
        "Tu nombre, tu correo y tu entrada. Si nos lo contás, tu equipo, lo que no comés y si la comunidad te puede escribir. Y lo que hacés en el evento: a qué hora entrás, qué retirás y qué stands visitás.",
        "Si no te anotaste vos, te sumó quien organiza, con su lista o en la puerta.",
        "Si comprás en un stand, qué fue y cuánto salió, con una marca en lugar de tu nombre. Con esa marca volvés a abrir tu comprobante.",
        "De quien organiza, su cuenta, su nombre y lo que carga de su evento.",
      ],
      seen: [
        "Quién más lo ve",
        "La puerta y las mesas ven también tu equipo y qué credencial tenés. Si una mesa entrega varias comidas, ve qué retirás en esa mesa. Quien organiza puede abrir cualquier puesto.",
        "El stand al que le digas que sí recibe tu nombre y tu correo. Si te arrepentís salen de su lista, pero no de lo que ya bajó.",
        "Cuando comprás, el stand ve qué vendió y no a quién. Quien organiza ve cuánto vendió cada uno, y tampoco a quién.",
        "Tu equipo ve tu nombre de pila. También puede salir en la pantalla del evento, y eso se cambia desde tu credencial.",
        "Quien tenga tu certificado puede comprobar que fuiste.",
        "Quienes hacemos Rumbo podemos ver todo lo que se guarda.",
      ],
      profile: [
        "Tu perfil público",
        "Empieza apagado. Si lo publicás, cualquiera con el enlace ve el nombre, la línea y la comunidad que escribas. Elegís una por una las insignias y los eventos que organizás, con la cantidad de personas que entraron.",
        "La prueba de una insignia puede vincular tu nombre con tu cuenta en Stellar. Podés apagar el perfil cuando quieras en Mi cuenta. Eso no borra el registro público ni las copias que otros hayan guardado.",
        "No mostramos tu correo, tu dieta, qué votaste ni los eventos donde solo se entra por lista.",
      ],
      record: [
        "Qué queda a la vista",
        "Stellar es un registro público: cualquiera lo puede leer, y ni vos ni Rumbo lo pueden borrar. Quedan tu cuenta, tu entrada, lo que retiraste, tu insignia y en qué votaciones te anotaste. Nunca tu nombre ni tu correo.",
        "Tu voto se cuenta sin decir de quién es. Pero quien sepa cuál es tu cuenta puede ver a qué eventos fuiste. Si te llevás la insignia a otra cuenta tuya, esa también queda a la vista.",
        "Lo que pagás en los stands sale de otra cuenta, que tu credencial usa solo para eso. Cualquiera ve cuánto fue y a qué stand, sin saber de quién es.",
      ],
      partners: [
        "Con quién trabajamos",
        "La app corre en Vercel, que ve tu conexión, y los datos están en Supabase. Pollar te deja entrar con Google o con tu correo, y guarda la llave de tu cuenta. Si te anotaste sin cuenta, la guarda Rumbo.",
        "Rumbo anota tu conexión un rato, para frenar a quien abusa. Cuando votás, tu celular también le habla a Stellar, que la ve.",
        "Si vos o quien organiza mandan tu credencial por WhatsApp, WhatsApp recibe ese mensaje, con tu nombre y tu enlace. Rumbo no guarda ningún teléfono.",
        "Contamos visitas sin saber quién sos. Solo guardamos los totales de cada día. No mostramos publicidad.",
      ],
      phone: [
        "Qué queda en tu celular",
        "Tu idioma, tu sesión y una copia cifrada de tu credencial, para abrirla sin señal.",
        "Tu navegador guarda la fecha de tu última visita para saber si volvés. No nos manda esa fecha.",
      ],
      time: [
        "Por cuánto tiempo",
        "El borrado automático está apagado por defecto. Cuando está activo, contamos desde el fin del evento. A los 7 días borramos lo que no comés. A los 90 días borramos tu nombre, tu correo y el contacto que compartiste con los stands.",
        "Con eso se va también la marca de lo que compraste. Al stand le queda la venta, tu comprobante ya no se abre, y con esa credencial no se compra más.",
        "Si aceptaste que la comunidad te escriba, guardamos tu nombre y tu correo hasta que pidas salir. Eso no cambia los plazos para la comida ni para los stands.",
        "En cualquier momento podés pedirle a quien organiza que borremos tus datos antes. Con el borrado activo podemos atenderlo incluso antes de que termine el evento.",
        "Antes de borrar, esperamos al menos 24 horas desde que se confirma el envío del aviso a quien organiza para que pueda bajar su planilla.",
        "Tu certificado sigue siendo válido sin tu nombre. Solo lo mostramos si elegís conservarlo. Podés pedirle a quien organiza que lo deje o lo quite, aunque no quieras que la comunidad te escriba.",
        "Para que no te vuelvan a anotar al cargar la misma lista, queda una marca solo para ese evento. Permite reconocer tu correo si vuelve a aparecer en una lista, sin guardarlo en la marca.",
        "El borrado no cambia los números del evento, tus datos de otros eventos, el registro público ni los archivos que alguien ya bajó.",
      ],
    },
    cloudflare: "Cuando te anotás, Cloudflare ve tu conexión para comprobar que sos una persona.",
    deadlines: "Si se activa: 7 y 90 días",
    task: "Seguir esa tarea en GitHub",
    write: "¿Una pregunta? Escribinos",
    updated: "Al día el {fecha}.",
  },
  en: {
    question: "Who sees what?",
    viewers: {
      organizer: { who: "Organizer", sees: "The organizer sees", line: "And when you came in." },
      gate: { who: "Gate", sees: "The gate sees", line: "And if you're already in." },
      food: { who: "Food", sees: "The food table sees" },
      booth: { who: "Booth", sees: "A booth sees", instead: "One visit", line: "Who you are, only if you want." },
      record: { who: "Anyone", sees: "Anyone sees", line: "Your account, not your name. We can't erase it." },
    },
    parts: {
      keeps: [
        "What Rumbo keeps",
        "Your name, your email and your ticket. If you tell us, your team, what you don't eat and whether the community can email you. And what you do at the event: when you come in, what you pick up and which booths you visit.",
        "If you didn't register yourself, the organizer added you, from their own list or at the gate.",
        "If you buy at a booth, what it was and how much it cost, with a mark instead of your name. That mark is how you open your receipt again.",
        "From organizers: their account, their name and what they add to their event.",
      ],
      seen: [
        "Who else sees it",
        "The gate and the tables also see your team and which pass you have. If a table serves several meals, it sees what you pick up at that table. The organizer can open any station.",
        "A booth you say yes to gets your name and your email. If you change your mind they leave its list, but not what it already downloaded.",
        "When you buy, the booth sees what it sold and not to whom. The organizer sees how much each one sold, and not to whom either.",
        "Your team sees your first name. It can also show on the event's screen, and you change that from your pass.",
        "Whoever has your certificate can check that you were there.",
        "The people who make Rumbo can see everything it keeps.",
      ],
      profile: [
        "Your public profile",
        "It starts off. If you publish it, anyone with the link can see the name, short bio and community you enter. You choose each badge and each event you organize, including how many people checked in.",
        "Proof of a badge can link your name to your Stellar account. Turn your profile off anytime in My account. This does not erase the public record or copies others have saved.",
        "We never show your email, diet, how you voted or events open only to people on a list.",
      ],
      record: [
        "What stays in sight",
        "Stellar is a public record: anyone can read it, and neither you nor Rumbo can erase it. It has your account, your check-in, what you picked up, your badge and which votes you joined. Never your name or your email.",
        "Your vote counts without saying whose it is. But whoever knows which account is yours can see which events you went to. If you take the badge to another account of yours, that one is in sight too.",
        "What you pay at the booths comes from another account, that your pass uses only for that. Anyone can see how much it was and to which booth, but not whose it is.",
      ],
      partners: [
        "Who we work with",
        "The app runs on Vercel, which sees your connection, and the data is on Supabase. Pollar lets you sign in with Google or with your email, and keeps the key to your account. If you registered without an account, Rumbo keeps it.",
        "Rumbo writes down your connection for a while, to stop abuse. When you vote, your phone also talks to Stellar, which sees it too.",
        "If you or the organizer send your pass on WhatsApp, WhatsApp gets that message, with your name and your link. Rumbo doesn't keep any phone number.",
        "We count visits without knowing who you are. We only keep daily totals. We don't show ads.",
      ],
      phone: [
        "What stays on your phone",
        "Your language, your session and an encrypted copy of your pass, to open it without a signal.",
        "Your browser keeps the date of your last visit to tell if you're coming back. It doesn't send us that date.",
      ],
      time: [
        "For how long",
        "Automatic deletion is off by default. When it's on, we count from the end of the event. After 7 days we erase what you don't eat. After 90 days we erase your name, your email and the contact details you shared with booths.",
        "The mark on what you bought goes with them. The booth keeps the sale, your receipt no longer opens, and that pass can't buy anymore.",
        "If you let the community email you, we keep your name and email until you ask to leave. That doesn't extend the time we keep food or booth details.",
        "You can ask for early deletion at any time through the organizer. When deletion is enabled we can process it even before the event ends.",
        "Before erasing anything, we wait at least 24 hours after we confirm we sent the notice to the organizer so they can download their spreadsheet.",
        "Your certificate stays valid without your name. We only show your name if you choose to keep it. Ask the organizer to keep or hide it, whether or not you want community emails.",
        "To avoid signing you up again from the same list, we keep a marker just for that event. It lets us recognize your email if it appears on another list without storing it in the marker.",
        "Deletion doesn't change event totals, your data from other events, the public record or files anyone already downloaded.",
      ],
    },
    cloudflare: "When you sign up, Cloudflare sees your connection to check that you’re human.",
    deadlines: "If enabled: 7 and 90 days",
    task: "Follow that task on GitHub",
    write: "A question? Message us",
    updated: "Up to date on {fecha}.",
  },
};
