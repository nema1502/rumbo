import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { makeT } from "../src/i18n/index.ts";

const codigo = ts.transpileModule(readFileSync(new URL("../src/app/e/[slug]/listo/page.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const jsx = (type, props) => ({ type, props });

for (const lang of ["es", "en"]) {
  test(`listo permite copiar el enlace y no promete correo aun con Resend (${lang})`, async () => {
    const piezas = {
      "react/jsx-runtime": { jsx, jsxs: jsx },
      "@/components/evento/BotonCopiarEnlace.tsx": { BotonCopiarEnlace: "Copiar" },
      "@/i18n/server.ts": { getLang: () => lang, getT: () => makeT(lang) },
      "@/server/evento/credencial.ts": { loadCredential: () => ({
        event: { slug: "feria" }, pass: { id: "ABC", account: null }, ticketType: {}, person: { email: "ana@example.org" }, number: null,
      }) },
      "@/server/evento/fecha.ts": { formatEventWhen: () => ({}), formatEventWhere: () => "" },
      "@/server/mailer.ts": { getMailer: () => ({ kind: "resend" }) },
    };
    const exports = {};
    new Function("require", "exports", codigo)(nombre => piezas[nombre] ?? {}, exports);
    const { props } = await exports.default({ params: { slug: "feria" }, searchParams: { pase: "ABC", k: "clave" } });
    const copiar = props.accion.props.children.find(n => n.type === "Copiar");
    assert.equal(copiar?.props.href, "/p/ABC?k=clave");
    assert.equal(copiar.props.etiqueta, lang === "es" ? "Copiar el enlace" : "Copy the link");
    assert.doesNotMatch(props.bajada, /ana@example.org|te mandamos|we sent/i);
  });
}
