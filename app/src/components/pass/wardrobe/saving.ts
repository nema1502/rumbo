// Guardar el personaje: en la credencial, con la clave de su enlace, o en la cuenta. Y lo que recuerda este celular: el último que se armó acá,
// para proponérselo a la misma persona en otra credencial, y el acabado.
import { characterOf, decodeCharacter, encodeCharacter } from "@/components/scene/person/look.ts";
import { chosenFinish, finishOf, keepFinish, type FinishId } from "../glow/finish.ts";

const DEVICE = "rumbo.character";
/** De quién es: el personaje que le toca a ese nombre. Alcanza para no ofrecerle a una persona el de otra, y no se guarda cómo se llama nadie. */
const ownerOf = (name: string): string => encodeCharacter(characterOf(name));

export interface PassLink {
  passId: string;
  accessKey: string;
}

/** El último que se armó en este celular, si es de quien se llama así y todavía sirve. */
export function deviceCharacter(name: string): string | null {
  try {
    const [code = "", owner] = localStorage.getItem(DEVICE)?.split(" ") ?? [];
    return owner === ownerOf(name) && decodeCharacter(code) ? code : null;
  } catch {
    return null;
  }
}

/** El acabado de su credencial: el que eligió en este celular, el de su personaje o, sin ninguno, la negra. */
export const startFinish = (code: string | null | undefined): FinishId => chosenFinish() ?? finishOf(code);

interface SaveOptions {
  name: string;
  /** El que armó, o null: el de su nombre. */
  next: string | null;
  /** El que está guardado. */
  saved: string | null;
  finish: FinishId;
  pass?: PassLink;
}

/** Lanza un error si no se guardó. Entonces el celular tampoco recuerda nada. */
export async function saveCharacter({ name, next, saved, finish, pass }: SaveOptions): Promise<void> {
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
    if (next) localStorage.setItem(DEVICE, `${next} ${ownerOf(name)}`);
    else if (deviceCharacter(name)) localStorage.removeItem(DEVICE);
  } catch {
    /* ya quedó en su credencial */
  }
}
