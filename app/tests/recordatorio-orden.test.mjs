import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { confirmRecipient, sendGuarded } = await import("../src/server/mailer.ts");
const { resendCredentialLinks } = await import("../src/server/evento/recordatorio.ts");

test("tras diez minutos pasan al final solo quienes recibieron el enlace hoy para este evento", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2030-01-01T12:00:00Z") });
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const lista = [];
  const envios = [];
  const mailer = { send: async mail => {
    envios.push(mail);
    return { id: "ok", outcome: "sent" };
  } };
  for (let i = 0; i < 12; i++) {
    const to = `fila${i}@example.org`;
    lista.push(to);
    const { pass } = await paseDePrueba(repo, datos, { email: to });
    assert.equal(await sendGuarded({ to, subject: "", text: "" }, "otro", pass.id, "es", mailer), "confirmation");
    assert.ok(await confirmRecipient(envios.pop().text.split("#")[1]));
    t.mock.timers.tick(1000);
  }
  const tanda = () => resendCredentialLinks(datos.event, 10, { lang: "es", mailer }, repo);
  const enviados = () => envios.splice(0).map(m => m.to);
  assert.equal((await tanda()).sent, 10);
  assert.deepEqual(enviados(), lista.slice(0, 10));
  t.mock.timers.tick(86400000);
  // Un envío en otro evento y un intento fallido acá no adelantan ni atrasan a nadie.
  await sendGuarded({ to: lista[0], subject: "", text: "" }, "otro", "otro-pase", "es", mailer);
  enviados();
  t.mock.method(mailer, "send", async () => { throw new Error("falló"); }, { times: 1 });
  const primera = await tanda();
  assert.deepEqual([primera.failed, primera.sent, primera.remaining], [1, 9, 2]);
  assert.deepEqual(enviados(), lista.slice(1, 10));
  t.mock.timers.tick(601000);
  assert.equal((await tanda()).sent, 10);
  assert.deepEqual(enviados(), [lista[0], ...lista.slice(10), ...lista.slice(1, 8)]);
});
