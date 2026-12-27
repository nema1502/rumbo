// El ingreso único: a dónde se vuelve después de entrar (nunca a otro sitio, nunca con una clave), la cookie que avisa
// que hay sesión, salir sin dejar nada abierto en el navegador, y que en un evento entre toda la gente del mismo wifi.
// Sin red: una llave local hace de cuenta de Pollar.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_prueba";
const { Keypair } = await import("@stellar/stellar-sdk");
const { getRepo } = await import("../src/server/repo.ts");
const { sep53Digest } = await import("../src/server/cuenta-propia.ts");
const org = await import("../src/server/organizador.ts");
const limites = await import("../src/server/limites.ts");
const { ACCOUNT_COOKIE, loginHref, safeAppPath } = await import("../src/lib/cuenta.ts");
const { cerrarSesion, POLLAR_TIMEOUT_MS } = await import("../src/lib/cerrar-sesion.ts");
const { cuenta } = await import("../src/i18n/cuenta.ts");
const { POST: pedirDesafio } = await import("../src/app/api/cuenta/desafio/route.ts");
const { POST: entrar } = await import("../src/app/api/organizador/entrar/route.ts");
const { POST: salir } = await import("../src/app/api/organizador/salir/route.ts");

const repo = getRepo();
const ENTRAR = "https://rum.bo/api/organizador/entrar";
const SALIR = "https://rum.bo/api/organizador/salir";

beforeEach(async () => {
  await limites.organizerLoginAttempts().clear();
  await limites.organizerSessionAttempts().clear();
  await limites.walletChallengeAttempts().clear();
});

/** Entra por las rutas de verdad, como el navegador: pide el desafío, lo firma y lo manda. */
async function entrarCon(llave, { ip = "190.0.0.1", firmaCon = llave, cookie } = {}) {
  const d = await pedirDesafio(await pedido("https://rum.bo/api/cuenta/desafio", { ip, body: { publicKey: llave.publicKey(), lang: "es" } }));
  if (d.status !== 201) return d;
  const { challengeId, message } = await d.json();
  const signature = Buffer.from(firmaCon.sign(sep53Digest(message))).toString("base64");
  return entrar(await pedido(ENTRAR, { ip, headers: cookie ? { cookie } : {}, body: { wallet: { provider: "pollar", publicKey: llave.publicKey(), challengeId, signature } } }));
}

// ---------- La vuelta ----------

test("se vuelve a las páginas de la app: el panel, la cuenta y los eventos", () => {
  for (const ruta of ["/cuenta", "/admin", "/admin/nuevo", "/admin/mi-evento/armar", "/eventos", "/e/mi-evento", "/e/mi-evento/inscripcion?entrada=4f5c-1"]) assert.equal(safeAppPath(ruta), ruta);
  assert.equal(loginHref("/e/mi-evento/inscripcion?entrada=1"), "/entrar?volver=%2Fe%2Fmi-evento%2Finscripcion%3Fentrada%3D1");
});

test("no se vuelve a otro sitio: con //, con barra invertida, con la dirección entera, ni codificado una o dos veces", () => {
  const malas = [
    "https://otro.example/cuenta", "//otro.example", "//otro.example/cuenta", "///otro.example/admin", "/\\otro.example", "\\\\otro.example", "/\\/otro.example/cuenta",
    "/%2Fotro.example", "/%252Fotro.example", "/%5Cotro.example", "/%255Cotro.example", "%2F%2Fotro.example", "/admin/%2e%2e//otro.example", "/admin/%252e%252e/x",
    "/admin/../../otro", "/admin/..//otro.example", "/cuenta//otro.example", "/e/x\\..\\..\\otro", "/e/%5C%5Cotro.example", "/cuenta\n//otro.example", "/\t/otro.example", " //otro.example",
    "javascript:alert(1)", "/cuenta:80@example.com", "/cuenta@example.com", "/.otro.example", "cuenta", "",
  ];
  for (const mala of malas) assert.equal(safeAppPath(mala), null, JSON.stringify(mala));
  for (const mala of [undefined, null, 7, ["/cuenta"], {}, `/e/${"a".repeat(400)}`]) assert.equal(safeAppPath(mala), null);
  // Tampoco a páginas propias que no son para volver: la credencial y la verificación llevan de quién son.
  for (const otra of ["/", "/p/ABCD1234", "/v/ABCD", "/scan", "/vivo/x", "/stand/x", "/api/organizador/salir", "/entrar", "/entrar/listo", "/adminx", "/ex/y"]) {
    assert.equal(safeAppPath(otra), null, otra);
    assert.equal(loginHref(otra), "/entrar", otra);
  }
});

test("la vuelta nunca lleva una clave: con ella, un enlace ajeno dejaría abierto en este navegador un panel que no es de quien entra", () => {
  assert.equal(safeAppPath("/admin/x?k=clave"), "/admin/x");
  assert.equal(safeAppPath("/admin/x?a=1&k=clave&b=2&k=otra"), "/admin/x?a=1&b=2");
  assert.equal(safeAppPath("/admin/x?%6B=clave"), "/admin/x", "escrita con código");
  assert.equal(safeAppPath("/admin/x?a=1#k=clave"), "/admin/x?a=1");
  assert.equal(safeAppPath("/admin?volver=%2Fadmin%2Fx%3Fk%3Dclave"), "/admin", "adentro de otra vuelta");
  assert.ok(!loginHref("/admin/x?k=clave").includes("clave"));
});

// ---------- La cookie que avisa ----------

test("al entrar, al lado de la sesión va rumbo.cuenta=1: se puede leer, no dice de quién es y no abre nada", async () => {
  const res = await entrarCon(Keypair.random());
  assert.equal(res.status, 200);
  const sesion = res.cookies.get(org.ORGANIZER_COOKIE);
  const aviso = res.cookies.get(ACCOUNT_COOKIE);
  assert.deepEqual([ACCOUNT_COOKIE, aviso.value, Boolean(aviso.httpOnly), aviso.path, aviso.secure], ["rumbo.cuenta", "1", false, "/", true]);
  assert.equal(aviso.maxAge, sesion.maxAge, "dura lo mismo que la sesión");
  assert.equal(sesion.httpOnly, true);
  const soloAviso = await pedido("https://rum.bo/cuenta", { method: "GET", headers: { cookie: `${ACCOUNT_COOKIE}=1` } });
  assert.equal(await org.organizerFromRequest(soloAviso, repo), null);
});

// ---------- Entrar encima de otra sesión ----------

test("quien entra encima de la sesión de otra persona no hereda sus paneles, y la sesión de antes se cierra", async () => {
  const ana = Keypair.random();
  const deAna = (await entrarCon(ana)).cookies.get(org.ORGANIZER_COOKIE).value;
  const cookie = `${org.ORGANIZER_COOKIE}=${deAna}; ${ACCOUNT_COOKIE}=1; rumbo.panel.evento-de-ana=clave`;
  const beto = await entrarCon(Keypair.random(), { cookie });
  assert.equal(beto.status, 200);
  assert.deepEqual([beto.cookies.get("rumbo.panel.evento-de-ana")?.value, beto.cookies.get("rumbo.panel.evento-de-ana")?.maxAge], ["", 0]);
  assert.equal(await repo.getOrganizerSession(org.sessionIdOf(deAna)), null, "la sesión de Ana no queda viva");
  assert.ok(await repo.getOrganizerSession(org.sessionIdOf(beto.cookies.get(org.ORGANIZER_COOKIE).value)));
  assert.equal(beto.cookies.get(ACCOUNT_COOKIE).value, "1");
});

test("si entra la misma persona, o no había sesión, los paneles que recordaba el navegador siguen", async () => {
  const ana = Keypair.random();
  const ficha = (await entrarCon(ana)).cookies.get(org.ORGANIZER_COOKIE).value;
  for (const cookie of [`${org.ORGANIZER_COOKIE}=${ficha}; rumbo.panel.uno=clave`, "rumbo.panel.uno=clave"]) {
    const res = await entrarCon(ana, { cookie });
    assert.equal(res.status, 200);
    assert.equal(res.cookies.get("rumbo.panel.uno"), undefined, cookie);
  }
  // Una prueba que no vale no le cierra la sesión a nadie.
  const falla = await entrarCon(Keypair.random(), { firmaCon: Keypair.random(), cookie: `${org.ORGANIZER_COOKIE}=${ficha}; rumbo.panel.uno=clave` });
  assert.deepEqual([falla.status, falla.cookies.getAll()], [401, []]);
  assert.ok(await repo.getOrganizerSession(org.sessionIdOf(ficha)));
});

// ---------- Salir ----------

test("salir borra la sesión de la base, su cookie, la de aviso y la clave de todos los paneles que recordaba el navegador", async () => {
  const token = (await entrarCon(Keypair.random())).cookies.get(org.ORGANIZER_COOKIE).value;
  const cookie = `${org.ORGANIZER_COOKIE}=${token}; ${ACCOUNT_COOKIE}=1; rumbo.panel.uno=clave-1; rumbo.panel.otro-evento=clave-2; rumbo.lang=en`;
  const res = await salir(await pedido(SALIR, { headers: { cookie } }));
  assert.equal(await repo.getOrganizerSession(org.sessionIdOf(token)), null, "la sesión no queda viva en la base");
  const borradas = res.cookies.getAll().filter((c) => c.value === "" && c.maxAge === 0 && c.path === "/").map((c) => c.name).sort();
  assert.deepEqual(borradas, [ACCOUNT_COOKIE, org.ORGANIZER_COOKIE, "rumbo.panel.otro-evento", "rumbo.panel.uno"].sort());
  assert.equal(res.cookies.get("rumbo.lang"), undefined, "el idioma se queda");
  // Desde otro sitio no se toca nada.
  const ajeno = await salir(await pedido(SALIR, { headers: { cookie, origin: "https://otro.example" } }));
  assert.deepEqual([ajeno.status, ajeno.cookies.getAll()], [403, []]);
});

/** Un navegador de mentira para cerrarSesion: guarda cookies como uno de verdad y manda sus pedidos a la ruta real. */
function navegador(cookies, { pollar, sinRed = false }) {
  const jar = new Map(Object.entries(cookies));
  const antes = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch };
  const guardar = (nombre, valor, maxAge) => (maxAge === 0 ? jar.delete(nombre) : jar.set(nombre, valor));
  const texto = (visibles) => [...jar].filter(([n]) => !visibles || n === ACCOUNT_COOKIE).map(([n, v]) => `${n}=${v}`).join("; ");
  globalThis.window = { __rumboPollarFalso: { ready: async () => {}, ...pollar }, location: { protocol: "https:" }, dispatchEvent: () => true };
  globalThis.document = {
    get cookie() { return texto(true); },
    set cookie(linea) {
      const [par, ...resto] = linea.split("; ");
      guardar(...par.split("="), Number(resto.find((r) => r.startsWith("max-age="))?.slice(8)));
    },
  };
  globalThis.fetch = async (url, { method }) => {
    assert.deepEqual([url, method], ["/api/organizador/salir", "POST"]);
    if (sinRed) throw new TypeError("Failed to fetch");
    const res = await salir(await pedido(SALIR, { headers: { cookie: texto(false) } }));
    for (const c of res.cookies.getAll()) guardar(c.name, c.value, c.maxAge);
    return new Response("", { status: 200 });
  };
  return { jar, cerrar: () => Object.assign(globalThis, antes) };
}

test("el botón de salir cierra Pollar y después Rumbo; si Pollar falla o no contesta, Rumbo se cierra igual y se avisa; sin conexión, lo dice", async (t) => {
  const casos = [
    ["contesta", async () => {}, "cerrada"],
    ["falla", async () => { throw new Error("Pollar no anda"); }, "pollar_abierta"],
    ["no contesta", () => new Promise(() => {}), "pollar_abierta"],
  ];
  for (const [que, logout, queda] of casos) {
    const token = (await entrarCon(Keypair.random())).cookies.get(org.ORGANIZER_COOKIE).value;
    let pedidos = 0;
    const nav = navegador({ [org.ORGANIZER_COOKIE]: token, [ACCOUNT_COOKIE]: "1", "rumbo.panel.uno": "clave" }, { pollar: { logout: () => (pedidos++, logout()) } });
    if (que === "no contesta") t.mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const saliendo = cerrarSesion("pk_prueba");
      if (que === "no contesta") {
        for (let i = 0; i < 5; i++) await Promise.resolve();
        assert.ok(POLLAR_TIMEOUT_MS > 10_000, "el SDK corta a los diez segundos y recién ahí borra la sesión guardada");
        t.mock.timers.tick(POLLAR_TIMEOUT_MS);
      }
      assert.equal(await saliendo, queda, que);
      assert.equal(pedidos, 1, que);
      assert.deepEqual([...nav.jar], [], `${que}: no queda ninguna cookie`);
      assert.equal(await repo.getOrganizerSession(org.sessionIdOf(token)), null, que);
    } finally {
      nav.cerrar();
      t.mock.timers.reset();
    }
  }
  const nav = navegador({ [org.ORGANIZER_COOKIE]: "x", [ACCOUNT_COOKIE]: "1" }, { pollar: { logout: async () => {} }, sinRed: true });
  try {
    assert.equal(await cerrarSesion("pk_prueba"), "abierta");
    assert.equal(nav.jar.get(ACCOUNT_COOKIE), "1", "la sesión sigue, y se sigue viendo");
  } finally {
    nav.cerrar();
  }
});

test("en Mi cuenta el SDK se carga recién al tocar Cerrar sesión: se espera a que lea la sesión guardada, o no la cierra", async () => {
  // Como el SDK de verdad: hasta que ready() no termina no sabe que hay una sesión, y logout() no hace nada.
  let leida = false;
  let guardada = "la sesión de Ana";
  const pollar = {
    ready: () => new Promise((resolve) => setTimeout(() => resolve((leida = true)), 5)),
    logout: async () => {
      if (leida) guardada = null;
    },
  };
  const nav = navegador({ [org.ORGANIZER_COOKIE]: "x", [ACCOUNT_COOKIE]: "1" }, { pollar });
  try {
    assert.equal(await cerrarSesion("pk_prueba"), "cerrada");
    assert.equal(guardada, null, "la próxima persona no entra con la cuenta de Ana");
  } finally {
    nav.cerrar();
  }
});

// ---------- El wifi del evento ----------

test("en el wifi de un evento entra toda la fila: la persona 21, y las que siguen, desde la misma conexión", async () => {
  for (let i = 1; i <= 60; i++) {
    const res = await entrarCon(Keypair.random(), { ip: "190.0.0.77" });
    assert.equal(res.status, 200, `la persona ${i}`);
  }
});

test("las pruebas que no valen no le gastan el lugar a la gente del mismo wifi, y siguen teniendo su propio freno", async () => {
  const antes = await limites.organizerSessionAttempts().blockedFor("190.0.0.78");
  assert.equal(antes, 0);
  for (let i = 0; i < 199; i++) await limites.organizerSessionAttempts().note("190.0.0.78");
  for (let i = 0; i < 5; i++) assert.equal((await entrarCon(Keypair.random(), { ip: "190.0.0.78", firmaCon: Keypair.random() })).status, 401);
  assert.equal((await entrarCon(Keypair.random(), { ip: "190.0.0.78" })).status, 200, "queda un lugar, y es para quien prueba su cuenta");
  assert.equal((await entrarCon(Keypair.random(), { ip: "190.0.0.78" })).status, 429, "ahora sí, el tope");
});

test("los pedidos vacíos no gastan el freno, y con el de fallos de una sola persona no se queda afuera el resto del wifi", async () => {
  const ip = "190.0.0.79";
  const firma = Buffer.alloc(64).toString("base64");
  const publicKey = Keypair.random().publicKey();
  const malos = [undefined, {}, "x", { publicKey, challengeId: "x" }, { publicKey, challengeId: "x", signature: "corta" }, { publicKey: "G123", challengeId: "x", signature: firma }, { publicKey, challengeId: "", signature: firma }, { provider: "otro", publicKey, challengeId: "x", signature: firma }];
  for (let i = 0; i < limites.LOGIN_FAILURES_PER_IP + 8; i++) {
    const res = await entrar(await pedido(ENTRAR, { ip, body: { wallet: malos[i % malos.length] } }));
    assert.deepEqual([res.status, await res.json()], [400, { error: "malformed" }], JSON.stringify(malos[i % malos.length]));
  }
  for (let i = 0; i < 30; i++) assert.equal((await entrarCon(Keypair.random(), { ip, firmaCon: Keypair.random() })).status, 401);
  assert.equal((await entrarCon(Keypair.random(), { ip })).status, 200);
});

// ---------- Los textos ----------

test("los textos del ingreso están en los dos idiomas, sin tecnicismos y sin punto medio", () => {
  assert.deepEqual(Object.keys(cuenta.en).sort(), Object.keys(cuenta.es).sort());
  for (const [lang, prohibidas] of [
    ["es", /\b(wallet|billetera|token|nft|hash|firma|direcci[oó]n|contrato|cadena|red|pnpm|npm|seed)\b|·/i],
    ["en", /\b(wallet|token|nft|hash|signature|address|contract|chain|network|pnpm|npm|seed)\b|·/i],
  ]) {
    assert.deepEqual(Object.entries(cuenta[lang]).filter(([, texto]) => prohibidas.test(texto)), [], lang);
  }
});
