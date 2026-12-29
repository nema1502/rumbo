import assert from "node:assert/strict";
import { test } from "node:test";
import { makeT } from "../src/i18n/index.ts";
import { SCENE_PARTS, componente, nodes } from "./lib/componente.mjs";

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
  });
}
