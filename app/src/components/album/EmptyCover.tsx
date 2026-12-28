// La tapa del álbum cuando no hay ningún evento: el mar de noche, y la costa punteada de la isla que falta.
import type { ReactNode } from "react";
import { Scene } from "@/components/scene/Scene.tsx";
import { EmptySea, RUMBO_LOOK } from "./EmptySea.tsx";
import "./album.css";

export function EmptyCover({ title, stamp, action }: { title: string; /** Quien la va a llenar, parada sobre el aro. */ stamp?: ReactNode; action?: ReactNode }) {
  return (
    <Scene className="island-cover empty-cover" tone="night" look={RUMBO_LOOK} isle={<EmptySea outline />} action={action} menu>
      <h1 className="empty-cover-title">{title}</h1>
      {stamp}
    </Scene>
  );
}
