// Lo que va en una bolsa: de cada línea de una cuenta, su dibujo, su color y cuántas son.
import type { ChargeItem } from "@/lib/cobros/reglas.ts";
import type { Packed } from "./Bag.tsx";

export const packedOf = (items: readonly ChargeItem[]): Packed[] => items.map(({ name, qty, tone }, i) => ({ id: String(i), name, qty, paint: tone ?? 1 }));
