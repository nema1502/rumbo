// Recorre la web publicada en el Safari de un iPhone simulado, tocando como una persona, y deja una foto de cada escena.
//   MOTOR=appium UDID=... SALIDA=fotos node app/scripts/iphone/recorrer.mjs
// Lo corre .github/workflows/iphone.yml en una máquina con macOS: acá no hay cómo. Hace lo que haría quien llega por primera vez: la
// portada, el evento de muestra de punta a punta, el juego de quien auspicia, la pared y armar un evento. Si algo falla en un
// recorrido, saca una foto, lo anota y sigue con el que viene. Deja resumen.json, y resumen.txt para leer.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { averigua, desbordes, medidas, palabras } from "./pagina.mjs";
import { Safari, SeColgo, dormir } from "./safari.mjs";

const { BASE = "https://rumbo-eventos.vercel.app", MOTOR = "appium", UDID, SALIDA = "fotos-iphone", WDA = "", RECORRIDOS = "portada,evento,auspiciar,vivo,armar", MINUTOS = "15" } = process.env;
if (!UDID) throw new Error("falta UDID: el teléfono simulado (xcrun simctl list devices)");
mkdirSync(SALIDA, { recursive: true });

const naci = Date.now();
const fin = naci + Number(MINUTOS) * 60_000;
const [version, nombre] = quienEs(UDID);
const s = new Safari({ motor: MOTOR, udid: UDID, version, nombre, carpeta: SALIDA, wda: WDA });
const resumen = { telefono: nombre, ios: version, motor: MOTOR, base: BASE, recorridos: [], escenas: [], fallas: [], consola: [], notas: s.notas };
let recorrido = "";
let n = 0;
/** Hasta dónde se ve antes de la barra de Safari, en la medida de la página. Null si no se pudo saber. */
let piso = null;

/** La versión de iOS y el modelo de ese teléfono. */
function quienEs(udid) {
  const { devices } = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "--json"], { encoding: "utf8", maxBuffer: 2 ** 26 }));
  for (const [sistema, telefonos] of Object.entries(devices)) {
    const este = telefonos.find((telefono) => telefono.udid === udid);
    if (este) return [sistema.match(/iOS-([\d-]+)$/)?.[1].replaceAll("-", ".") ?? "?", este.name];
  }
  throw new Error(`no hay ningún teléfono ${udid}`);
}

const segundos = (desde = naci) => (Date.now() - desde) / 1000;
const decir = (texto) => console.log(`${segundos().toFixed(1).padStart(6)} s  ${texto}`);
const nota = (texto) => (s.notas.push(`${recorrido}: ${texto}`), decir(`  . ${texto}`));
const falla = (texto, foto = "") => (resumen.fallas.push({ recorrido, texto, foto }), decir(`  ! ${texto}`));
const numerada = (que) => `${String(++n).padStart(2, "0")}-${que}`;
const JS = JSON.stringify;
/** Está en la pantalla. */
const seVe = (selector) => `(()=>{const e=document.querySelector(${JS(selector)});if(!e)return false;const b=e.getBoundingClientRect();return b.width>0&&b.top<innerHeight&&b.bottom>0})()`;
const texto = (selector) => s.eval(`document.querySelector(${JS(selector)})?.textContent.replace(/\\s+/g," ").trim() ?? null`);

/** Los errores que la página anotó desde la última vez. */
async function errores(donde) {
  const nuevos = await s.eval("window.__vigia?.errores.splice(0) ?? []").catch(() => []);
  for (const error of nuevos) resumen.consola.push(`${donde}: ${error}`);
  return nuevos;
}

/** Una escena que ya llegó: su foto, lo que tardó desde el toque, cuánto mide, qué se desborda y qué errores hubo. */
async function escena(que, seg, { quieta = 700, mide = true } = {}) {
  await dormir(quieta);
  await s.vigila();
  const foto = numerada(`${recorrido}-${que}`);
  await s.foto(foto);
  const [talla, dichas, mal] = mide ? [await s.en(medidas), await s.en(palabras), await s.en(desbordes, piso)] : [null, null, []];
  const nuevos = await errores(foto);
  for (const cosa of mal) falla(`${que}: ${cosa}`, foto);
  resumen.escenas.push({ foto, seg: seg === null ? null : +seg.toFixed(2), toques: s.toques, palabras: dichas?.cuantas, texto: dichas?.texto, medidas: talla, mal, errores: nuevos, alMinuto: +segundos().toFixed(1) });
  decir(`${foto}  ${seg === null ? "" : seg.toFixed(1) + " s"}  ${dichas ? dichas.cuantas + " palabras" : ""}${nuevos.length ? `  ${nuevos.length} errores` : ""}`);
}
const soloFoto = (que) => s.foto(numerada(`${recorrido}-${que}`));
/** Lo que mira una persona antes de tocar. */
const mira = () => dormir(500);

// ---------- Los recorridos ----------

async function portada() {
  const antes = Date.now();
  await s.ir(`${BASE}/?lang=en`);
  await s.espera(seVe(".portada .jugar"), 40_000, "el botón de jugar");
  await escena("llega", segundos(antes), { quieta: 400 });
  await dormir(5000);
  await escena("viva", null, { quieta: 0 });
  await s.toca(".isla-lugares button").then(() => dormir(700)).then(() => soloFoto("un-lugar")).catch((error) => falla(`tocar un lugar de la isla: ${error.message}`));
  await s.toca(".portada .sello-stellar").then(async () => {
    await escena("hoja-stellar", s.desde());
    await s.toca("#stellar .cerrar");
    await dormir(500);
  }).catch((error) => falla(`la hoja de Stellar: ${error.message}`));
  for (let i = 1; i <= 16; i++) {
    const antesDeBajar = await s.eval("scrollY");
    await s.desliza(0.62);
    await dormir(1500);
    await escena(`baja-${i}`, null, { quieta: 0 });
    const { ahora, queda } = await s.eval("({ ahora: scrollY, queda: document.documentElement.scrollHeight - innerHeight - scrollY })");
    if (queda < 6) break;
    if (Math.abs(ahora - antesDeBajar) < 4) {
      falla("la portada no se desliza con el dedo");
      break;
    }
  }
}

async function evento() {
  // 1. Se llega como llega cualquiera: por el botón de la portada
  await s.ir(`${BASE}/?lang=en`);
  await s.espera(seVe(".portada .jugar"), 40_000, "el botón de jugar");
  await dormir(1500);
  await s.toca(".portada .jugar", { sale: true });
  await s.espera(seVe(".sample-scene .scene-action .boton"), 40_000, "la página del evento de muestra");
  await escena("evento", s.desde(), { quieta: 1300 });

  // 2. El dado, y entrar
  const erase = await texto(".my-name");
  await s.toca(".dice");
  await s.espera(`document.querySelector(".my-name")?.textContent.trim()!==${JS(erase)}`, 6000, "que el dado dé otro nombre");
  await escena("dado", s.desde(), { quieta: 600 });
  const seLlama = await texto(".my-name");
  await mira();
  await s.toca(".sample-scene .scene-action .boton-primario");
  const entro = s.ultimo;
  await s.espera(`document.querySelector(".waiting,.pass")`, 12_000, "la espera");
  await escena("espera", s.desde(), { quieta: 1300 });

  // 3. La credencial, de noche. El QR se cambia solo cada veinte segundos.
  await s.espera(`document.querySelector(".pass .pass-qr svg")`, 90_000, "la credencial con su QR");
  await escena("credencial-noche", segundos(entro), { quieta: 1000 });
  nota(`se llamaba ${seLlama}; la credencial dice ${await texto(".pass-tag")}; ${await s.eval(`location.pathname+" "+document.querySelector(".pass").dataset.phase`)}`);
  const dibujo = `document.querySelector(".pass .pass-qr svg")?.innerHTML.length+":"+[...(document.querySelector(".pass .pass-qr svg")?.innerHTML??"")].reduce((h,c)=>(h*31+c.charCodeAt(0))|0,7)`;
  const primero = await s.eval(dibujo);
  const desdeQr = Date.now();
  await s.espera(`(${dibujo})!==${JS(primero)}`, 30_000, "que el QR se renueve").then(() => nota(`el QR cambió solo a los ${segundos(desdeQr).toFixed(1)} s`), (error) => falla(error.message));
  await soloFoto("credencial-otro-qr");
  await s.en(averigua).catch((error) => nota(`no se pudo averiguar: ${error.message}`));
  await s.espera("window.__sabe", 20_000, "lo que sabe este navegador").then(async () => (resumen.navegador = await s.eval("window.__sabe")), (error) => falla(error.message));

  // 4. La puerta, en otra pestaña
  const una = await s.pestanas();
  const enlace = await s.eval(`document.querySelector(".pass .scene-action .boton").href`);
  await s.toca(".pass .scene-action .boton", { sale: true });
  if (!(await s.nueva(una))) {
    falla("el botón de la puerta no abrió otra pestaña", numerada("evento-sin-pestana"));
    await s.foto(`${String(n).padStart(2, "0")}-evento-sin-pestana`);
    await s.ir(enlace);
  }
  const BOTON = ".esc-muestra .esc-accion button";
  const VEREDICTO = ".esc-veredicto .esc-accion button";
  await s.espera(seVe(BOTON), 45_000, "la puerta con su botón");
  await escena("puerta", s.desde());
  const leer = async (que, clase, boton) => {
    await mira();
    await s.toca(boton);
    await s.espera(`document.querySelector(".esc-veredicto-${clase}")`, 20_000, que);
    await escena(que, s.desde(), { quieta: 300 });
  };
  await leer("entro", "ok", BOTON);
  await leer("ya-entro", "already", VEREDICTO);

  // 5. La mesa
  const lugar = await texto(".esc-frase");
  await mira();
  await s.toca(VEREDICTO);
  await s.espera(`document.querySelector(".esc-frase")?.textContent.trim()!==${JS(lugar)}&&!document.querySelector(".esc-veredicto")&&${seVe(BOTON)}`, 30_000, "la mesa");
  await escena("mesa", s.desde(), { quieta: 600 });
  await leer("retiro", "ok", BOTON);
  await leer("ya-retiro", "already", VEREDICTO);

  // 6. Volver a la credencial: el escáner cierra su pestaña
  const anotaba = Date.now();
  await s.espera(`document.querySelector(${JS(VEREDICTO)})?.getAttribute("aria-busy")!=="true"`, 45_000, "que termine de anotar");
  nota(`el botón de volver dijo «anotando» ${segundos(anotaba).toFixed(1)} s`);
  await errores("escáner");
  const dos = await s.pestanas();
  await s.toca(VEREDICTO, { sale: true });
  const vuelta = s.ultimo;
  await soloFoto("volviendo");
  const cerro = await s.seCerro(dos);
  if (cerro === null) falla("volver: la pestaña del escáner no se cerró");
  else nota(`la pestaña del escáner se cerró sola en ${cerro} ms`);
  await s.espera(`location.pathname.startsWith("/p/")&&document.querySelector(".pass")`, 20_000, "la credencial de vuelta");
  nota(`al volver: ${await s.eval(`document.visibilityState+", "+(window.__vigia?"la misma página":"se volvió a cargar")+", "+document.querySelector(".pass").dataset.phase`)}; pestañas: ${(await s.pestanas()).length}`);

  // 7. Amanece, cae el puente y la persona cruza
  const FASE = `document.querySelector(".pass")?.dataset.phase`;
  await s.vigila();
  await s.espera(`${FASE}!=="night"`, 40_000, "que amanezca");
  const amanecio = segundos(vuelta);
  await soloFoto("amanece");
  await s.espera(`${FASE}==="inside"`, 20_000, "que quede adentro");
  await escena("adentro", amanecio, { quieta: 900 });
  nota(`quedó quieta a los ${segundos(vuelta).toFixed(1)} s; el botón dice «${await texto(".pass .scene-action .boton")}»`);

  // 8. La moneda del auspicio. Puede tardar un minuto: si no llega, se sigue votando.
  const cayo = await s.espera(`document.querySelector(".pass-coin")`, 75_000, "la moneda del auspicio").then(() => true, (error) => falla(error.message));
  if (cayo) await escena("moneda", segundos(vuelta), { quieta: 1800 });
  nota(`las luces: ${await s.eval(`[...document.querySelectorAll(".pass-dial .dial-light")].map((l)=>l.dataset.lightIs).join(",")`)}`);

  // 9. Votar
  await mira();
  await s.toca(".pass .scene-action .boton");
  await s.espera(`(()=>{const v=document.querySelector(".vote");return v?.dataset.view==="choose"&&Math.abs(v.getBoundingClientRect().top)<innerHeight*.2})()`, 25_000, "la votación en pantalla");
  await escena("votar", s.desde(), { quieta: 900 });
  await s.toca(".vote .vote-flag:nth-of-type(2)");
  await s.espera(`document.querySelector(".vote-flags[data-chosen]")`, 5000, "la bandera elegida");
  await escena("bandera", s.desde(), { quieta: 500 });
  await s.toca(".vote .scene-action .boton-primario");
  const voto = s.ultimo;
  await dormir(1600);
  await soloFoto("doblando");
  const etapas = [];
  let vista = "";
  for (const tope = Date.now() + 170_000; Date.now() < tope && Date.now() < s.limite; await dormir(80)) {
    const [como, linea] = await s.eval(`[document.querySelector(".vote")?.dataset.view, document.querySelector(".vote-line")?.childNodes[0]?.textContent??""]`).catch(() => ["", ""]);
    if (linea && linea !== etapas.at(-1)?.[0]) etapas.push([linea, +segundos(voto).toFixed(1)]);
    if ((vista = como) === "up" || como === "retry" || como === "choose" || como === "notice") break;
  }
  nota(`el voto: ${JSON.stringify(etapas)}, y a los ${segundos(voto).toFixed(1)} s quedó en ${vista}`);
  if (vista !== "up") falla(`votar: quedó en ${vista}: ${await texto(".vote-problem,.vote-notice,.vote-line")}`);
  await escena("farol", segundos(voto), { quieta: 2400 });
  if (vista === "up") {
    await s.toca(".vote .scene-action .boton");
    await s.espera(`Math.abs(document.querySelector(".pass").getBoundingClientRect().top)<60&&${seVe(".pass .scene-action .boton")}`, 15_000, "la credencial después de votar");
    await escena("voto-hecho", s.desde(), { quieta: 1500 });
  }

  // 10. La página del auspicio: se llega tocando la moneda
  if (cayo) await ida("auspicio", ".pass-coin", seVe(".pool-count .big-number"));

  // 11. El informe, y la credencial encendida
  await ida("informe", ".pass .scene-action .boton", seVe(".report .scene-action .boton"));
  const volvio = s.ultimo;
  await s.espera(seVe(".glow .glow-actions .boton"), 30_000, "la credencial encendida");
  await escena("encendida", segundos(volvio), { quieta: 3000 });
  nota(`la luz de la placa de video: ${await s.eval(`(()=>{const g=document.querySelector(".glow");return g.dataset.lit===undefined?"no, queda el dibujo quieto":"prendida"})()`)}`);

  // 12. Compartir: la imagen y, si el teléfono puede, el video
  await s.toca(".glow-actions button.boton");
  await s.espera(`document.querySelector("dialog.story[open]")`, 25_000, "la imagen para compartir");
  await escena("compartir", s.desde(), { quieta: 1200 });
  await s.espera(`document.querySelector("dialog.story video")`, 45_000, "el video para compartir").then(() => nota(`el video estuvo a los ${s.desde().toFixed(1)} s`), () => nota("no hubo video en 45 s: queda la imagen"));
  await dormir(1200);
  await soloFoto("compartir-video");
  await s.toca("dialog.story .boton-primario");
  await dormir(3500);
  await soloFoto("hoja-del-iphone");
}

/** Sale de la credencial a una página en otra pestaña, le saca una foto y vuelve con su botón, que la cierra. */
async function ida(que, desde, llegada) {
  await mira();
  const antes = await s.pestanas();
  await s.toca(desde, { sale: true });
  if (!(await s.nueva(antes))) falla(`${que}: no se abrió otra pestaña`);
  await s.espera(llegada, 45_000, que);
  await escena(que, s.desde(), { quieta: 1500 });
  await mira();
  const dos = await s.pestanas();
  await s.toca(".scene-action .boton", { sale: true });
  const cerro = await s.seCerro(dos);
  if (cerro === null) falla(`${que}: volver no cerró la pestaña`);
  else nota(`${que}: la pestaña se cerró en ${cerro} ms`);
  await s.espera(`location.pathname.startsWith("/p/")&&document.querySelector(".pass")`, 20_000, "la credencial de vuelta");
  await s.vigila();
}

async function auspiciar() {
  const antes = Date.now();
  await s.ir(`${BASE}/auspiciar?lang=en`);
  const PASO = `(document.querySelector(".game-end")?"end":document.querySelector(".game-trouble")?"trouble":document.querySelector(".game-scene")?.className.match(/step-(\\w+)/)?.[1]??"")`;
  const BOTON = ".scene-action button, .scene-action a";
  /** Hasta esa escena. Si el juego dice que algo no se pudo, se corta. */
  const hasta = async (paso, tope = 90_000) => {
    await s.espera(`["${paso}","trouble"].includes(${PASO})`, tope, `la escena ${paso}`);
    if ((await s.eval(PASO)) === "trouble") throw new Error(`el juego dijo: ${await texto(".game-trouble h1")}`);
  };
  await hasta("put", 45_000);
  await escena("poner", segundos(antes), { quieta: 1200 });
  await s.toca(BOTON);
  await escena("guardando", s.desde());
  const puso = s.ultimo;
  await hasta("arrive", 120_000);
  await escena("llega", segundos(puso), { quieta: 1500 });
  for (let i = 1; i <= 3; i++) {
    await s.toca(BOTON);
    await dormir(200);
    await soloFoto(`leida-${i}`);
    await dormir(1500);
  }
  await hasta("trap");
  await escena("trampa", s.desde(), { quieta: 1300 });
  await s.toca(BOTON);
  await hasta("refused", 120_000);
  await escena("no", s.desde(), { quieta: 1700 });
  await s.toca(BOTON);
  await escena("vuelve", s.desde(), { quieta: 1200 });
  await hasta("end", 120_000);
  await escena("final", s.desde(), { quieta: 1800 });
  await s.eval(`(document.querySelector("#comprobar").scrollIntoView(), true)`);
  await escena("hoja", null, { quieta: 900 });
}

async function vivo() {
  const antes = Date.now();
  await s.ir(`${BASE}/vivo/whole-day?dia=1&lang=en`);
  await s.espera(seVe(".live-stage"), 45_000, "la pared");
  await escena("pared", segundos(antes), { quieta: 1500 });
  await s.espera(`document.querySelector(".world")?.dataset.engine==="on"`, 30_000, "la isla en tres dimensiones").then(() => nota(`la isla en tres dimensiones, a los ${segundos(antes).toFixed(1)} s`), () => nota("la pared se quedó con el dibujo: no arrancó el motor en tres dimensiones"));
  await dormir(6000);
  await escena("pared-andando", null, { quieta: 0 });
  await dormir(14_000);
  await escena("pared-mas-tarde", null, { quieta: 0 });
}

async function armar() {
  const antes = Date.now();
  await s.ir(`${BASE}/armar?lang=en&plantilla=hackaton`);
  await s.espera(seVe(".build:not([aria-busy]) .build-go"), 45_000, "la isla para armar");
  await escena("isla", segundos(antes), { quieta: 1500 });
  await s.espera(`document.querySelector(".world")?.dataset.engine==="on"`, 30_000, "la isla en tres dimensiones").then(() => nota(`la isla en tres dimensiones, a los ${segundos(antes).toFixed(1)} s`), () => nota("armar se quedó con el dibujo: no arrancó el motor en tres dimensiones"));
  await dormir(3500);
  await escena("isla-lista", null, { quieta: 0 });
  await s.toca(".build-piece:not([data-placed])").then(() => escena("suma-un-lugar", s.desde(), { quieta: 1500 })).catch((error) => falla(`sumar un lugar: ${error.message}`));
  await s.toca("#build-open-people").then(async () => {
    await escena("ficha-gente", s.desde(), { quieta: 900 });
    await s.toca(".build-close");
    await dormir(600);
  }).catch((error) => falla(`la ficha de la gente: ${error.message}`));
  // Escribir: el teclado no puede tapar lo que se escribe ni agrandar la página
  await s.toca(".build-name textarea").then(async () => {
    await dormir(1500);
    await escena("escribiendo", null, { quieta: 0 });
    await s.eval("(document.activeElement.blur(), true)");
    await dormir(900);
    await soloFoto("sin-teclado");
  }).catch((error) => falla(`escribir el nombre: ${error.message}`));
  await s.toca(".build-go");
  await s.espera(`document.querySelector("dialog[open]")||!location.pathname.startsWith("/admin/nuevo")`, 25_000, "qué pasa al publicar");
  await escena("publicar", s.desde(), { quieta: 900 });
}

// ---------- Todo junto ----------

const TODOS = { portada: [portada, 4], evento: [evento, 9], auspiciar: [auspiciar, 5], vivo: [vivo, 2.5], armar: [armar, 3] };

async function abrir() {
  const empezo = Date.now();
  await s.abre();
  decir(`la sesión abrió en ${segundos(empezo).toFixed(1)} s`);
}

function escribir() {
  writeFileSync(`${SALIDA}/resumen.json`, JSON.stringify(resumen, null, 1));
  const lineas = [
    `${resumen.telefono}, iOS ${resumen.ios}, ${resumen.motor}`,
    ...resumen.recorridos.map(({ nombre, seg, llego }) => `${nombre}: ${seg} s, ${llego}`),
    "", `Fallas (${resumen.fallas.length})`, ...resumen.fallas.map(({ recorrido, texto, foto }) => `- ${recorrido}: ${texto}${foto ? ` [${foto}]` : ""}`),
    "", `Consola (${resumen.consola.length})`, ...resumen.consola.map((x) => `- ${x}`),
    "", "Notas", ...resumen.notas.map((x) => `- ${x}`),
  ];
  writeFileSync(`${SALIDA}/resumen.txt`, lineas.join("\n") + "\n");
  return lineas.join("\n");
}

try {
  await s.prende();
  await abrir().catch(async (error) => {
    nota(`la sesión no abrió a la primera: ${error.message}`);
    await s.foto("00-sin-sesion");
    await s.cierra();
    await abrir();
  });
  await s.foto("00-listo");
  const arbol = await s.nativo();
  if (arbol) {
    writeFileSync(`${SALIDA}/nativo.xml`, arbol);
    // La barra de Safari, si está abajo: lo primero de ella que tapa la página
    const cosas = [...arbol.matchAll(/<XCUIElementType(\w+)([^>]*)>/g)].map(([, tipo, datos]) => ({ tipo, ...Object.fromEntries([...datos.matchAll(/(\w+)="([^"]*)"/g)].map(([, que, valor]) => [que, valor])) }));
    const barra = cosas.filter(({ name = "", y, height }) => /TabBarItemTitle|BottomBrowserToolbar|Capsule|AddressBar|UnifiedTabBar/i.test(name) && Number(y) > 300 && Number(height) < 200);
    nota(`la barra de abajo, según el teléfono: ${JSON.stringify(barra.map(({ tipo, name, x, y, width, height }) => `${tipo} ${name} ${x},${y} ${width}x${height}`))}`);
    if (barra.length) piso = Math.min(...barra.map(({ y }) => Number(y))) - s.corre.y;
  }
  resumen.pantalla = await s.en(medidas).catch(() => null);
  for (const cual of RECORRIDOS.split(",")) {
    const [hacer, minutos] = TODOS[cual];
    recorrido = cual;
    const empezo = Date.now();
    if (fin - empezo < 45_000) {
      resumen.recorridos.push({ nombre: cual, seg: 0, llego: "no alcanzó el tiempo" });
      continue;
    }
    s.limite = Math.min(fin, empezo + minutos * 60_000);
    let llego = "hasta el final";
    try {
      await hacer();
    } catch (error) {
      llego = `se cortó: ${error.message}`;
      const foto = numerada(`${cual}-se-corto`);
      falla(llego, foto);
      await s.foto(foto);
      await errores(foto);
      if (error instanceof SeColgo) {
        await s.cierra();
        await abrir().catch((otro) => nota(`no se pudo abrir otra sesión: ${otro.message}`));
      }
    }
    s.limite = Infinity;
    resumen.recorridos.push({ nombre: cual, seg: +segundos(empezo).toFixed(1), llego });
    for (const dicho of await s.consola()) if (!/"level":"(log|info|debug)"/i.test(JSON.stringify(dicho))) resumen.consola.push(`${cual}, en la consola de Safari: ${JSON.stringify(dicho).slice(0, 400)}`);
    escribir();
  }
} catch (error) {
  falla(`no se pudo recorrer: ${error.message}`);
  await s.foto("99-al-cortarse");
} finally {
  console.log("\n" + escribir());
  await s.apaga();
}
process.exit(resumen.fallas.some(({ texto }) => /^(se cortó|no se pudo recorrer)/.test(texto)) ? 1 : 0);
