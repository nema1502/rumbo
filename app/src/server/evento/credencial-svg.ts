// La credencial para imprimir, como SVG de 100 por 150 milímetros: el evento arriba, el QR grande con su
// margen blanco, el nombre legible a dos metros y lo que le toca a la persona. Las fuentes son las de la
// marca si están instaladas; si no, la sans serif del sistema, y se lee igual.
import { LOCKUP, lockupSvg } from "../../components/marca/wordmark.ts";
import { makeT } from "../../i18n/index.ts";
import type { Lang } from "../../i18n/types.ts";
import { isStaffKind, kindLabelKey } from "../../lib/credential-kinds.ts";
import { renderQrMatrix } from "../../lib/qr-svg.ts";
import type { BenefitState, CredentialView } from "./credencial.ts";
import { formatEventWhen, formatEventWhere } from "./fecha.ts";

/** Una unidad es un cuarto de milímetro: 400 por 600 son 100 por 150 milímetros. */
const W = 400;
const H = 600;
const MARGIN = 12;
const BAND_H = 112;
const QR_SIZE = 200;
/** Las letras de doce puntos que entran de borde a borde, con las anchas de una impresora que no tiene la nuestra. */
const LINE_CHARS = 50;

const FONT_DISPLAY = "'Bricolage Grotesque', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
const FONT_TEXT = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Los colores del tema día (docs/marca.md): el papel se imprime. */
const COLOR = {
  papel: "#F7F2E8",
  blanco: "#FFFFFF",
  tinta: "#0F1C2E",
  tinta2: "#3D4B5F",
  apagado: "#5B6675",
  acento: "#E8541E",
  acentoChip: "#B43A0A",
  verde: "#0A7060",
  amarillo: "#F5C451",
  linea: "#DDD7CC",
};

const STATE_COLOR: Record<BenefitState, string> = {
  pendiente: COLOR.acentoChip,
  canjeado: COLOR.verde,
  pagada: COLOR.verde,
  paraRetirar: COLOR.acentoChip,
  sorteo: COLOR.apagado,
  ganado: COLOR.tinta,
  entregado: COLOR.verde,
};

export function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? c);
}

/** Corta un texto en líneas de hasta maxChars, por palabras. La última lleva puntos suspensivos si no entra. */
export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars || !current) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    const last = kept[maxLines - 1] ?? "";
    kept[maxLines - 1] = `${last.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
    return kept;
  }
  return lines.map((line) => (line.length > maxChars ? `${line.slice(0, maxChars - 1).trimEnd()}…` : line));
}

/** El QR como un solo trazo, con quiet módulos de margen blanco alrededor (la marca pide al menos dos). */
function qrPath(payload: string, x: number, y: number, size: number, quiet = 2): string {
  const matrix = renderQrMatrix(payload);
  const n = matrix.length;
  const cell = size / (n + quiet * 2);
  const parts: string[] = [];
  for (let r = 0; r < n; r++) {
    const row = matrix[r] ?? [];
    for (let c = 0; c < n; c++) {
      if (!row[c]) continue;
      const px = (x + (c + quiet) * cell).toFixed(2);
      const py = (y + (r + quiet) * cell).toFixed(2);
      parts.push(`M${px} ${py}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`);
    }
  }
  return parts.join("");
}

/**
 * El logo con el nombre, dibujado: quien imprime no tiene por qué tener nuestra letra. La marca mide menos de un centímetro y va
 * igual con el aro acostado, porque una impresora tiene muchos más puntos que una pantalla. Sobre una banda naranja la punta no
 * se vería, así que ahí va con una sola tinta.
 */
function logo(x: number, y: number, height: number, color: string, onOrange: boolean): string {
  return `<g transform="translate(${x} ${y}) scale(${(height / LOCKUP.height).toFixed(4)})" aria-hidden="true">${lockupSvg(color, { single: onOrange })}</g>`;
}

function text(x: number, y: number, content: string, attrs: string): string {
  return `<text x="${x}" y="${y}" ${attrs}>${escapeXml(content)}</text>`;
}

/** El nombre, a dos metros: una línea grande si entra, dos más chicas si no. */
function nameLines(name: string): { lines: string[]; size: number; lineHeight: number } {
  const clean = name.trim();
  if (clean.length <= 16) return { lines: [clean], size: 32, lineHeight: 36 };
  if (clean.length <= 22) return { lines: [clean], size: 26, lineHeight: 30 };
  const two = wrapText(clean, 22, 2);
  if (two.every((line) => line.length <= 22)) return { lines: two, size: 24, lineHeight: 28 };
  return { lines: wrapText(clean, 30, 2), size: 18, lineHeight: 22 };
}

export function renderCredentialSvg(view: CredentialView, lang: Lang): string {
  const t = makeT(lang);
  const when = formatEventWhen(lang, view.event);
  const where = formatEventWhere(view.event);
  const left = MARGIN + 20;
  const right = W - MARGIN - 20;
  const center = W / 2;

  const eventLines = wrapText(view.event.name, 30, 2);
  const eventY = eventLines.length === 1 ? MARGIN + 84 : MARGIN + 74;
  const eventText = eventLines
    .map((line, i) => text(left, eventY + i * 22, line, `font-family="${FONT_DISPLAY}" font-weight="800" font-size="18" letter-spacing="-0.4" fill="${COLOR.papel}"`))
    .join("\n  ");

  // Un evento de varios días dice también cuándo termina, y eso no entra en un renglón: va en dos, y el lugar baja uno.
  const whenLines = wrapText(`${when.date}, ${when.time}`, LINE_CHARS, 2);
  const whenY = MARGIN + BAND_H + (whenLines.length === 1 ? 26 : 20);
  const whenStep = whenLines.length === 1 ? 18 : 15;
  const whenText = [
    ...whenLines.map((line, i) => text(left, whenY + i * whenStep, line, `font-family="${FONT_TEXT}" font-weight="600" font-size="12" fill="${COLOR.tinta2}"`)),
    text(left, whenY + whenLines.length * whenStep, wrapText(where, LINE_CHARS, 1)[0] ?? "", `font-family="${FONT_TEXT}" font-weight="500" font-size="12" fill="${COLOR.tinta2}"`),
  ].join("\n  ");

  const qrX = center - QR_SIZE / 2;
  const qrY = MARGIN + BAND_H + 56;

  const name = nameLines(view.person.name);
  const nameTop = qrY + QR_SIZE + 40;
  const nameText = name.lines
    .map((line, i) => text(center, nameTop + i * name.lineHeight, line, `font-family="${FONT_DISPLAY}" font-weight="800" font-size="${name.size}" letter-spacing="-0.6" text-anchor="middle" fill="${COLOR.tinta}"`))
    .join("\n  ");
  const afterName = nameTop + (name.lines.length - 1) * name.lineHeight;

  // La entrada y, si hay algo que decir, el estado: "Con almuerzo. Entrada paga." Para una inscripción
  // gratis sin entrar todavía, el nombre de la entrada alcanza.
  // Quien no es asistente lleva su tipo (Jurado, Mentora o mentor...) en vez del nombre de la entrada, y la banda
  // de arriba va en el color del acento: en una pila de credenciales impresas se distingue de lejos.
  const staff = isStaffKind(view.kind);
  const status = view.checkedIn ? t("estado.entro") : view.paid ? t("evento.credencial.paga") : null;
  const parts = [staff ? t(kindLabelKey(view.kind)) : view.ticketType.name, view.team ? t("kit.credencial.equipo", { nombre: view.team }) : null, status].filter((p): p is string => Boolean(p));
  const ticketLine = parts.length > 1 ? `${parts.join(". ")}.` : (parts[0] ?? "");
  const bandColor = staff ? COLOR.acentoChip : COLOR.tinta;
  const ticketY = afterName + 22;
  const dividerY = ticketY + 14;

  // Las filas de canjes entran entre la línea divisoria y la frase del pie, nunca encima de ella: con un nombre
  // de dos líneas hay lugar para tres; con uno de una, para cuatro. Lo que no entra se resume en "+N", que ocupa
  // la última fila que sí entra.
  const footerY = H - MARGIN - 16;
  const rowStart = dividerY + 24;
  const rowH = 22;
  const lastRowY = footerY - 20;
  const slots = Math.max(1, Math.floor((lastRowY - rowStart) / rowH) + 1);
  const shown = view.benefits.length <= slots ? view.benefits.length : Math.max(1, slots - 1);
  const rows = view.benefits.slice(0, shown);
  const extra = view.benefits.length - rows.length;
  const benefitRows = rows
    .map((b, i) => {
      const y = rowStart + i * rowH;
      const label = t(`evento.beneficio.${b.state}`);
      // Con un estado corto entra más del nombre y del puesto antes de cortar.
      const largo = Math.min(46, 52 - label.length);
      const nombre = b.station ? `${wrapText(b.name, largo - 17, 1)[0]}, ${b.station}` : b.name;
      const pill =
        b.state === "ganado"
          ? `<rect x="${right - label.length * 6.4 - 14}" y="${y - 12}" width="${label.length * 6.4 + 14}" height="17" rx="8.5" fill="${COLOR.amarillo}"/>`
          : "";
      return (
        `${pill}\n  ` +
        text(left, y, wrapText(nombre, largo, 1)[0] ?? "", `font-family="${FONT_TEXT}" font-weight="500" font-size="12" fill="${COLOR.tinta}"`) +
        "\n  " +
        text(right - (b.state === "ganado" ? 7 : 0), y, label, `font-family="${FONT_TEXT}" font-weight="700" font-size="11" text-anchor="end" fill="${STATE_COLOR[b.state]}"`)
      );
    })
    .join("\n  ");
  const extraText = extra > 0 ? text(left, rowStart + rows.length * rowH, `+${extra}`, `font-family="${FONT_TEXT}" font-weight="500" font-size="12" fill="${COLOR.apagado}"`) : "";
  const noBenefits = view.benefits.length === 0 ? text(left, rowStart, t("evento.credencial.sinBeneficios"), `font-family="${FONT_TEXT}" font-size="12" fill="${COLOR.apagado}"`) : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="150mm" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(`${t("evento.credencial.titulo")}: ${view.person.name}, ${view.event.name}`)}">
  <title>${escapeXml(`${view.person.name}, ${view.event.name}`)}</title>
  <rect width="${W}" height="${H}" fill="${COLOR.papel}"/>
  <rect x="${MARGIN}" y="${MARGIN}" width="${W - MARGIN * 2}" height="${H - MARGIN * 2}" rx="20" fill="${COLOR.blanco}" stroke="${COLOR.linea}"/>
  <clipPath id="band"><rect x="${MARGIN}" y="${MARGIN}" width="${W - MARGIN * 2}" height="${H - MARGIN * 2}" rx="20"/></clipPath>
  <rect x="${MARGIN}" y="${MARGIN}" width="${W - MARGIN * 2}" height="${BAND_H}" fill="${bandColor}" clip-path="url(#band)"/>
  ${logo(left - 0.2, MARGIN + 18, 27, COLOR.papel, staff)}
  ${text(right, MARGIN + 37, view.number !== null ? t("evento.credencial.numero", { n: view.number, total: view.total }) : t("evento.credencial.sinNumero"), `font-family="${FONT_TEXT}" font-weight="600" font-size="11.5" text-anchor="end" fill="${COLOR.papel}" opacity="0.9"`)}
  ${eventText}
  ${whenText}
  <rect x="${qrX - 1}" y="${qrY - 1}" width="${QR_SIZE + 2}" height="${QR_SIZE + 2}" rx="12" fill="${COLOR.blanco}" stroke="${COLOR.linea}"/>
  <path d="${qrPath(view.qrPayload, qrX, qrY, QR_SIZE)}" fill="${COLOR.tinta}"/>
  <text transform="translate(${qrX - 12} ${qrY + QR_SIZE / 2}) rotate(-90)" font-family="${FONT_TEXT}" font-weight="700" font-size="9.5" letter-spacing="1" text-anchor="middle" fill="${COLOR.apagado}">${escapeXml(t("evento.credencial.impresa").toUpperCase())}</text>
  ${nameText}
  ${text(center, ticketY, ticketLine, `font-family="${FONT_TEXT}" font-weight="600" font-size="12" text-anchor="middle" fill="${COLOR.tinta2}"`)}
  <line x1="${left}" y1="${dividerY}" x2="${right}" y2="${dividerY}" stroke="${COLOR.linea}"/>
  ${benefitRows}
  ${extraText}
  ${noBenefits}
  ${text(center, footerY, t("evento.credencial.mostra"), `font-family="${FONT_TEXT}" font-size="10.5" text-anchor="middle" fill="${COLOR.apagado}"`)}
</svg>
`;
}

/**
 * La hoja de credenciales para imprimir desde el navegador: las credenciales de siempre (renderCredentialSvg,
 * 100 por 150 milímetros cada una, dos por hoja A4, una fila de dos por página) adentro de una sola página con
 * fondo claro y un botón que abre el diálogo de impresión. Las credenciales llevan su propio papel delante
 * (#F7F2E8), así que se imprimen tal cual; el fondo de la hoja queda claro aunque un SVG del futuro sea oscuro.
 * Sale por partes (la cabecera, una por fila de dos, el cierre) para mandarla a medida que se arma.
 */
export function* credentialSheetParts(views: CredentialView[], lang: Lang): Generator<string, void> {
  const t = makeT(lang);
  // Cada credencial trae su clipPath con id="band": en una sola página los ids se repiten y el navegador
  // resuelve todos los url(#band) contra el primero, y las esquinas de la banda quedan desalineadas.
  // Cada una con su id.
  const deUna = (view: CredentialView, index: number) =>
    renderCredentialSvg(view, lang).replace('id="band"', `id="band-${index}"`).replace("url(#band)", `url(#band-${index})`);
  const nombre = views[0]?.event.name;
  yield `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXml(nombre ? `${nombre}, ${t("evento.credencial.titulo")}` : t("evento.credencial.titulo"))}</title>
<style>
  :root { color-scheme: light; }
  html { background: ${COLOR.papel}; }
  body { margin: 0; padding: 24px 0 32px; font-family: ${FONT_TEXT}; }
  .barra { display: flex; align-items: center; justify-content: center; gap: 14px; max-width: 210mm; margin: 0 auto 18px; padding: 0 4mm; box-sizing: border-box; }
  .barra button { font: inherit; font-weight: 700; border: none; border-radius: 10px; background: ${COLOR.acento}; color: #fff; padding: 11px 26px; cursor: pointer; }
  .barra button:hover { filter: brightness(1.06); }
  .barra .n { color: ${COLOR.apagado}; font-size: 14px; }
  .pareja { display: flex; justify-content: center; gap: 6mm; margin: 0 0 8mm; }
  .credencial { width: 100mm; height: 150mm; background: ${COLOR.papel}; box-shadow: 0 2px 12px rgba(15, 28, 46, 0.18); }
  .credencial svg { display: block; }
  @page { size: A4 portrait; margin: 10mm 0; }
  @media print {
    html { background: ${COLOR.papel}; }
    body { padding: 0; }
    .barra { display: none; }
    .credencial { box-shadow: none; }
    .pareja { gap: 5mm; margin: 0; }
    /* El salto va antes de cada fila menos la primera. Si fuera después, algo que el navegador agregue al final de la página, como una
       extensión, dejaba una hoja en blanco. */
    .pareja + .pareja { break-before: page; }
  }
</style>
</head>
<body>
<div class="barra">
  <button onclick="window.print()">${escapeXml(t("panel.informe.imprimir"))}</button>
  <span class="n">${escapeXml(t("panel.contador.credenciales"))}: ${views.length}</span>
</div>
`;
  for (let i = 0; i < views.length; i += 2) {
    const par = views.slice(i, i + 2).map((view, k) => `<div class="credencial">${deUna(view, i + k)}</div>`).join("");
    yield `<div class="pareja">${par}</div>\n`;
  }
  yield `</body>
</html>
`;
}
