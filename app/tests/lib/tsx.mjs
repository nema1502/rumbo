// Para que una prueba pueda dibujar una pantalla de verdad: Node no entiende JSX ni hojas de estilo, y acá se le da la versión
// en JavaScript de cada .tsx y una hoja vacía. Lo registra dibujar.mjs con module.register.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const COMO = { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2024 };

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/link") return { url: new URL("./link.mjs", import.meta.url).href, shortCircuit: true };
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
  if (!url.endsWith(".tsx")) return nextLoad(url, context);
  const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: COMO, fileName: url });
  return { format: "module", source: outputText, shortCircuit: true };
}
