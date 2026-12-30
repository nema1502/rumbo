"use client";
// El personaje de quien está mirando, en su credencial o en Mi cuenta: cómo es ahora, y la puerta a su ropero (Wardrobe.tsx). La página se
// envuelve con <OwnCharacter>, y adentro cualquiera pregunta con useOwnCharacter(). El ropero se baja recién cuando la persona lo abre: quien
// solo muestra su QR en la puerta no lo paga.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { travel } from "@/components/scene/camera.ts";
import { encodeCharacter } from "@/components/scene/person/character.ts";
import { characterOf } from "@/components/scene/person/look.ts";
import type { WorldLook } from "@/world/types.ts";
import { FINISHES, finishOf, type FinishId } from "../glow/finish.ts";
import type { GlowPerson } from "../glow/GlowPerson.tsx";
import { boxOf, heroIn, personIn } from "./places.ts";
import { deviceCharacter, saveCharacter, startFinish, type PassLink } from "./saving.ts";
import type { WardrobeProps } from "./Wardrobe.tsx";

export interface Own {
  /** El que armó, o null: el de su nombre. */
  code: string | null;
  /** Su figura, si cambió desde que se abrió la página. Si no, vale la que vino dibujada. */
  figure: ReactNode;
  isOpen: boolean;
  /** Abre el ropero. La cámara se mete en la persona que se tocó, que está adentro de `from`. */
  open(from: Element): void;
  /** Lo va trayendo: el dedo ya está encima. */
  warm(): void;
  /** Eligió otro acabado para su credencial: su figura también lo lleva. */
  paint(finish: FinishId): void;
}

const Context = createContext<Own | null>(null);
/** Null donde no se puede cambiar: la copia guardada sin señal, o la credencial de otra persona. */
export const useOwnCharacter = (): Own | null => useContext(Context);

interface OwnCharacterProps {
  name: string;
  /** El guardado, según el servidor. */
  saved: string | null;
  /** De qué credencial es, con la clave de su enlace. Sin esto, es el de la cuenta. */
  pass?: PassLink;
  look: WorldLook;
  children: ReactNode;
}

const nowHour = (): number => new Date().getHours() + new Date().getMinutes() / 60;

/** Lo que tiene puesto ahora, y con qué se dibuja. */
interface Worn {
  code: string | null;
  finish: FinishId;
  Figure: typeof GlowPerson;
}
/** Los trazos se bajan recién si algo cambió: vienen con el ropero y con la credencial encendida. */
const put = async (code: string | null, finish: FinishId): Promise<Worn> => ({ code, finish, Figure: (await import("../glow/GlowPerson.tsx")).GlowPerson });

/** La cámara va del mundo al ropero, o vuelve. Mientras viaja, lo que asoma por los bordes es noche (own-person.css). */
async function trip(change: () => void, there: Element | null, back: () => Element | null): Promise<void> {
  const root = document.documentElement;
  root.dataset.dressing = "";
  await travel(() => flushSync(change), boxOf(there), () => boxOf(back()));
  delete root.dataset.dressing;
}

export function OwnCharacter({ name, saved, pass, look, children }: OwnCharacterProps) {
  const router = useRouter();
  const [worn, setWorn] = useState<Worn | null>(null);
  const code = worn ? worn.code : saved;
  const [room, setRoom] = useState<{ Wardrobe: ComponentType<WardrobeProps>; start: string | null; finish: FinishId; hour: number } | null>(null);
  const asked = useRef<Promise<ComponentType<WardrobeProps>> | null>(null);
  const isMoving = useRef(false);
  /** La persona que se tocó: a ella vuelve la cámara. Y el botón, que recupera el foco. */
  const from = useRef<Element | null>(null);
  const button = useRef<Element | null>(null);
  const { passId, accessKey } = pass ?? {};
  const paint = useCallback((finish: FinishId) => void put(code, finish).then(setWorn, () => undefined), [code]);
  useEffect(() => {
    // Si el servidor dice otra cosa (lo cambió en otro lado), manda el servidor. El acabado que eligió en este celular no lo conoce
    setWorn((now) => (now?.code === saved ? now : null));
    const finish = startFinish(saved);
    if (passId && finish !== finishOf(saved)) void put(saved, finish).then(setWorn, () => undefined);
  }, [saved, passId]);

  const load = useCallback(() => {
    asked.current ??= import("./Wardrobe.tsx").then((module) => module.Wardrobe);
    return asked.current;
  }, []);
  const warm = useCallback(() => void load().catch(() => (asked.current = null)), [load]);

  const open = useCallback(
    async (opener: Element) => {
      if (isMoving.current) return;
      isMoving.current = true;
      try {
        button.current = document.activeElement;
        const Wardrobe = await load();
        from.current = opener;
        // Lo que armó en este celular para otra credencial se propone, y no se pone solo
        const start = code ?? (passId ? deviceCharacter(name) : null);
        // El de la cuenta se abre con el acabado que ven los demás en su perfil, aunque en este celular haya elegido otro
        const finish = passId || !start ? startFinish(start) : finishOf(start);
        await trip(() => setRoom({ Wardrobe, start, finish, hour: nowHour() }), personIn(opener), () => heroIn(document));
      } catch {
        // Sin señal no se baja: la persona sigue ahí, y al tocarla de nuevo se vuelve a pedir
        asked.current = null;
      } finally {
        isMoving.current = false;
      }
    },
    [load, code, passId, name],
  );

  const leave = useCallback(async (change?: () => void) => {
    if (isMoving.current) return;
    isMoving.current = true;
    await trip(() => (setRoom(null), change?.()), heroIn(document), () => from.current && personIn(from.current));
    if (button.current instanceof HTMLElement) button.current.focus({ preventScroll: true });
    isMoving.current = false;
  }, []);

  const save = async (picked: string | null, finish: FinishId, seen?: Promise<void>) => {
    // Si solo cambió el acabado alcanza con que lo recuerde este celular. En la cuenta no: su perfil lo muestra, y viaja con la persona
    const next = picked ?? (passId || finish === FINISHES[0] ? null : encodeCharacter(characterOf(name, FINISHES.indexOf(finish))));
    await Promise.all([saveCharacter({ name, next, saved: code, finish, pass: passId && accessKey ? { passId, accessKey } : undefined }), seen]);
    const now = await put(next, finish);
    // Vuelve adonde está la persona, que es lo que cambió, aunque el ropero se haya abierto desde un botón de más abajo
    const person = from.current && personIn(from.current);
    if (!boxOf(person)) person?.scrollIntoView({ block: "center", behavior: "instant" });
    if (from.current?.matches?.("button")) button.current = from.current;
    await leave(() => setWorn(now));
    router.refresh();
  };

  const isOpen = room !== null;
  // Con otra ropa es otro dibujo, y vuelve a llegar a la escena (own-person.css)
  const figure = useMemo(() => worn && <worn.Figure key={`${worn.code} ${worn.finish}`} seed={name} code={worn.code} finish={worn.finish} />, [worn, name]);
  const own = useMemo<Own>(() => ({ code, figure, isOpen, open: (opener) => void open(opener), warm, paint }), [code, figure, isOpen, open, warm, paint]);
  return (
    <Context.Provider value={own}>
      {children}
      {room && <room.Wardrobe name={name} code={room.start} look={look} hour={room.hour} finish={room.finish} onSave={save} onLeave={() => void leave()} />}
    </Context.Provider>
  );
}
