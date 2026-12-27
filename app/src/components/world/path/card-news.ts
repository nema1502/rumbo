"use client";
// Lo que las otras tarjetas de la credencial ya averiguaron y el camino necesita: los sellos de la ruta de stands, el
// equipo y la votación. Cada tarjeta se pone al día sola; si además se lo cuenta al camino, él se pinta en el momento y
// nadie le pregunta dos veces lo mismo al servidor.
import { useEffect, useSyncExternalStore } from "react";
import type { CardTopic, PassPathData } from "./stops.ts";

export type CardNews = Partial<Pick<PassPathData, CardTopic>>;

const NOTHING: CardNews = {};
let news = NOTHING;
const readers = new Set<() => void>();

function publish(next: CardNews): void {
  news = next;
  for (const reader of readers) reader();
}

function subscribe(reader: () => void): () => void {
  readers.add(reader);
  return () => readers.delete(reader);
}

export function useCardNews(): CardNews {
  return useSyncExternalStore(subscribe, () => news, () => NOTHING);
}

/** Lo llama la tarjeta que lo sabe, con lo último que sabe; con undefined, nada. */
export function useTellPath<Topic extends CardTopic>(topic: Topic, value: CardNews[Topic]): void {
  // Como texto: la tarjeta arma el objeto de nuevo en cada vuelta, y así solo se avisa cuando dice otra cosa.
  const said = value === undefined ? null : JSON.stringify(value);
  useEffect(() => {
    if (said !== null) publish({ ...news, [topic]: JSON.parse(said) });
  }, [topic, said]);

  // Cuando la tarjeta se va de la pantalla, lo suyo se olvida: la credencial que se abra después puede ser otra.
  useEffect(
    () => () => {
      const { [topic]: _forgotten, ...rest } = news;
      publish(rest);
    },
    [topic],
  );
}
