// Dibuja un componente de la app sin navegador: corre el archivo de verdad con un React de mentira, que guarda el estado entre una
// vuelta y otra y deja los relojes quietos hasta que la prueba los toca. Lo que no se pasa en `imports` sale de src/, así las vistas
// en las que se reparte una pantalla también son las de verdad.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const SRC = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), "src");
const require = createRequire(import.meta.url);
const COMPILER = { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 };

/** `path`: desde src/, como "components/escaner/Escaner.tsx". */
export function componente(path, imports = {}) {
  const slots = [], effects = [], timers = [], intervals = [];
  let index = 0;
  const changed = (old, deps) => !old || deps.some((dep, i) => dep !== old.deps[i]);
  const react = {
    createContext(value) { const context = { value }; context.Provider = ({ value: now, children }) => { context.value = now; return { type: "Fragment", props: { children } }; }; return context; },
    useContext: (context) => context.value,
    cache: (read) => read,
    useDeferredValue: (value) => value,
    useLayoutEffect: (...effect) => react.useEffect(...effect),
    useActionState(action, initial) { const i = index++; slots[i] ??= { state: initial }; return [slots[i].state, async (data) => { slots[i].state = await action(slots[i].state, data); }]; },
    useState(value) { const i = index++; if (!(i in slots)) slots[i] = typeof value === "function" ? value() : value; return [slots[i], (next) => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }]; },
    useRef(value) { const i = index++; return slots[i] ??= { current: value }; },
    useCallback(fn, deps) { const i = index++; if (changed(slots[i], deps)) slots[i] = { deps, fn }; return slots[i].fn; },
    useMemo(make, deps) { const i = index++; if (changed(slots[i], deps)) slots[i] = { deps, made: make() }; return slots[i].made; },
    useEffect(fn, deps) { const i = index++; const old = slots[i]; if (!changed(old, deps)) return; old?.cleanup?.(); slots[i] = { deps }; effects.push(() => { slots[i].cleanup = fn(); }); },
  };
  const jsx = (type, props) => ({ type, props });
  const known = { react, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" }, ...imports };
  const start = (list) => (fn, ms) => { const timer = { fn, ms, active: true }; list.push(timer); return timer; };
  const stop = (timer) => { if (timer) timer.active = false; };

  const loaded = new Map();
  function load(file) {
    if (file.endsWith(".css")) return {};
    // Lo que usa React se arma acá, con el de mentira. Lo demás (src/lib) lo carga Node tal cual.
    if (!file.endsWith(".tsx") && !file.startsWith(join(SRC, "components"))) return require(file);
    if (loaded.has(file)) return loaded.get(file);
    const exports = {};
    loaded.set(file, exports);
    const code = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: COMPILER }).outputText;
    const resolve = (name) => {
      if (name in known) return known[name];
      if (name.startsWith("@/")) return load(join(SRC, name.slice(2)));
      return name.startsWith(".") ? load(join(dirname(file), name)) : require(name);
    };
    new Function("require", "exports", "setTimeout", "clearTimeout", "setInterval", "clearInterval", code)(resolve, exports, start(timers), stop, start(intervals), stop);
    return exports;
  }

  const main = load(join(SRC, path));
  return {
    exports: main,
    timers,
    intervals,
    dispose() { for (const slot of slots) slot?.cleanup?.(); },
    render(name, props = {}) { index = 0; const tree = main[name](props); while (effects.length) effects.shift()(); return tree; },
  };
}

/** Todo lo que se dibujó, también adentro de las vistas que no guardan nada: se comprueba lo que ve la persona. */
export function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  const drawn = typeof tree.type === "function" ? nodes(tree.type(tree.props)) : [];
  return [tree, ...drawn, ...nodes([tree.props?.children].flat(Infinity))];
}

/** Las piezas de las escenas, sin su movimiento: lo que llevan adentro es lo que importa. */
export const SCENE_PARTS = {
  "@/components/scene/Dial.tsx": { Dial: "Dial" },
  "@/components/scene/Pop.tsx": { Pop: "Pop" },
  "@/components/scene/Why.tsx": { Why: "Why" },
  "@/components/scene/SceneBar.tsx": { SceneBar: ({ event, aside }) => ({ type: "SceneBar", props: { children: [event, aside] } }) },
};
