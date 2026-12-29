import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";
import { dibujar } from "./lib/dibujar.mjs";

entornoDePrueba();

const { metricas } = await import("../src/i18n/metricas.ts");
const { getMetrics, dashboard } = await import("../src/server/metricas.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { countPublic, countLogin } = await import("../src/server/contar.ts");
const { GET } = await import("../src/app/api/metricas/route.ts");
const { ORGANIZER_COOKIE, sessionIdOf } = await import("../src/server/organizador.ts");
const repo = getRepo();
const today = Date.parse("2025-03-08T03:30:00Z");

test("la guía, en los dos idiomas: primero las migraciones, después sacar las muestras, y recién ahí abrir la página", () => {
  const guide = readFileSync(new URL("../../docs/metrics.md", import.meta.url), "utf8");
  assert.match(readFileSync(new URL("../README.md", import.meta.url), "utf8"), /\(\.\.\/docs\/metrics\.md\)/);
  for (const [part, lang] of [[guide.split("## Rumbo en números")[0], "en"], [guide.split("## Rumbo en números")[1], "es"]]) {
    const steps = ["038", "metricas-muestras.mjs", "RUMBO_TEAM_ACCOUNTS"].map((step) => part.indexOf(step));
    assert.ok(steps[0] > 0 && steps[0] < steps[1] && steps[1] < steps[2], `${lang}: ${steps}`);
    for (const opcion of ["DATABASE_URL", "--menos=", "--tambien="]) assert.ok(part.includes(opcion), `${lang}: ${opcion}`);
    // Cada número de la página tiene su renglón, con el mismo nombre.
    for (const key of ["views", "browsers", "logins", "organizers", "creators", "events", "issued", "checkedIn", "raffleEvents"]) assert.ok(part.includes(`| ${metricas[lang][key]} |`), `${lang}: ${key}`);
  }
});

test("sin datos, períodos acotados, tablas y cambios sin divisiones por cero", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: today });
  for (const [query, size] of [["7", 7], ["90", 90], ["30", 30], ["999", 30]]) {
    const data = await dashboard(query);
    assert.equal(data.days.length, size);
    assert.equal(data.days.at(-1).day, "2025-03-07");
    assert.equal(data.since, null);
    assert.equal(data.totals.views, null);
    assert.equal(data.previous.logins, null);
    const { Metricas } = await import("../src/components/metricas/Metricas.tsx");
    for (const lang of ["es", "en"]) {
      const html = dibujar(Metricas, { data, lang }, lang);
      assert.match(html, lang === "es" ? /sin dato/ : /no data/);
      assert.match(html, new RegExp(`href="\\?dias=${size}" aria-current="page"`));
      assert.equal(html.match(/<time /g)?.length, size);
      assert.doesNotMatch(html, /·/);
      assert.doesNotMatch(html, /NaN|Infinity|undefined|\/admin\//);
    }
  }
});

test("si solo llegó otra visita, falta el dato de navegadores del día", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-15T16:00:00Z") });
  await countPublic({ tipo: "visita", pagina: "/", navegador: "otra" });
  const data = await dashboard("7");
  const day = data.days.at(-1);
  assert.equal(day.day, "2026-01-15");
  assert.equal(day.views, 1);
  assert.equal(day.browsers, null);
  assert.equal(data.totals.browsers, null);
});

test("quien solo entra con su cuenta para inscribirse no figura como que organiza; cuenta desde el día en que creó su primer evento", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2024-05-10T16:00:00Z") });
  const cuentas = [];
  for (const publicKey of ["asiste-1", "asiste-2", "organiza"]) {
    cuentas.push(await repo.upsertOrganizer({ publicKey, provider: "pollar" }));
    await countLogin(Date.now());
  }
  const cifras = async () => {
    const data = await dashboard("7");
    const { Metricas } = await import("../src/components/metricas/Metricas.tsx");
    const tarjetas = dibujar(Metricas, { data, lang: "es" }).split('<section class="tarjeta">').map((tarjeta) => /^<h2>([^<]+)<\/h2><div class="fila"><strong>([^<]+)</.exec(tarjeta)?.slice(1)).filter(Boolean);
    return { ...Object.fromEntries(tarjetas), hoy: data.days.at(-1) };
  };
  const deEntrada = await cifras();
  assert.deepEqual([deEntrada.hoy.logins, deEntrada.hoy.organizers, deEntrada["Crearon su primer evento"]], [3, 3, "0"]);
  t.mock.timers.tick(20 * 86400000);
  for (const slug of ["primero", "segundo"]) {
    await repo.createEvent({ slug, name: "Feria", organizerName: "Grupo", place: "La Paz", startsAt: "2024-06-02T10:00:00Z", organizerId: cuentas[2].id });
    t.mock.timers.tick(86400000);
  }
  const despues = await cifras();
  assert.deepEqual([despues["Crearon su primer evento"], despues["Eventos creados"]], ["1", "2"], "la cuenta es de hace tres semanas, y organiza desde estos días");
});

test("período anterior, visitas, recorrido, asistencia y descarga solo del equipo", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: today - 13 * 86400000 });
  await countPublic({ tipo: "visita", pagina: "/", navegador: "primera" });
  await countLogin(Date.now());
  t.mock.timers.tick(13 * 86400000);
  for (const published of [true, false]) {
    const event = await repo.createEvent({ slug: published ? "feria" : "privado", name: published ? '=1,"a"' : "Oculto",
      organizerName: "Grupo", place: "La Paz", startsAt: "2025-03-07T10:00:00Z", endsAt: "2025-03-07T14:00:00Z", published });
    if (!published) continue;
    const ticket = await repo.createTicketType({ eventId: event.id, name: "General", priceUsdc: 0 });
    const { pass } = await paseDePrueba(repo, { event, ticket });
    await repo.updatePass(pass.id, { status: "checked_in" });
  }
  for (const navegador of ["primera", "dia", "mes", "otra"]) await countPublic({ tipo: "visita", pagina: "/e/[slug]", evento: "feria", navegador });
  await countPublic({ tipo: "visita", pagina: "/e/[slug]/inscripcion", evento: "feria", navegador: "otra" });
  await countPublic({ tipo: "inscripcion_lista", evento: "feria" });
  const data = await dashboard("7");
  const original = await getMetrics("2025-03-01", "2025-03-07");
  for (const [key, value] of Object.entries(original.totals)) assert.equal(data.totals[key], value);
  assert.equal(data.since, "2025-02-22");
  assert.equal(data.previous.views, 1);
  assert.equal(data.previous.logins, 1);
  assert.equal(data.totals.views, 5);
  assert.equal(data.totals.browsers, null);
  assert.equal(data.days.at(-1).browsers, 3);
  assert.deepEqual([data.totals.eventViews, data.totals.opened, data.totals.completed, data.totals.checkedIn], [4,1,1,1]);
  assert.doesNotMatch(JSON.stringify(data), /Oculto|privado/);
  const { Metricas } = await import("../src/components/metricas/Metricas.tsx");
  const html = dibujar(Metricas, { data, lang: "es" });
  for (const pattern of [/25\s*%/, /\+4/, /Borrador/, /<svg/, /En la web o en la puerta/, /Con una lista/, /formato=csv/]) assert.match(html, pattern);
  assert.doesNotMatch(html, /Oculto|\/admin\//);
  process.env.RUMBO_ACCOUNTS = "pollar";
  process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "prueba";
  const publicKey = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 1));
  process.env.RUMBO_TEAM_ACCOUNTS = publicKey;
  const owner = await repo.upsertOrganizer({ publicKey, provider: "pollar" });
  await repo.createOrganizerSession({ id: sessionIdOf("vigente"), organizerId: owner.id, expiresAt: new Date(today + 3600000).toISOString() });
  for (const cookie of ["", `${ORGANIZER_COOKIE}=vigente`]) {
    const response = await GET(await pedido("https://example.com/api/metricas?formato=csv&dias=7", { method: "GET", headers: { cookie } }));
    assert.equal(response.status, cookie ? 200 : 404);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    if (!cookie) assert.deepEqual(await response.json(), { error: "not_found" });
    else {
      assert.match(response.headers.get("content-type"), /text\/csv/);
      const csv = await response.text();
      assert.match(csv, /"'=1,""a""",1,1,100/);
      assert.match(csv, /Borrador,0,0,sin dato/);
      assert.doesNotMatch(csv, /privado|Oculto/);
      const english = await GET(await pedido("https://example.com/api/metricas?formato=csv&dias=7", {
        method: "GET", headers: { cookie, "accept-language": "en-US" },
      }));
      assert.equal(english.status, 200);
      const download = await english.text();
      assert.match(download, /^Event,Sign-ups,Attended,Rate\r\n/);
      assert.match(download, /Draft,0,0,no data/);
      assert.doesNotMatch(download, /privado|Oculto/);
    }
  }
});
