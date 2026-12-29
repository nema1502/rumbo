"use client";
// El saludo de la medianoche de fin de año. Va arriba del año, que está escrito en luces: entre los dos dicen "Feliz 2027".
import { useState, type CSSProperties } from "react";
import { useT } from "@/i18n/client.tsx";
import { usePinned, type Pin } from "./usePinned.ts";

interface GreetingProps {
  /** Cuántos segundos pasaron desde las doce. */
  since(): number;
  /** Con el motor sigue al año. Sin él, tiene su lugar en el papel del dibujo. */
  pin?: Pin;
}

export function Greeting({ since, pin }: GreetingProps) {
  const t = useT();
  const element = usePinned<HTMLParagraphElement>(pin, "year");
  // Quien llega tarde lo encuentra ya escrito: su entrada empieza donde iría.
  const [late] = useState(since);
  return (
    <p className="world-greeting" ref={element} aria-hidden="true" style={{ "--late": `${-Math.max(0, late)}s` } as CSSProperties}>
      <span>{t("mundo.anio.feliz")}</span>
    </p>
  );
}
