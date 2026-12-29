// La insignia de haber estado en un evento, como medalla de oro: con su isla adentro y su nombre grabado (badge/Medal.tsx). Mientras no tiene
// prueba, o en el editor mientras no se la marca, va su lugar vacío con la aguja. No usa hooks.
import { medalFace } from "@/components/badge/face.ts";
import { Medal, MedalSlot } from "@/components/badge/Medal.tsx";
import { BARE_ISLAND } from "@/components/album/IslandView.tsx";
import type { EventIsland } from "@/components/world/cover/event-island.ts";

export function ProfileMedal({ name, island = BARE_ISLAND, isLit }: { name: string; island?: EventIsland; isLit: boolean }) {
  return (
    <span className="perfil-coin" data-lit={isLit || undefined}>
      {isLit ? (
        <Medal {...medalFace({ look: island.look, places: island.places, at: null, timezone: undefined, number: null, engraved: [name] })} />
      ) : (
        <>
          <MedalSlot look={island.look} />
          <i />
        </>
      )}
    </span>
  );
}
