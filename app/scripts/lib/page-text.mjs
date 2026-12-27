/** Lo que se lee en una página de la app, sin las etiquetas: las comprobaciones buscan ahí lo que vería una persona. */
export const pageText = (html) => html.split(/<[^>]*>/).map((text) => text.trim()).filter(Boolean).join(" ");
