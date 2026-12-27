// Cómo se dicen los lugares adentro de una frase. El nombre de cada uno sale de src/world/place-text.ts.
import type { Lang, T } from "../../../i18n/index.ts";
import type { TemplateId } from "../../../lib/plantillas.ts";
import { joinList } from "../../../server/evento/fecha.ts";
import { placeText } from "../../../world/place-text.ts";
import type { PlaceId } from "../../../world/types.ts";

/** Para que un nombre entre en el medio de una frase: "La comida" es "la comida". */
export const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "la puerta, la comida y el café". */
export function placesSentence(t: T, lang: Lang, template: TemplateId, ids: readonly PlaceId[]): string {
  return joinList(lang, ids.map((id) => lowerFirst(placeText(t, template, id, "nombre"))));
}
