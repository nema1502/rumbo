"use client";
// El ropero: cada quien arma su personaje a su gusto, a pantalla entera y de noche. En el medio, la figura grande de la credencial encendida
// con su luz y su acabado puesto, que contesta a cada toque; abajo, donde llega el pulgar, las tiras para elegir. No se escribe nada y casi no
// se lee: todo se ve. Se guarda recién al tocar el botón, y cerrar deja todo como estaba.
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type SyntheticEvent } from "react";
import { BrowserTint } from "@/components/scene/BrowserTint.tsx";
import { isStill, tick } from "@/components/scene/camera.ts";
import { Dice } from "@/components/scene/Dice.tsx";
import { HEADS, OUTFITS, SKINS, colorOn, decodeCharacter, encodeCharacter, paintOf, recolored, withHead, type Character } from "@/components/scene/person/character.ts";
import { characterOf, rollCharacter } from "@/components/scene/person/look.ts";
import { useT } from "@/i18n/client.tsx";
import { openDialog } from "@/lib/open-dialog.ts";
import { Icon } from "@/world/icons.tsx";
import type { WorldLook } from "@/world/types.ts";
import { FINISHES, type FinishId } from "../glow/finish.ts";
import { FinishPicker } from "../glow/FinishPicker.tsx";
import { HeroStage, heroLight } from "./HeroStage.tsx";
import { Rail } from "./Rail.tsx";
import { DETAILS, FIGURES, Paint, figureSamples, headSamples, outfitSamples } from "./samples.tsx";
import "./wardrobe.css";

export interface WardrobeProps {
  /** Su nombre: de ahí sale el personaje de quien todavía no armó ninguno. */
  name: string;
  /** El que tiene guardado, o null. */
  code: string | null;
  look: WorldLook;
  /** La hora de la luz, de 0 a 24. */
  hour: number;
  finish: FinishId;
  /** Guarda y, cuando ya se la miró (`seen`), vuelve a la escena. Si no se pudo, lanza un error y acá no se pierde nada. Null: el de su nombre. */
  onSave(code: string | null, finish: FinishId, seen: Promise<void>): Promise<void>;
  onLeave(): void;
}

/** Lo que se ve en un momento. Sin personaje es el de su nombre, y no se guarda ninguno. */
interface Choice {
  draft: Character | null;
  finish: FinishId;
}

/** Cómo contesta la figura: con un toque se sacude; si cambió entera, da media vuelta. */
type Beat = "pop" | "turn";
const BEATS: Record<Beat, Keyframe[]> = {
  pop: [{ transform: "scale(1.05, 0.95)" }, { transform: "none" }],
  turn: [{ transform: "perspective(900px) rotateY(-88deg)" }, { transform: "none" }],
};
const PULSE: Keyframe[] = [{ transform: "scale(0.86)", opacity: 0.9 }, { transform: "scale(1.34)", opacity: 0 }];
const BEAT_MS: Record<Beat, number> = { pop: 340, turn: 460 };

/** El mismo resorte que el resto de la app (motion.css). Donde el navegador no lo entiende, frena y listo. */
function move(element: Element | null, frames: Keyframe[], duration: number, curve: string): void {
  if (!element) return;
  try {
    element.animate(frames, { duration, easing: getComputedStyle(document.documentElement).getPropertyValue(curve).trim() });
  } catch {
    element.animate(frames, { duration, easing: "ease-out" });
  }
}

const roll = (count: number): number => Math.floor(Math.random() * count);

/** Lo que se la mira sola después de elegir tanto rato, en milisegundos. Mientras tanto se guarda: no suma espera, y un toque lo saltea. */
const ALONE_MS = 900;
function lookedAt(room: HTMLElement | null): Promise<void> {
  if (!room || isStill()) return Promise.resolve();
  // Al medio de la pantalla, que quedó libre
  const { top, height } = room.querySelector(".hero-stage")!.getBoundingClientRect();
  room.style.setProperty("--to-middle", `${Math.round((innerHeight - height) / 2 - top)}px`);
  return new Promise((done) => {
    setTimeout(done, ALONE_MS);
    room.addEventListener("pointerdown", () => done(), { once: true });
  });
}

export function Wardrobe({ name, code, look, hour, finish: start, onSave, onLeave }: WardrobeProps) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const pulse = useRef<HTMLElement>(null);
  const [choice, setChoice] = useState<Choice>(() => ({ draft: decodeCharacter(code), finish: start }));
  const { draft, finish } = choice;
  /** Lo que probó antes, para volver de a un paso. */
  const [past, setPast] = useState<readonly Choice[]>([]);
  const [beat, setBeat] = useState<{ kind: Beat; count: number }>({ kind: "pop", count: 0 });
  const [rolls, setRolls] = useState(0);
  const [said, setSaid] = useState("");
  const [step, setStep] = useState<"choosing" | "saving" | "failed">("choosing");
  const isSaving = step === "saving";

  const named = useMemo(() => characterOf(name), [name]);
  const now = draft ?? named;
  const shown = encodeCharacter({ ...now, finish: FINISHES.indexOf(finish) });
  const isNamed = encodeCharacter({ ...now, finish: 0 }) === encodeCharacter(named);

  // Antes de que se pinte: así la cámara, que viene desde la persona de la escena, ya la encuentra acá
  useLayoutEffect(() => {
    openDialog(dialog.current);
    figure.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (beat.count === 0 || isStill()) return;
    move(figure.current, BEATS[beat.kind], BEAT_MS[beat.kind], "--c-aguja");
    move(pulse.current, PULSE, 520, "--c-viaja");
  }, [beat]);

  const answer = (kind: Beat) => {
    tick(kind === "turn" ? 14 : undefined);
    setStep("choosing");
    setBeat(({ count }) => ({ kind, count: count + 1 }));
  };
  const change = (next: Partial<Choice>, kind: Beat) => {
    setPast([...past, choice]);
    setChoice({ ...choice, ...next });
    answer(kind);
  };
  const wearing = (next: Character | null, kind: Beat = "pop") => change({ draft: next }, kind);
  const toggle = (piece: "glasses" | "flower" | "hoops" | "lashes" | "skirt" | "wheelchair") => wearing({ ...now, [piece]: !now[piece] }, piece === "wheelchair" ? "turn" : "pop");
  const describe = ({ head, figure }: Character) => setSaid(`${t(`personaje.cabeza.${head}`)}. ${t(`personaje.figura.${figure}`)}.`);
  /** Un paso para atrás. Cuando no queda ninguno, el de su nombre; y de ahí también se vuelve. */
  const undo = () => {
    const before = past.at(-1);
    const next = before?.draft ?? named;
    if (before) {
      setPast(past.slice(0, -1));
      setChoice(before);
      answer(before.finish === finish && next.figure === now.figure ? "pop" : "turn");
    } else wearing(null, "turn");
    describe(next);
  };

  const save = async () => {
    if (isSaving) return;
    setStep("saving");
    try {
      await onSave(draft && shown, finish, lookedAt(dialog.current));
    } catch {
      setStep("failed");
    }
  };
  const leave = (event?: SyntheticEvent) => {
    event?.preventDefault();
    if (!isSaving) onLeave();
  };

  // La figura contesta en el acto. Las muestras van un paso atrás, porque son cientos de piezas: se dibujan cuando el celular puede, y cada
  // tira solo si cambió algo que se ve en ella. Al abrir, sus lugares esperan vacíos.
  const calm = useDeferredValue<{ who: Character; finish: FinishId } | null>(useMemo(() => ({ who: now, finish }), [now, finish]), null);
  const [who, worn] = [calm?.who ?? named, calm?.finish ?? finish];
  const { skin, hair, cloth, head, skirt, face, lashes } = who;
  const heads = useMemo(() => (calm ? headSamples({ ...named, skin, hair, cloth, head, face, lashes, vivid: false }, worn) : HEADS.map(() => null)), [calm === null, named, skin, hair, cloth, head, face, lashes, worn]); // eslint-disable-line react-hooks/exhaustive-deps
  const outfits = useMemo(() => (calm ? outfitSamples(skirt, named, worn) : OUTFITS.map(() => null)), [calm === null, skirt, named, worn]); // eslint-disable-line react-hooks/exhaustive-deps
  const figures = useMemo(() => figureSamples(who), [who]);

  const detail = (piece: keyof typeof DETAILS, label: string, isOff = false) => (
    <button type="button" className="rail-detail" aria-label={t(label)} aria-pressed={now[piece]} disabled={isOff} onClick={() => toggle(piece)}>
      {DETAILS[piece]}
    </button>
  );
  /** El pañuelo tapa las orejas y el pelo. */
  const isWrapped = HEADS[now.head]![0] === "headscarf";
  const paint = paintOf(now);
  return (
    <dialog ref={dialog} className="wardrobe hero-light" data-finish={finish} data-alone={isSaving || undefined} style={heroLight(look, hour, finish)} aria-label={t("personaje.abrir")} onCancel={leave} onClose={() => onLeave()}>
      <BrowserTint day="#050409" night="#050409" />
      <div className="wardrobe-all">
        <HeroStage name={name} code={shown} finish={finish} figure={figure} pulse={pulse}>
          {name && (
            <p className="wardrobe-name" data-dato>
              <span>{name}</span>
            </p>
          )}
          <form method="dialog" className="wardrobe-close" onSubmit={leave}>
            <button className="wardrobe-round" aria-label={t("pase.cerrar")}>
              <Icon name="close" />
            </button>
          </form>
          <Dice
            turn={rolls}
            label={t("personaje.dado")}
            onRoll={() => {
              const next = rollCharacter(name, now, roll);
              setRolls(rolls + 1);
              wearing(next, "turn");
              describe(next);
            }}
          />
          <div className="wardrobe-side">
            <Rail group="ropero-figura" className="rail-figures" label={t("personaje.figura")} picked={now.figure} nameOf={(i) => t(`personaje.figura.${i}`)} onPick={(i) => wearing({ ...now, figure: FIGURES[i]! }, "turn")}>
              {figures}
            </Rail>
            {detail("wheelchair", "personaje.silla")}
          </div>
          <FinishPicker group="ropero-acabado" picked={finish} accent={look.accent} hour={hour} onPick={(next) => change({ finish: next }, "turn")} />
        </HeroStage>

        <div className="wardrobe-rails" inert={isSaving}>
          <div className="wardrobe-row">
            <button
              type="button"
              className="rail-detail"
              aria-label={t("personaje.color", { color: t(`personaje.${paint === "hair" ? "pelo" : "tela"}.${now[paint]}`) })}
              onClick={() => wearing(recolored(now))}
            >
              <Paint color={colorOn(now)} />
            </button>
            <Rail group="ropero-cabeza" className="rail-samples" isLong label={t("personaje.cabeza")} picked={now.head} nameOf={(i) => t(`personaje.cabeza.${i}`)} onPick={(i) => wearing(withHead(now, i))}>
              {heads}
            </Rail>
          </div>
          <div className="wardrobe-row">
            {detail("skirt", "personaje.pollera", now.wheelchair)}
            <Rail group="ropero-ropa" className="rail-samples" isLong label={t("personaje.ropa")} picked={now.outfit} nameOf={(i) => t(`personaje.ropa.${i}`)} onPick={(i) => wearing({ ...now, outfit: i, vivid: true })}>
              {outfits}
            </Rail>
          </div>
          <div className="wardrobe-row">
            <div role="group" className="rail-details" aria-label={t("personaje.detalles")}>
              {detail("glasses", "personaje.anteojos")}
              {detail("flower", "personaje.flor", isWrapped)}
              {detail("hoops", "personaje.aros", isWrapped)}
              {detail("lashes", "personaje.pestanas")}
            </div>
            <Rail group="ropero-piel" className="rail-skins" isLong label={t("personaje.piel")} picked={now.skin} nameOf={(i) => t("personaje.piel.tono", { n: i + 1, total: SKINS.length })} onPick={(i) => wearing({ ...now, skin: i })}>
              {SKINS.map((tone) => (
                <i key={tone} style={{ background: tone }} />
              ))}
            </Rail>
          </div>
        </div>

        <div className="wardrobe-go">
          {step === "failed" && <p role="alert">{t("personaje.error")}</p>}
          <button
            type="button"
            className="wardrobe-round"
            aria-label={t(past.length > 0 ? "personaje.deshacer" : "personaje.volver")}
            disabled={(past.length === 0 && isNamed) || isSaving}
            onClick={undo}
          >
            <Icon name="undo" />
          </button>
          <button type="button" className="boton boton-primario" aria-busy={isSaving || undefined} onClick={() => void save()}>
            {t(isSaving ? "personaje.guardando" : "personaje.guardar")}
          </button>
        </div>
        <p className="oculto-visual" role="status">
          {said}
        </p>
      </div>
    </dialog>
  );
}
