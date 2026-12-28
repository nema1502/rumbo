"use client";
// Quién ve qué: se toca a quién mira, y se ve lo que le llega de una persona. Donde no llega su nombre, queda de madera, sin pintar.
import { Fragment, useState, type ReactNode } from "react";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { BigName } from "@/components/scene/BigName.tsx";
import { tick } from "@/components/scene/camera.ts";
import { Person } from "@/components/scene/Person.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { SceneBar } from "@/components/scene/SceneBar.tsx";
import { Stage } from "@/components/entry/Stage.tsx";
import { SOMEONE, VIEWERS, WHO_SEES, type Known, type Viewer } from "./who-sees.ts";
import "./privacy.css";

/** Lo que se dice de cada quien que mira. */
export interface ViewerText {
  /** En su ficha: "Puerta". */
  who: string;
  /** Cómo empieza la frase: "La puerta ve". */
  sees: string;
  /** Lo que ve en lugar del nombre, si no le llega. */
  instead?: string;
  line?: string;
}

interface WhoSeesProps {
  title: string;
  question: string;
  viewers: Record<Viewer, ViewerText>;
  /** Lo que no come la persona inventada. */
  diet: string;
  isle: ReactNode;
}

export function WhoSees({ title, question, viewers, diet, isle }: WhoSeesProps) {
  const [viewer, setViewer] = useState<Viewer>("organizer");
  const known: readonly Known[] = WHO_SEES[viewer];
  const { sees, instead, line } = viewers[viewer];
  const isNamed = known.includes("name");
  const look = (id: Viewer) => {
    setViewer(id);
    tick();
  };
  return (
    <Scene
      className="signup-scene"
      tone="day"
      look={RUMBO_LOOK}
      action={
        <div className="ask-chips" role="group" aria-label={question}>
          {VIEWERS.map((id) => (
            <button key={id} type="button" className="chip-big toca" aria-pressed={id === viewer} onClick={() => look(id)}>
              {viewers[id].who}
            </button>
          ))}
        </div>
      }
    >
      <SceneBar aside={title} />
      <h1 className="oculto-visual">{question}</h1>
      <div className="ask llegan" aria-live="polite">
        <Fragment key={viewer}>
          <p className="why-title">{sees}</p>
          <BigName as="p" height={60}>
            {isNamed ? SOMEONE.name : (instead ?? SOMEONE.account)}
          </BigName>
          <p className="event-when seen">
            {known.includes("email") && <strong data-dato>{SOMEONE.email}</strong>}
            {known.includes("diet") && <strong data-dato>{diet}</strong>}
            {line && <span>{line}</span>}
          </p>
        </Fragment>
      </div>
      <Stage isle={isle}>
        <div className="stage-who">
          <Person key={String(isNamed)} className="me painted" seed={SOMEONE.name} bare={!isNamed} />
        </div>
      </Stage>
    </Scene>
  );
}
