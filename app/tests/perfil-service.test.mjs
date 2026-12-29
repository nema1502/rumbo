import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, mananaALas9, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
globalThis.__rumboPollarPerson = async () => ({ kind: "no_email" });
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { disableByAddress, disableProfile, readEditor, readPublic, saveProfile } = await import("../src/server/perfil/service.ts");
const { characterOf, encodeCharacter } = await import("../src/components/scene/person/look.ts");
const repo = getRepo();
const cuenta = () => repo.upsertOrganizer({ publicKey: randomUUID(), provider: "pollar", name: "Nombre privado" });
const perfil = { name: "Luna", bio: "Una línea", community: "Mi comunidad", passIds: [], eventIds: [] };
const id = (href) => href.split("/").at(-1);

async function evento(organizerId) {
  return repo.createEvent({ organizerId, slug: randomUUID(), name: "Encuentro", startsAt: mananaALas9(), place: "La Paz",
    organizerName: "Nombre privado", contractId: "CPRUEBA", published: true });
}

/** El personaje que le toca a ese nombre, para comparar personas. */
const named = (name) => encodeCharacter(characterOf(name));

test("apagado por defecto, con el nombre ya escrito; publicado, sin datos de la cuenta y con el mismo enlace entre ediciones concurrentes", async () => {
  const persona = await cuenta();
  const propio = await evento(persona.id);
  const editor = await readEditor(repo, persona);
  assert.deepEqual(editor, { enabled: false, activation: "new", href: null, name: "Nombre privado", bio: "", community: "", holder: "Nombre privado",
    passIds: [], eventIds: [], passes: [], events: [{ id: propio.id, name: propio.name }] });
  const versiones = [perfil, { ...perfil, name: "Sol", community: "Otra" }];
  const [a, b] = await Promise.all(versiones.map((v) => saveProfile(repo, persona, v)));
  assert.match(a, /^\/perfil\/[a-zA-Z0-9_-]{20,}$/);
  assert.equal(a, b);
  assert.notEqual(id(a), persona.id);
  assert.equal(await readPublic(repo, persona.id), null);
  const actual = await readPublic(repo, id(a));
  const elegida = versiones.find((v) => v.name === actual.name);
  assert.deepEqual(actual, { name: elegida.name, bio: elegida.bio, community: elegida.community, character: named("Nombre privado"), badges: [], events: [] });
  assert.equal((await readEditor(repo, persona)).href, a);
});

test("solo el dueño puede elegir el evento y al pasar a solo por lista desaparece también del editor", async () => {
  const persona = await cuenta();
  const otra = await cuenta();
  const propio = await evento(persona.id);
  const datos = { ...perfil, eventIds: [propio.id] };
  assert.equal(await saveProfile(repo, otra, datos), null);
  const href = await saveProfile(repo, persona, datos);
  assert.equal((await readPublic(repo, id(href))).events[0].name, propio.name);
  await repo.updateEvent(propio.id, { listOnly: true });
  assert.deepEqual((await readPublic(repo, id(href))).events, []);
  assert.deepEqual((await readEditor(repo, persona)).eventIds, []);
  assert.equal(await saveProfile(repo, persona, datos), null);
});

test("una edición inválida no publica ni reemplaza los datos anteriores", async () => {
  const persona = await cuenta();
  const href = await saveProfile(repo, persona, perfil);
  const propio = await evento(persona.id);
  for (const cambio of [
    { name: " " }, { name: "x".repeat(61) }, { community: "x".repeat(81) }, { bio: "x".repeat(141) },
    { bio: "hola\n" }, { community: "Mi correo: yo@example.org" }, { name: "yo@example.org" },
    { bio: "https://premio-stellar.xyz/claim" }, { bio: "Reclamá en premio-stellar.xyz/claim" }, { community: "www.premio.example" }, { bio: "yo＠example.org" },
    { name: "\u200b\u3164\u2800" }, { name: "\u2800 \u00ad" }, { name: "\u0301\u0308\u0301" }, { name: "..." },
    { bio: "Reclamá tu premio en premio-stellar.xyz" }, { name: "premio-stellar.xyz" }, { community: "Premio-Stellar.COM, entrá" }, { bio: "stellar.com.bo" }, { bio: "premio．app" },
    { organizerId: (await cuenta()).id }, { passIds: ["ajeno"] }, { eventIds: [propio.id, propio.id] }, { passIds: null },
  ]) assert.equal(await saveProfile(repo, persona, { ...perfil, ...cambio }), null);
  assert.equal((await readPublic(repo, id(href))).name, perfil.name);
});

test("lo que no se ve no se publica, y una presentación común pasa como se escribió", async () => {
  const persona = await cuenta();
  const read = async (change) => readPublic(repo, id(await saveProfile(repo, persona, { ...perfil, ...change })));
  assert.equal((await read({ name: "Lu\u202ena" })).name, "Lu na");
  assert.equal((await read({ name: "  Ｌuna  Paz " })).name, "Luna Paz");
  for (const bio of ["Dev de Next.js y Node.js", "@luna en X", "Nací en Sta. Cruz, 1998. ¡Hola!", "Rust / Soroban", "ASP.NET y .NET", "Armo comunidad.Me gusta el mate", "Trabajo en Datos S.A.", "Llegué 1.o"]) assert.equal((await read({ bio })).bio, bio);
  for (const name of ["李小龍", "Ñ", "7", "🦋", "🇧🇴"]) assert.equal((await read({ name })).name, name);
});

test("la página y el editor muestran el personaje que armó en su cuenta y, si no eligió ninguno ahí, el de la insignia que muestra", async () => {
  const { saveAccountCharacter, savePassCharacter } = await import("../src/server/personaje.ts");
  const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
  const [account, onPass] = ["2644010302", "20530a0001"];
  const persona = await cuenta();
  const sample = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, sample, { account: persona.publicKey });
  await repo.updatePass(pass.id, { status: "checked_in" });
  const href = await saveProfile(repo, persona, { ...perfil, passIds: [pass.id] });
  const both = async () => [(await readPublic(repo, id(href))).character, (await readEditor(repo, persona)).character];
  assert.deepEqual(await both(), [named("Ana Prueba"), undefined], "sin armar ninguno, el del nombre de su credencial");
  await savePassCharacter(pass.id, await getOrCreateAccessKey(pass.id), onPass);
  assert.deepEqual(await both(), [onPass, onPass]);
  await saveAccountCharacter(persona, account);
  assert.deepEqual(await both(), [account, account]);
});

test("es la misma persona que en Mi cuenta: el nombre viene escrito, y publicarlo más corto no la cambia por otra", async () => {
  const persona = await repo.upsertOrganizer({ publicKey: randomUUID(), provider: "pollar", name: "Roberto Mejía Rojas" });
  const { pass } = await paseDePrueba(repo, await eventoDePrueba(repo), { account: persona.publicKey, name: "Beto Mejía" });
  const editor = await readEditor(repo, persona);
  assert.deepEqual([editor.name, editor.holder, editor.character], ["Beto Mejía", "Beto Mejía", undefined]);
  const href = await saveProfile(repo, persona, { ...perfil, name: "Beto" });
  const both = async () => {
    const [page, { character, holder }] = [await readPublic(repo, id(href)), await readEditor(repo, persona)];
    return [page.name, page.character, character ?? named(holder)];
  };
  assert.deepEqual(await both(), ["Beto", named("Beto Mejía"), named("Beto Mejía")]);
  assert.notEqual(named("Beto"), named("Beto Mejía"), "con el nombre corto saldría otra persona");
  // Arma uno en su cuenta y después vuelve al de su nombre
  const { passCharacter, saveAccountCharacter } = await import("../src/server/personaje.ts");
  const own = encodeCharacter({ ...characterOf("Beto Mejía"), glasses: true });
  await saveAccountCharacter(persona, own);
  assert.deepEqual([await both(), await passCharacter(pass.id)], [["Beto", own, own], own]);
  await saveAccountCharacter(persona, null);
  assert.deepEqual(await both(), ["Beto", named("Beto Mejía"), named("Beto Mejía")]);
});

test("un nombre que no se puede publicar no viene escrito, y la persona sigue siendo la suya", async () => {
  const persona = await cuenta();
  await paseDePrueba(repo, await eventoDePrueba(repo), { account: persona.publicKey, name: "luna@example.org" });
  const { name, holder } = await readEditor(repo, persona);
  assert.deepEqual([name, holder], ["", "luna@example.org"]);
});

test("el personaje que armó con el enlace de una credencial se ve al armar el perfil y se publica: queda en la cuenta, y las demás credenciales no cambian", async () => {
  const { accountCharacter, passCharacter, savePassCharacter } = await import("../src/server/personaje.ts");
  const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
  const [made, later] = ["2644010302", "20530a0001"];
  const persona = await cuenta();
  const [dressed, plain] = [await paseDePrueba(repo, await eventoDePrueba(repo), { account: persona.publicKey }), await paseDePrueba(repo, await eventoDePrueba(repo), { account: persona.publicKey })];
  await savePassCharacter(dressed.pass.id, await getOrCreateAccessKey(dressed.pass.id), made);
  assert.equal((await readEditor(repo, persona)).character, made);
  assert.equal(await accountCharacter(persona.id), null, "mirarlo no guarda nada");
  const href = await saveProfile(repo, persona, perfil);
  assert.deepEqual([(await readPublic(repo, id(href))).character, await accountCharacter(persona.id), await passCharacter(plain.pass.id)], [made, made, null]);
  // Ya publicado, el que ve la gente es el de la cuenta: lo que arme después con un enlace no sale solo
  await savePassCharacter(dressed.pass.id, await getOrCreateAccessKey(dressed.pass.id), later);
  await saveProfile(repo, persona, { ...perfil, name: "Sol" });
  assert.deepEqual([(await readPublic(repo, id(href))).character, (await readEditor(repo, persona)).character], [made, made]);
});

test("si Pollar no contesta no se ofrece guardar, y la insignia elegida no se pierde", async (t) => {
  const email = `${randomUUID()}@example.org`;
  t.after(() => { globalThis.__rumboPollarPerson = async () => ({ kind: "no_email" }); });
  globalThis.__rumboPollarPerson = async () => ({ kind: "confirmed", email });
  const persona = await cuenta();
  const { pass } = await paseDePrueba(repo, await eventoDePrueba(repo), { email });
  await repo.updatePass(pass.id, { status: "checked_in" });
  const datos = { ...perfil, passIds: [pass.id] };
  const href = await saveProfile(repo, persona, datos);
  globalThis.__rumboPollarPerson = async () => ({ kind: "unavailable" });
  assert.equal(await readEditor(repo, persona), null);
  await assert.rejects(saveProfile(repo, persona, { ...datos, name: "Otra" }), /unavailable/);
  globalThis.__rumboPollarPerson = async () => ({ kind: "confirmed", email });
  assert.deepEqual((await readEditor(repo, persona)).passIds, [pass.id]);
  assert.equal((await readPublic(repo, id(href))).badges.length, 1);
});

test("en un servidor sin la clave de Pollar el perfil se arma igual, con los pases de la cuenta", async (t) => {
  const usual = globalThis.__rumboPollarPerson;
  t.after(() => { globalThis.__rumboPollarPerson = usual; });
  globalThis.__rumboPollarPerson = undefined;
  const persona = await cuenta();
  const { pass } = await paseDePrueba(repo, await eventoDePrueba(repo), { account: persona.publicKey });
  await repo.updatePass(pass.id, { status: "checked_in" });
  assert.deepEqual((await readEditor(repo, persona)).passes.map(({ id }) => id), [pass.id]);
  const href = await saveProfile(repo, persona, { ...perfil, passIds: [pass.id] });
  assert.equal((await readPublic(repo, id(href))).badges.length, 1);
});

test("apagar no depende de la evidencia, no toca otra cuenta y nunca revive el enlace anterior", async () => {
  const persona = await cuenta();
  const otra = await cuenta();
  const antes = await saveProfile(repo, persona, perfil);
  const ajeno = await saveProfile(repo, otra, perfil);
  const sinEvidencia = new Proxy(repo, { get() { throw Error("No consultar eventos ni pases"); } });
  await disableProfile(sinEvidencia, persona);
  await disableProfile(sinEvidencia, persona);
  assert.equal((await readEditor(repo, persona)).enabled, false);
  assert.notEqual(await saveProfile(repo, persona, perfil), antes);
  assert.equal(await readPublic(repo, id(antes)), null);
  assert.equal((await readPublic(repo, id(ajeno))).name, perfil.name);
});

test("el equipo apaga un perfil denunciado con su dirección: una pestaña vieja no lo revive, y los demás siguen", async () => {
  const [persona, otra] = [await cuenta(), await cuenta()];
  const [suyo, ajeno] = [await saveProfile(repo, persona, perfil), await saveProfile(repo, otra, perfil)];
  assert.equal(await disableByAddress(randomUUID()), false);
  assert.equal(await disableByAddress(id(suyo)), true);
  assert.equal(await readPublic(repo, id(suyo)), null);
  assert.equal(await saveProfile(repo, persona, perfil, suyo), null);
  assert.equal(await disableByAddress(id(suyo)), false);
  assert.equal((await readPublic(repo, id(ajeno))).name, perfil.name);
  const editor = await readEditor(repo, persona);
  assert.equal(editor.enabled, false);
  assert.ok(await saveProfile(repo, persona, perfil, editor.activation), "la cuenta puede volver a publicar");
});

test("apagar durante la comprobación invalida una edición pendiente, incluso si se publicó de nuevo", async () => {
  const persona = await cuenta();
  const antes = await saveProfile(repo, persona, perfil);
  const lento = Object.create(repo);
  lento.listEvents = async () => {
    await disableProfile(repo, persona);
    await saveProfile(repo, persona, { ...perfil, name: "Nuevo" });
    return repo.listEvents();
  };
  assert.equal(await saveProfile(lento, persona, { ...perfil, name: "Viejo" }), null);
  assert.equal(await readPublic(repo, id(antes)), null);
  assert.equal((await readEditor(repo, persona)).name, "Nuevo");
});

test("dos altas abiertas antes de una baja no pueden volver a publicar, ni antes ni después de validar", async () => {
  const persona = await cuenta();
  const lento = Object.create(repo);
  lento.listEvents = async () => {
    const href = await saveProfile(repo, persona, perfil, "new");
    assert.ok(href);
    await disableProfile(repo, persona);
    assert.equal(await readPublic(repo, id(href)), null);
    return repo.listEvents();
  };
  assert.equal(await saveProfile(lento, persona, perfil, "new"), null);
  assert.equal(await saveProfile(repo, persona, perfil, "new"), null);
  const editor = await readEditor(repo, persona);
  assert.equal(editor.enabled, false);
  assert.ok(editor.activation && editor.activation !== "new");
  assert.ok(await saveProfile(repo, persona, perfil, editor.activation));
});

test("sin la 053 no se muestra el perfil ni se confirma una escritura", async () => {
  const persona = await cuenta();
  const href = await saveProfile(repo, persona, perfil);
  await getDb().exec("ALTER TABLE profiles RENAME TO profiles_old");
  try {
    assert.equal(await readEditor(repo, persona), null);
    assert.equal(await readPublic(repo, id(href)), null);
    await assert.rejects(saveProfile(repo, persona, perfil));
    await assert.rejects(disableProfile(repo, persona));
  } finally {
    await getDb().exec("ALTER TABLE profiles_old RENAME TO profiles");
  }
});
