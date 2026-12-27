// La isla de un evento como franja de arriba de su tarjeta, en Mi cuenta y en Mis eventos. Es un adorno: los datos están
// escritos abajo. Si no se pudo leer, la tarjeta queda como estaba.
import { FlatMap } from "@/world/FlatMap.tsx";
import "./cover.css";
import type { EventIsland } from "./event-island.ts";

export function EventBanner({ island }: { island: EventIsland | undefined }) {
  if (!island) return null;
  return (
    <div className="event-banner">
      <FlatMap mini cover look={island.look} places={island.places} />
    </div>
  );
}
