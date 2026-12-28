// Qué le llega a cada quien de una persona que va a un evento. Es la única tabla: con ella se dibuja /privacidad, y
// tests/privacidad.test.mjs la compara con lo que el servidor manda de verdad a cada lugar.

export type Known = "name" | "email" | "diet" | "account";

export const WHO_SEES = {
  /** Su panel y las listas que baja. */
  organizer: ["name", "email"],
  /** El celular de la puerta, y el de una mesa que sirve comida. */
  gate: ["name"],
  food: ["name", "diet"],
  /** Un stand, mientras no le digan que sí. */
  booth: [],
  /** Lo que queda en Stellar, que lo lee cualquiera. */
  record: ["account"],
} as const satisfies Record<string, readonly Known[]>;

export type Viewer = keyof typeof WHO_SEES;
export const VIEWERS = Object.keys(WHO_SEES) as Viewer[];

/** Alguien inventado, para mostrarlo. Su cuenta tampoco es de nadie. */
export const SOMEONE = { name: "Lía Salar", email: "lia@example.com", account: "GDLU…7K2Q" };
