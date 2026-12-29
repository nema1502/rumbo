"use client";

import { useRef, useState } from "react";
import { pase } from "@/i18n/pase.ts";
import { Person } from "../scene/Person.tsx";
import { HEADS, OUTFITS, SKINS } from "../scene/person/character.ts";
import { characterOf, decodeCharacter, encodeCharacter, rollCharacter, type Character } from "../scene/person/look.ts";
import { FINISHES } from "./glow/finish.ts";
import "./character-picker.css";

interface CharacterPickerProps {
  seed: string;
  code?: string | null;
  finish?: number;
  onSave: (code: string | null) => Promise<void>;
  lang: "es" | "en";
}

const copy = {
  es: {
    title: "Armar mi personaje", close: "Cerrar", roll: "Tirar el dado", reset: "Volver al de mi nombre",
    skin: "Piel", head: "Pelo o sombrero", outfit: "Ropa", glasses: "Anteojos", wheelchair: "Silla de ruedas",
    back: "anterior", next: "siguiente", save: "Guardar", saving: "Guardando…", error: "No se pudo guardar. Probá de nuevo.",
  },
  en: {
    title: "Create my character", close: "Close", roll: "Roll the dice", reset: "Use my name again",
    skin: "Skin", head: "Hair or hat", outfit: "Outfit", glasses: "Glasses", wheelchair: "Wheelchair",
    back: "previous", next: "next", save: "Save", saving: "Saving…", error: "Could not save. Try again.",
  },
};

const counts = { head: HEADS.length, skin: SKINS.length, outfit: OUTFITS.length };
const roll = (count: number) => Math.floor(Math.random() * count);

export function CharacterPicker({ seed, code, finish, onSave, lang }: CharacterPickerProps) {
  const t = copy[lang];
  const dialog = useRef<HTMLDialogElement>(null);
  // Sin elección, sigue cambiando con el nombre. Solo al tocar una pieza se fija el dibujo.
  const [draft, setDraft] = useState<Character | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const current = draft ?? characterOf(seed, finish !== undefined && FINISHES[finish] ? finish : 0);

  function open() {
    setDraft(decodeCharacter(code));
    setFailed(false);
    dialog.current?.showModal();
  }

  function shuffle() {
    setDraft(rollCharacter(seed, current, roll));
  }

  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      await onSave(draft && encodeCharacter(draft));
      dialog.current?.close();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="boton boton-secundario" aria-haspopup="dialog" onClick={open}>{t.title}</button>
      <dialog className="character-picker" ref={dialog} lang={lang} aria-label={t.title} onCancel={e => { if (saving) e.preventDefault(); }}>
        <fieldset disabled={saving}>
          <div className="character-row">
            <h2>{t.title}</h2>
            <button type="button" aria-label={t.close} onClick={() => dialog.current?.close()}>×</button>
          </div>
          <div className="character-stage">
            <Person seed={seed} code={draft && encodeCharacter(draft)} />
            <div className="character-parts">
              {(["head", "skin", "outfit"] as const).map(part => {
                const count = counts[part];
                const step = (by: number) => setDraft({ ...current, [part]: (current[part] + count + by) % count, ...(part === "outfit" && { vivid: true }) });
                return (
                  <div key={part}>
                    <strong>{t[part]}</strong>
                    <div className="character-row">
                      <button type="button" aria-label={`${t[part]}: ${t.back}`} onClick={() => step(-1)}>‹</button>
                      <output aria-label={t[part]}>{current[part] + 1}/{count}</output>
                      <button type="button" aria-label={`${t[part]}: ${t.next}`} onClick={() => step(1)}>›</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <button type="button" className="character-roll" aria-label={t.roll} onClick={shuffle}><span aria-hidden="true">⚄</span> {t.roll}</button>
          <div className="character-options">
            {(["glasses", "wheelchair"] as const).map(part => (
              <button type="button" key={part} aria-pressed={current[part]} onClick={() => setDraft({ ...current, [part]: !current[part] })}>{t[part]}</button>
            ))}
          </div>
          <strong>{pase[lang]["pase.acabado"]}</strong>
          <div className="character-options">
            {FINISHES.map((id, finish) => (
              <button type="button" key={id} aria-pressed={current.finish === finish} onClick={() => setDraft({ ...current, finish })}>
                {pase[lang][`pase.acabado.${id}`]}
              </button>
            ))}
          </div>
          {failed && <p role="alert">{t.error}</p>}
          <div className="character-options">
            <button type="button" onClick={() => setDraft(null)}>{t.reset}</button>
            <button type="button" className="boton boton-primario" onClick={save}>{saving ? t.saving : t.save}</button>
          </div>
        </fieldset>
      </dialog>
    </>
  );
}
