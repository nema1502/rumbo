// Las islas que quedaron a medio armar en esta pestaña. Se guardan en cada cambio, para que ir a entrar con la cuenta, cambiar
// de idioma, espiar otro tipo de evento o recargar no borre nada. Es solo una red: lo que tiene que durar lo guarda el servidor.
import type { TemplateId } from "../../../lib/plantillas.ts";
import type { WorldPlan } from "../../../world/types.ts";

/** Hay que subirla si cambia la forma del plan: lo que dejó otra versión de la página no se lee. */
const VERSION = 2;

/** Qué se está armando: un evento que todavía no existe, o un borrador. */
export interface TabSlot {
  event: string;
  /** Del borrador, su huella cuando se abrió: si alguien del equipo lo cambió después, lo de esta pestaña ya no vale. */
  base: string | null;
}

/** Un evento que todavía no existe. Hay un lugar por tipo: mirar un taller no borra la hackatón que se venía armando. */
export const newEventSlot = (template: TemplateId): TabSlot => ({ event: `nuevo.${template}`, base: null });

interface Saved {
  version: number;
  base: string | null;
  plan: WorldPlan;
}

const keyFor = ({ event }: TabSlot): string => `rumbo.isla.${event}`;

/** Lo escribió esta misma página: alcanza con que sea de esta versión. Al publicar, el servidor revisa todo de nuevo. */
function isCurrent(value: unknown): value is Saved {
  return typeof value === "object" && value !== null && "version" in value && value.version === VERSION;
}

/** El navegador puede no dejar guardar nada (modo privado, sin lugar): se sigue armando igual, sin la red. */
function attempt<R>(act: () => R): R | null {
  try {
    return act();
  } catch {
    return null;
  }
}

export function rememberPlan(slot: TabSlot, plan: WorldPlan): void {
  const saved: Saved = { version: VERSION, base: slot.base, plan };
  attempt(() => sessionStorage.setItem(keyFor(slot), JSON.stringify(saved)));
}

export function recallPlan(slot: TabSlot): WorldPlan | null {
  const saved = attempt((): unknown => JSON.parse(sessionStorage.getItem(keyFor(slot)) ?? "null"));
  return isCurrent(saved) && saved.base === slot.base ? saved.plan : null;
}

export function forgetPlan(slot: TabSlot): void {
  attempt(() => sessionStorage.removeItem(keyFor(slot)));
}
