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
const { characterOf, encodeCharacter } = await import("../src/components/scene/person/look.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { publicRegistration } = await import("../src/server/evento/inscripcion.ts");
const { buildSnapshot, processScanItems, stationOf } = await import("../src/server/escaner.ts");
const { buildPassesCsv, buildRedemptionsCsv, ensureStationCodes, getPanelState, resolveStationCode } = await import("../src/server/panel.ts");
const { savePassCharacter } = await import("../src/server/personaje.ts");
const { searchDoor } = await import("../src/server/puerta.ts");
const { answerConsent, buildContactsCsv, createStand, getStandPanel, recordVisit, saveContactNote } = await import("../src/server/stands.ts");
const { certificateHref, verifyAttendance } = await import("../src/server/verificacion.ts");
const { buildPassEmail } = await import("../src/server/evento/correo.ts");
const { shortName } = await import("../src/server/evento/equipo.ts");
const { recentCharacters } = await import("../src/server/vivo/isla.ts");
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

/** El personaje que armó: con anteojos y silla de ruedas. La última letra es el acabado de la credencial. */
const PERSONAJE = encodeCharacter({ ...characterOf("Ana Quispe Rojas", 2), glasses: true, wheelchair: true });

/** Alguien que armó su personaje, entró, almorzó, pasó por un stand y le compró algo, y lo que se le mandó a la red mientras tanto. */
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
  assert.equal(await savePassCharacter(passId, await getOrCreateAccessKey(passId), PERSONAJE), true);
  const stand = await createStand(event, { name: "Acme" }, repo);
  const codigos = await ensureStationCodes(event, repo);
  const puesto = async (tipo) => resolveStationCode(codigos.find(({ kind: suyo }) => suyo === tipo).code, repo);
  const qr = await qrImpreso(event.id, passId);
  const red = { checkIn: async (...pedido) => anotar(...pedido), redeem: async (...pedido) => anotar(...pedido), outcome: async () => "missing" };
  for (const [tipo, action] of [["gate", "checkin"], ["benefit", "redeem"]]) {
    const donde = stationOf(await puesto(tipo));
    const lectura = { clientId: `lee-${tipo}-${passId}`, action, passId, benefitId: tipo === "gate" ? null : donde.id, scannedAt: new Date().toISOString(), scannerId: "celu", qr };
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

test("el personaje lo ve la puerta, y en la pantalla del evento entra sin el nombre: la página lo dice en los dos idiomas", async () => {
  const { event, stand, aLaRed, queVe, enElPuesto } = await persona();
  const loVe = (...partes) => JSON.stringify(partes).includes(PERSONAJE.slice(0, -1));
  assert.deepEqual({
    organizer: loVe(await getPanelState(event, repo)),
    gate: loVe(await enElPuesto("gate")),
    food: loVe(await enElPuesto("benefit"), await enElPuesto("mesa")),
    booth: loVe(await enElPuesto("stand"), await getStandPanel(stand.id, repo)),
    record: loVe(aLaRed),
  }, { organizer: false, gate: true, food: false, booth: false, record: false });
  const pantalla = await recentCharacters(event.id);
  assert.ok(loVe(pantalla));
  assert.deepEqual(queVe(pantalla), []);
  const { es, en } = privacidad;
  for (const [parte, dice, says] of [
    ["keeps", /Si armás tu personaje, cómo es: .*anteojos o silla de ruedas/, /If you make your character, what it looks like: .*glasses or a wheelchair/],
    ["seen", /La puerta ve también el personaje que armaste\. En la pantalla del evento entra sin tu nombre/, /The gate also sees the character you made\. On the event's screen it walks in without your name/],
    ["phone", /el personaje y el acabado que elegiste/, /the character and the finish you picked/],
    ["profile", /La prueba de una insignia une tu nombre con tu cuenta en Stellar.*también los que no marcaste/, /Proof of a badge ties your name to your Stellar account.*also the ones you didn't pick/],
  ]) {
    assert.match(es.parts[parte].join(" "), dice);
    assert.match(en.parts[parte].join(" "), says);
  }
});

test("lo que se ve con el certificado, lo que anota un stand y lo que lleva un correo es lo que dice la página, en los dos idiomas", async () => {
  const { event, stand, passId } = await persona();
  const { pass, person, ticketType } = await repo.getPassView(passId);
  const dice = (parte, castellano, ingles) => {
    const texto = (lang) => [privacidad[lang][parte] ?? privacidad[lang].parts[parte]].flat().join(" ");
    assert.match(texto("es"), castellano);
    assert.match(texto("en"), ingles);
  };

  // El certificado lleva a su entrada en Stellar, y ahí está su cuenta.
  const certificado = await verifyAttendance(passId, new URL(await certificateHref(pass), "https://ejemplo.test").searchParams.get("c"));
  assert.equal(certificado.name, person.name);
  assert.ok(certificado.checkedInAt);
  assert.match(certificado.txUrl, /\/tx\//);
  dice("seen", /Quien tenga tu certificado ve tu nombre, cuándo entraste y tu entrada en Stellar\. Ahí está tu cuenta, y con ella tus otros eventos/, /Whoever has your certificate sees your name, when you came in and your check-in on Stellar\. It shows your account, and with it your other events/);

  // El stand anota algo solo de quien le dijo que sí, y deja de tenerlo si se arrepiente.
  const anotado = async () => (await getStandPanel(stand.id, repo)).contacts.map(({ rating, note }) => [rating, note]);
  await answerConsent(passId, stand.id, "granted");
  await saveContactNote(stand.id, passId, { rating: 4, note: "Quiere una muestra" });
  assert.deepEqual(await anotado(), [[4, "Quiere una muestra"]]);
  await answerConsent(passId, stand.id, "declined");
  await answerConsent(passId, stand.id, "granted");
  assert.deepEqual(await anotado(), [[null, ""]]);
  dice("seen", /puede anotar algo de vos y ponerte una calificación\. Si te arrepentís, todo eso sale de su lista/, /can write a note about you and rate you\. If you change your mind, all of that leaves its list/);

  const [{ emailHint }] = await searchDoor(repo, event, "quispe");
  for (const lang of ["es", "en"]) assert.ok(privacidad[lang].parts.seen.join(" ").includes(emailHint), emailHint);
  assert.equal(shortName(person.name), "Ana R.");
  dice("seen", /Tu equipo ve tu nombre de pila y la inicial de tu apellido/, /Your team sees your first name and the initial of your last name/);

  const url = "https://ejemplo.test/p/ABC?k=clave";
  const correo = buildPassEmail({ event, person, ticketType, url, lang: "es" });
  assert.equal(correo.to, person.email);
  for (const dato of ["Ana", event.name, url]) assert.ok(correo.text.includes(dato), dato);
  dice("resend", /que ve tu nombre, tu correo, a qué evento vas y el enlace a tu credencial/, /which sees your name, your email, which event you're going to and the link to your pass/);

  // lib/voto/secretos.ts: con ellos se puede buscar el voto y ver qué eligió. Se borran apenas se cuenta.
  dice("phone", /el secreto de tu voto, hasta que se cuenta\. Quien lo tenga puede ver qué elegiste/, /the secret of your vote, until it is counted\. Whoever has it can see what you chose/);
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

  test(`la página abre, nombra a quienes trabajan con Rumbo y habla como el resto (${lang})`, async () => {
    const { default: pagina } = await import("../src/app/privacidad/page.tsx");
    const pedido = { type: "request", phase: "render", headers: new Headers({ [LANG_HEADER]: lang }) };
    async function abrir() {
      const arbol = await workAsyncStorage.run({ route: "/privacidad" }, () => workUnitAsyncStorage.run(pedido, pagina));
      const html = dibujar(() => createElement(SearchParamsContext.Provider, { value: new URLSearchParams() }, arbol), {}, lang);
      return html.replaceAll("&#x27;", "'");
    }
    process.env.TURNSTILE_SITE_KEY = "publica";
    delete process.env.TURNSTILE_SECRET_KEY;
    const dice = await abrir();
    assert.doesNotMatch(dice, /Cloudflare/);
    process.env.TURNSTILE_SECRET_KEY = "privada";
    const activo = await abrir();
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SITE_KEY;
    assert.match(activo, /Cloudflare/);
    assert.ok(activo.includes(privacidad[lang].cloudflare));
    // El servicio de correo se nombra solo donde los correos salen de verdad.
    assert.doesNotMatch(activo, /Resend/);
    const correo = globalThis.__rumboMailer;
    globalThis.__rumboMailer = { kind: "resend", send: async () => ({ id: "1", outcome: "sent" }) };
    const conCorreo = await abrir();
    globalThis.__rumboMailer = correo;
    assert.ok(conCorreo.includes(privacidad[lang].resend));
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
