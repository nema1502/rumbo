// In English: the logo with its name, as a single drawing. It is for wherever our typeface may not be: the image of a shared
// link, the printed pass, the brand guide. The header sets the word as text instead (Marca.tsx).
//
// El logo con el nombre, en una sola pieza: para donde no está nuestra letra, como la imagen que sale al compartir un evento o la
// computadora de quien imprime las credenciales. Va aparte de aro.ts para que la palabra dibujada no viaje a cada teléfono.
import { ARO, draw, markSvg } from "./aro.ts";

/** "Rumbo" en Bricolage Grotesque 800 (licencia OFL), ya en trazos: la línea de base está en 0 y la R mide 660 de alto. */
export const NAME =
  "M57 0V-660H335Q385 -660 428 -652Q471 -644 504.5 -628Q538 -612 562 -589Q586 -566 598.5 -535Q611 -504 611 -465Q611 -432 600 -404.5Q589 -377 566.5 -355.5Q544 -334 510 -320Q476 -306 429 -300V-288Q488 -284 521 -263.5Q554 -243 571.5 -210Q589 -177 600 -135L637 0H458L430 -125Q423 -163 408.5 -184.5Q394 -206 370.5 -215Q347 -224 310 -224H219V0ZM219 -346H321Q380 -346 411.5 -368.5Q443 -391 443 -439Q443 -487 414 -511Q385 -535 325 -535H219ZM862 14Q772 14 727 -48Q682 -110 682 -237V-528H844V-251Q844 -183 863.5 -152.5Q883 -122 922 -122Q947 -122 966 -134.5Q985 -147 998.5 -171Q1012 -195 1019 -229Q1026 -263 1026 -307V-528H1188V-224V0H1055L1054 -181H1039Q1028 -112 1006 -69Q984 -26 949 -6Q914 14 862 14ZM1270 0V-321V-528H1401L1402 -348H1418Q1429 -416 1451 -459Q1473 -502 1506.5 -522Q1540 -542 1586 -542Q1633 -542 1664 -520.5Q1695 -499 1711.5 -456Q1728 -413 1731 -348H1744Q1756 -417 1781 -459.5Q1806 -502 1842 -522Q1878 -542 1923 -542Q1966 -542 1998 -525.5Q2030 -509 2051.5 -476.5Q2073 -444 2083.5 -395Q2094 -346 2094 -281V0H1932V-263Q1932 -310 1924.5 -341Q1917 -372 1901 -387.5Q1885 -403 1860 -403Q1831 -403 1808.5 -381Q1786 -359 1773.5 -317.5Q1761 -276 1761 -218V0H1603V-263Q1603 -311 1594.5 -341.5Q1586 -372 1570 -387.5Q1554 -403 1529 -403Q1500 -403 1478.5 -382Q1457 -361 1444.5 -320Q1432 -279 1432 -218V0ZM2497 14Q2449 14 2413 -5.5Q2377 -25 2354 -63.5Q2331 -102 2322 -159H2307L2306 0H2170V-229V-711H2332V-545Q2332 -520 2329 -491.5Q2326 -463 2321 -432Q2316 -401 2309 -369H2327Q2338 -427 2361 -465Q2384 -503 2419.5 -522Q2455 -541 2501 -541Q2564 -541 2610.5 -508.5Q2657 -476 2682.5 -414.5Q2708 -353 2708 -265Q2708 -175 2681.5 -113Q2655 -51 2607.5 -18.5Q2560 14 2497 14ZM2438 -116Q2470 -116 2493.5 -134.5Q2517 -153 2529.5 -186.5Q2542 -220 2542 -262Q2542 -305 2530 -338Q2518 -371 2495.5 -390.5Q2473 -410 2441 -410Q2422 -410 2405.5 -403Q2389 -396 2375.5 -383.5Q2362 -371 2352 -354Q2342 -337 2336.5 -316Q2331 -295 2331 -271V-256Q2331 -228 2338 -203Q2345 -178 2359 -158Q2373 -138 2393 -127Q2413 -116 2438 -116ZM3013 14Q2934 14 2873.5 -17Q2813 -48 2779 -109.5Q2745 -171 2745 -264Q2745 -359 2779.5 -420.5Q2814 -482 2875 -512Q2936 -542 3014 -542Q3094 -542 3154.5 -511Q3215 -480 3249 -418.5Q3283 -357 3283 -264Q3283 -168 3247.5 -106.5Q3212 -45 3150.5 -15.5Q3089 14 3013 14ZM3017 -104Q3051 -104 3074 -121Q3097 -138 3108.5 -172Q3120 -206 3120 -254Q3120 -307 3107.5 -343Q3095 -379 3070.5 -398.5Q3046 -418 3010 -418Q2977 -418 2954 -401Q2931 -384 2919.5 -350Q2908 -316 2908 -266Q2908 -187 2936.5 -145.5Q2965 -104 3017 -104Z";

/**
 * El cuadro del logo con el nombre, y dónde va cada parte. La marca mide poco más de dos R de alto y va casi pegada, porque el
 * dibujo ya trae su aire; la palabra va centrada con el aro y no con la aguja, que asoma más por arriba.
 */
export const LOCKUP = { width: 212.21, height: 64, mark: "translate(-5.32 -0.5)", name: "translate(61.98 47.2) scale(0.04545)" };

/** Como texto SVG, para un cuadro de esas medidas. Con `single` va de una sola tinta: es para donde la punta no se vería. */
export function lockupSvg(ink: string, { single = false }: { single?: boolean } = {}): string {
  const mark = single ? `<path d="${draw(ARO).single}" fill="${ink}"/>` : markSvg(ARO, ink);
  return `<g transform="${LOCKUP.mark}">${mark}</g><g transform="${LOCKUP.name}"><path d="${NAME}" fill="${ink}"/></g>`;
}
