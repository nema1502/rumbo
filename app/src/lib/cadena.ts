// La cadena sobre la que corre la app, para lo que se ve: el servidor lee RUMBO_CHAIN y el navegador
// NEXT_PUBLIC_RUMBO_CHAIN (Next la deja escrita en el paquete). Corre en los dos lados: nada de src/server acá.
//
// Los textos de la interfaz están escritos para Stellar. Con la cadena en Solana, solanaText cambia los nombres
// de la red en la plantilla del texto (antes de rellenar los huecos, así el nombre de un evento no se toca).

/** Si lo que se ve tiene que decir Solana: RUMBO_CHAIN=solana en el servidor o NEXT_PUBLIC_RUMBO_CHAIN=solana en el navegador. */
export function chainIsSolana(): boolean {
  // Escritas así, enteras: Next reemplaza process.env.NEXT_PUBLIC_RUMBO_CHAIN en el paquete del navegador.
  const browser = process.env.NEXT_PUBLIC_RUMBO_CHAIN;
  const server = typeof window === "undefined" ? process.env.RUMBO_CHAIN : undefined;
  return [browser, server].some((v) => (v ?? "").trim().toLowerCase() === "solana");
}

/** Los cambios, en orden: primero lo más largo, para que "stellar.expert" no quede como "Solana.expert". */
const SOLANA_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/stellar\.expert/gi, "Solana Explorer"],
  [/\bSoroban\b/g, "Solana"],
  [/\bXLM\b/g, "SOL"],
  [/\bStellar\b/g, "Solana"],
  [/\bSTELLAR\b/g, "SOLANA"],
];

/** El texto con los nombres de la red de Solana en lugar de los de Stellar. */
export function solanaText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SOLANA_REPLACEMENTS) out = out.replace(pattern, replacement);
  return out;
}

/** El texto como corresponde a la cadena de este servidor (o de este navegador). */
export function chainText(text: string): string {
  return chainIsSolana() ? solanaText(text) : text;
}

/** El nombre de la red, para los pocos lugares que la nombran fuera de los diccionarios. */
export function chainName(): "Solana" | "Stellar" {
  return chainIsSolana() ? "Solana" : "Stellar";
}
