import { z } from "zod";
import { getDb, type Db } from "./base/index.ts";
import { SLUG_MAX, SLUG_RE } from "./kit/direccion.ts";
import { AttemptLimiter, clientKey } from "./limites.ts";

const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", dateStyle: "short" });
const evento = z.string().max(SLUG_MAX).regex(SLUG_RE);
const visit = { tipo: z.literal("visita"), navegador: z.enum(["primera", "mes", "dia", "otra"]).optional() };
export const countInput = z.union([
  z.strictObject({ ...visit, pagina: z.enum(["/", "/scan", "/v/[passId]"]) }),
  z.strictObject({ ...visit, pagina: z.enum(["/e/[slug]", "/e/[slug]/inscripcion", "/p/[passId]", "/admin/[slug]", "/vivo/[slug]"]), evento }),
  z.strictObject({ tipo: z.literal("inscripcion_lista"), evento }),
]);

export const PER_MINUTE = 60;
export const PER_DAY = 250_000;
// Aun en Postgres, nunca guardar la conexión en attempt_limits.
const limiter = new AttemptLimiter({ perKey: PER_MINUTE, global: PER_DAY, windowMs: 60_000, lockMs: 60_000, maxLockMs: 60_000, forgetMs: 60_000 });
export function limited(headers: Headers) {
  return limiter.take(clientKey(headers)) > 0;
}

export function ignoreCounts(headers: Headers) {
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1" || /bot|crawler|spider|headless|selenium|playwright|puppeteer/i.test(headers.get("user-agent") ?? "");
}

function add(db: Db, day: string, eventId: string, kind: string, page = "") {
  return db.run(`INSERT INTO metric_counts (day, kind, page, event_id, total) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT (day, kind, page, event_id) DO UPDATE SET total = metric_counts.total + 1`, [day, kind, page, eventId]);
}

export async function countLogin(now: number) {
  await add(getDb(), calendar.format(now), "", "entro_organizador");
}

/**
 * Cuántas visitas cuenta una instancia a la vez. Todas pasan por la misma fila del día: con una sala entera abriendo el evento en el mismo
 * segundo harían cola en la base, con las conexiones que necesita quien abre su credencial. Las que no entran no se cuentan: es una
 * estimación, y nadie espera por ella.
 */
export const AT_ONCE = 2;
let counting = 0;

export async function countPublic(input: z.infer<typeof countInput>): Promise<number> {
  if (counting >= AT_ONCE) return 204;
  counting++;
  try {
    return await saveCount(input);
  } finally {
    counting--;
  }
}

function saveCount(input: z.infer<typeof countInput>): Promise<number> {
  const day = calendar.format(Date.now());
  return getDb().transaction(async (tx) => {
    let eventId = "";
    if ("evento" in input) {
      const event = await tx.one("SELECT id FROM events WHERE slug = ? AND published AND counts_in_metrics", [input.evento]);
      if (!event) return 204;
      eventId = String(event.id);
    }
    // Reservar el pedido entero en la misma transacción: también entre instancias de Postgres.
    const accepted = await tx.run(`INSERT INTO metric_budget (day, used) VALUES (?, 1)
      ON CONFLICT (day) DO UPDATE SET used = metric_budget.used + 1 WHERE metric_budget.used < ?`, [day, PER_DAY]);
    if (!accepted) return 429;
    if (input.tipo === "visita") {
      await add(tx, day, eventId, input.tipo, input.pagina);
      if (input.navegador) await add(tx, day, eventId, "navegador", input.navegador);
      if (input.pagina === "/e/[slug]/inscripcion") await add(tx, day, eventId, "inscripcion_abierta");
    } else await add(tx, day, eventId, input.tipo);
    return 204;
  });
}
