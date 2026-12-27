// Deja que un guion importe los componentes de la app (.tsx) tal como están. Node ya entiende TypeScript, pero no las
// etiquetas: las traduce el mismo TypeScript que revisa los tipos, así que no hay nada nuevo que instalar. Las hojas de
// estilo que un componente importa no pintan nada acá, y se saltean.
//
//   import "./lib/componentes.mjs";
//   const { FlatMap } = await import("../src/world/FlatMap.tsx");
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

/** En la app, "@/" es su carpeta src (tsconfig.json). */
const SRC = new URL("../../src/", import.meta.url);

const compilerOptions = { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX };

registerHooks({
  resolve: (name, context, nextResolve) => nextResolve(name.startsWith("@/") ? new URL(name.slice(2), SRC).href : name, context),
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
