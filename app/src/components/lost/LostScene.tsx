"use client";

// Una sola referencia de cliente para el 404: Next también lo incluye en rutas válidas.
// Así SceneBar y BrowserTint no piden la entrada de /admin (con la billetera) al armar.
// Cuando algo no está: el mar de noche sin ninguna isla. La aguja busca un rato y termina apuntando al botón, que es por donde se
// sigue. Lo usan la página que no existe, la credencial que no abre y la copia que el celular ya no tiene.
import type { ReactNode } from "react";
import { EmptySea, RUMBO_LOOK, SeaNeedle } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import "@/components/album/album.css";
import "./lost.css";

interface LostSceneProps {
  title: string;
  /** Qué hacer ahora, en una frase. */
  line: string;
  action?: ReactNode;
}

export function LostScene({ title, line, action }: LostSceneProps) {
  const isle = (
    <EmptySea>
      <SeaNeedle className="lost-needle" />
    </EmptySea>
  );
  return (
    <Scene className="island-cover lost" tone="night" look={RUMBO_LOOK} isle={isle} action={action} menu>
      <h1 className="empty-cover-title">{title}</h1>
      <p className="lost-line">{line}</p>
    </Scene>
  );
}
