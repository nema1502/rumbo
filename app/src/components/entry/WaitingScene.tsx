"use client";
// Los segundos que tarda el servidor en anotar a alguien: de noche, la aguja busca y la persona camina adentro de su brújula, que se
// puede hacer girar con el dedo. Queda en el mismo lugar que la credencial: cuando llega, lo único que cambia es que hay un QR.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { nameSize } from "@/components/aura/big-name.ts";
import { BigName } from "@/components/aura/BigName.tsx";
import { isStill } from "@/components/aura/camera.ts";
import { Dial } from "@/components/aura/Dial.tsx";
import { Person } from "@/components/aura/Person.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { useT } from "@/i18n/client.tsx";
import type { WorldLook } from "@/world/types.ts";
import { useWheel } from "./useWheel.ts";
import "./entry.css";

interface WaitingSceneProps {
  look: WorldLook;
  event: string;
  name: string;
  /** Quién camina, si no es quien dice el nombre: en un equipo, su primer integrante. */
  seed?: string;
  /** La isla que duerme, abajo. */
  isle: ReactNode;
  /** Qué se está haciendo. Sin nada, que se está preparando el lugar. */
  status?: string;
  /** Lo que la persona tiene que contestar en el medio: que autoriza a su cuenta. */
  children?: ReactNode;
}

/** El lugar del nombre en una pantalla ancha, al lado de la brújula: el mismo que en la credencial (PassScene.tsx). */
const WIDE_ROOM = { width: 570, height: 270, most: 136 };
/** La isla se dibuja cuando la persona ya cayó: así el salto no comparte el cuadro con cientos de trazos, y en un celular barato no se corta. */
const ISLE_AFTER_MS = 760;

export function WaitingScene({ look, event, name, seed = name, isle, status, children }: WaitingSceneProps) {
  const t = useT();
  const line = useRef<HTMLParagraphElement>(null);
  const wheel = useRef<HTMLDivElement>(null);
  useWheel(wheel);
  const [hasIsle, setIsle] = useState(false);
  useEffect(() => {
    // Sin startTransition: quedaría esperando a la inscripción, que también es una, y la isla no asomaría nunca.
    const timer = setTimeout(() => setIsle(true), isStill() ? 0 : ISLE_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  // El botón que se tocó ya no está: el foco pasa a lo que dice qué se espera.
  useEffect(() => line.current?.focus({ preventScroll: true }), []);
  return (
    <Scene className="waiting" tone="night" look={look} action={children}>
      <SceneBar event={event} />
      <div className="waiting-wheel" ref={wheel}>
        <Dial needle="search">
          <Person className="me" seed={seed} pose="walk" />
        </Dial>
      </div>
      <div className="waiting-who" style={{ "--wide-name": `${nameSize(name, WIDE_ROOM)}px` } as CSSProperties}>
        <BigName as="p" height={104} most={66}>
          {name}
        </BigName>
        <p className="waiting-status a-la-vista" role="status" tabIndex={-1} ref={line}>
          {/* Si hay algo que contestar, lo dice la pregunta */}
          {children ? null : (status ?? t("aura.espera"))}
        </p>
      </div>
      <div className="waiting-isle">{hasIsle && isle}</div>
    </Scene>
  );
}
