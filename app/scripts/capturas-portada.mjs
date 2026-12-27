// Las pantallas de verdad que se ven en la portada (site/assets/captura-*.webp) y la imagen que abre los README
// (docs/img/event-day-*.webp). Recorre la app con un evento propio en la red de prueba y las saca de nuevo:
//
//   node scripts/capturas-portada.mjs [es|en ...]     (sin nada, los dos)
//
// Levanta la app con cuentas nuevas y una base temporal, y no lee .env.local ni toca data/. Publica un evento con almuerzo,
// polera y un auspicio de 1 USDC de prueba por persona; se inscriben veinticuatro, y entran por la puerta con las dos firmas.
// A Ana la lee un navegador, y de ahí salen las fotos; a los demás, este guion, con el mismo código de los celulares. Después
// Ana retira el almuerzo dos veces, y siete personas votan. Los números que se ven son los que contestó Stellar.
// Los nombres son inventados. Tarda unos diez minutos por idioma, y usa un solo Chrome aparte.
import { spawn } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CDP, launch, sleep } from "./lib/browser.mjs";
import { APP_DIR, readEnvFile } from "./lib/env.mjs";
import { nextFreePort, requireDependencies, requireTestnet, stopTree } from "./lib/requirements.mjs";

process.chdir(APP_DIR);
const next = requireDependencies();
const http = globalThis.fetch;
const { Asset, Keypair } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
await requireTestnet();

const T0 = Date.now();
const say = (text) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)} s] ${text}`);
const pedidos = process.argv.slice(2).filter((a) => a === "es" || a === "en");
const IDIOMAS = pedidos.length ? pedidos : ["es", "en"];
const SITE = join(APP_DIR, "..", "site", "assets");
const DOCS = join(APP_DIR, "..", "docs", "img");

const GENTE = ["Ana Rojas", "Beto Suárez", "Caro Vargas", "Dani Cruz", "Eva Molina", "Fito Paz", "Gabi Roca", "Hugo Lema", "Inés Soto", "Juan Pinto", "Katia Vera", "Leo Mamani", "Mara Justi", "Nico Arce", "Olga Prado", "Pepe Luna", "Quela Ríos", "Rita Flor", "Saúl Mier", "Tita Vaca", "Uma Salas", "Vero Cuba", "Willy Paco", "Yola Mejía"];
const POZO = { perPerson: "1", maxPeople: 40, advance: "0" };
const VOTAN = 7;
const TEXTOS = {
  es: {
    evento: "Hackatón de la comunidad", organiza: "La comunidad", pregunta: "¿Qué proyecto se lleva el premio del público?", opciones: ["Quinua Labs", "Código Selva", "Los Cóndores"],
    pies: ["La credencial", "Entró, y cuenta", "El almuerzo, una vez", `Pagó por ${GENTE.length} personas`],
  },
  en: {
    evento: "Community hackathon", organiza: "The community", pregunta: "Which project wins the audience award?", opciones: ["Quinua Labs", "Jungle Code", "The Condors"],
    pies: ["The pass", "In, and counted", "Lunch, only once", `It paid for ${GENTE.length} people`],
  },
};

// ---------- La app ----------

const datos = mkdtempSync(join(tmpdir(), "rumbo-portada-"));
const rumbo = Keypair.random();
const cobra = Keypair.random();
await Promise.all([rumbo, cobra].map((k) => net.fund(k.publicKey())));
const { wasmHash, asset } = JSON.parse(readFileSync("../contracts/rumbo-pass/deploy/testnet.json", "utf8"));
await net.acceptAsset(cobra, new Asset(asset.code, asset.issuer));
const cuenta = rumbo.publicKey();
const despliegue = join(datos, "despliegue.json");
writeFileSync(despliegue, JSON.stringify({ wasmHash, asset, accounts: { organizer: cobra.publicKey(), treasury: cuenta, gate: cuenta, sponsor: cuenta }, events: {} }));
const port = await nextFreePort(4439);
const base = `http://localhost:${port}`;
for (const name of [...Object.keys(process.env).filter((n) => /^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(n)), ...Object.keys(readEnvFile())]) process.env[name] = "";
Object.assign(process.env, { RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: datos, RUMBO_DEPLOY_JSON: despliegue, RUMBO_MAILER: "dev", RUMBO_PRESENCE: "1", STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: rumbo.secret(), NEXT_PUBLIC_BASE_URL: base });
const registro = join(datos, "app.log");
const salida = openSync(registro, "w");
const app = spawn(process.execPath, [next, "dev", "-p", String(port)], { stdio: ["ignore", salida, salida], windowsHide: true });
closeSync(salida);

async function until(what, ask, ready, seconds = 180) {
  for (const limit = Date.now() + seconds * 1000; ; await sleep(1500)) {
    const value = await ask();
    if (ready(value)) return value;
    if (Date.now() > limit) throw new Error(`${what}: no pasó en ${seconds} s. Lo último: ${JSON.stringify(value)?.slice(0, 400)}`);
  }
}
async function pedir(what, path, body) {
  const res = await http(`${base}${path}`, { ...(body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(300_000) });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text();
  if (res.status >= 300) throw new Error(`${what}: la app contestó ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}
/** De a tres a la vez, en orden. */
async function deATres(lista, hacer) {
  const cola = [...lista.entries()];
  await Promise.all([0, 1, 2].map(async () => {
    for (let x = cola.shift(); x; x = cola.shift()) await hacer(x[1], x[0]);
  }));
}

let chrome = null;
let mal = null;
let cerrarBase = async () => undefined;
try {
  await until("la app", () => http(`${base}/eventos`).then((r) => r.ok, () => false), Boolean);
  say(`la app contesta en ${base}`);
  const { getRepo } = await import("../src/server/repo.ts");
  ({ closeDb: cerrarBase } = await import("../src/server/base/index.ts"));
  const { createEventFromTemplate, getTemplate } = await import("../src/server/kit/plantillas.ts");
  const { defaultDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
  const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
  const { nuevaEntrada } = await import("../src/lib/cola.ts");
  const { SYNC_BATCH_SIZE } = await import("../src/lib/escaner-api.ts");
  const { scannerKeyField, waitingLetters, withProof } = await import("../src/lib/escaner-presencia.ts");
  const { currentPayload } = await import("../src/lib/qr-celular.ts");
  const { bytesToBase64url } = await import("../src/lib/qr-codec.ts");
  const { importEventKey, verifyQrPayloadInBrowser } = await import("../src/lib/qr-verify.ts");
  const { createBallot, closeBallot } = await import("../src/server/voto/votacion.ts");
  const { enrollInBallot } = await import("../src/server/voto/anotar.ts");
  const { relayVote } = await import("../src/server/voto/votar.ts");
  const { ballotLeaves } = await import("../src/server/voto/lectura.ts");
  const { rumboVote } = await import("../src/server/voto/contrato.ts");
  const { buildVote } = await import("../src/lib/voto/prueba.ts");
  const { randomNumber } = await import("../src/lib/voto/poseidon.ts");
  const { commitmentOf } = await import("../src/lib/voto/secretos.ts");
  const { groth16 } = await import("snarkjs");
  const { voto } = await import("../src/i18n/voto.ts");
  const { escaner } = await import("../src/i18n/escaner.ts");
  const repo = getRepo();
  const celular = () => {
    const k = Keypair.random();
    return { publicKey: new Uint8Array(k.rawPublicKey()), sign: async (m) => new Uint8Array(k.sign(Buffer.from(m))) };
  };

  // Un Chrome con dos contextos que no comparten nada: el celular de Ana y el de quien lee.
  const puertoCdp = await nextFreePort(9583);
  chrome = await launch({ port: puertoCdp, width: 390, height: 844 });
  const enchufar = async (url) => {
    const ws = new WebSocket(url);
    await new Promise((a, b) => { ws.addEventListener("open", a); ws.addEventListener("error", b); });
    return new CDP(ws);
  };
  const mando = await enchufar((await (await http(`http://127.0.0.1:${puertoCdp}/json/version`)).json()).webSocketDebuggerUrl);
  /** Una pestaña en un contexto nuevo, con el tamaño de un celular. */
  async function celularDeVerdad() {
    const { browserContextId } = await mando.send("Target.createBrowserContext");
    const { targetId } = await mando.send("Target.createTarget", { url: "about:blank", browserContextId, newWindow: true });
    const c = await enchufar(`ws://127.0.0.1:${puertoCdp}/devtools/page/${targetId}`);
    await c.send("Runtime.enable");
    await c.send("Page.enable");
    await c.send("Page.addScriptToEvaluateOnNewDocument", { source: `navigator.clipboard && (navigator.clipboard.writeText = async (t) => { window.__copiado = t; });` });
    c.vista = async (w, h, escala = 2) => {
      await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: escala, mobile: true });
      await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
      await sleep(400);
    };
    c.ir = async (ruta) => {
      await c.send("Page.bringToFront");
      await c.send("Page.navigate", { url: base + ruta });
      await sleep(400);
      await c.waitFor(`document.readyState==="complete"`, 120_000);
      // El botón de Next en desarrollo no es de la app
      await c.eval(`(()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s)})()`);
      await sleep(900);
    };
    c.espera = async (que, expresion, ms = 60_000) => {
      if (!(await c.waitFor(expresion, ms)).ok) throw new Error(`${que}: no apareció. ${await c.eval("document.body.innerText.slice(0,700)")}`);
    };
    c.toca = async (texto) => {
      const ok = await c.eval(`(()=>{const e=[...document.querySelectorAll("button,a,summary,label")].find(e=>e.textContent.trim()===${JSON.stringify(texto)}&&!e.disabled&&e.getClientRects().length);if(!e)return false;e.click();return true})()`);
      if (!ok) throw new Error(`no hay un botón "${texto}": ${await c.eval("document.body.innerText.slice(0,700)")}`);
      await sleep(200);
    };
    c.escribe = (sel, v) => c.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event("input",{bubbles:true}));return true})()`);
    c.cerrar = () => mando.send("Target.disposeBrowserContext", { browserContextId });
    await c.vista(390, 844);
    return c;
  }
  const webp = (d) => Buffer.from(d, "base64");
  /**
   * La app en un celular, y de esa pantalla, `proporcion` veces su ancho: de 325, angosto, para que las letras se lean cuando
   * la foto se achica. Con `desde` (una expresión que da un elemento), la foto arranca `aire` píxeles antes, y la pantalla
   * es más alta que la foto: así la barra fija de abajo queda afuera en vez de tapar lo que se lee.
   */
  async function foto(c, { ancho = 325, proporcion, puntos, desde = null, aire = 76, formato }) {
    const corte = Math.round(ancho * proporcion);
    await c.vista(ancho, desde ? 1000 : corte, puntos / ancho);
    if (desde) await c.eval(`(()=>{const e=${desde};scrollTo({top:scrollY+e.getBoundingClientRect().top-${aire},behavior:"instant"})})()`);
    await sleep(500);
    await c.send("Page.bringToFront");
    const { data } = await c.send("Page.captureScreenshot", { ...formato, clip: { x: 0, y: await c.eval("scrollY"), width: ancho, height: corte, scale: 1 } });
    await c.vista(390, 844);
    return data;
  }
  /** La de la portada sale de 780 por 1200; la de la imagen de los README, de 975 de ancho y más alta. */
  const recorte = async (c, archivo, opciones) => writeFileSync(join(SITE, archivo), webp(await foto(c, { proporcion: 20 / 13, puntos: 780, formato: { format: "webp", quality: 84 }, ...opciones })));
  const retrato = (c, opciones) => foto(c, { proporcion: 23 / 13, puntos: 975, formato: { format: "png" }, ...opciones });
  const copiarQr = async (c) => {
    await c.send("Page.bringToFront");
    await c.eval(`window.__copiado=null,document.querySelector(".credencial-qr-copiar").click()`);
    await sleep(250);
    return (await c.eval("window.__copiado")) ?? "";
  };

  for (const lang of IDIOMAS) {
    const X = TEXTOS[lang];
    const E = (clave) => escaner[lang][`escaner.${clave}`];
    const V = (clave) => voto[lang][`voto.tarjeta.${clave}`];
    const fotos = [];

    // ---------- El evento y su auspicio ----------
    // Empezó hace una hora, en Bolivia: así las horas de los canjes caen adentro del evento
    const empezo = `${new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 13)}:00`;
    let event = await createEventFromTemplate(repo, { template: "devfest", lang, name: X.evento, startsAtLocal: empezo, place: "Santa Cruz de la Sierra", organizerName: X.organiza, organizerAccount: cobra.publicKey(), capacity: 120 });
    const plan = defaultDraft(getTemplate("devfest"), lang);
    await saveDraft(repo, event, { ...plan, raffle: false, sponsorPays: true, slots: { attendee: { ...plan.slots.attendee, benefits: ["lunch", "merch"] } } }, lang);
    const panel = `/api/admin/${event.slug}`;
    const llave = `k=${await getOrCreateOrganizerKey(event.id)}`;
    await until("publicar", () => pedir("publicar", `${panel}/publicar?${llave}`, {}), (paso) => paso.published && paso.done === paso.total, 300);
    event = await repo.getEventBySlug(event.slug);
    const [entrada] = await repo.listTicketTypes(event.id);
    const puestos = await ensureStationCodes(event, repo);
    const puerta = puestos.find((s) => s.kind === "gate").code;
    const almuerzo = (await repo.listBenefits(event.id)).find((b) => b.templateKey === "lunch");
    const mesa = puestos.find((s) => s.benefitId === almuerzo.id || s.stationId === almuerzo.id || s.id === almuerzo.id)?.code;
    if (!mesa) throw new Error(`no encuentro el puesto del almuerzo: ${JSON.stringify(puestos)}`);
    const { state: abierto } = await pedir("abrir el auspicio", `${panel}/auspicio?${llave}`, { action: "open", ...POZO });
    const auspicio = async () => (await pedir("el panel", `${panel}/auspicio?${llave}`)).state;
    say(`${lang}: el evento está publicado y el auspicio abierto, en ${abierto.path}`);

    // ---------- La gente ----------
    const personas = [];
    await deATres(GENTE, async (name, i) => {
      const { url, passId } = await pedir(`se inscribe ${name}`, `/api/evento/${event.slug}/inscripcion`, { ticketTypeId: entrada.id, name, email: `persona${i + 1}@example.com`, lang });
      const k = new URL(url).searchParams.get("k");
      personas[i] = { name, passId, k, ...(await pedir(`la credencial de ${name}`, `/api/pase/${passId}?k=${encodeURIComponent(k)}&fuente=base`)) };
    });
    const [ana, ...demas] = personas;
    say(`${lang}: se inscribieron ${personas.length}`);

    // ---------- La puerta ----------
    const lector = celular();
    const { session, publicKey } = await pedir("abrir la puerta", "/api/scan/open", { code: puerta, scannerId: "puerta-2" });
    const mandar = (items) => pedir("mandar lo leído", "/api/scan/sync", { token: session.token, items, ...scannerKeyField(lector) });
    let { snapshot } = await mandar([]);
    const autorizar = async (letras) => {
      const estado = await until("el celular en el panel", auspicio, (s) => s.scanners.some((x) => x.letters === letras));
      await pedir("autorizar el celular", `${panel}/auspicio?${llave}`, { action: "authorize", key: estado.scanners.find((x) => x.letters === letras).key });
    };
    await autorizar(waitingLetters(snapshot.gate, lector));

    /** Un celular nuevo que abre ese puesto. */
    const abrirPuesto = async (codigo) => {
      const c = await celularDeVerdad();
      await c.ir(`/scan?lang=${lang}`);
      await c.espera("la pantalla del código", `document.getElementById("esc-codigo")`);
      await c.escribe("#esc-codigo", codigo);
      await sleep(200);
      await c.toca(E("abrir"));
      return c;
    };
    const esc = await abrirPuesto(puerta);
    await esc.espera("las letras del celular", `/: [A-Z2-7]{6}/.test(document.body.innerText)`);
    await autorizar((await esc.eval("document.body.innerText")).match(/: ([A-Z2-7]{6})/)[1]);
    ({ snapshot } = await until("los dos celulares autorizados", () => mandar([]), (r) => r.snapshot.gate.key === "active"));

    const clave = importEventKey(publicKey);
    for (let i = 0; i < demas.length; i += SYNC_BATCH_SIZE) {
      const items = [];
      for (const p of demas.slice(i, i + SYNC_BATCH_SIZE)) {
        const phone = celular();
        const { certificate } = await pedir("la llave de su celular", `/api/pase/${p.passId}/llave`, { k: p.k, publicKey: bytesToBase64url(phone.publicKey) });
        const at = Date.now();
        const qr = await currentPayload(p.live, p.live.gate, { key: phone, certificate }, at);
        const leida = await verifyQrPayloadInBrowser(qr, clave, at, snapshot.gate);
        if (!leida.ok) throw new Error(`la credencial de ${p.name} no pasó: ${leida.reason}`);
        items.push(await withProof(nuevaEntrada({ eventId: event.id, stationId: snapshot.station.id, code: puerta, action: "checkin", passId: p.passId, benefitId: null, scannerId: "puerta-2", qr, at }), snapshot.gate, leida.signed, lector));
      }
      const { results } = await mandar(items);
      if (results.some((r) => r.status !== "synced")) throw new Error(`no entraron: ${JSON.stringify(results)}`);
    }
    say(`${lang}: entraron ${demas.length}`);

    // ---------- Ana, con dos navegadores ----------
    const cel = await celularDeVerdad();
    const suCredencial = `/p/${ana.passId}?k=${encodeURIComponent(ana.k)}&lang=${lang}`;
    await cel.ir(suCredencial);
    await cel.espera("la credencial", `document.querySelector(".credencial-qr svg")`);
    await until("el QR que firma su celular", () => copiarQr(cel), (qr) => qr.split(".").length === 6, 90);
    await cel.eval("scrollTo(0,0)");
    await sleep(4000); // que el botón deje de decir que se copió
    fotos.push(await retrato(cel, { ancho: 390 })); // con 325 el nombre del evento queda cortado

    /** Lee la credencial de Ana en ese puesto, y tiene que decir eso. */
    const leer = async (c, ...esperado) => {
      if (!(await c.eval(`!!document.getElementById("esc-credencial")`))) await c.toca(E("escribir"));
      const qr = await copiarQr(cel);
      await c.send("Page.bringToFront");
      await c.espera("dónde escribir", `document.getElementById("esc-credencial")`);
      await c.escribe("#esc-credencial", qr);
      await sleep(200);
      await c.toca(E("verificar"));
      await c.espera("el veredicto", `document.querySelector(".esc-veredicto")`);
      const dice = await c.eval(`document.querySelector(".esc-veredicto-panel").innerText`);
      if (!esperado.every((x) => dice.includes(x))) throw new Error(`en vez de ${esperado.join(", ")}, dijo ${JSON.stringify(dice)}`);
    };
    const siguiente = (c) => c.eval(`document.querySelector(".esc-veredicto").click()`);
    await esc.ir(`/scan?lang=${lang}`);
    await sleep(2500);
    await leer(esc, "Ana Rojas", E("auspicio.cuenta"));
    fotos.push(await retrato(esc));
    await recorte(esc, `captura-puerta-${lang}.webp`);
    await siguiente(esc);
    const pagado = await until("el pago de las veinticuatro", auspicio, (s) => s.numbers?.people === personas.length && s.numbers.released === personas.length, 300);
    say(`${lang}: se contaron ${pagado.numbers.people} y se pagaron ${pagado.numbers.released} USDC de prueba`);

    // La mesa del almuerzo es otro celular
    await esc.cerrar();
    const deLaMesa = await abrirPuesto(mesa);
    await sleep(4000);
    await leer(deLaMesa, "Ana Rojas", E("canjeado"));
    await siguiente(deLaMesa);
    await sleep(9000); // que lo mande
    await leer(deLaMesa, "Ana Rojas", E("yaCanjeado"));
    fotos.push(await retrato(deLaMesa));
    await deLaMesa.cerrar();

    // ---------- La página del auspicio ----------
    await cel.ir(`${abierto.path}?lang=${lang}`);
    await cel.espera("el auspicio", `/${personas.length} (de|of) ${POZO.maxPeople}/.test(document.body.innerText)`);
    // Desde el nombre del evento, así entra lo que vuelve. Con menos de 390, en inglés "16 USDC" se parte en dos renglones
    const desde = `[...document.querySelectorAll("main p,main div")].reverse().find((e)=>e.textContent.includes(${JSON.stringify(X.evento)})&&e.getBoundingClientRect().height<60)`;
    await recorte(cel, `captura-auspicio-${lang}.webp`, { ancho: 390, desde, aire: 78 });
    fotos.push(await retrato(cel, { ancho: 390, desde, aire: 86 }));

    // ---------- Las cuatro juntas ----------
    mkdirSync(DOCS, { recursive: true });
    const hoja = await celularDeVerdad();
    await hoja.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 470, deviceScaleFactor: 2, mobile: false });
    await hoja.ir("/numeros"); // la tipografía de los títulos sale de la página que ya la carga
    await hoja.eval(`(()=>{document.body.innerHTML='<div class="h">'+${JSON.stringify(fotos)}.map((d,i)=>'<figure><img src="data:image/png;base64,'+d+'"><figcaption><b>'+(i+1)+'</b> '+${JSON.stringify(X.pies)}[i]+'</figcaption></figure>').join("")+'</div>';
      const s=document.createElement("style");s.textContent='html,body{margin:0;background:#0f1c2e;overflow:hidden}.h{width:1000px;height:470px;box-sizing:border-box;padding:18px 20px 0;display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.h figure{margin:0}.h img{display:block;width:100%;box-sizing:border-box;border:5px solid #24344b;border-radius:24px;background:#24344b}.h figcaption{margin-top:12px;color:#f4efe6;font:700 19px/1.2 "Bricolage Grotesque",sans-serif;text-align:center;letter-spacing:-.01em;white-space:nowrap}.h b{color:#ff7a45}';document.head.append(s)})()`);
    await sleep(1200);
    const { data } = await hoja.send("Page.captureScreenshot", { format: "webp", quality: 86 });
    writeFileSync(join(DOCS, `event-day-${lang}.webp`), webp(data));
    await hoja.cerrar();
    say(`${lang}: lista la imagen de los README`);

    // ---------- La votación ----------
    const { ok, ballot, error } = await createBallot(repo, event, { question: X.pregunta, options: X.opciones, minEnrolled: 5 });
    if (!ok) throw new Error(`no se abrió la votación: ${error}`);
    await cel.ir(suCredencial);
    const boton = (texto) => `[...document.querySelectorAll("button")].some((b)=>b.textContent.trim()===${JSON.stringify(texto)}&&!b.disabled)`;
    await cel.espera("anotarse", boton(V("anotarme")));
    await cel.toca(V("anotarme"));
    await cel.espera("quedar en la lista", `document.body.innerText.includes(${JSON.stringify(V("enLista"))})||/${V("mezclando").slice(0, 20)}/.test(document.body.innerText)`, 90_000);
    const votantes = [];
    for (const p of demas.slice(0, VOTAN - 1)) {
      const secrets = { nullifier: String(randomNumber()), trapdoor: String(randomNumber()) };
      const r = await enrollInBallot(repo, await repo.getPass(p.passId), { ballotId: ballot.id, commitment: commitmentOf(secrets) });
      if (r.ok === false) throw new Error(`${p.name} no se anotó: ${JSON.stringify(r)}`);
      votantes.push(secrets);
    }
    say(`${lang}: se anotaron ${votantes.length + 1} para votar`);
    await cel.ir(suCredencial);
    // Si todavía se está mezclando la lista, la credencial propone esperar; también deja votar ahora
    await cel.espera("las opciones", `document.querySelector("input[type=radio]")||${boton(V("ahoraIgual"))}`);
    if (await cel.eval(boton(V("ahoraIgual")))) await cel.toca(V("ahoraIgual"));
    await cel.espera("las opciones", `document.querySelectorAll('input[type=radio]').length>=3`);
    // Desde arriba de la tarjeta, sin el botón fijo de la credencial, que queda abajo de la foto
    await recorte(cel, `captura-votar-${lang}.webp`, { desde: `document.querySelector('input[type=radio]').closest(".tarjeta")` });
    await cel.eval(`document.querySelectorAll('input[type=radio]')[1].click()`);
    await sleep(300);
    await cel.toca(V("votar"));
    await cel.espera("el voto de Ana", `document.body.innerText.includes(${JSON.stringify(V("listo"))})`, 120_000);
    const [wasm, zkey] = ["public/voto/voto.wasm", "public/voto/voto.zkey"].map((p) => new Uint8Array(readFileSync(p)));
    const lista = await ballotLeaves(ballot);
    const { pollId } = await rumboVote.info(ballot.contractId);
    for (const [i, secrets] of votantes.entries()) {
      const r = await relayVote(ballot, await buildVote(groth16, wasm, zkey, { ...secrets, ...lista, pollId, choice: [1, 0, 1, 2, 1, 0][i] }));
      if (!r.ok) throw new Error(`un voto no entró: ${r.error}`);
    }
    await closeBallot(event, ballot.id);
    await cel.ir(`/votacion/${ballot.id}?lang=${lang}`);
    await cel.espera("el resultado", `document.body.innerText.includes(${JSON.stringify(X.opciones[0])})`);
    await sleep(1500);
    await recorte(cel, `captura-resultado-${lang}.webp`);
    say(`${lang}: ${(await cel.eval("document.querySelector('main').innerText")).replace(/\s+/g, " ").slice(0, 260)}`);
    await cel.cerrar();
    say(`${lang}: listas las cuatro de la portada`);
  }
} catch (error) {
  mal = error;
  console.error(error);
  console.error(readFileSync(registro, "utf8").trimEnd().split(/\r?\n/).slice(-15).join("\n").replace(/([?&]k=)[^&\s]+/g, "$1..."));
}
await chrome?.close();
await cerrarBase().catch(() => undefined);
await globalThis.curve_bls12381?.terminate();
stopTree(app);
await sleep(1000);
try {
  rmSync(datos, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
} catch {
  // En Windows la base puede quedar tomada un momento más: es una carpeta temporal sin nada de nadie.
}
process.exit(mal ? 1 : 0);
