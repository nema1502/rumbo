// The pictures of the brand guide (docs/marca.md) and the loose logos that go with it. scripts/iconos.mjs writes them, from the
// same drawing as everything else.
//
// Las imágenes de la guía de marca y los logos sueltos para bajar. Salen del mismo dibujo que todo lo demás
// (src/components/marca/aro.ts). Ninguna lleva texto: lo que dicen está en la guía, que se lee en cualquier pantalla.
import { ARO, BOX, CREAM, FIRME, INK, REST, TIP_COLOR, draw, markSvg, tilted } from "../../src/components/marca/aro.ts";

const PAPER = "#F7F2E8";

/** "Rumbo" ya dibujado, para que el logo con el nombre se vea igual donde no está la letra: Bricolage Grotesque 800, licencia OFL. */
const NAME =
  "M57 0V-660H335Q385 -660 428 -652Q471 -644 504.5 -628Q538 -612 562 -589Q586 -566 598.5 -535Q611 -504 611 -465Q611 -432 600 -404.5Q589 -377 566.5 -355.5Q544 -334 510 -320Q476 -306 429 -300V-288Q488 -284 521 -263.5Q554 -243 571.5 -210Q589 -177 600 -135L637 0H458L430 -125Q423 -163 408.5 -184.5Q394 -206 370.5 -215Q347 -224 310 -224H219V0ZM219 -346H321Q380 -346 411.5 -368.5Q443 -391 443 -439Q443 -487 414 -511Q385 -535 325 -535H219ZM862 14Q772 14 727 -48Q682 -110 682 -237V-528H844V-251Q844 -183 863.5 -152.5Q883 -122 922 -122Q947 -122 966 -134.5Q985 -147 998.5 -171Q1012 -195 1019 -229Q1026 -263 1026 -307V-528H1188V-224V0H1055L1054 -181H1039Q1028 -112 1006 -69Q984 -26 949 -6Q914 14 862 14ZM1270 0V-321V-528H1401L1402 -348H1418Q1429 -416 1451 -459Q1473 -502 1506.5 -522Q1540 -542 1586 -542Q1633 -542 1664 -520.5Q1695 -499 1711.5 -456Q1728 -413 1731 -348H1744Q1756 -417 1781 -459.5Q1806 -502 1842 -522Q1878 -542 1923 -542Q1966 -542 1998 -525.5Q2030 -509 2051.5 -476.5Q2073 -444 2083.5 -395Q2094 -346 2094 -281V0H1932V-263Q1932 -310 1924.5 -341Q1917 -372 1901 -387.5Q1885 -403 1860 -403Q1831 -403 1808.5 -381Q1786 -359 1773.5 -317.5Q1761 -276 1761 -218V0H1603V-263Q1603 -311 1594.5 -341.5Q1586 -372 1570 -387.5Q1554 -403 1529 -403Q1500 -403 1478.5 -382Q1457 -361 1444.5 -320Q1432 -279 1432 -218V0ZM2497 14Q2449 14 2413 -5.5Q2377 -25 2354 -63.5Q2331 -102 2322 -159H2307L2306 0H2170V-229V-711H2332V-545Q2332 -520 2329 -491.5Q2326 -463 2321 -432Q2316 -401 2309 -369H2327Q2338 -427 2361 -465Q2384 -503 2419.5 -522Q2455 -541 2501 -541Q2564 -541 2610.5 -508.5Q2657 -476 2682.5 -414.5Q2708 -353 2708 -265Q2708 -175 2681.5 -113Q2655 -51 2607.5 -18.5Q2560 14 2497 14ZM2438 -116Q2470 -116 2493.5 -134.5Q2517 -153 2529.5 -186.5Q2542 -220 2542 -262Q2542 -305 2530 -338Q2518 -371 2495.5 -390.5Q2473 -410 2441 -410Q2422 -410 2405.5 -403Q2389 -396 2375.5 -383.5Q2362 -371 2352 -354Q2342 -337 2336.5 -316Q2331 -295 2331 -271V-256Q2331 -228 2338 -203Q2345 -178 2359 -158Q2373 -138 2393 -127Q2413 -116 2438 -116ZM3013 14Q2934 14 2873.5 -17Q2813 -48 2779 -109.5Q2745 -171 2745 -264Q2745 -359 2779.5 -420.5Q2814 -482 2875 -512Q2936 -542 3014 -542Q3094 -542 3154.5 -511Q3215 -480 3249 -418.5Q3283 -357 3283 -264Q3283 -168 3247.5 -106.5Q3212 -45 3150.5 -15.5Q3089 14 3013 14ZM3017 -104Q3051 -104 3074 -121Q3097 -138 3108.5 -172Q3120 -206 3120 -254Q3120 -307 3107.5 -343Q3095 -379 3070.5 -398.5Q3046 -418 3010 -418Q2977 -418 2954 -401Q2931 -384 2919.5 -350Q2908 -316 2908 -266Q2908 -187 2936.5 -145.5Q2965 -104 3017 -104Z";
/** El alto de la R en esas unidades, y dónde termina la o. */
const NAME_CAP = 660;
const NAME_END = 3283;

const picture = (width, height, inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Rumbo">\n${inside}\n</svg>\n`;
const place = (x, y, scale, inside) => `<g transform="translate(${x} ${y})${scale === 1 ? "" : ` scale(${scale})`}">${inside}</g>`;
const single = (pose, color) => `<path d="${draw(pose).single}" fill="${color}"/>`;

/** El logo con el nombre: la marca mide poco más de dos R de alto y va casi pegada, porque el dibujo ya trae su aire. */
const NAME_X = 61.98;
const NAME_BASE = 47.2;
const NAME_SCALE = 30 / NAME_CAP;
const LOCKUP_WIDTH = Number((NAME_X + NAME_END * NAME_SCALE + 1).toFixed(2));
const lockup = (ink) => `${place(-5.32, -0.5, 1, markSvg(ARO, ink))}${place(NAME_X, NAME_BASE, NAME_SCALE.toFixed(5), `<path d="${NAME}" fill="${ink}"/>`)}`;

/** De arriba a abajo: el logo de día y de noche; con una sola tinta; y a los tamaños de verdad, donde cambia el dibujo. */
function versions() {
  const cell = (x, color, inside) => `<rect x="${x}" y="260" width="300" height="180" fill="${color}"/>${inside}`;
  const sizes = [[ARO, 48, 930], [ARO, 32, 1006], [FIRME, 24, 1072], [FIRME, 16, 1128]];
  return picture(
    1200,
    440,
    `<rect width="600" height="260" fill="${PAPER}"/><rect x="600" width="600" height="260" fill="${INK}"/>
${place(141, 82, 1.5, lockup(INK))}${place(741, 82, 1.5, lockup(CREAM))}
${cell(0, "#FFFFFF", place(102, 302, 1.5, single(ARO, "#000000")))}${cell(300, "#000000", place(402, 302, 1.5, single(ARO, "#FFFFFF")))}
${cell(600, "#F5C451", place(702, 302, 1.5, single(ARO, INK)))}${cell(900, "#FFFFFF", sizes.map(([pose, size, x]) => place(x, 350 - size / 2, size / BOX, markSvg(pose, INK))).join(""))}`,
  );
}

/** El aire alrededor: el ancho de la aguja por cada lado, dibujado con la aguja misma. */
function clearSpace() {
  const scale = 3.2;
  const unit = 2 * ARO.half * scale;
  const [x, y] = [260, 116];
  const box = { left: x, top: y + 2 * scale, right: x + LOCKUP_WIDTH * scale, bottom: y + 61 * scale };
  const ruler = (cx, cy, turn) => `<g transform="translate(${cx} ${cy}) rotate(${turn})"><path d="M${-unit / 2} 0H${unit / 2}M${-unit / 2} -9V9M${unit / 2} -9V9" fill="none" stroke="${TIP_COLOR}" stroke-width="4"/></g>`;
  const [middleX, middleY] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  return picture(
    1200,
    440,
    `<rect width="1200" height="440" fill="${PAPER}"/>
<rect x="${box.left - unit}" y="${box.top - unit}" width="${box.right - box.left + 2 * unit}" height="${box.bottom - box.top + 2 * unit}" fill="#FFFFFF" stroke="${INK}" stroke-opacity=".35" stroke-width="2" stroke-dasharray="7 7"/>
<rect x="${box.left}" y="${box.top}" width="${box.right - box.left}" height="${box.bottom - box.top}" fill="${PAPER}"/>
${place(x, y, scale, lockup(INK))}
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
  const area = `x="-90" y="-120" width="180" height="240"`;
  const mask = (name, inside) => `<mask id="${id}${name}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="#fff"/>${inside}</mask>`;
  const rings = Array.from({ length: count }, (_, i) => height(i));
  return `<g transform="rotate(${ARO.angle})">${mask("a", rings.map((y) => `<path d="${nearHalf(y)}" stroke="#000" ${air}/>`).join(""))}${mask("b", `<g mask="url(#${id}a)"><path d="${point}" stroke="#000" ${air}/></g>`)}
<g mask="url(#${id}b)">${rings.map((y, i) => `<path d="${ring(y)}" fill-rule="evenodd" fill="${RINGS[i]}"${count > 1 ? ` stroke="${INK}" ${air} paint-order="stroke"` : ""}/>`).join("")}</g>
<g mask="url(#${id}a)"><path d="M${-half} ${top}L0 ${top - tip}L${half} ${top}L0 ${bottom + tail}Z" fill="${INK}"${count > 1 ? ` stroke="${INK}" ${air} paint-order="stroke"` : ""}/><path d="M${-half} ${top}H${half}L0 ${bottom + tail}Z" fill="${CREAM}"/><path d="${point}Z" fill="${TIP_COLOR}"/></g></g>`;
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
const named = (ink) => () => picture(LOCKUP_WIDTH, BOX, lockup(ink));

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
