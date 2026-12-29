// Lee las hojas de estilo de verdad y dice cuánto vale una medida en una pantalla de ese tamaño, sin abrir un navegador. Alcanza para lo
// que usan las escenas: variables, calc(), min(), max(), clamp(), px, rem, %, vw y vh, y las reglas de @media que miran el ancho y el alto.
import { readFileSync } from "node:fs";

/** Las reglas en orden, cada una con el @media que la envuelve. Lo demás (@keyframes, @supports) no mide nada. */
function rulesOf(css, media = "") {
  const rules = [];
  for (let at = 0, open; (open = css.indexOf("{", at)) >= 0; ) {
    const head = css.slice(at, open).trim();
    let end = open + 1;
    for (let depth = 1; depth > 0; end++) depth += { "{": 1, "}": -1 }[css[end]] ?? 0;
    const body = css.slice(open + 1, end - 1);
    if (head.startsWith("@media")) rules.push(...rulesOf(body, head));
    else if (!head.startsWith("@")) rules.push({ media, selectors: head.split(/,(?![^(]*\))/).map((one) => one.trim()), body });
    at = end;
  }
  return rules;
}

const holds = (media, screen) =>
  !/prefers|print/.test(media) &&
  [...media.matchAll(/\((min|max)-(width|height): ([\d.]+)px\)/g)].every(([, side, what, px]) => (side === "min" ? screen[what] >= px : screen[what] <= px));

const clamp = (least, value, most) => Math.max(least, Math.min(value, most));

/** Las medidas del alto de la pantalla que pone globals.css para todos. */
const EVERYWHERE = { "--dvh": "1dvh", "--svh": "1svh" };

/** `paths`: desde src/, en el orden en que llegan. */
export function styleSheet(...paths) {
  const rules = paths.flatMap((path) => rulesOf(readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")));

  /** Lo que valen las propiedades con esos selectores, que van del que menos manda al que más. */
  function styleOf(selectors, screen) {
    const style = {};
    for (const selector of selectors) {
      for (const { media, selectors: own, body } of rules) {
        if (!own.includes(selector) || !holds(media, screen)) continue;
        for (const [, name, value] of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) style[name] = value.trim();
      }
    }
    return style;
  }

  /** Una medida en píxeles. `whole`: de qué es parte un porcentaje. */
  function pixels(value, vars, screen, whole) {
    const full = (text) => text.replace(/var\((--[\w-]+)(?:, ([^()]+))?\)/g, (_, name, other) => `(${full(vars[name] ?? EVERYWHERE[name] ?? other)})`);
    const units = { px: 1, rem: 16, "%": whole / 100, vw: screen.width / 100, vh: screen.height / 100, dvh: screen.height / 100, svh: screen.height / 100 };
    const sum = full(value)
      .replace(/env\([^)]*\)/g, "0")
      .replace(/([\d.]+)(px|rem|%|vw|[ds]?vh)/g, (_, amount, unit) => `(${amount} * ${units[unit]})`)
      .replaceAll("calc", "")
      .replace(/\b(min|max)\(/g, "Math.$1(");
    return new Function("clamp", `return ${sum}`)(clamp);
  }
  return { styleOf, pixels };
}
