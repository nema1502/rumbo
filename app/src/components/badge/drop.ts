// La caída del sello: viene de arriba, girando, y pega en el medio de la pantalla, derecho y enorme, con su número encima del de la
// credencial. El contacto se congela un instante, la credencial cede y la medalla no: es oro. Se la ve quieta, le cruza un brillo, y
// recién entonces viaja a su esquina y vuelve la luz. Acá está solo el movimiento; qué es cada pieza lo dice Seal.tsx.
import { tick } from "@/components/scene/camera.ts";
import { SEAL } from "../pass/glow/layout.ts";
import { MEDAL } from "./Medal.tsx";

/** Lo que cae, lo que se congela el contacto, cuándo le cruza el brillo, cuánto se la ve y lo que tarda en irse a su esquina. */
const [FALL_MS, FREEZE_MS, SHEEN_MS, SHOW_MS, LEAVE_MS] = [520, 70, 260, 970, 420];
/** Si la persona toca, se va a su esquina ya. */
const HURRY_MS = 220;
/** Lo que ocupa: del ancho de un celular, casi todo. */
const size = (): number => Math.min(innerWidth * 0.82, innerHeight * 0.62, 560);
/** El medio de su número, contado desde el centro de la medalla y en sus medidas. */
const NUMBER_AT = -29;
const EDGE = 8;

const YIELD = [{ scale: "1" }, { scale: "0.93", offset: 0.16 }, { scale: "1.014", offset: 0.5 }, { scale: "1" }];
const JOLT = [{ translate: "0 0" }, { translate: "3px 10px", offset: 0.14 }, { translate: "-2px -4px", offset: 0.42 }, { translate: "0 0" }];

interface Pieces {
  /** La pantalla entera: el velo, el destello, el brillo y la medalla. */
  show: HTMLElement;
  /** Su lugar en la credencial. */
  place: HTMLElement;
  /** Pegó: que la luz de la credencial lo sienta. Y al llegar a su esquina, otra vez. */
  strike: () => void;
  onRest: () => void;
}

export function dropSeal({ show, place, strike, onRest }: Pieces): { hurry(): void; stop(): void } {
  const find = (name: string) => show.querySelector<HTMLElement>(name)!;
  const [veil, body, medal, flash, sheen] = [find(".seal-veil"), find(".seal-big"), find(".seal-big-medal"), find(".seal-flash"), find(".seal-sheen")];
  const card = place.closest<HTMLElement>(".glow-card")!;
  const wide = size();
  const target = (card.querySelector(".glow-number") ?? card).getBoundingClientRect();
  const keep = (at: number, room: number) => Math.max(wide / 2 + EDGE, Math.min(room - wide / 2 - EDGE, at));
  const [x, y] = [keep(target.x + target.width / 2, innerWidth), keep(target.y + target.height / 2 - (NUMBER_AT * wide) / (2 * MEDAL.reach), innerHeight)];
  Object.assign(body.style, { left: `${x - wide / 2}px`, top: `${y - wide / 2}px`, width: `${wide}px`, height: `${wide}px` });

  let isOver = false;
  const running: Animation[] = [];
  const play = (piece: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const moving = piece?.animate(frames, { fill: "both", ...options });
    if (moving) running.push(moving);
    return moving;
  };
  const rest = () => {
    if (isOver) return;
    isOver = true;
    strike();
    onRest();
  };
  /** A su esquina, desde donde esté. */
  const leave = (from: string, duration: number, delay = 0) => {
    const { x: left, y: top } = place.getBoundingClientRect();
    const [dx, dy] = [left + place.offsetWidth / 2 - x, top + place.offsetHeight / 2 - y];
    const to = `translate(${dx}px, ${dy}px) rotate(${SEAL.tilt}deg) scale(${place.offsetWidth / wide})`;
    play(veil, [{ opacity: getComputedStyle(veil).opacity }, { opacity: 0 }], { duration, delay });
    play(medal, [{ transform: from }, { transform: to }], { duration, delay, easing: "cubic-bezier(0.5, 0, 0.2, 1)" })?.finished.then(rest, () => undefined);
  };
  const hit = () => {
    if (isOver) return;
    tick(24);
    setTimeout(() => !isOver && strike(), FREEZE_MS);
    play(flash, [{ opacity: 1, transform: "scale(1)" }, { opacity: 0, transform: "scale(2)" }], { duration: 260, delay: FREEZE_MS, easing: "cubic-bezier(0.1, 0.7, 0.3, 1)", fill: "forwards" });
    play(sheen, [{ transform: "translateX(-75%)" }, { transform: "translateX(75%)" }], { duration: 620, delay: SHEEN_MS, easing: "ease-in-out" });
    play(card, YIELD, { duration: 720, delay: FREEZE_MS, easing: "ease-out", fill: "none" });
    // Con la luz de la placa puesta, los focos del marco van en otro lienzo: tienen que saltar con la credencial
    for (const piece of [card.parentElement, card.closest(".glow")?.querySelector(".glow-halo")]) play(piece, JOLT, { duration: 420, delay: FREEZE_MS, easing: "ease-out", fill: "none" });
    leave("none", LEAVE_MS, SHOW_MS);
  };

  play(veil, [{ opacity: 0 }, { opacity: 0.72 }], { duration: FALL_MS, easing: "ease-in" });
  play(medal, [{ transform: `translate(-24vw, ${-(y + wide)}px) rotate(-250deg) scale(1.5)`, easing: "cubic-bezier(0.5, 0, 0.9, 0.55)" }, { transform: "none" }], { duration: FALL_MS })?.finished.then(hit, () => undefined);

  const drop = () => running.splice(0).forEach((moving) => moving.cancel());
  return {
    hurry() {
      if (isOver) return;
      const [from, light] = [getComputedStyle(medal).transform, getComputedStyle(veil).opacity];
      drop();
      veil.style.opacity = light;
      leave(from, HURRY_MS);
    },
    stop() {
      isOver = true;
      drop();
    },
  };
}
