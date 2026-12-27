// Lo que dice el evento que crea pnpm day. El nombre avisa que es de muestra: la lista de eventos y el informe no muestran la
// descripción. Cada mesa va con la clave de su canje en la plantilla: qué entrega y dónde.
export const DAY_TEXT = {
  en: {
    name: "Sample hackathon: a whole day",
    description:
      "A sample event with invented people, to see a whole day of a hackathon. A script does what their phones would do, at the time it happens. Every registration, entry, coffee, lunch, T-shirt and vote is a transaction on the Stellar test network, with test money.",
    place: "Santa Cruz de la Sierra",
    organizer: "The community",
    tables: { "breakfast-1": ["Morning coffee", "Coffee table"], "lunch-1": ["Lunch", "Lunch table"], merch: ["T-shirt", "T-shirt table"], sponsorCoffee: ["Afternoon coffee", "Sponsor's coffee"] },
    question: "Which project wins the audience award?",
  },
  es: {
    name: "Hackatón de muestra: un día entero",
    description:
      "Un evento de muestra con gente inventada, para ver un día entero de una hackatón. Un guion hace lo que harían sus celulares, a la hora en que pasa. Cada inscripción, entrada, café, almuerzo, polera y voto es una transacción en la red de prueba de Stellar, con plata de prueba.",
    place: "Santa Cruz de la Sierra",
    organizer: "La comunidad",
    tables: { "breakfast-1": ["Café de la mañana", "Mesa del café"], "lunch-1": ["Almuerzo", "Mesa del almuerzo"], merch: ["Polera", "Mesa de las poleras"], sponsorCoffee: ["Café de la tarde", "Café del auspiciante"] },
    question: "¿Qué proyecto se lleva el premio del público?",
  },
};
