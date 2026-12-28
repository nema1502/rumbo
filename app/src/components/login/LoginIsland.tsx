// La isla de Rumbo de noche, con la puerta cerrada: es lo que hay del otro lado del ingreso. La cámara se acerca un poco con cada
// paso (login.css), la aguja de la plaza busca mientras se espera, y al entrar la puerta se abre y tiende el puente.
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Person } from "@/components/scene/Person.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import { TILT, VIEW, lying } from "@/world/flat/view.ts";
import type { OptionalPlaceId } from "@/world/types.ts";

const PLACES: readonly OptionalPlaceId[] = ["stage", "vote", "coffee", "raffle", "food"];
/** Tapa la aguja quieta del dibujo: es el centro de la plaza, por adentro de su línea. */
const PLAZA_RADIUS = 42;

interface LoginIslandProps {
  isOpen: boolean;
  isSearching?: boolean;
  /** Quien cruza el puente apenas se abre, si se sabe quién es. */
  guest?: string;
}

export function LoginIsland({ isOpen, isSearching = false, guest }: LoginIslandProps) {
  const c = paintFor(RUMBO_LOOK, "night");
  return (
    <div className="login-island">
      <FlatMap look={RUMBO_LOOK} places={PLACES} open={isOpen} light="night" />
      {isSearching && (
        <svg className="login-search" viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`} aria-hidden="true">
          <ellipse {...lying(PLAZA_RADIUS)} fill={c("plaza")} />
          <g transform={`scale(1 ${TILT})`}>
            <g className="busca">
              <path d="M0-41 11 0 0-5-11 0Z" fill={c("point")} />
              <path d="M0 41-11 0 0 5 11 0Z" fill={c("plazaLine")} />
            </g>
          </g>
        </svg>
      )}
      {isOpen && guest && <Person className="login-guest" seed={guest} pose="walk" />}
    </div>
  );
}
