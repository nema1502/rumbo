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
  /** Los servicios que ven algo solo si están prendidos en este servidor. */
  cloudflare: string;
  resend: string;
  /** El dato que se ve sin abrirla. */
  noLimit: string;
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
        "Si armás tu personaje, cómo es: la piel, el pelo, la ropa, y si lleva anteojos o silla de ruedas. Queda en tu credencial y, si tenés, en tu cuenta.",
        "Si no te anotaste vos, te sumó quien organiza, con su lista o en la puerta.",
        "Si comprás en un stand, qué fue y cuánto salió, con una marca en lugar de tu nombre. Con esa marca volvés a abrir tu comprobante.",
        "De quien organiza, su cuenta, su nombre y lo que carga de su evento.",
      ],
      seen: [
        "Quién más lo ve",
        "La puerta y las mesas ven también tu equipo y qué credencial tenés. Si una mesa entrega varias comidas, ve qué retirás en esa mesa. Cuando la puerta te busca por tu nombre, ve tu correo casi todo tapado: a***@e***.com. Quien organiza puede abrir cualquier puesto.",
        "La puerta ve también el personaje que armaste. En la pantalla del evento entra sin tu nombre, pero quien lo conozca te puede reconocer. Si no querés que salga, volvé al de tu nombre.",
        "El stand al que le digas que sí recibe tu nombre y tu correo, y puede anotar algo de vos y ponerte una calificación. Si te arrepentís, todo eso sale de su lista, pero no de lo que ya bajó.",
        "Cuando comprás, el stand ve qué vendió y no a quién. Quien organiza ve cuánto vendió cada uno, y tampoco a quién.",
        "Tu equipo ve tu nombre de pila y la inicial de tu apellido. Tu nombre de pila también puede salir en la pantalla del evento, y eso se cambia desde tu credencial.",
        "Quien tenga tu certificado ve tu nombre, cuándo entraste y tu entrada en Stellar. Ahí está tu cuenta, y con ella tus otros eventos.",
        "Quienes hacemos Rumbo podemos ver todo lo que se guarda.",
      ],
      profile: [
        "Tu perfil público",
        "Empieza apagado. Si lo publicás, cualquiera con el enlace ve tu personaje y el nombre, la línea y la comunidad que escribas. Elegís una por una las insignias y los eventos que organizás, con la cantidad de personas que entraron.",
        "La prueba de una insignia une tu nombre con tu cuenta en Stellar, y por ella se puede ver a qué otros eventos fuiste, también los que no marcaste.",
        "Podés apagar el perfil cuando quieras en Mi cuenta. Eso no borra el registro público ni las copias que otros hayan guardado.",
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
        "Tu idioma, tu sesión, el personaje y el acabado que elegiste, y una copia cifrada de tu credencial, para abrirla sin señal.",
        "Si votás, también el secreto de tu voto, hasta que se cuenta. Quien lo tenga puede ver qué elegiste.",
        "Tu navegador guarda la fecha de tu última visita para saber si volvés. No nos manda esa fecha.",
      ],
      time: ["Por cuánto tiempo", "Todavía no hay un plazo: tus datos no se borran solos, tampoco al dar de baja tu credencial. Falta decidirlo, y también cómo pedir que los borremos."],
    },
    cloudflare: "Cuando te anotás, Cloudflare ve tu conexión para comprobar que sos una persona.",
    resend: "Cuando te mandamos un correo, sale por Resend, que ve tu nombre, tu correo, a qué evento vas y el enlace a tu credencial.",
    noLimit: "Sin plazo",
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
        "If you make your character, what it looks like: skin, hair, clothes, and whether it has glasses or a wheelchair. It stays on your pass and, if you have one, in your account.",
        "If you didn't register yourself, the organizer added you, from their own list or at the gate.",
        "If you buy at a booth, what it was and how much it cost, with a mark instead of your name. That mark is how you open your receipt again.",
        "From organizers: their account, their name and what they add to their event.",
      ],
      seen: [
        "Who else sees it",
        "The gate and the tables also see your team and which pass you have. If a table serves several meals, it sees what you pick up at that table. When the gate looks you up by name, it sees your email with most of it hidden: a***@e***.com. The organizer can open any station.",
        "The gate also sees the character you made. On the event's screen it walks in without your name, but someone who knows it can recognize you. If you don't want it there, go back to the one from your name.",
        "A booth you say yes to gets your name and your email, and can write a note about you and rate you. If you change your mind, all of that leaves its list, but not what it already downloaded.",
        "When you buy, the booth sees what it sold and not to whom. The organizer sees how much each one sold, and not to whom either.",
        "Your team sees your first name and the initial of your last name. Your first name can also show on the event's screen, and you change that from your pass.",
        "Whoever has your certificate sees your name, when you came in and your check-in on Stellar. It shows your account, and with it your other events.",
        "The people who make Rumbo can see everything it keeps.",
      ],
      profile: [
        "Your public profile",
        "It starts off. If you publish it, anyone with the link can see your character and the name, short bio and community you enter. You choose each badge and each event you organize, including how many people checked in.",
        "Proof of a badge ties your name to your Stellar account, and that account can show which other events you went to, also the ones you didn't pick.",
        "Turn your profile off anytime in My account. This does not erase the public record or copies others have saved.",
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
        "Your language, your session, the character and the finish you picked, and an encrypted copy of your pass, to open it without a signal.",
        "If you vote, also the secret of your vote, until it is counted. Whoever has it can see what you chose.",
        "Your browser keeps the date of your last visit to tell if you're coming back. It doesn't send us that date.",
      ],
      time: ["For how long", "There is no limit yet: your data does not erase itself, not even when your pass is revoked. We still have to decide that, and also how to ask us to erase it."],
    },
    cloudflare: "When you sign up, Cloudflare sees your connection to check that you’re human.",
    resend: "When we email you, it goes out through Resend, which sees your name, your email, which event you're going to and the link to your pass.",
    noLimit: "No limit yet",
    task: "Follow that task on GitHub",
    write: "A question? Message us",
    updated: "Up to date on {fecha}.",
  },
};
