// Guardar el personaje: en la credencial, con la clave de su enlace, o en la cuenta. Y lo que recuerda este celular: el último que se armó acá,
// para proponerlo en otra credencial, y el acabado.
import { decodeCharacter } from "@/components/scene/person/character.ts";
import { FINISHES, chosenFinish, keepFinish, type FinishId } from "../glow/finish.ts";

const DEVICE = "rumbo.character";

export interface PassLink {
  passId: string;
  accessKey: string;
}

/** El último que se armó en este celular, si todavía sirve. */
export function deviceCharacter(): string | null {
  try {
    const kept = localStorage.getItem(DEVICE);
    return decodeCharacter(kept) ? kept : null;
  } catch {
    return null;
  }
}

/** Con qué acabado se abre el ropero: el que eligió en este celular, el de su personaje o, sin ninguno, la negra. */
export const startFinish = (code: string | null | undefined): FinishId => chosenFinish() ?? FINISHES[decodeCharacter(code)?.finish ?? 0]!;

interface SaveOptions {
  /** El que armó, o null: el de su nombre. */
  next: string | null;
  /** El que está guardado. */
  saved: string | null;
  finish: FinishId;
  pass?: PassLink;
}

/** Lanza un error si no se guardó. Entonces el celular tampoco recuerda nada. */
export async function saveCharacter({ next, saved, finish, pass }: SaveOptions): Promise<void> {
  if (next !== saved) {
    const response = await fetch("/api/personaje", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pass ? { passId: pass.passId, key: pass.accessKey, code: next } : { code: next }),
    });
    if (!response.ok) throw new Error("save");
  }
  keepFinish(finish);
  if (!pass) return;
  try {
    if (next) localStorage.setItem(DEVICE, next);
    else localStorage.removeItem(DEVICE);
  } catch {
    /* ya quedó en su credencial */
  }
}
