// Mandar una credencial por WhatsApp: se abre con el mensaje escrito, y a quién mandárselo se elige ahí. Rumbo no pide ni guarda ningún
// teléfono. El mensaje lleva el enlace personal, que abre la credencial entera: sale solo cuando alguien toca.
import { hasShareSheet } from "./share-sheet.ts";

/** WhatsApp con ese texto. Tocado como un enlace, en un celular abre la app. */
export const whatsappHref = (text: string): string => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Salió, la persona se arrepintió, o el navegador no dejó abrir nada: entonces hace falta que alguien toque ese enlace. */
export type Sending = "sent" | "cancelled" | { href: string };

/**
 * Manda un mensaje que todavía hay que pedir. El navegador deja abrir algo solo mientras vale el toque, así que en una computadora la
 * pestaña se abre antes de pedir nada, y se llena cuando el mensaje llega. En un celular esa pestaña no pasaría a la app: quedaría
 * abierta en la página de WhatsApp, una por persona. Ahí va por la hoja del sistema, que se lo da a la app sin salir de la página.
 * Si el pedido falla no sale nada: la pestaña se cierra y el error sigue.
 */
export async function sendOnWhatsApp(ask: () => Promise<string>): Promise<Sending> {
  const hasSheet = hasShareSheet();
  const tab = hasSheet ? null : window.open("", "_blank");
  let text: string;
  try {
    text = await ask();
  } catch (error) {
    tab?.close();
    throw error;
  }
  const href = whatsappHref(text);
  if (tab) {
    if (tab.closed) return "cancelled";
    // La página que se abre no puede tocar la nuestra.
    tab.opener = null;
    tab.location.replace(href);
    return "sent";
  }
  if (!hasSheet) return { href };
  try {
    await navigator.share({ text });
    return "sent";
  } catch (error) {
    return (error as Error).name === "AbortError" ? "cancelled" : { href };
  }
}
