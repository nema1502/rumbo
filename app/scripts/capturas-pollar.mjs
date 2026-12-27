// Capturas del ingreso único y de la inscripción con Chrome sin interfaz, en 1440x900 y 390x844, en castellano y en
// inglés, y las pantallas nuevas también de noche. Hace el recorrido entero: la entrada sin sesión (con y sin la
// inscripción sin cuenta), entrar con Google o con el correo, volver al formulario ya escrito, cada paso de la
// inscripción mientras pasa (la prueba de la cuenta, preparar, el USDC de prueba, autorizar, anotarse), Mi cuenta, la
// credencial que ya se tenía, el panel de organizador, salir, y el ingreso en un servidor sin Pollar.
// Se captura y se pulsa cada permiso explícito, también cancelar y reintentar. Cada captura mide
// que no haya scroll horizontal y que la acción principal quede a la vista; las medidas quedan en medidas.txt.
//
//   node scripts/capturas-pollar.mjs [--salida data/capturas-pollar] [--app-port 4319] [--port 9532]
//
// NO toca la red de prueba de Stellar: levanta la app adentro de este proceso, con una base propia y vacía, y le
// pone la red de la cuenta propia, las cuentas y el correo de mentira (los ganchos de las pruebas). Todas las
// pantallas usan el SDK falso (window.__rumboPollarFalso, solo en desarrollo), sin cuentas ni clave publicable reales.
// Una llave efímera firma por DevTools después de pulsar Autorizar. Esto no prueba Google ni el servicio de Pollar.
// Ejecutar solo en un entorno de capturas autorizado: Next aún prepara la app desde APP_DIR y carga su entorno.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_DIR } from "./lib/env.mjs";
import { launch, sleep } from "./lib/browser.mjs";
import { POLLAR_FALSO, resolverConfirmacion } from "./lib/pollar-capturas-mock.mjs";

process.chdir(APP_DIR);

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SALIDA = option("--salida", join(APP_DIR, "data", "capturas-pollar"));
const APP_PORT = Number(option("--app-port", 4319));
const CDP_PORT = Number(option("--port", 9532));
const BASE = `http://127.0.0.1:${APP_PORT}`;
mkdirSync(SALIDA, { recursive: true });

// ---------- Un entorno propio, sin llaves de Stellar y sin red ----------

const CLAVE = "pk_capturas";
const datos = mkdtempSync(join(tmpdir(), "rumbo-capturas-pollar-"));
Object.assign(process.env, {
  RUMBO_DATA_DIR: datos,
  RUMBO_REPO: "sqlite",
  RUMBO_MAILER: "dev",
  RUMBO_ACCOUNTS: "pollar",
  NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY: CLAVE,
  STELLAR_NETWORK: "testnet",
  NEXT_PUBLIC_BASE_URL: BASE,
  STELLAR_RPC_URL: "http://127.0.0.1:9",
  STELLAR_HORIZON_URL: "http://127.0.0.1:9",
  STELLAR_FRIENDBOT_URL: "http://127.0.0.1:9",
});
for (const name of ["STELLAR_SPONSOR_SECRET", "STELLAR_GATE_SECRET", "STELLAR_ISSUER_SECRET", "STELLAR_ORGANIZER_SECRET", "STELLAR_TREASURY_SECRET", "RUMBO_CREATE_KEY", "POLLAR_SECRET_KEY"]) delete process.env[name];

const { Address, Keypair, Networks, StrKey, authorizeEntry, xdr } = await import("@stellar/stellar-sdk");
const { sep53Digest } = await import("../src/server/cuenta-propia.ts");

const CONTRATO = StrKey.encodeContract(randomBytes(32));
/** La autorización que pediría el contrato, sin firmar. */
function autorizacionSinFirmar(cuenta, fn) {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({ address: new Address(cuenta).toScAddress(), nonce: randomBytes(8).readBigInt64BE(), signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({ contractAddress: new Address(CONTRATO).toScAddress(), functionName: fn, args: [new Address(cuenta).toScVal()] }),
      ),
      subInvocations: [],
    }),
  });
}

// Lo que tarda la red de verdad, para que cada paso se vea en pantalla.
const DEMORA_MS = 2500;
let numero = 0;
const conLinea = new Set();
globalThis.__rumboOwnAccountChain = {
  ensureAccount: async () => false,
  // Solo contestar un pedido de línea autorizado la habilita; cancelar no cambia la cadena falsa.
  hasTestTrustline: async (cuenta) => conLinea.has(cuenta),
  topUpTestUsdc: async () => undefined,
  prepare: async (_contrato, fn, cuenta) => {
    await sleep(DEMORA_MS);
    return { entryXdr: autorizacionSinFirmar(cuenta, fn).toXdr("base64"), validUntilLedger: 1060, latestLedger: 1000 };
  },
  submitSigned: async () => {
    await sleep(DEMORA_MS);
    numero++;
    return { hash: `captura-${numero}`, ledger: 1001, returnValue: numero, number: numero };
  },
  status: async () => ({ has_pass: true, number: numero, checked_in: false, redeemed: [] }),
};
globalThis.__rumboAccounts = {
  kind: "dev",
  getOrCreateForPerson: async (personId) => `G${personId.replace(/-/g, "").toUpperCase().padEnd(55, "A").slice(0, 55)}`,
  getForPerson: async () => null,
  authSigner: async () => ({ address: "GFIRMA", signAuthEntry: async (entry) => entry }),
};
globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "capturas" }) };
// Lo que diría la API de Pollar sobre cada cuenta que entra en esta corrida.
const personas = new Map();
globalThis.__rumboPollarPerson = async (clave) => personas.get(clave) ?? { kind: "unavailable" };

const { getRepo } = await import("../src/server/repo.ts");
const repo = getRepo();
const event = await repo.createEvent({
  slug: "hackaton-comunidad",
  name: "Hackatón de la comunidad",
  description: "Un día entero para construir en equipo.",
  startsAt: "2026-11-22T09:00:00-04:00",
  endsAt: "2026-11-22T19:00:00-04:00",
  timezone: "America/La_Paz",
  place: "Santa Cruz de la Sierra",
  organizerName: "La comunidad",
  contractId: CONTRATO,
});
const gratis = await repo.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, contractId: CONTRATO, sortOrder: 0 });
// La paga es de otro evento: una persona tiene una sola credencial por evento.
const taller = await repo.createEvent({ slug: "taller-de-la-comunidad", name: "Taller de la comunidad", startsAt: "2026-12-05T15:00:00-04:00", place: "Santa Cruz de la Sierra", organizerName: "La comunidad", contractId: CONTRATO });
const pago = await repo.createTicketType({ eventId: taller.id, name: "Con almuerzo", priceUsdc: 10, contractId: CONTRATO, sortOrder: 1 });
const almuerzo = await repo.createBenefit({ eventId: taller.id, name: "Almuerzo del sábado", kind: "lunch", station: "Mesa del almuerzo", sortOrder: 0 });
await repo.linkBenefit(pago.id, almuerzo.id, 0);

// ---------- La app, adentro de este proceso ----------

const { default: crearApp } = await import("next");
const app = crearApp({ dev: true, dir: APP_DIR, hostname: "127.0.0.1", port: APP_PORT });
await app.prepare();
const servidor = createServer(app.getRequestHandler());
await new Promise((resolve) => servidor.listen(APP_PORT, "127.0.0.1", resolve));
console.log(`La app, con datos propios y Pollar prendido, en ${BASE} (${datos})`);

// ---------- El navegador ----------

const TAMANOS = [
  [1440, 900],
  [390, 844],
];
const medidas = [];
const problemas = [];
const t0 = Date.now();
const paso = (texto) => console.log(`\n> ${texto}  (${Math.round((Date.now() - t0) / 1000)} s)`);

const browser = await launch({ port: CDP_PORT, width: 1440, height: 900 });
const cdp = await browser.open("about:blank");
await cdp.send("Runtime.enable");
await cdp.send("Page.enable");

// El puente: la página pide una firma (window.rumboFirmar) y quien maneja la corrida decide cuándo contestar.
const pedidos = [];
let esperando = null;
cdp.ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.method !== "Runtime.bindingCalled" || msg.params.name !== "rumboFirmar") return;
  const pedido = JSON.parse(msg.params.payload);
  if (esperando) {
    const resolver = esperando;
    esperando = null;
    resolver(pedido);
  } else pedidos.push(pedido);
});
await cdp.send("Runtime.addBinding", { name: "rumboFirmar" });
function proximoPedido(ms = 60_000) {
  if (pedidos.length) return Promise.resolve(pedidos.shift());
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("la página no pidió ninguna firma")), ms);
    esperando = (p) => {
      clearTimeout(t);
      resolve(p);
    };
  });
}
async function contestar(pedido, llave) {
  let valor;
  if (pedido.tipo === "sep53") {
    valor = { status: "signed", signature: Buffer.from(llave.sign(sep53Digest(pedido.message))).toString("base64"), signerAddress: llave.publicKey(), scheme: "sep53" };
  } else if (pedido.tipo === "autorizacion") {
    const firmada = await authorizeEntry(xdr.SorobanAuthorizationEntry.fromXdr(pedido.entryXdr, "base64"), llave, pedido.validUntilLedger, Networks.TESTNET);
    valor = { status: "signed", signedAuthEntry: firmada.toXdr("base64") };
  } else if (pedido.tipo === "linea" && pedido.address === llave.publicKey()) {
    conLinea.add(pedido.address);
    valor = { status: "success" };
  } else {
    throw new Error(`Pedido de firma inesperado: ${pedido.tipo}`);
  }
  await cdp.eval(`window.__pollarRespuesta(${pedido.id}, ${JSON.stringify(valor)})`);
}

// Un único falso, también en las recargas y en /admin; probado sin Chrome en pollar-capturas.test.mjs.
await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: POLLAR_FALSO });
const poner = (estado) => cdp.eval(`window.__pollarFalso.set(${JSON.stringify(estado)})`);

let actual = { w: 1440, h: 900 };
async function tamano(w, h) {
  actual = { w, h };
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
  await sleep(250);
}
async function ir(url) {
  await cdp.send("Page.navigate", { url });
  await cdp.waitFor(`document.readyState === "complete"`, 120_000);
  await cdp.eval(`document.fonts ? document.fonts.ready.then(() => true) : true`);
  await sleep(500);
}
const clickTexto = (texto) =>
  cdp.eval(`(() => {
  const el = [...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === ${JSON.stringify(texto)});
  if (!el || el.disabled) return false;
  el.click();
  return true;
})()`).then((ok) => { if (!ok) throw new Error(`No se pudo pulsar: ${texto}`); });

async function medir(nombre, selectorAccion) {
  const m = await cdp.eval(`(() => {
    const el = ${JSON.stringify(selectorAccion)} ? document.querySelector(${JSON.stringify(selectorAccion)}) : null;
    const r = el ? el.getBoundingClientRect() : null;
    const ancho = ${actual.w}, alto = ${actual.h};
    return {
      scroll: document.documentElement.scrollWidth, ancho, alto,
      accion: r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), visible: r.top >= 0 && r.bottom <= alto && r.right <= ancho && r.width > 0 } : null,
    };
  })()`);
  const sinScroll = m.scroll <= m.ancho;
  const accion = selectorAccion ? (m.accion ? (m.accion.visible ? "a la vista" : `FUERA (${m.accion.top} a ${m.accion.bottom} de ${m.alto})`) : "NO ESTÁ") : "sin acción que medir";
  const linea = `${nombre}: scroll ${sinScroll ? "ok" : `NO (${m.scroll} > ${m.ancho})`}, acción ${accion}`;
  medidas.push(linea);
  if (!sinScroll || (selectorAccion && (!m.accion || !m.accion.visible))) problemas.push(linea);
}
async function capturar(nombre, accion = ":is(.scene-action, .pantalla-accion) .boton-primario") {
  await cdp.screenshot(join(SALIDA, `${nombre}.png`));
  await medir(nombre, accion);
}
/** De día y de noche: lo mismo con el tema que pide el sistema. */
async function capturarTemas(nombre, accion) {
  await capturar(nombre, accion);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await sleep(250);
  await capturar(`${nombre}-noche`, accion);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
}
const esperarRuta = async (ruta) => {
  if (!(await cdp.waitFor(`location.pathname === ${JSON.stringify(ruta)}`, 60_000)).ok) throw new Error(`No llegó a ${ruta}: ${await cdp.eval("location.href")}`);
};
/** Inscribirse termina en la credencial. */
const esperarCredencial = async () => {
  if (!(await cdp.waitFor(`location.pathname.startsWith("/p/")`, 60_000)).ok) throw new Error(`No llegó a la credencial: ${await cdp.eval("location.href")}`);
};
const cookies = () => cdp.eval("document.cookie");
const textoVisible = async (texto) => {
  if (!(await cdp.waitFor(`document.body.innerText.includes(${JSON.stringify(texto)})`, 30_000)).ok) throw new Error(`No apareció: ${texto}`);
};
const sinPedidos = () => { if (pedidos.length || esperando) throw new Error("Llegó un pedido de firma antes del permiso"); };
const confirmar = (nombre, t, tipo, llave, aceptar = true) => resolverConfirmacion(
  { cdp, capturar, sinPedidos, proximoPedido, contestar },
  { nombre, autorizar: t.autorizar, cancelar: t.cancelar, tipo, llave, aceptar },
);

const TEXTOS = {
  es: { google: "Entrar con Google", correo: "Entrar con mi correo", quien: "¿Quién va?", seguir: "Seguir", confirmar: "Voy", pagar: "Pagar", entraPrimero: "Entrá y sumate", abrirla: "Abrirla", autorizar: "Autorizar", cancelar: "Cancelar", cancelada: "Cancelaste el permiso", entrarPanel: "Entrar al panel", misEventos: "Mis eventos", salir: "Cerrar sesión", entrarAca: "Entrar con mi cuenta", continuar: "Continuar", miCuenta: "Mi cuenta", entrar: "Entrar", verla: "Ver mi credencial", otraCuenta: "hay otra cuenta abierta", sinCuenta: "Acá se entra sin cuenta" },
  en: { google: "Sign in with Google", correo: "Sign in with my email", quien: "Who's going?", seguir: "Next", confirmar: "I'm in", pagar: "Pay", entraPrimero: "Sign in and join", abrirla: "Open it", autorizar: "Authorize", cancelar: "Cancel", cancelada: "You cancelled the permission", entrarPanel: "Open my panel", misEventos: "My events", salir: "Sign out", entrarAca: "Use my account", continuar: "Continue", miCuenta: "My account", entrar: "Sign in", verla: "See my pass", otraCuenta: "Another account is open", sinCuenta: "No account needed here" },
};
const PERSONAS = { es: { name: "Lucía Fernández", email: "lucia.fernandez" }, en: { name: "Lucy Fernandez", email: "lucy.fernandez" } };
const conectada = (llave, perfil, provisioning = "READY") => ({
  auth: { step: "authenticated", session: {}, verified: true },
  wallet: { custody: "internal", address: llave.publicKey(), provider: "google", provisioning },
  provisioning,
  profile: { mail: perfil.mail, first_name: perfil.first, last_name: perfil.last, avatar: "", providers: { email: null, google: { id: "1" }, github: null, wallet: null } },
});

try {
  for (const lang of ["es", "en"]) {
    const t = TEXTOS[lang];
    for (const [w, h] of TAMANOS) {
      const sufijo = `${lang}-${w}`;
      const url = (ticket) => `${BASE}/e/${ticket === pago ? taller.slug : event.slug}/inscripcion?entrada=${ticket.id}&lang=${lang}`;
      await tamano(w, h);

      const inscripcion = `/e/${event.slug}/inscripcion`;
      const boton = () => cdp.eval(`document.querySelector(".boton-cuenta")?.textContent.trim() ?? null`);

      paso(`${sufijo}: la entrada gratis sin sesión, con y sin la inscripción sin cuenta`);
      delete process.env.RUMBO_GUEST_SIGNUP;
      await ir(url(gratis));
      await textoVisible(t.entraPrimero);
      if ((await boton()) !== t.entrar) problemas.push(`${sufijo}: sin sesión, la cabecera no dice ${t.entrar}`);
      await capturarTemas(`01-sin-sesion-${sufijo}`);
      process.env.RUMBO_GUEST_SIGNUP = "1";
      await ir(url(gratis));
      await textoVisible(t.quien);
      await capturarTemas(`02-sin-cuenta-${sufijo}`);

      paso(`${sufijo}: entrar, con el SDK falso y sin cuentas reales`);
      await clickTexto(t.entrarAca);
      await esperarRuta("/entrar");
      const listo = await cdp.waitFor(`[...document.querySelectorAll(".cuenta-acciones button")].length >= 2 && [...document.querySelectorAll(".cuenta-acciones button")].every((b) => !b.disabled)`, 60_000);
      if (!listo.ok) throw new Error(`${sufijo}: el SDK falso no quedó listo (los botones siguen apagados)`);
      await capturarTemas(`03-entrar-${sufijo}`, ".cuenta-acciones .boton-primario");
      await clickTexto(t.correo);
      await sleep(400);
      await capturar(`04-correo-${sufijo}`, ".cuenta-correo .boton-primario");
      await poner({ auth: { step: "opening_oauth", provider: "google" } });
      await sleep(300);
      await capturar(`05-pestana-google-${sufijo}`, null);
      await poner({ auth: { step: "entering_code", clientSessionId: "c", email: `${PERSONAS[lang].email}@example.com` } });
      await sleep(300);
      await capturar(`06-codigo-${sufijo}`, ".cuenta-correo .boton-primario");
      await poner({ auth: { step: "error", previousStep: "verifying_email_code", message: "", errorCode: "EMAIL_CODE_INVALID" } });
      await sleep(300);
      await capturar(`07-codigo-mal-${sufijo}`, ".cuenta-correo .boton-primario");

      const perfil = { mail: `${PERSONAS[lang].email}.${w}@example.com`, first: PERSONAS[lang].name.split(" ")[0], last: PERSONAS[lang].name.split(" ")[1] };
      const llave = Keypair.random();
      personas.set(llave.publicKey(), { kind: "confirmed", email: perfil.mail, name: PERSONAS[lang].name, solanaAddress: null });
      await poner(conectada(llave, perfil));
      await textoVisible(t.continuar);
      await capturarTemas(`08-continuar-${sufijo}`);
      await clickTexto(t.continuar);
      await confirmar(`09-permiso-${sufijo}`, t, "sep53", llave);

      paso(`${sufijo}: de vuelta en la inscripción gratis, paso por paso`);
      await esperarRuta(inscripcion);
      await textoVisible(perfil.mail);
      if ((await cdp.eval(`document.querySelector("#nombre").value + "|" + document.querySelectorAll("#correo").length`)) !== `${PERSONAS[lang].name}|0`) problemas.push(`${sufijo}: la inscripción no trae el nombre de la cuenta, o pregunta un correo que ya se sabe`);
      if ((await boton()) !== t.miCuenta || !(await cookies()).includes("rumbo.cuenta=1")) problemas.push(`${sufijo}: después de entrar, la cabecera no dice ${t.miCuenta}`);
      await capturarTemas(`10-formulario-${sufijo}`, ".scene-action button[type=submit]");
      await poner({ provisioning: "CREATING" });
      await sleep(300);
      await capturar(`11-creando-cuenta-${sufijo}`, ".scene-action button[type=submit]");
      await poner({ provisioning: "READY" });
      await sleep(300);
      await clickTexto(t.confirmar);
      await confirmar(`12a-prueba-cancelar-${sufijo}`, t, "sep53", llave, false);
      await textoVisible(t.cancelada);
      await clickTexto(t.confirmar);
      await confirmar(`12-paso-prueba-${sufijo}`, t, "sep53", llave);
      await sleep(900);
      await capturar(`13-paso-preparando-${sufijo}`, null);
      await confirmar(`14-paso-autorizando-${sufijo}`, t, "autorizacion", llave);
      await sleep(900);
      await capturar(`15-paso-anotando-${sufijo}`, null);
      await esperarCredencial();
      await sleep(600);
      await capturar(`16-credencial-${sufijo}`, null);

      paso(`${sufijo}: con otra cuenta abierta en el navegador no se inscribe nadie; con la suya, ya tenía su credencial`);
      await ir(url(gratis));
      await poner(conectada(Keypair.random(), perfil));
      await textoVisible(t.otraCuenta);
      await capturar(`17-otra-cuenta-${sufijo}`);
      await poner(conectada(llave, perfil));
      await textoVisible(perfil.mail);
      await clickTexto(t.confirmar);
      await confirmar(`18a-prueba-${sufijo}`, t, "sep53", llave);
      await textoVisible(t.abrirla);
      await capturarTemas(`18-ya-la-tenias-${sufijo}`);

      paso(`${sufijo}: la entrada paga de otro evento, con el USDC de prueba`);
      await ir(url(pago));
      await poner(conectada(llave, perfil));
      await textoVisible(perfil.mail);
      // Ese evento da de comer: antes de pagar se pregunta qué no come.
      await clickTexto(t.seguir);
      await clickTexto(t.pagar);
      await confirmar(`19a-prueba-pago-${sufijo}`, t, "sep53", llave);
      await confirmar(`19b-usdc-cancelar-${sufijo}`, t, "linea", llave, false);
      await textoVisible(t.cancelada);
      if (conLinea.has(llave.publicKey())) throw new Error("Cancelar habilitó el USDC");
      await clickTexto(t.pagar);
      await confirmar(`19c-prueba-reintento-${sufijo}`, t, "sep53", llave);
      await confirmar(`19-paso-usdc-${sufijo}`, t, "linea", llave);
      await confirmar(`19d-prueba-con-usdc-${sufijo}`, t, "sep53", llave);
      await confirmar(`19e-autorizacion-pago-${sufijo}`, t, "autorizacion", llave);
      await esperarCredencial();
      await sleep(600);
      await capturar(`20-pago-credencial-${sufijo}`, null);

      paso(`${sufijo}: Mi cuenta, con dos credenciales y un evento; sin eventos ni credenciales; y salir`);
      const organizer = await repo.getOrganizerByAccount(llave.publicKey());
      const propio = await repo.createEvent({ slug: `meetup-${sufijo}`, name: lang === "es" ? "Encuentro de diciembre" : "December meetup", startsAt: "2026-12-12T19:00:00-04:00", place: "Santa Cruz de la Sierra", organizerName: PERSONAS[lang].name, published: false, organizerId: organizer.id });
      await ir(`${BASE}/cuenta?lang=${lang}`);
      await textoVisible(t.verla);
      if ((await cdp.eval(`[...document.querySelectorAll('a[href^="/p/"]')].length`)) !== 2) problemas.push(`${sufijo}: Mi cuenta no muestra las dos credenciales`);
      await capturarTemas(`21-cuenta-${sufijo}`, ".pantalla-accion .boton");
      personas.set(llave.publicKey(), { kind: "unavailable" });
      await ir(`${BASE}/cuenta?lang=${lang}`);
      await capturar(`22-cuenta-pollar-no-contesta-${sufijo}`, ".pantalla-accion .boton");
      await ir(`${BASE}/admin?lang=${lang}`);
      await textoVisible(t.misEventos);
      await capturar(`23-mis-eventos-${sufijo}`);
      if (!(await cdp.eval(`document.body.innerText.includes(${JSON.stringify(propio.name)})`))) problemas.push(`${sufijo}: Mis eventos no muestra el evento propio`);
      await ir(`${BASE}/cuenta?lang=${lang}`);
      await poner(conectada(llave, perfil));
      await clickTexto(t.salir);
      await esperarRuta("/");
      if ((await cookies()).includes("rumbo.cuenta")) problemas.push(`${sufijo}: al salir quedó la cookie que avisa la sesión`);
      await ir(`${BASE}/cuenta?lang=${lang}`);
      await esperarRuta("/entrar");
      if ((await boton()) !== null) problemas.push(`${sufijo}: en /entrar, la cabecera ofrece entrar otra vez`);

      paso(`${sufijo}: una cuenta nueva, por el ingreso de organizador: cancelar, autorizar y salir`);
      const nueva = Keypair.random();
      personas.set(nueva.publicKey(), { kind: "no_email" });
      await ir(`${BASE}/admin?lang=${lang}`);
      await poner(conectada(nueva, perfil));
      await textoVisible(t.entrarPanel);
      await clickTexto(t.entrarPanel);
      await confirmar(`24-organizador-cancelar-${sufijo}`, t, "sep53", nueva, false);
      await textoVisible(t.cancelada);
      if (await repo.getOrganizerByAccount(nueva.publicKey())) throw new Error("Cancelar abrió la cuenta de organizador");
      await clickTexto(t.entrarPanel);
      await confirmar(`25-organizador-autorizar-${sufijo}`, t, "sep53", nueva);
      await textoVisible(t.misEventos);
      await ir(`${BASE}/cuenta?lang=${lang}`);
      await textoVisible(t.miCuenta);
      await capturarTemas(`26-cuenta-vacia-${sufijo}`);
      await ir(`${BASE}/admin?lang=${lang}`);
      await clickTexto(t.salir);
      if (!(await cdp.waitFor(`!!document.querySelector(".cuenta-organizador .cuenta-acciones")`, 30_000)).ok) {
        throw new Error("Cerrar sesión no volvió al ingreso de organizador");
      }

      paso(`${sufijo}: donde termina la pestaña de Google, y un servidor sin Pollar`);
      await ir(`${BASE}/entrar/listo?lang=${lang}`);
      await capturarTemas(`27-entrar-listo-${sufijo}`);
      process.env.RUMBO_ACCOUNTS = "dev";
      try {
        await ir(`${BASE}/cuenta?lang=${lang}`);
        await textoVisible(t.sinCuenta);
        if ((await boton()) !== null) problemas.push(`${sufijo}: sin Pollar, la cabecera ofrece entrar`);
        await capturarTemas(`28-sin-pollar-${sufijo}`);
      } finally {
        process.env.RUMBO_ACCOUNTS = "pollar";
      }
      sinPedidos();
    }
  }
} catch (error) {
  problemas.push(`la corrida se cortó: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
} finally {
  if (cdp.exceptions.length) problemas.push(`errores en la página: ${cdp.exceptions.slice(0, 5).join(" | ")}`);
  writeFileSync(join(SALIDA, "medidas.txt"), `${medidas.join("\n")}\n${problemas.length ? `\nPROBLEMAS\n${problemas.join("\n")}\n` : "\nSin problemas.\n"}`, "utf8");
  console.log(`\n${medidas.join("\n")}`);
  console.log(problemas.length ? `\n${problemas.length} problema(s):\n${problemas.join("\n")}` : "\nSin problemas.");
  await browser.close();
  servidor.close();
  process.exit(problemas.length ? 1 : 0);
}
