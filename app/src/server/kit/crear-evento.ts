// Crear un evento desde el panel: quién puede y con qué topes. Es lo mismo para las dos maneras de armarlo, el formulario y
// la isla (src/app/admin/nuevo/actions.ts). Con una cuenta de organizador el evento queda a su nombre, con el tope por día;
// sin cuenta hace falta la clave de la casa, donde el servidor la pide.
import { createEventWithAccount, createQuota, type CreateQuota } from "../organizador.ts";
import type { EventRecord, Organizer, Repo } from "../repo.ts";
import { solanaEnabled } from "../solana/index.ts";
import { readDeployInfo } from "../stellar.ts";
import { checkCreateKey, createGate } from "./acceso.ts";
import { TemplateInputError, createEventFromTemplate, type NewEventFromTemplate, type TemplateError } from "./plantillas.ts";

export interface Creator {
  /** La cuenta con la que entró, o null. */
  organizer: Organizer | null;
  /** La clave de la casa, si la escribió. */
  key: string;
  /** Desde dónde pide (clientKey): también ahí hay un tope. */
  requester: string;
}

/** El tope alcanzado: cuál es y cuándo se libera. */
export type QuotaReached = Extract<CreateQuota, { ok: false }>;

export type CreateRefusal =
  /** Un dato que no sirve, o quién pide: "cuenta" es que hay que entrar, "frenado" que probó muchas claves. */
  | { ok: false; error: TemplateError | "cuenta" | "clave" | "frenado" | "ocupado" }
  | { ok: false; error: "tope"; quota: QuotaReached };

export async function createEventAs(
  repo: Repo,
  { organizer, key, requester }: Creator,
  data: Omit<NewEventFromTemplate, "organizerAccount" | "organizerId">,
): Promise<{ ok: true; event: EventRecord } | CreateRefusal> {
  const input = { ...data, organizerAccount: salesAccount() };
  try {
    if (!organizer) {
      const gate = createGate();
      // Sin nada escrito no está probando claves: se le pide que entre, y el freno no lo cuenta.
      if (!gate.open || (gate.needsKey && !key)) return { ok: false, error: "cuenta" };
      const check = await checkCreateKey(key, requester);
      if (check !== "ok") return { ok: false, error: check === "blocked" ? "frenado" : "clave" };
      return { ok: true, event: await createEventFromTemplate(repo, input) };
    }
    const created = await createEventWithAccount(repo, organizer, input, { requester });
    if (created.ok) return created;
    const quota = created.reason === "busy" ? null : await createQuota(repo, organizer, requester);
    // Si el tope se liberó justo ahora, alcanza con probar de nuevo.
    return !quota || quota.ok ? { ok: false, error: "ocupado" } : { ok: false, error: "tope", quota };
  } catch (error) {
    if (error instanceof TemplateInputError) return { ok: false, error: error.field };
    throw error;
  }
}

/**
 * A qué cuenta van las entradas pagas: en la red de prueba, a la de quien organiza del despliegue de muestra. Null en Solana,
 * donde cobra la tesorería, o si acá no hay despliegue.
 */
function salesAccount(): string | null {
  if (solanaEnabled()) return null;
  try {
    return readDeployInfo()?.accounts.organizer ?? null;
  } catch {
    return null;
  }
}
