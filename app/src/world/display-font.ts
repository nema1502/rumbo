// La letra de los títulos de la app (docs/marca.md), para escribir en un lienzo.

/** La misma, en ese tamaño, como la pide un lienzo. */
export function displayFont(size: number): string {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--display");
  return `800 ${size}px ${family || "system-ui, sans-serif"}`;
}

/** Un lienzo no espera a la tipografía: si todavía no llegó, escribe con otra. Esto la pide, y después hay que repintar. */
export async function displayFontReady(): Promise<void> {
  try {
    await document.fonts.load(displayFont(48));
  } catch {
    // Sin conexión a la tipografía queda la del sistema.
  }
}
