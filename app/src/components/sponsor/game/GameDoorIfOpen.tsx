"use client";
// La misma puerta, donde la página no sabe si hay evento de práctica: lo pregunta al mostrarse. Si no hay, o no contesta, no sale nada.
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client.tsx";
import { GameDoor } from "./GameDoor.tsx";

export function GameDoorIfOpen() {
  const t = useT();
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    const asking = new AbortController();
    fetch("/api/auspiciar", { signal: asking.signal })
      .then((answer) => answer.json())
      .then(({ deal }: { deal: unknown }) => setOpen(Boolean(deal)))
      .catch(() => undefined);
    return () => asking.abort();
  }, []);
  return isOpen ? <GameDoor t={t} /> : null;
}
