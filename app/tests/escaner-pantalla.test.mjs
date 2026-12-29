import assert from "node:assert/strict";
import { test } from "node:test";
import { makeT } from "../src/i18n/index.ts";
import { SCENE_PARTS, componente, nodes } from "./lib/componente.mjs";
import "./lib/entorno.mjs";
import { aLaVista, dibujar } from "./lib/dibujar.mjs";

const { Veredicto } = await import("../src/components/escaner/Veredicto.tsx");

for (const [lang, label] of [["es", "Este celular:"], ["en", "This phone:"]]) {
  test(`el mismo puesto identifica cada celular sin abrir el menú (${lang})`, () => {
    const view = componente("components/escaner/ScanTop.tsx", {
      ...SCENE_PARTS,
      "@/components/ui.tsx": { Chip: "Chip" },
      "@/i18n/client.tsx": { useT: () => makeT(lang) },
    });
    for (const id of ["a1b2c3d4", "e5f67890"]) {
      const header = view.render("ScanTop", {
        event: "Rumbo", station: "Puerta", scannerId: `${id}-privado`,
        counts: { pending: 0, duplicate: 0, rejected: 0, synced: 0 },
      });
      const bar = nodes(header).find((node) => node.type === "SceneBar");
      const visible = nodes(bar).filter((node) => node.type === "span").map((node) => node.props.children);
      assert.ok(visible.includes(label));
      assert.ok(visible.includes(id));
      assert.doesNotMatch(JSON.stringify(header), /privado/);
    }
    // En el recorrido de muestra no hay ningún celular que buscar en el panel
    const sample = view.render("ScanTop", { event: "Rumbo", station: "Puerta", scannerId: null, counts: { pending: 0, duplicate: 0, rejected: 0, synced: 0 } });
    assert.ok(!nodes(sample).some((node) => node.props?.children === label));
  });
}

for (const [lang, dice, pide] of [
  ["es", "Cuenta para el auspicio", "Para que cuente, leé ahora la de su celular"],
  ["en", "Counts for the sponsor", "To make it count, scan the pass on their phone now"],
]) {
  test(`el verde de la impresa pide leer el celular, y el amarillo dice que contó (${lang})`, () => {
    const persona = { action: "checkin", passId: "AAAAAAAA", name: "Ana Prueba", credential: "attendee", team: null, diet: null };
    const ve = (veredicto, auspicio) =>
      aLaVista(dibujar(Veredicto, { veredicto, auspicio, puesto: { id: "gate", kind: "gate", name: "", place: null }, timezone: "UTC", count: { kind: "inside", value: 3 }, onCerrar() {} }, lang));
    assert.ok(ve({ ...persona, kind: "ok", via: "printed" }, "releer").includes(pide));
    const amarillo = { ...persona, kind: "already", at: new Date().toISOString() };
    assert.ok(ve(amarillo, "cuenta").includes(dice));
    assert.ok(!ve(amarillo, null).includes(dice), "si no contó por esta lectura, no se dice nada");
    assert.ok(!ve({ ...persona, kind: "no", reason: "expired" }, "cuenta").includes(dice), "en rojo, nunca");
  });
}
