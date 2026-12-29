// In English: which passes this browser has, and the way back to a bill after signing up. Nothing here leaves the phone.
//
// Lo que este celular sabe: qué credenciales guardó (credencial-local.ts las deja cifradas al abrirlas) y a qué cuenta hay
// que volver después de inscribirse. Nada de esto sale del celular: al servidor va solo una firma.
import { abrir } from "../credencial-local.ts";
import { isChargeCode } from "./reglas.ts";
import type { SigningPass } from "./firma.ts";

const PASSES = "rumbo.credencial.v1.";
const COPY_RE = /^[a-f0-9-]{36}$/;

export interface PhonePass extends SigningPass {
  /** De quién es y su número, como los dice la propia credencial: para elegir cuál paga cuando hay más de una. */
  name: string;
  number: number | null;
  /** El personaje que eligió, si eligió uno. Sale de la copia de este celular, y de acá no se manda: el stand no ve a quién le cobra. */
  character?: string;
  /** Cómo se llamaba el evento cuando se guardó. */
  event: string;
  /** Dónde se vuelve a abrir esa credencial en este celular, también sin señal. */
  href: string;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Las credenciales guardadas en este navegador. Una que no se puede leer se saltea: no frena a las demás. */
export async function passesHere(storage: Storage = localStorage, open: (storage: Storage, url: URL) => ReturnType<typeof abrir> = abrir): Promise<PhonePass[]> {
  const copies = Object.keys(storage).filter((key) => key.startsWith(PASSES) && COPY_RE.test(key.slice(PASSES.length)));
  const found = await Promise.all(
    copies.map(async (key): Promise<PhonePass | null> => {
      const href = `/p/guardada#${key.slice(PASSES.length)}`;
      const copy = await open(storage, new URL(href, "https://rumbo.local")).catch(() => null);
      if (!copy) return null;
      const { name = "", character } = copy.view.person ?? {};
      return { passId: copy.live.passId, seed: copy.live.seed, name, number: copy.view.number ?? null, ...(character ? { character } : {}), event: copy.evento, href };
    }),
  );
  return found.filter((pass) => pass !== null);
}

/** Primero las del evento de la cuenta: el servidor mira unas pocas, y quien va a muchos eventos tiene más guardadas que esas. */
export const eventFirst = (passes: readonly PhonePass[], event: string): PhonePass[] => [...passes].sort((a, b) => Number(b.event === event) - Number(a.event === event));

/** Cómo se nombra una credencial para elegirla: con su número si hay dos a nombre de lo mismo. */
export const nameToChoose = (pass: PhonePass, among: readonly PhonePass[]): string => (pass.number !== null && among.some((other) => other.passId !== pass.passId && other.name === pass.name) ? `${pass.name}, ${pass.number}` : pass.name);

const RETURN_KEY = "rumbo.pagar.vuelta";
/** Una cuenta dura cinco minutos: pasado esto, volver a ella no sirve de nada. */
const RETURN_MS = 10 * 60_000;

/** A qué cuenta de qué evento se vuelve. `leaving`: tocó para sacar su credencial, y apenas la tenga vuelve sola. */
export function rememberBill({ code, slug, leaving }: { code: string; slug: string; leaving: boolean }, storage: Store = localStorage, now = Date.now()): void {
  try {
    storage.setItem(RETURN_KEY, JSON.stringify({ code, slug, leaving, at: now }));
  } catch {
    /* sin lugar donde anotarlo, se vuelve leyendo el QR otra vez */
  }
}

/** La cuenta que quedó esperando en ese evento, o null. */
export function pendingBill(slug: string, storage: Store = localStorage, now = Date.now()): { code: string; leaving: boolean } | null {
  try {
    const saved = JSON.parse(storage.getItem(RETURN_KEY) ?? "null") as { code?: unknown; slug?: unknown; leaving?: unknown; at?: unknown } | null;
    return saved?.slug === slug && isChargeCode(saved.code) && typeof saved.at === "number" && now - saved.at < RETURN_MS ? { code: saved.code, leaving: saved.leaving === true } : null;
  } catch {
    return null;
  }
}

export function forgetBill(storage: Store = localStorage): void {
  try {
    storage.removeItem(RETURN_KEY);
  } catch {
    /* nada que olvidar */
  }
}
