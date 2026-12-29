import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { dibujar } from "./lib/dibujar.mjs";
import { makeT } from "../src/i18n/index.ts";
import { proposePlan } from "../src/world/plan.ts";

const today = "2026-12-27T22:00:00Z";
const plan = proposePlan("meetup", { t: makeT("es"), city: "La Paz", organizer: "Mi comunidad", today: new Date(today) });

test("abrir el editor y elegir fecha no trae la credencial, los diálogos ni la edición avanzada", async () => {
  const extras = [];
  const hooks = registerHooks({
    resolve(name, context, next) {
      return next(name.startsWith("@/") ? new URL(`../src/${name.slice(2)}`, import.meta.url).href : name, context);
    },
    load(url, context, next) {
      if (url.endsWith("/server/evento/fecha.ts") || url.endsWith("/components/ui.tsx")) extras.push(url);
      if (/\/(PassPreview|ProblemDialog|LookCard|MoreCard)\.tsx$/.test(url)) extras.push(url);
      return next(url, context);
    },
  });
  try {
    await import("../src/components/world/build/BuildStage.tsx");
    const { OpenCard } = await import("../src/components/world/build/cards/OpenCard.tsx");
    const html = dibujar(OpenCard, { state: { plan, card: "when" }, settings: { today, lastsMs: null } });
    assert.match(html, /type="date"/);
    assert.deepEqual(extras, []);

    // Mientras llega la ficha, se conserva un panel con título y cierre en el idioma elegido.
    for (const [card, lang] of [["look", "es"], ["more", "en"]]) {
      const waiting = dibujar(OpenCard, { state: { plan, card } }, lang);
      assert.ok(waiting.includes(makeT(lang)("mundo.armar.unMomento")));
      assert.match(waiting, /class="build-close"/);
    }
    await Promise.all([import("../src/components/world/build/cards/LookCard.tsx"), import("../src/components/world/build/cards/MoreCard.tsx")]);
  } finally {
    hooks.deregister();
  }
});
