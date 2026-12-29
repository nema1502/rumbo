"use client";
// El sello de la credencial encendida. Primero es su lugar vacío, con la aguja que busca mientras Stellar contesta. Después cae
// (drop.ts), y queda pegado en la esquina, un poco torcido. Al tocarlo se abre su ventana.
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isStill, whenWatched } from "@/components/scene/camera.ts";
import { useT } from "@/i18n/client.tsx";
import "./badge.css";
import type { SealStage } from "../pass/glow/GlowCard.tsx";
import { dropSeal } from "./drop.ts";
import type { BadgeFace } from "./face.ts";
import { Medal, MedalFlash, MedalSlot } from "./Medal.tsx";
import type { PassBadge } from "./useBadge.ts";

const BadgeDialog = dynamic(() => import("./BadgeDialog.tsx").then((m) => m.BadgeDialog), { ssr: false });

/** Lo que se ve la credencial entera antes de que caiga: el número ya pegó, y la persona ya la miró. */
const LOOK_MS = 1500;

interface SealProps {
  passId: string;
  accessKey: string;
  event: string;
  /** El día y la hora en que entró, ya escritos. */
  when: string;
  face: BadgeFace;
  own: PassBadge;
  stage: SealStage;
}

export function Seal({ passId, accessKey, event, when, face, own, stage }: SealProps) {
  const t = useT();
  const { badge, isComing, hasFallen, keep } = own;
  const { isCovered, strike, onMove } = stage;
  const root = useRef<HTMLDivElement>(null);
  const show = useRef<HTMLDivElement>(null);
  const medal = useRef<HTMLSpanElement>(null);
  const [wasThere] = useState(hasFallen.current && badge !== null);
  const [step, setStep] = useState<"waits" | "falls" | "rests">(wasThere ? "rests" : "waits");
  // Si la borra, el sello desaparece enseguida pero la ventana sigue abierta para confirmarlo.
  const [opened, setOpened] = useState<{ from: DOMRect; badge: NonNullable<PassBadge["badge"]> } | null>(null);
  const hasBadge = badge !== null;
  const isReady = hasBadge && !isCovered;
  const isDown = step === "rests";

  // Cae cuando la persona está mirando, y una sola vez.
  useEffect(() => (isReady && step === "waits" ? whenWatched(LOOK_MS, () => setStep(isStill() ? "rests" : "falls")) : undefined), [isReady, step]);
  useEffect(() => {
    if (step !== "waits") hasFallen.current = true;
  }, [step, hasFallen]);
  // Mientras cae, o está por caer, la credencial no da la vuelta: se le movería el lugar
  useEffect(() => onMove(step === "falls" || (isReady && !isDown)), [onMove, step, isReady, isDown]);

  useLayoutEffect(() => {
    if (step !== "falls" || !show.current || !root.current) return;
    const drop = dropSeal({ show: show.current, place: root.current, strike, onRest: () => setStep("rests") });
    // Con un toque, o con cualquier tecla, no hace falta mirarla entera
    const gone = new AbortController();
    for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, drop.hurry, { signal: gone.signal });
    return () => (gone.abort(), drop.stop());
  }, [step, strike]);

  // Son cientos de piezas: no se arma de nuevo con cada paso.
  const drawing = useMemo(() => <Medal {...face} />, [face]);
  return (
    <div ref={root} className="seal">
      {/* No se va de golpe: si nadie contestó, se apaga; si contestó, el sello le cae encima */}
      <span className="seal-print" data-on={(isComing || hasBadge) && !isDown ? "" : undefined} aria-hidden="true">
        <MedalSlot look={face.look} />
        <i className={isComing ? "busca" : undefined} />
      </span>
      {badge && (
        // Antes de caer ya está dibujado, sin que se vea: de acá lo copia la imagen para compartir (glow/story.ts)
        <button type="button" className="seal-medal toca" data-down={isDown ? "" : undefined} inert={!isDown} aria-label={t("insignia.sello.abrir")} aria-haspopup="dialog" onClick={() => setOpened({ from: medal.current!.getBoundingClientRect(), badge })}>
          <span ref={medal}>
            {drawing}
            <i className="seal-glint" />
          </span>
          <small aria-hidden="true">{t("insignia.sello.tuya")}</small>
        </button>
      )}
      <span className="oculto-visual" role="status">
        {hasBadge && isDown && !wasThere && t("insignia.sello.llego")}
      </span>
      {step === "falls" &&
        createPortal(
          <div ref={show} className="seal-show" aria-hidden="true">
            <i className="seal-veil" />
            <div className="seal-big">
              <div className="seal-flash">
                <MedalFlash />
              </div>
              <div className="seal-big-medal">
                {drawing}
                <i className="seal-shine">
                  <i className="seal-sheen" />
                </i>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {opened && createPortal(<BadgeDialog passId={passId} accessKey={accessKey} event={event} when={when} face={face} badge={badge ?? opened.badge} from={opened.from} onChange={keep} onClose={() => setOpened(null)} />, document.body)}
    </div>
  );
}
