// The pictures of the brand guide (docs/marca.md) and the loose logos that go with it. scripts/iconos.mjs writes them, from the
// same drawing as everything else.
//
// Las imágenes de la guía de marca y los logos sueltos para bajar. Salen del mismo dibujo que todo lo demás
// (src/components/marca/aro.ts). Ninguna lleva texto: lo que dicen está en la guía, que se lee en cualquier pantalla.
import { ARO, BOX, CREAM, FIRME, INK, OVERLAP, REST, TIP_COLOR, draw, markSvg, tilted } from "../../src/components/marca/aro.ts";
import { LOCKUP, lockupSvg } from "../../src/components/marca/wordmark.ts";

const PAPER = "#F7F2E8";

const picture = (width, height, inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Rumbo">\n${inside}\n</svg>\n`;
const place = (x, y, scale, inside) => `<g transform="translate(${x} ${y})${scale === 1 ? "" : ` scale(${scale})`}">${inside}</g>`;
const single = (pose, color) => `<path d="${draw(pose).single}" fill="${color}"/>`;

/** De arriba a abajo: el logo de día y de noche; con una sola tinta; y a los tamaños de verdad, donde cambia el dibujo. */
function versions() {
  const cell = (x, color, inside) => `<rect x="${x}" y="260" width="300" height="180" fill="${color}"/>${inside}`;
  const sizes = [[ARO, 48, 930], [ARO, 32, 1006], [FIRME, 24, 1072], [FIRME, 16, 1128]];
  return picture(
    1200,
    440,
    `<rect width="600" height="260" fill="${PAPER}"/><rect x="600" width="600" height="260" fill="${INK}"/>
${place(141, 82, 1.5, lockupSvg(INK))}${place(741, 82, 1.5, lockupSvg(CREAM))}
${cell(0, "#FFFFFF", place(102, 302, 1.5, single(ARO, "#000000")))}${cell(300, "#000000", place(402, 302, 1.5, single(ARO, "#FFFFFF")))}
${cell(600, "#F5C451", place(702, 302, 1.5, single(ARO, INK)))}${cell(900, "#FFFFFF", sizes.map(([pose, size, x]) => place(x, 350 - size / 2, size / BOX, markSvg(pose, INK))).join(""))}`,
  );
}

/** El aire alrededor: el ancho de la aguja por cada lado, dibujado con la aguja misma. */
function clearSpace() {
  const scale = 3.2;
  const unit = 2 * ARO.half * scale;
  const [x, y] = [260, 116];
  const box = { left: x, top: y + 2 * scale, right: x + LOCKUP.width * scale, bottom: y + 61 * scale };
  const ruler = (cx, cy, turn) => `<g transform="translate(${cx} ${cy}) rotate(${turn})"><path d="M${-unit / 2} 0H${unit / 2}M${-unit / 2} -9V9M${unit / 2} -9V9" fill="none" stroke="${TIP_COLOR}" stroke-width="4"/></g>`;
  const [middleX, middleY] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  return picture(
    1200,
    440,
    `<rect width="1200" height="440" fill="${PAPER}"/>
<rect x="${box.left - unit}" y="${box.top - unit}" width="${box.right - box.left + 2 * unit}" height="${box.bottom - box.top + 2 * unit}" fill="#FFFFFF" stroke="${INK}" stroke-opacity=".35" stroke-width="2" stroke-dasharray="7 7"/>
<rect x="${box.left}" y="${box.top}" width="${box.right - box.left}" height="${box.bottom - box.top}" fill="${PAPER}"/>
${place(x, y, scale, lockupSvg(INK))}
${ruler(box.left - unit / 2, middleY, 0)}${ruler(box.right + unit / 2, middleY, 0)}${ruler(middleX, box.top - unit / 2, 90)}${ruler(middleX, box.bottom + unit / 2, 90)}`,
  );
}

/** Lo que no se hace, de izquierda a derecha: estirarlo, girarlo, cambiarle el color a la punta, sombra, sin aire, aro acostado y chico. */
function wrongUses() {
  const cross = `<circle r="17" fill="#A51D17"/><path d="M-6 -6 6 6M6 -6 -6 6" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>`;
  const drawing = draw(ARO);
  const closed = draw({ ...ARO, gap: 0 });
  const uses = [
    `<g transform="translate(12 60) scale(2.6 1.05)">${markSvg(ARO, INK)}</g>`,
    `<g transform="translate(100 94) rotate(-35) scale(1.9) translate(-32 -32)">${markSvg(ARO, INK)}</g>`,
    place(39, 33, 1.9, `<path d="${drawing.ink}" fill="${INK}"/><path d="${drawing.tip}" fill="#12806C"/>`),
    place(39, 33, 1.9, `<g transform="translate(3.500 3.500)" opacity=".3">${single(ARO, INK)}</g>${markSvg(ARO, INK)}`),
    place(39, 33, 1.9, `<path d="${closed.ink}" fill="${INK}"/><path d="${closed.tip}" fill="${TIP_COLOR}"/>`),
    place(92, 86, 16 / BOX, markSvg(ARO, INK)),
  ];
  return picture(1200, 200, `<rect width="1200" height="200" fill="${PAPER}"/>\n${uses.map((use, i) => place(i * 200, 0, 1, `${use}${place(170, 30, 1, cross)}`)).join("\n")}`);
}

/** Los colores de los aros, de noche: el de cada evento lo elige quien lo organiza. */
const RINGS = ["#2FBFA6", "#F5C451", "#5C97F2", "#F0729F", "#A084EE", "#FF7A45", "#2FBFA6", "#F5C451"];

/**
 * La aguja con un aro por cada evento, el más nuevo arriba. Son las medidas del logo: con uno solo, es el logo. El aire entre
 * un aro y el de abajo se pinta del color del fondo; el de la aguja se recorta, como en el logo.
 */
function stack(count, id) {
  const { rx, ry, side, front, tip, tail, half, gap } = ARO;
  const step = 9;
  const [ix, iy] = [rx - side, ry - front];
  const height = (i) => (count - 1) * step * 0.5 - i * step;
  const [top, bottom] = [height(count - 1), height(0)];
  const ring = (y) => `M${-rx} ${y}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0ZM${-ix} ${y}a${ix} ${iy} 0 1 1 ${2 * ix} 0a${ix} ${iy} 0 1 1 ${-2 * ix} 0Z`;
  const nearHalf = (y) => `M${-rx} ${y}A${rx} ${ry} 0 0 0 ${rx} ${y}H${ix}A${ix} ${iy} 0 0 1 ${-ix} ${y}Z`;
  const air = `stroke-width="${2 * gap}" stroke-miterlimit="14"`;
  const point = `M${-half} ${top}L0 ${top - tip}L${half} ${top}`;
  const lift = (half * (1 - OVERLAP / tip)).toFixed(2);
  const area = `x="-90" y="-120" width="180" height="240"`;
  const mask = (name, inside) => `<mask id="${id}${name}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="#fff"/>${inside}</mask>`;
  const rings = Array.from({ length: count }, (_, i) => height(i));
  return `<g transform="rotate(${ARO.angle})">${mask("a", rings.map((y) => `<path d="${nearHalf(y)}" stroke="#000" ${air}/>`).join(""))}${mask("b", `<g mask="url(#${id}a)"><path d="${point}" stroke="#000" ${air}/></g>`)}
<g mask="url(#${id}b)">${rings.map((y, i) => `<path d="${ring(y)}" fill-rule="evenodd" fill="${RINGS[i]}"${count > 1 ? ` stroke="${INK}" ${air} paint-order="stroke"` : ""}/>`).join("")}</g>
<g mask="url(#${id}a)"><path d="M${-half} ${top}L0 ${top - tip}L${half} ${top}L0 ${bottom + tail}Z" fill="${INK}"${count > 1 ? ` stroke="${INK}" ${air} paint-order="stroke"` : ""}/><path d="M-${lift} ${top - OVERLAP}H${lift}L${half} ${top}L0 ${bottom + tail}L${-half} ${top}Z" fill="${CREAM}"/><path d="${point}Z" fill="${TIP_COLOR}"/></g></g>`;
}

const oneRingPerEvent = () =>
  picture(1200, 420, `<rect width="1200" height="420" fill="${INK}"/>\n${[[1, 170, 236], [3, 440, 222], [5, 730, 210], [8, 1030, 196]].map(([count, x, y]) => place(x, y, 2.5, stack(count, `n${count}`))).join("\n")}`);

/** La marca que baila y se planta, cuadro por cuadro. Quien pidió menos movimiento la ve quieta. */
function dance() {
  const [frames, seconds, still] = [72, 4.5, 24];
  const settle = (t) => 1 - (1 - t) ** 3;
  const drawings = Array.from({ length: frames }, (_, i) => {
    const t = i / (frames - 1);
    const lean = 7 * Math.sin(Math.PI * Math.min(1, t * 1.2)) - (t > 0.86 ? 2.4 * Math.sin(((t - 0.86) / 0.14) * Math.PI) : 0);
    return i === frames - 1 ? draw(ARO) : draw(tilted(REST.tilt + lean, REST.turn + 1080 * settle(t)), 1);
  });
  const each = 100 / (frames + still);
  const groups = drawings.map(({ ink, tip }, i) => `<g${i === frames - 1 ? ' class="last"' : ` style="animation-delay:${((i * seconds) / (frames + still)).toFixed(3)}s"`}><path d="${ink}"/><path class="tip" d="${tip}"/></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -18 104 100" width="260" height="250" role="img" aria-label="Rumbo">
<style>
path { fill: ${CREAM} } .tip { fill: ${TIP_COLOR} }
g { visibility: hidden; animation: one ${seconds}s step-end infinite }
.last { animation: last ${seconds}s step-end infinite }
@keyframes one { 0% { visibility: visible } ${each.toFixed(3)}% { visibility: hidden } }
@keyframes last { 0% { visibility: hidden } ${((frames - 1) * each).toFixed(3)}% { visibility: visible } }
@media (prefers-reduced-motion: reduce) { g { animation: none } .last { animation: none; visibility: visible } }
</style>
<rect x="-20" y="-18" width="104" height="100" fill="${INK}"/>
${groups.join("\n")}
</svg>
`;
}

const loose = (pose, ink) => () => picture(BOX, BOX, markSvg(pose, ink));
const looseSingle = (pose) => () => picture(BOX, BOX, single(pose, "currentColor"));
const named = (ink) => () => picture(LOCKUP.width, LOCKUP.height, lockupSvg(ink));

export const guidePictures = {
  "docs/marca/aro.svg": loose(ARO, INK),
  "docs/marca/aro-noche.svg": loose(ARO, CREAM),
  "docs/marca/aro-una-tinta.svg": looseSingle(ARO),
  "docs/marca/aro-con-nombre.svg": named(INK),
  "docs/marca/aro-con-nombre-noche.svg": named(CREAM),
  "docs/marca/firme.svg": loose(FIRME, INK),
  "docs/marca/firme-noche.svg": loose(FIRME, CREAM),
  "docs/marca/firme-una-tinta.svg": looseSingle(FIRME),
  "docs/marca/versiones.svg": versions,
  "docs/marca/aire.svg": clearSpace,
  "docs/marca/asi-no.svg": wrongUses,
  "docs/marca/un-aro-por-evento.svg": oneRingPerEvent,
  "docs/marca/baila.svg": dance,
};
