import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

// getRepo abre la base antes de mirar el doble: que no sea la de quien corre las pruebas.
entornoDePrueba();
// En producción getMailer ignora el doble. Nunca usar el transporte del entorno.
process.env.NODE_ENV = "test";
const { avisarRetencion } = await import("../src/server/retencion/aviso.ts");
const fecha = "2030-01-08T12:30:00.000Z";
const enviado = { outcome: "sent", id: "envio-1" };
const destino = "organiza@example.org";

// Solo los dobles que ya aceptan getRepo, pollarPerson y getMailer. Sin base, archivos ni red.
function simular(t) {
  const correos = [];
  const evento = { slug: "feria", organizerId: "titular", organizerAccount: "pagos", organizerName: "otro@example.org" };
  const repo = {
    getEventById: async id => id === "evento" ? evento : null,
    getOrganizerById: async id => id === "titular" ? { publicKey: "cuenta" } : null,
  };
  const correo = { kind: "resend", send: t.mock.fn(async mail => { correos.push(mail); return enviado; }) };
  globalThis.__rumboRepo = repo;
  globalThis.__rumboPollarPerson = async key => key === "cuenta" ? { kind: "confirmed", email: destino, name: "Privado" } : { kind: "unknown" };
  globalThis.__rumboMailer = correo;
  t.after(() => {
    delete globalThis.__rumboRepo;
    delete globalThis.__rumboPollarPerson;
    delete globalThis.__rumboMailer;
  });
  return { correos, correo, evento };
}

test("avisa solo al titular confirmado, con etapa, fecha mínima y recordatorio en ambos idiomas", async t => {
  const { correos } = simular(t);
  for (const [etapa, es, en] of [["dieta", /dieta/i, /diet/i], ["datos", /datos personales/i, /personal data/i], ["solicitud", /solicitud/i, /request/i]]) {
    assert.equal(await avisarRetencion("evento", etapa, fecha), true);
    assert.equal(correos.length, 1);
    const { to, subject, text } = correos.pop();
    assert.equal(to, destino);
    assert.match(subject, /Rumbo/);
    assert.match(text, es);
    assert.match(text, en);
    assert.match(text, /feria/);
    assert.ok(text.includes(fecha));
    assert.match(text, /antes.*planilla|planilla.*antes/i);
    assert.match(text, /download.*spreadsheet.*before/i);
    assert.doesNotMatch(subject + text, /Privado|@|cuenta|pagos/);
  }
});

test("sin evento, titular, correo único confirmado o fecha UTC no intenta enviar", async t => {
  const { correo, evento } = simular(t);
  assert.equal(await avisarRetencion("otro", "datos", fecha), false);
  assert.equal(await avisarRetencion("evento", "datos", "mañana"), false);
  for (const id of [null, "ausente"]) {
    evento.organizerId = id;
    assert.equal(await avisarRetencion("evento", "datos", fecha), false);
  }
  evento.organizerId = "titular";
  for (const kind of ["no_email", "unknown", "unavailable", "confirmed"]) {
    globalThis.__rumboPollarPerson = async () => ({ kind, email: kind === "confirmed" ? "a,b@example.org" : destino });
    assert.equal(await avisarRetencion("evento", "datos", fecha), false);
  }
  assert.equal(correo.send.mock.callCount(), 0);
});

test("ni el archivo de desarrollo ni el correo apagado cuentan como aviso", async t => {
  const { correo } = simular(t);
  for (const kind of ["dev", "none"]) {
    correo.kind = kind;
    assert.equal(await avisarRetencion("evento", "dieta", fecha), false);
  }
  assert.equal(correo.send.mock.callCount(), 0);
});

test("una cola, una omisión, un resultado ambiguo o una falla nunca habilitan el borrado", async t => {
  const { correo } = simular(t);
  for (const result of [undefined, { outcome: "not_configured" }, { outcome: "queued", id: "1" }, { outcome: "skipped" }, { outcome: "sent", id: null }]) {
    correo.send.mock.mockImplementation(async () => result);
    assert.equal(await avisarRetencion("evento", "solicitud", fecha), false);
  }
  const fallo = async () => { throw new Error(destino); };
  const registros = ["log", "warn", "error"].map(key => t.mock.method(console, key, () => {}));
  correo.send.mock.mockImplementation(fallo);
  assert.equal(await avisarRetencion("evento", "solicitud", fecha), false);
  globalThis.__rumboPollarPerson = fallo;
  assert.equal(await avisarRetencion("evento", "solicitud", fecha), false);
  for (const registro of registros) assert.equal(registro.mock.callCount(), 0);
});
