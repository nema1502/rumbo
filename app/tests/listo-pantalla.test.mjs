import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { makeT } from "../src/i18n/index.ts";
import { credentialHref } from "../src/server/cuenta.ts";
import { nodes } from "./lib/componente.mjs";

const jsx = (type, props) => ({ type, props });
const porNombre = new Proxy({}, { get: (_, nombre) => nombre });
function pagina(ruta) {
  const codigo = ts.transpileModule(readFileSync(new URL(`../src/app/${ruta}/page.tsx`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return (piezas, params, searchParams) => {
    const exports = {};
    new Function("require", "exports", codigo)(nombre => piezas[nombre] ?? porNombre, exports);
    return exports.default({ params, searchParams });
  };
}
const listo = pagina("e/[slug]/listo");
const pase = pagina("p/[passId]");

function pantalla(lang, account = null, revoked = false) {
  const event = { slug: "feria", name: "Feria" };
  return {
    "next/navigation": { notFound: () => { throw new Error("404"); }, redirect: href => { throw new Error(`redirect:${href}`); } },
    "@/server/cuenta.ts": { credentialHref },
    "@/server/organizador.ts": { organizerFromCookies: () => ({ publicKey: "cuenta" }) },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/i18n/server.ts": { getLang: () => lang, getT: () => makeT(lang) },
    "@/server/evento/credencial.ts": {
      loadCredential: (id, key) => {
        if (id !== "ABC" || key !== "clave") return null;
        if (revoked) return { revoked: true, slug: event.slug };
        return { event, pass: { id, account }, ticketType: {}, person: { email: "ana@example.org" }, live: {}, number: null };
      },
      shownPass: () => ({}),
    },
    "@/server/evento/fecha.ts": { formatEventWhen: () => ({}), formatEventWhere: () => "" },
    "@/server/evento/aliados.ts": { eventAllies: () => null },
    "@/server/evento/camino.ts": { passPath: () => null },
    "@/server/evento/equipo.ts": { passTeamState: () => null },
    "@/server/evento/lugar.tsx": { eventPlace: () => ({}) },
    "@/server/repo.ts": { getRepo: () => ({ getEventBySlug: slug => slug === event.slug ? event : null }) },
    "@/server/stands.ts": { getPassRoute: () => null },
    "@/world/templates.ts": { defaultLook: () => ({}) },
    "@/server/mailer.ts": { getMailer: () => ({ kind: "resend" }) },
  };
}

const params = { passId: "ABC" };
const search = { pase: "ABC", k: "clave" };
for (const revoked of [false, true]) {
  test(`listo comprueba el evento y la clave antes de redirigir (baja: ${revoked})`, async () => {
    const piezas = pantalla("es", null, revoked);
    await assert.rejects(listo(piezas, { slug: "feria" }, search), { message: "redirect:/p/ABC?k=clave" });
    await assert.rejects(listo(piezas, { slug: "otro" }, search), /404/);
    for (const k of [undefined, "otra", ["clave"]]) {
      await assert.rejects(listo(piezas, { slug: "feria" }, { ...search, k }), /404/);
      await assert.rejects(pase(piezas, params, { k }), /404/);
    }
  });
}

for (const lang of ["es", "en"]) {
  test(`la credencial muestra solo la baja, sin el enlace personal (${lang})`, async () => {
    const vista = await pase(pantalla(lang, null, true), params, search);
    const baja = await vista.type(vista.props);
    assert.equal(baja.type, "AlreadyIn");
    assert.deepEqual(baja.props, { event: "Feria", name: "", pass: { revoked: true }, hasAccounts: false, back: "/e/feria" });
  });

  for (const account of [null, "cuenta", "otra"]) {
    test(`la hoja permite copiar sin prometer correo con Resend (${lang}, cuenta: ${account})`, async () => {
      const vista = await pase(pantalla(lang, account), params, { k: "clave" });
      const hoja = nodes(vista).find(n => n.type === "PassSheet");
      const copiar = nodes(hoja).filter(n => n.type === "BotonCopiarEnlace");
      assert.equal(copiar.length, 1);
      assert.deepEqual(copiar[0].props, {
        href: "/p/ABC?k=clave",
        etiqueta: lang === "es" ? "Copiar el enlace" : "Copy the link",
        listo: lang === "es" ? "Enlace copiado" : "Link copied",
      });
      const texto = JSON.stringify(vista);
      assert.ok(texto.includes(makeT(lang)(account === "cuenta" ? "evento.listo.textoCuenta" : "evento.listo.texto")));
      if (account !== "cuenta") assert.doesNotMatch(texto, /Mi cuenta|My account/i);
      assert.doesNotMatch(texto, /ana@example.org|te mandamos|we sent|correo|email/i);
    });
  }
}
