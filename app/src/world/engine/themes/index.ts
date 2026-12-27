// Los mundos que hay. Cada uno se baja solo cuando un evento lo usa.
import type { ThemeId } from "../../types.ts";
import type { WorldTheme } from "./theme.ts";

const LOADERS: Record<ThemeId, () => Promise<WorldTheme>> = {
  island: async () => (await import("./island/index.ts")).island,
  orbit: async () => (await import("./orbit/index.ts")).orbit,
};

export const loadTheme = (id: ThemeId): Promise<WorldTheme> => LOADERS[id]();
