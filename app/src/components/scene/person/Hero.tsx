// La persona de la credencial encendida (pass/glow): la misma de siempre (Figure.tsx), en grande, con proporción de héroe y a contraluz.
// Hay tres figuras, y a cada persona le toca una según su nombre, siempre la misma (look.ts).
import { Cape, capeShape } from "./hero/Cape.tsx";
import { Coat, coatShape } from "./hero/Coat.tsx";
import type { HeroProps } from "./hero/kit.tsx";
import { Street, streetShape } from "./hero/Street.tsx";
import type { PersonLook } from "./look.ts";

export type { HeroFinish } from "./hero/kit.tsx";

/** `seated`: cuánto crece entera en su silla de ruedas. En dos de ellas la cabeza queda más abajo, y así llena el mismo lugar que de pie. */
const FIGURES = [
  { Figure: Coat, shape: coatShape, seated: 1.12 },
  { Figure: Cape, shape: capeShape, seated: 1.12 },
  { Figure: Street, shape: streetShape, seated: 1 },
] as const;

/** Lo que va adentro del svg. El papel es el de siempre (PAPER, en Figure.tsx), y la ropa que vuela se sale un poco de los costados. */
export function Hero({ look, finish }: HeroProps) {
  const { Figure } = FIGURES[look.figure];
  return <Figure look={look} finish={finish} />;
}

/** Su contorno entero, en trazos sueltos: con esto se dibuja el resplandor que lleva atrás. El primero es lo que mueve el viento. */
export const heroShape = (look: PersonLook): string[] => FIGURES[look.figure].shape(look).filter(Boolean);

/** De qué tamaño va, contado desde el piso. */
export const heroScale = ({ figure, wheelchair }: PersonLook): number => (wheelchair ? FIGURES[figure].seated : 1);
