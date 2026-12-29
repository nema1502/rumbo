// La página de privacidad dice lo que el código hace. Con una persona de verdad en la base se mira qué le manda el servidor a cada
// quien, y tiene que dar lo mismo que la tabla con la que se dibuja la escena. Y que se lea como lo demás: poco a la vista, en los dos
// idiomas, y al alcance de quien se inscribe.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { componente, nodes, SCENE_PARTS } from "./lib/componente.mjs";
import { entornoDePrueba, eventoDePrueba, qrImpreso } from "./lib/entorno.mjs";
import { redDeCobros } from "./lib/red-de-cobros.mjs";

entornoDePrueba();
await import("next/dist/server/node-environment-baseline.js");
const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
const { workUnitAsyncStorage } = await import("next/dist/server/app-render/work-unit-async-storage.external.js");
const { SearchParamsContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime.js");
const { createElement } = await import("react");
const { dibujar } = await import("./lib/dibujar.mjs");
const { getRepo } = await import("../src/server/repo.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { publicRegistration } = await import("../src/server/evento/inscripcion.ts");
const { buildSnapshot, processScanItems, stationOf } = await import("../src/server/escaner.ts");
const { buildPassesCsv, buildRedemptionsCsv, ensureStationCodes, getPanelState, resolveStationCode } = await import("../src/server/panel.ts");
const { answerConsent, buildContactsCsv, createStand, getStandPanel, recordVisit } = await import("../src/server/stands.ts");
const { createCharge, tillOf } = await import("../src/server/cobros/caja.ts");
const { payCharge } = await import("../src/server/cobros/pagar.ts");
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { buildSalesCsv, eventSales } = await import("../src/server/cobros/ventas.ts");
const { provePay } = await import("../src/lib/cobros/firma.ts");
const { buildLiveGrant } = await import("../src/server/qr.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { SOMEONE, VIEWERS, WHO_SEES } = await import("../src/components/privacy/who-sees.ts");
const { privacidad } = await import("../src/i18n/privacidad.ts");
const { LANG_HEADER } = await import("../src/i18n/types.ts");

const repo = getRepo();
const leer = (ruta) => readFileSync(new URL(`../src/${ruta}`, import.meta.url), "utf8");

// ---------- Quién ve qué ----------

/** Alguien que entró, almorzó, pasó por un stand y le compró algo, y lo que se le mandó a la red mientras tanto. */
async function persona() {
  const datos = { name: "Ana Quispe Rojas", email: "ana.quispe@example.com", diet: "sin maní ni gluten", account: "GCUENTADEANA" };
  const aLaRed = [];
  const anotar = (...pedido) => (aLaRed.push(pedido.filter((parte) => typeof parte !== "object")), { hash: `h-${aLaRed.length}`, ledger: 1, returnValue: 1, number: 1 });
  globalThis.__rumboAccounts = { kind: "dev", getOrCreateForPerson: async () => datos.account, getForPerson: async () => datos.account, authSigner: async () => ({}) };
  globalThis.__rumboMailer = { kind: "none", send: async () => ({ id: "1" }) };
  rumboPass.register = async (...pedido) => anotar(...pedido);
  rumboPass.status = async () => ({ has_pass: true, number: 1, checked_in: false, redeemed: [] });

  const { event, ticket } = await eventoDePrueba(repo);
  for (const [index, name] of ["Desayuno", "Merienda"].entries()) {
    const meal = await repo.createBenefit({ eventId: event.id, name, kind: "lunch", station: "Mesa compartida" });
    await repo.linkBenefit(ticket.id, meal.id, index + 1);
  }
  const { pass } = await publicRegistration({ slug: event.slug, ticketTypeId: ticket.id, name: datos.name, email: datos.email, diet: datos.diet, lang: "es" });
  const passId = pass.id;
  const stand = await createStand(event, { name: "Acme" }, repo);
  const codigos = await ensureStationCodes(event, repo);
  const puesto = async (tipo) => resolveStationCode(codigos.find(({ kind: suyo }) => suyo === tipo).code, repo);
  const qr = await qrImpreso(event.id, passId);
  const red = { checkIn: async (...pedido) => anotar(...pedido), redeem: async (...pedido) => anotar(...pedido), outcome: async () => "missing" };
  for (const [tipo, action] of [["gate", "checkin"], ["benefit", "redeem"]]) {
    const donde = stationOf(await puesto(tipo));
    const lectura = { clientId: `lee-${tipo}`, action, passId, benefitId: tipo === "gate" ? null : donde.id, scannedAt: new Date().toISOString(), scannerId: "celu", qr };
    assert.equal((await processScanItems(repo, event, donde, [lectura], red))[0].status, "synced");
  }
  await recordVisit({ standId: stand.id, passId }, repo);
  const { transferencias } = redDeCobros(chargeNetwork);
  const { code } = await createCharge(stand, event, { clientId: randomUUID(), lines: [], looseCents: 1250, cents: 1250 });
  const { seed } = buildLiveGrant(passId, await getEventQrKeys(event.id));
  assert.equal((await payCharge(code, await provePay({ passId, seed }, code, 1250))).ok, true);
  const queVe = (...partes) => Object.keys(datos).filter((dato) => partes.some((parte) => (typeof parte === "string" ? parte : JSON.stringify(parte)).includes(datos[dato])));
  const enElPuesto = async (tipo) => buildSnapshot(repo, await puesto(tipo));
  return { event, stand, passId, aLaRed, transferencias, queVe, enElPuesto };
}

test("la tabla con la que se dibuja la página es lo que el servidor le manda a cada quien", async () => {
  const { event, stand, passId, aLaRed, transferencias, queVe, enElPuesto } = await persona();
  const caja = await tillOf(stand, event);
  assert.deepEqual([caja.all, transferencias.length], [{ count: 1, cents: 1250 }, 1]);
  const elStand = async () => queVe(await enElPuesto("stand"), await getStandPanel(stand.id, repo), await buildContactsCsv(stand.id, "es", repo), caja, await buildSalesCsv(stand, event, "es"));
  const quienVeQue = {
    organizer: queVe(await getPanelState(event, repo), await buildPassesCsv(event, "es"), await buildRedemptionsCsv(event, "es"), await eventSales(event)),
    gate: queVe(await enElPuesto("gate")),
    food: queVe(await enElPuesto("benefit")),
    booth: await elStand(),
    record: queVe(aLaRed),
  };
  assert.deepEqual(quienVeQue, WHO_SEES);
  assert.deepEqual(queVe(await enElPuesto("mesa")), WHO_SEES.food);
  assert.equal(aLaRed.length, 3, "la inscripción, la entrada y el canje");
  // Lo que compró: quien organiza conoce su cuenta, así que no puede salir de ahí. Y la caja no dice de qué credencial fue.
  assert.deepEqual([queVe(transferencias), queVe(await eventSales(event))], [[], []]);
  assert.ok(!JSON.stringify([caja, await eventSales(event), transferencias]).includes(passId));

  // "Quién sos, solo si querés", y al arrepentirse sale de su lista.
  await answerConsent(passId, stand.id, "granted");
  assert.deepEqual(await elStand(), ["name", "email"]);
  await answerConsent(passId, stand.id, "declined");
  assert.deepEqual(await elStand(), []);
});

test("cada tipo de puesto del escáner tiene quien lo cuente en la página", () => {
  assert.match(privacidad.es.parts.seen.join(" "), /mesa entrega varias comidas/);
  assert.match(privacidad.en.parts.seen.join(" "), /table serves several meals/);
  const tipos = leer("lib/escaner-api.ts").match(/export type StationKind = ([^;]+);/)[1];
  assert.deepEqual([...tipos.matchAll(/"(\w+)"/g)].map(([, tipo]) => tipo).sort(), ["benefit", "gate", "mesa", "stand"], "si se suma otro, que la página diga qué ve");
});

test("el control de visitas detecta el contador público y la portada, sin otros rastreadores", () => {
  const indicadores = /analytics|page_?views?|sendBeacon|site_?visits?|web_?visits?|last_?visit|visitas?_(web|sitio)/i;
  const contadores = [];
  for (const carpeta of ["src", "public"]) {
    for (const archivo of readdirSync(carpeta, { recursive: true })) {
      if (!/\.(tsx?|[cm]?jsx?|sql)$/.test(archivo)) continue;
      const ruta = `${carpeta}/${archivo}`;
      const codigo = readFileSync(ruta, "utf8");
      assert.doesNotMatch(`${ruta}\n${codigo}`, indicadores, ruta);
      if (/ultima_?visita|\/api\/contar|\.\/contar\.js/i.test(codigo)) contadores.push(ruta);
    }
  }
  assert.deepEqual(contadores.sort(), ["public/contar-portada.js", "public/contar.js"]);
});

// ---------- Cómo se ve ----------

/** Lo que se lee, en orden. */
function textos(arbol) {
  if (typeof arbol === "string") return [arbol];
  if (Array.isArray(arbol)) return arbol.flatMap(textos);
  if (!arbol || typeof arbol !== "object" || arbol.props.className === "oculto-visual") return [];
  return textos(typeof arbol.type === "function" ? arbol.type(arbol.props) : arbol.props.children);
}

for (const lang of ["es", "en"]) {
  const { question, viewers, parts } = privacidad[lang];

  test(`la página explica el conteo y qué fecha queda en el celular (${lang})`, () => {
    const texto = Object.values(parts).flat().join(" ");
    assert.doesNotMatch(texto, /no contamos visitas|don't count visits/i);
    assert.match(texto, lang === "es" ? /contamos visitas sin saber quién sos/i : /we count visits without knowing who you are/i);
    assert.match(texto, lang === "es" ? /no mostramos publicidad/i : /we don't show ads/i);
    assert.match(parts.phone.join(" "), lang === "es" ? /fecha de tu última visita/i : /date of your last visit/i);
  });

  test(`al tocar a cada quien se ve lo que le llega; sin tu nombre, la persona queda sin pintar (${lang})`, () => {
    const escena = componente("components/privacy/WhoSees.tsx", {
      ...SCENE_PARTS,
      "@/components/album/EmptySea.tsx": { RUMBO_LOOK: {} },
      "@/components/scene/Scene.tsx": { Scene: ({ children, action }) => ({ type: "Scene", props: { children: [children, action] } }) },
      "@/components/scene/Person.tsx": { Person: "Person" },
      "@/components/scene/camera.ts": { tick() {} },
    });
    const arbol = () => escena.render("WhoSees", { title: "Privacidad", question, viewers, diet: "Sin maní", isle: null });
    for (const viewer of VIEWERS) {
      nodes(arbol()).find(({ type, props }) => type === "button" && props.children === viewers[viewer].who).props.onClick();
      const [ve, dice] = [WHO_SEES[viewer], textos(arbol())];
      assert.equal(nodes(arbol()).find(({ type }) => type === "Person").props.bare, !ve.includes("name"));
      const datos = { ...SOMEONE, diet: "Sin maní" };
      assert.deepEqual(Object.keys(datos).filter((dato) => dice.includes(datos[dato])).sort(), [...ve].sort(), viewer);
      // La marca, arriba, es una palabra más. Los datos no se cuentan.
      const palabras = 1 + dice.filter((texto) => !Object.values(datos).includes(texto)).join(" ").split(/\s+/).length;
      assert.ok(palabras <= 20, `${viewer}, ${palabras}: ${dice.join(" | ")}`);
    }
  });

  async function paginaVisible() {
    const { default: pagina } = await import("../src/app/privacidad/page.tsx");
    const pedido = { type: "request", phase: "render", headers: new Headers({ [LANG_HEADER]: lang }) };
    const arbol = await workAsyncStorage.run({ route: "/privacidad" }, () => workUnitAsyncStorage.run(pedido, pagina));
    const html = dibujar(() => createElement(SearchParamsContext.Provider, { value: new URLSearchParams() }, arbol), {}, lang);
    return html.replaceAll("&#x27;", "'");
  }

  test(`explica los plazos, el aviso y las decisiones de cada persona (${lang})`, async () => {
    const dice = (await paginaVisible()).replace(/<[^>]+>/g, " ");
    assert.doesNotMatch(dice, /Sin plazo|No limit yet|Todavía no hay un plazo|There is no limit yet/);
    const reglas = lang === "es" ? [
      /misma lista.*marca.*evento.*correo/, /apagado por defecto/, /7 días.*lo que no comés/, /90 días.*nombre.*correo.*stands/,
      /24 horas.*aviso a quien organiza/, /comunidad.*hasta que pidas salir/,
      /En cualquier momento.*quien organiza.*incluso antes de que termine el evento/,
      /certificado sigue siendo válido sin tu nombre.*elegís conservarlo/, /registro público.*archivos.*bajó/,
    ] : [
      /same list.*marker.*event.*email/, /off by default/, /7 days.*what you don't eat/, /90 days.*name.*email.*booths/,
      /24 hours.*notice to the organizer/, /community.*until you ask to leave/,
      /at any time.*organizer.*even before the event ends/,
      /certificate stays valid without your name.*choose to keep it/, /public record.*files.*downloaded/,
    ];
    for (const regla of reglas) assert.match(dice, regla);
  });

  test(`la página abre, nombra a quienes trabajan con Rumbo y habla como el resto (${lang})`, async () => {
    process.env.TURNSTILE_SITE_KEY = "publica";
    delete process.env.TURNSTILE_SECRET_KEY;
    const dice = await paginaVisible();
    assert.doesNotMatch(dice, /Cloudflare/);
    process.env.TURNSTILE_SECRET_KEY = "privada";
    const activo = await paginaVisible();
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SITE_KEY;
    assert.match(activo, /Cloudflare/);
    assert.ok(activo.includes(privacidad[lang].cloudflare));
    for (const texto of ["Vercel", "Supabase", "Pollar", "Stellar", ...Object.values(parts).flat()]) assert.ok(dice.includes(texto), texto);
    // Las palabras que no van en ningún texto (textos.test.mjs).
    assert.doesNotMatch(JSON.stringify(privacidad[lang]), /·|\b(hash|cadena|chain|blockchain|redes?|network|direcci[oó]n|address|wallet|billetera|token|nft|contrato|contract|xlm)\b/i);
  });
}

// ---------- Desde dónde se llega ----------

test("se llega desde el pie, y desde el «?» de cada inscripción sin sumar ni una palabra a la vista", async () => {
  assert.match(leer("app/layout.tsx").match(/<footer[\s\S]*?<\/footer>/)[0], /href="\/privacidad"/);
  const { AskWhy, SmallPrint } = await import("../src/components/entry/SmallPrint.tsx");
  const enlace = /<div class="pop-body[^"]*">.*<a class="enlace" href="\/privacidad" target="_blank"[^>]*>Privacidad<\/a>/;
  for (const html of [dibujar(AskWhy, { why: ["Porque sí."] }), dibujar(SmallPrint, { question: "email", answers: { contact: false }, why: ["Porque sí."] })]) assert.match(html, enlace);
  for (const [archivo, pieza] of [["GuestSignUp", "<SmallPrint"], ["AccountSignUp", "questions.length === 1 && <AskWhy"], ["TeamSignUp", "<AskWhy"]]) assert.ok(leer(`components/entry/${archivo}.tsx`).includes(pieza), archivo);
  assert.match(leer("components/evento/PollarSolana.tsx"), /href="\/privacidad"/);
});
