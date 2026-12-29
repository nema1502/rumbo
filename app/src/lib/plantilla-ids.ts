// Los tipos de evento que se arman, sin nada más: ni sus textos ni sus beneficios, que están en plantillas.ts. Así el middleware, que
// contesta la dirección corta, no carga lo que no usa.
export const TEMPLATE_IDS = ["devfest", "build-with-ai", "iwd", "hackaton", "meetup", "taller"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export function isTemplateId(value: unknown): value is TemplateId {
  return typeof value === "string" && (TEMPLATE_IDS as readonly string[]).includes(value);
}
