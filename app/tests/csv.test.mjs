// El CSV de quien organiza no deja fórmulas: lo que escribió quien se inscribe (el nombre, el correo) no
// se ejecuta al abrir la lista en Excel o en Sheets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { buildPassesCsv, buildRedemptionsCsv, csvCell } = await import("../src/server/panel.ts");

test("una celda que empieza como fórmula va con comilla simple adelante", () => {
  assert.equal(csvCell('=HYPERLINK("http://malo.example","clic")'), `"'=HYPERLINK(""http://malo.example"",""clic"")"`);
  assert.equal(csvCell("=cmd|' /C calc'!A0"), "'=cmd|' /C calc'!A0");
  assert.equal(csvCell("+54 9 11"), "'+54 9 11");
  assert.equal(csvCell("-2+3"), "'-2+3");
  assert.equal(csvCell("@SUMA(A1)"), "'@SUMA(A1)");
  assert.equal(csvCell("\t=1+1"), "'\t=1+1");
  assert.equal(csvCell("\r=1+1"), `"'\r=1+1"`);
});

test("el texto común y los números quedan como estaban", () => {
  assert.equal(csvCell("Ana Quiroga"), "Ana Quiroga");
  assert.equal(csvCell("Quiroga, Ana"), '"Quiroga, Ana"');
  assert.equal(csvCell('Ana "la de la puerta"'), '"Ana ""la de la puerta"""');
  assert.equal(csvCell("ana@example.com"), "ana@example.com");
  assert.equal(csvCell("Ana = organizadora"), "Ana = organizadora");
  assert.equal(csvCell(-5), "-5");
});

test("en el CSV del evento, un nombre y un correo con fórmula llegan como texto", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  await paseDePrueba(repo, datos, { name: '=HYPERLINK("http://malo.example","clic")', email: "=1+1@example.com" });
  await paseDePrueba(repo, datos, { name: "Beto Prueba", email: "beto@example.com" });
  const csv = await buildPassesCsv(datos.event, "es", repo);
  const filas = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  assert.equal(filas.length, 3);
  const malo = filas.find((f) => f.includes("HYPERLINK"));
  assert.ok(malo.includes(`"'=HYPERLINK(""http://malo.example"",""clic"")"`), malo);
  assert.ok(malo.includes(",'=1+1@example.com,"), malo);
  // ninguna celda, ya sin comillas, empieza como fórmula
  for (const fila of filas) {
    for (const celda of fila.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, ""))) {
      assert.ok(!/^[=+\-@\t\r]/.test(celda), `celda con fórmula: ${celda}`);
    }
  }
  assert.ok(filas.some((f) => f.includes(",Beto Prueba,beto@example.com,")));
});

test("los canjes: una fila por canje, con su hora en la zona del evento, sin los dobles y sin fórmulas", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const ana = await paseDePrueba(repo, datos, { name: "=1+1", email: "ana@example.com" });
  const beto = await paseDePrueba(repo, datos, { name: "Beto Prueba", email: "beto@example.com" });
  const base = { eventId: datos.event.id, benefitId: datos.lunch.id };
  const canje = await repo.recordRedemption({ ...base, passId: ana.pass.id, scannedAt: "2026-12-05T16:31:04.000Z", via: "printed" });
  await repo.markRedemption(canje.id, { synced: true, txHash: "tx-ana" });
  const doble = await repo.recordRedemption({ ...base, passId: ana.pass.id, scannedAt: "2026-12-05T16:40:00.000Z", via: "live" });
  await repo.markRedemption(doble.id, { duplicate: true });
  await repo.recordRedemption({ ...base, passId: beto.pass.id, scannedAt: "2026-12-05T17:02:00.000Z", via: "manual" });

  const csv = await buildRedemptionsCsv(datos.event, "es", repo);
  const filas = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  assert.equal(filas[0], "canje,credencial,nombre,correo,hora,mesa,cómo se leyó,transacción");
  assert.equal(filas.length, 3, csv);
  // La Paz va cuatro horas atrás de UTC
  assert.equal(filas[1], `Almuerzo,${ana.pass.id},'=1+1,ana@example.com,2026-12-05 12:31:04,Mesa del almuerzo,con la credencial impresa,tx-ana`);
  assert.equal(filas[2], `Almuerzo,${beto.pass.id},Beto Prueba,beto@example.com,2026-12-05 13:02:00,Mesa del almuerzo,a mano,`);
  assert.ok(!csv.includes("12:40:00"), "el doble no entra");

  const enIngles = (await buildRedemptionsCsv(datos.event, "en", repo)).replace(/^\uFEFF/, "").split("\r\n")[0];
  assert.equal(enIngles, "redemption,pass,name,email,time,table,how it was read,transaction");
});
