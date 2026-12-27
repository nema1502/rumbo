// Los mundos que hay. Cada uno se baja solo cuando un evento lo usa.
import type { ThemeId } from "../../types.ts";
import type { WorldTheme } from "./theme.ts";

const LOADERS: Record<ThemeId, () => Promise<WorldTheme>> = {
  island: async () => (await import("./island/index.ts")).island,
  // El que flota en el espacio todavía no tiene su dibujo: mientras tanto, se ve la isla.
  orbit: async () => (await import("./island/index.ts")).island,
};

export const loadTheme = (id: ThemeId): Promise<WorldTheme> => LOADERS[id]();
