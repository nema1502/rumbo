import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { savePassCharacter } = await import("../src/server/personaje.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredential, shownPass } = await import("../src/server/evento/credencial.ts");

test("el personaje viaja con la copia de su credencial y no en las de otras personas", async () => {
  const repo = getRepo();
  const event = await eventoDePrueba(repo);
  const a = await paseDePrueba(repo, event);
  const b = await paseDePrueba(repo, event);
  const key = await getOrCreateAccessKey(a.pass.id);
  const read = async ({ pass }) => shownPass(await loadCredential(pass.id, await getOrCreateAccessKey(pass.id), { chain: false })).person;
  assert.deepEqual(await read(a), { name: a.person.name });
  assert.equal(await savePassCharacter(a.pass.id, key, "2644010302"), true);
  assert.deepEqual(await read(a), { name: a.person.name, character: "2644010302" });
  assert.deepEqual(await read(b), { name: b.person.name });
  assert.equal(await savePassCharacter(a.pass.id, key, null), true);
  assert.deepEqual(await read(a), { name: a.person.name });
});

test("la figura encendida usa la elección y vuelve al nombre cuando se borra", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  await import("../scripts/lib/componentes.mjs");
  const { GlowPerson } = await import("../src/components/pass/glow/GlowPerson.tsx");
  for (const finish of ["black", "color", "chrome"]) {
    const draw = (seed, code) => renderToStaticMarkup(createElement(GlowPerson, { seed, code, finish }));
    const chosen = draw("Beto", "2644010302");
    assert.ok(chosen !== draw("Beto", null));
    assert.ok(chosen === draw("Lía", "2644010302"));
    assert.ok(draw("Beto", null) === draw("Beto", "invalid"));
  }
});
