"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { decodeCharacter } from "../scene/person/look.ts";
import { CharacterPicker } from "./CharacterPicker.tsx";
import { FINISHES, keptFinish, keepFinish } from "./glow/finish.ts";

const DEVICE = "rumbo.character";

type Props = { seed: string; code?: string | null; lang: "es" | "en" } &
  ({ passId: string; accessKey: string } | { passId?: never; accessKey?: never });

export function EditCharacter({ seed, code, lang, passId, accessKey }: Props) {
  const router = useRouter();
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [finish, setFinish] = useState(0);
  useEffect(() => {
    if (!passId) return;
    setFinish(FINISHES.indexOf(keptFinish()));
    try {
      const value = localStorage.getItem(DEVICE);
      if (decodeCharacter(value)) setSuggestion(value);
    } catch { /* El navegador no guarda preferencias. */ }
  }, [passId]);

  async function save(next: string | null) {
    // No volver a aplicar la cuenta sobre pases editados por separado.
    if (!passId && next === (code ?? null)) return;
    const response = await fetch("/api/personaje", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(passId ? { passId, key: accessKey, code: next } : { code: next }),
    });
    if (!response.ok) throw new Error("save");
    if (passId) {
      setSuggestion(next);
      keepFinish(FINISHES[decodeCharacter(next)?.finish ?? 0]!);
      try {
        if (next) localStorage.setItem(DEVICE, next);
        else localStorage.removeItem(DEVICE);
      } catch { /* La elección ya está en la credencial. */ }
    }
    router.refresh();
  }

  // Una preferencia del dispositivo solo se propone en el editor, nunca reemplaza otra credencial.
  return <CharacterPicker seed={seed} code={code ?? (passId ? suggestion : null)} lang={lang} finish={finish} onSave={save} />;
}
