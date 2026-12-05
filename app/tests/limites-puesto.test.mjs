// El código de puesto no se adivina a la fuerza: cambiar x-forwarded-for en cada pedido no esquiva el
// freno, la espera crece con cada freno, la alarma global frena a quien prueba desde muchas IP sin dejar
// afuera a quien escribe bien su código, y los códigos son de doce letras.
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { APP_DIR, entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo, SqliteRepo } = await import("../src/server/repo.ts");
const { AttemptLimiter, clientKey, STATION_CODE_ATTEMPT_LIMITS, scannerStationCodeAttempts, stationCodeAttempts } = await import("../src/server/limites.ts");
const { authorizeStandCode } = await import("../src/server/stands.ts");
const { checkCreateKey } = await import("../src/server/kit/acceso.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { formatStationCode, isValidStationCode, normalizeStationCode, parseStationCodeInput } = await import("../src/lib/station-code.ts");
const { POST: abrir } = await import("../src/app/api/scan/open/route.ts");

const repo = getRepo();
const datos = await eventoDePrueba(repo);
const codigos = await ensureStationCodes(datos.event, repo);
const puerta = codigos.find((c) => c.kind === "gate").code;

beforeEach(async () => {
  await scannerStationCodeAttempts().clear();
  await stationCodeAttempts().clear();
  delete process.env.RUMBO_TRUSTED_IP_HEADER;
  delete process.env.VERCEL;
});

const abrirCon = async (code, { ip, headers } = {}) => (await abrir(await pedido("http://localhost/api/scan/open", { body: { code }, ip, headers }))).status;
const otroCodigo = (n) => `ZZZZ-ZZZZ-${String.fromCharCode(65 + (n % 26))}${String.fromCharCode(65 + (Math.floor(n / 26) % 26))}ZZ`;

test("los códigos nuevos tienen doce letras, sesenta bits, y se dictan en tres grupos", () => {
  for (const c of codigos) {
    assert.equal(c.code.length, 12);
    assert.ok(isValidStationCode(c.code), c.code);
  }
  assert.match(formatStationCode(puerta), /^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
  assert.equal(normalizeStationCode(` ${formatStationCode(puerta).toLowerCase()} `), puerta);
  assert.ok(!isValidStationCode("ABCDEFGH"), "un código de ocho letras ya no vale");
});

test("cambiar x-forwarded-for en cada pedido no esquiva el freno", async () => {
  for (let i = 0; i < 24; i++) {
    assert.equal(await abrirCon(otroCodigo(i), { headers: { "x-forwarded-for": `10.0.0.${i}` } }), 401);
  }
  // el intento 25, con otra IP inventada y hasta con el código bueno: frenado
  assert.equal(await abrirCon(otroCodigo(9), { headers: { "x-forwarded-for": "10.0.0.99" } }), 429);
  assert.equal(await abrirCon(puerta, { headers: { "x-forwarded-for": "10.0.0.100" } }), 429);
});

test("sin plataforma ni proxy configurado, ningún encabezado es de fiar", () => {
  const h = new Headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" });
  assert.equal(clientKey(h), "local");
  process.env.VERCEL = "1";
  assert.equal(clientKey(h), "5.6.7.8", "en Vercel vale x-real-ip, que pone la plataforma");
  delete process.env.VERCEL;
  process.env.RUMBO_TRUSTED_IP_HEADER = "x-forwarded-for";
  assert.equal(clientKey(new Headers({ "x-forwarded-for": "1.1.1.1, 9.9.9.9" })), "9.9.9.9", "detrás de un proxy que agrega al final, vale la última");
});

test("con la IP de la plataforma, el freno es por IP: la de al lado sigue abriendo su puesto", async () => {
  process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
  for (let i = 0; i < 24; i++) assert.equal(await abrirCon(otroCodigo(i), { ip: "200.1.1.1" }), 401);
  assert.equal(await abrirCon(puerta, { ip: "200.1.1.1" }), 429);
  assert.equal(await abrirCon(puerta, { ip: "200.1.1.2" }), 200);
});

test("la alarma global: desde muchas IP, a cada una le queda un intento, y quien escribe bien entra", async () => {
  process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
  for (let i = 0; i < 149; i++) assert.equal(await abrirCon(otroCodigo(i), { ip: `190.0.0.${i}` }), 401);
  assert.equal(await abrirCon(puerta, { ip: "190.0.0.1" }), 200);
  assert.equal(await abrirCon(otroCodigo(149), { ip: "190.0.0.149" }), 401);
  // una IP que ya falló, ahora frenada aunque falló una sola vez
  assert.equal(await abrirCon(otroCodigo(1), { ip: "190.0.0.1" }), 429);
  // una IP nueva puede probar una vez, y después queda frenada
  assert.equal(await abrirCon(otroCodigo(77), { ip: "181.0.0.1" }), 401);
  assert.equal(await abrirCon(otroCodigo(78), { ip: "181.0.0.1" }), 429);
  // el voluntario que escribe bien su código, desde una IP que no falló, abre su puesto
  assert.equal(await abrirCon(formatStationCode(puerta).toLowerCase(), { ip: "181.0.0.2" }), 200);
});

test("puesto y stand siguen compartiendo el freno sin elevar el cupo de la clave de creación", async (t) => {
  process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
  const claveAnterior = process.env.RUMBO_CREATE_KEY;
  process.env.RUMBO_CREATE_KEY = "clave-de-prueba";
  t.after(() => {
    if (claveAnterior === undefined) delete process.env.RUMBO_CREATE_KEY;
    else process.env.RUMBO_CREATE_KEY = claveAnterior;
  });
  const ip = "181.0.0.17";
  const headers = new Headers({ "x-real-ip": ip });
  for (let i = 0; i < 4; i++) assert.equal(await abrirCon(otroCodigo(i), { ip }), 401);
  for (let i = 4; i < 8; i++) {
    const result = await authorizeStandCode(otroCodigo(i), headers, repo);
    assert.deepEqual(result, { ok: false, reason: "wrong", retryAfterSeconds: 0 });
  }
  assert.equal(await checkCreateKey("clave-de-prueba", ip), "blocked");
  assert.equal(await abrirCon(puerta, { ip }), 200);
  for (let i = 8; i < 24; i++) assert.equal(await abrirCon(otroCodigo(i), { ip }), 401);
  assert.equal(await abrirCon(puerta, { ip }), 429);
  const stand = await authorizeStandCode(otroCodigo(24), headers, repo);
  assert.equal(stand.reason, "blocked");
  assert.ok(stand.retryAfterSeconds > 0 && stand.retryAfterSeconds <= 600);

  const otraIp = "181.0.0.18";
  assert.equal(await checkCreateKey("incorrecta", otraIp), "wrong");
  for (let i = 0; i < 23; i++) assert.equal(await abrirCon(otroCodigo(i), { ip: otraIp }), 401);
  assert.equal(await abrirCon(puerta, { ip: otraIp }), 429);
});

test("un código no se manda a abrir si faltan caracteres válidos; 0 y 8 se pueden corregir, 1 no", () => {
  assert.equal(parseStationCodeInput("abcd-efgh-jkl"), null);
  assert.equal(parseStationCodeInput("abcd-efgh-jklm"), "ABCDEFGHJKLM");
  assert.equal(parseStationCodeInput("abcd-efgh-jkl1"), null);
  assert.equal(parseStationCodeInput("abcd-efgh-jkl!m"), null);
  assert.equal(parseStationCodeInput("Abcd-efg0-jkl8"), "ABCDEFGOJKLB");
  assert.equal(parseStationCodeInput("abcd-efgh-jklmn"), null);
  assert.equal(normalizeStationCode("Abcd-efg0-jkl8"), "ABCDEFGJKL", "el servidor conserva su normalización canónica");
});

test("el freno de códigos crece de 10 a 20 minutos y no supera los 30", () => {
  let ahora = 0;
  const freno = new AttemptLimiter(STATION_CODE_ATTEMPT_LIMITS, () => ahora);
  for (const minutos of [10, 20, 30, 30]) {
    for (let i = 0; i < 24; i++) freno.note("ip");
    assert.equal(freno.blockedFor("ip"), minutos * 60_000);
    ahora += minutos * 60_000;
  }
});

test("cada freno siguiente dura el doble, hasta un día", () => {
  let reloj = 0;
  const minuto = 60_000;
  const freno = new AttemptLimiter({ windowMs: 10 * minuto, perKey: 3, global: 1_000, lockMs: 10 * minuto, maxLockMs: 24 * 60 * minuto, forgetMs: 24 * 60 * minuto }, () => reloj);
  const frenar = () => {
    for (let i = 0; i < 3; i++) freno.note("ip");
    return freno.blockedFor("ip");
  };
  assert.equal(frenar(), 10 * minuto);
  reloj += 10 * minuto;
  assert.equal(freno.blockedFor("ip"), 0);
  assert.equal(frenar(), 20 * minuto);
  reloj += 20 * minuto;
  assert.equal(frenar(), 40 * minuto);
  for (let i = 0; i < 10; i++) {
    reloj += freno.blockedFor("ip");
    frenar();
  }
  assert.equal(freno.blockedFor("ip"), 24 * 60 * minuto);
  // un día entero sin intentos borra la historia
  reloj += 48 * 60 * minuto;
  assert.equal(frenar(), 10 * minuto);
});

test("la migración borra los códigos de ocho letras, y el panel crea los de doce", async () => {
  // una base con las migraciones de antes de los códigos largos, y un código viejo adentro
  const viejas = mkdtempSync(join(tmpdir(), "rumbo-migraciones-"));
  const todas = readdirSync(join(APP_DIR, "src", "server", "migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const f of todas.filter((f) => f < "005")) copyFileSync(join(APP_DIR, "src", "server", "migrations", f), join(viejas, f));
  const archivo = join(mkdtempSync(join(tmpdir(), "rumbo-base-")), "rumbo.db");
  process.env.RUMBO_MIGRATIONS_DIR = viejas;
  new SqliteRepo(archivo);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(archivo);
  // el evento, como lo guardaba la base de entonces (con su llave compartida de los QR, que hoy ya no existe)
  const evento = { id: "evento-viejo" };
  db.prepare(
    "INSERT INTO events (id, slug, name, starts_at, place, organizer_name, qr_key, created_at) VALUES (?, 'viejo', 'Viejo', '2026-11-22T09:00:00-04:00', 'Santa Cruz', 'La comunidad', x'0102', ?)",
  ).run(evento.id, new Date().toISOString());
  db.prepare("INSERT INTO station_codes (code, event_id, kind, benefit_id, created_at) VALUES (?, ?, 'gate', NULL, ?)").run("ABCDEFGH", evento.id, new Date().toISOString());
  // ahora con todas las migraciones
  delete process.env.RUMBO_MIGRATIONS_DIR;
  const despues = new SqliteRepo(archivo);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM station_codes").get().n, 0);
  // la migración de las llaves de los QR (006) borra la llave compartida y conserva el evento
  assert.ok(!db.prepare("PRAGMA table_info(events)").all().some((c) => c.name === "qr_key"));
  assert.equal((await despues.getEventBySlug("viejo"))?.id, evento.id);
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'event_qr_keys'").get());
  db.close();
});
