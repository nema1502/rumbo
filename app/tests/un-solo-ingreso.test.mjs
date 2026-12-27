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
const { cerrarSesion } = await import("../src/lib/cerrar-sesion.ts");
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
async function entrarCon(llave, { ip = "190.0.0.1", firmaCon = llave } = {}) {
  const d = await pedirDesafio(await pedido("https://rum.bo/api/cuenta/desafio", { ip, body: { publicKey: llave.publicKey(), lang: "es" } }));
  if (d.status !== 201) return d;
  const { challengeId, message } = await d.json();
  const signature = Buffer.from(firmaCon.sign(sep53Digest(message))).toString("base64");
  return entrar(await pedido(ENTRAR, { ip, body: { wallet: { provider: "pollar", publicKey: llave.publicKey(), challengeId, signature } } }));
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
    "javascript:alert(1)", "/cuenta:80@otro.example", "/cuenta@otro.example", "/.otro.example", "cuenta", "",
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
  globalThis.window = { __rumboPollarFalso: { logout: pollar }, location: { protocol: "https:" }, dispatchEvent: () => true };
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

test("el botón de salir cierra Pollar y después Rumbo; si Pollar falla o no contesta, Rumbo se cierra igual; sin conexión, lo dice", async (t) => {
  const casos = [
    ["contesta", async () => {}],
    ["falla", async () => { throw new Error("Pollar no anda"); }],
    ["no contesta", () => new Promise(() => {})],
  ];
  for (const [que, logout] of casos) {
    const token = (await entrarCon(Keypair.random())).cookies.get(org.ORGANIZER_COOKIE).value;
    let pedidos = 0;
    const nav = navegador({ [org.ORGANIZER_COOKIE]: token, [ACCOUNT_COOKIE]: "1", "rumbo.panel.uno": "clave" }, { pollar: () => (pedidos++, logout()) });
    if (que === "no contesta") t.mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const saliendo = cerrarSesion("pk_prueba");
      if (que === "no contesta") {
        await Promise.resolve();
        t.mock.timers.tick(5000);
      }
      assert.equal(await saliendo, true, que);
      assert.equal(pedidos, 1, que);
      assert.deepEqual([...nav.jar], [], `${que}: no queda ninguna cookie`);
      assert.equal(await repo.getOrganizerSession(org.sessionIdOf(token)), null, que);
    } finally {
      nav.cerrar();
      t.mock.timers.reset();
    }
  }
  const nav = navegador({ [org.ORGANIZER_COOKIE]: "x", [ACCOUNT_COOKIE]: "1" }, { pollar: async () => {}, sinRed: true });
  try {
    assert.equal(await cerrarSesion("pk_prueba"), false);
    assert.equal(nav.jar.get(ACCOUNT_COOKIE), "1", "la sesión sigue, y se sigue viendo");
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
