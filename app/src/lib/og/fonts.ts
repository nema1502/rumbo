// Las letras de la marca para las imágenes de compartir. next/og trae una sola, que no es la nuestra: el nombre del evento salía
// con otra cara que en su página. Son los mismos archivos que usan los informes impresos (app/informes/fuentes, licencia OFL), y
// next.config.ts los manda con estas rutas.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describeForLog } from "../../server/log.ts";

/** El nombre con el que se piden en `fontFamily`. */
export const OG_FONTS = { display: "Bricolage", text: "Inter" } as const;

const FILES = [
  { name: OG_FONTS.display, file: "BricolageGrotesque96pt-ExtraBold.ttf", weight: 800 },
  { name: OG_FONTS.text, file: "Inter-SemiBold.ttf", weight: 600 },
] as const;

interface OgFont {
  name: string;
  data: Buffer;
  weight: 600 | 800;
  style: "normal";
}

const load = (): Promise<OgFont[]> =>
  Promise.all(FILES.map(async ({ file, ...font }) => ({ ...font, style: "normal" as const, data: await readFile(join(process.cwd(), "informes", "fuentes", file)) })));

let fonts: Promise<OgFont[] | undefined> | null = null;

/** Si faltaran, la imagen sale igual, con la letra de next/og: un enlace sin imagen es peor que uno con otra letra. */
export function ogFonts(): Promise<OgFont[] | undefined> {
  fonts ??= load().catch((error: unknown) => {
    console.warn(`[og] No se pudieron leer las tipografías: ${describeForLog(error)}`);
    return undefined;
  });
  return fonts;
}
