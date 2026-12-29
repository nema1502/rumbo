export function clases(...partes: Array<string | false | undefined | null>): string {
  return partes.filter(Boolean).join(" ");
}
