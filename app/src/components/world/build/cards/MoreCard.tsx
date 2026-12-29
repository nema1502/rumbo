"use client";
// Lo que no es publicar: dejarlo para después, afinar lo que la isla no muestra, o seguir con el mapa simple.
import { useT } from "@/i18n/client.tsx";
import { Icon, type IconName } from "@/world/icons.tsx";
import type { SaveNext } from "@/world/saving.ts";
import { SimpleMapOption } from "../SimpleMap.tsx";
import { Card } from "./Card.tsx";

interface MoreCardProps {
  onSave(next: SaveNext): void;
  onClose(): void;
}

export function MoreCard({ onSave, onClose }: MoreCardProps) {
  const t = useT();
  const option = (next: SaveNext, icon: IconName, title: string, help?: string) => (
    <button type="button" className="build-option" onClick={() => onSave(next)}>
      <Icon name={icon} />
      <span>
        <strong>{t(title)}</strong>
        {help && <small>{t(help)}</small>}
      </span>
    </button>
  );
  return (
    <Card icon="list" title={t("mundo.armar.opciones")} onClose={onClose}>
      {option("keep", "clock", "mundo.armar.guardar", "mundo.armar.guardarAyuda")}
      {option("details", "tools", "mundo.armar.detalles")}
      <SimpleMapOption />
    </Card>
  );
}
