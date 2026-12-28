// Recorre la web publicada en el Safari de un iPhone simulado, tocando como una persona, y deja una foto de cada escena.
//   UDID=... RECORRIDOS=evento,auspiciar SALIDA=fotos node app/scripts/iphone/recorrer.mjs
// Lo corre .github/workflows/iphone.yml en una máquina con macOS: acá no hay cómo. Hace lo que haría quien llega por primera vez: la
// portada, el evento de muestra de punta a punta, el juego de quien auspicia, la pared y armar un evento. Si algo falla en un
// recorrido, saca una foto, lo anota y sigue con el que viene. Deja resumen.json, y resumen.txt para leer.
//   QUIETO=1  con "reducir movimiento" puesto en el teléfono. Dibuja mucho menos, y en esas máquinas va varias veces más rápido.
//   MINUTOS   cuánto puede durar todo.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { DE_LA_ESCENA, averigua, medidas } from "./pagina.mjs";
import { Safari, SeColgo, dormir } from "./safari.mjs";

const { BASE = "https://rumbo-eventos.vercel.app", UDID, SALIDA = "fotos-iphone", WDA = "", RECORRIDOS = "portada,evento,auspiciar,vivo,armar", MINUTOS = "17", QUIETO } = process.env;
if (!UDID) throw new Error("falta UDID: el teléfono simulado (xcrun simctl list devices)");
mkdirSync(SALIDA, { recursive: true });

const naci = Date.now();
const fin = naci + Number(MINUTOS) * 60_000;
const [version, nombre] = quienEs(UDID);
const quieto = QUIETO === "1";
const s = new Safari({ udid: UDID, version, nombre, carpeta: SALIDA, wda: WDA, quieto });
const resumen = { telefono: nombre, ios: version, quieto, base: BASE, recorridos: [], escenas: [], fallas: [], consola: [], notas: s.notas };
let recorrido = "";
let n = 0;
/** Hasta dónde se ve antes de la barra de Safari, en la medida de la página. Null si no se pudo saber. */
let piso = null;

/** La versión de iOS y el modelo de ese teléfono. */
function quienEs(udid) {
  const { devices } = JSON.parse(execFileSync("xcrun", ["simctl", "list", "devices", "--json"], { encoding: "utf8", maxBuffer: 2 ** 26 }));
  for (const [sistema, telefonos] of Object.entries(devices)) {
    const este = telefonos.find((telefono) => telefono.udid === udid);
    if (este) return [sistema.match(/iOS-(\d+-\d+)/)?.[1].replace("-", ".") ?? "?", este.name];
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

/** Una escena que ya llegó: su foto, lo que tardó desde el toque, cuánto mide, qué se desborda y qué errores hubo. */
async function escena(que, seg, { quieta = 700 } = {}) {
  await dormir(quieta);
  const foto = numerada(`${recorrido}-${que}`);
  await s.foto(foto);
  await s.vigila();
  const { medidas: talla, palabras, mal, errores, toque } = await s.eval(DE_LA_ESCENA(piso));
  for (const cosa of mal) falla(`${que}: ${cosa}`, foto);
  for (const error of errores) resumen.consola.push(`${foto}: ${error}`);
  resumen.escenas.push({ foto, seg: seg === null ? null : +seg.toFixed(2), toques: s.toques, palabras: palabras.cuantas, texto: palabras.texto, medidas: talla, mal, errores, toque, alMinuto: +segundos().toFixed(1) });
  decir(`${foto}  ${seg === null ? "" : seg.toFixed(1) + " s"}  ${palabras.cuantas} palabras${errores.length ? `  ${errores.length} errores` : ""}`);
}
const soloFoto = (que) => s.foto(numerada(`${recorrido}-${que}`));
async function fallaConFoto(error, que) {
  const foto = numerada(`${recorrido}-${que}`);
  await s.foto(foto);
  falla(error, foto);
}
/** Algo que se prueba al pasar: si no sale, se anota y se sigue. */
const alPasar = (que, hacer) => hacer().catch((error) => {
  if (error instanceof SeColgo) throw error;
  return fallaConFoto(`${que}: ${error.message}`, "fallo-al-pasar");
});
/** Lo que mira una persona antes de tocar. */
const mira = () => dormir(500);

// ---------- Los recorridos ----------

async function portada() {
  const antes = Date.now();
  await s.ir(`${BASE}/?lang=en`);
  await s.espera(seVe(".portada .jugar"), 90_000, "el botón de jugar");
  await escena("llega", segundos(antes), { quieta: 400 });
  await dormir(5000);
  await escena("viva", null, { quieta: 0 });
  await alPasar("tocar un lugar de la isla", async () => {
    await s.toca(".isla-lugares button");
    await dormir(700);
    await soloFoto("un-lugar");
  });
  await alPasar("la hoja de Stellar", async () => {
    await s.toca(".portada .sello-stellar");
    await s.espera(`document.querySelector("#stellar:popover-open")`, 30_000, "que se abra la hoja");
    await escena("hoja-stellar", s.desde());
    await s.toca("#stellar .cerrar");
    await s.espera(`!document.querySelector("#stellar:popover-open")`, 30_000, "que se cierre la hoja");
  });
  for (let i = 1; i <= 14; i++) {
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
  // Y de arriba, al evento
  await s.eval(`(scrollTo({ top: 0, behavior: "instant" }), true)`);
  await dormir(800);
  await s.toca(".portada .jugar");
  await s.espera(seVe(".sample-scene .scene-action .boton"), 60_000, "la página del evento de muestra");
  await escena("al-evento", s.desde(), { quieta: 1200 });
}

async function evento() {
  const antes = Date.now();
  await s.ir(`${BASE}/e/community-hackathon?lang=en`);
  await s.espera(seVe(".sample-scene .scene-action .boton"), 60_000, "la página del evento de muestra");
  await escena("evento", segundos(antes), { quieta: 1300 });

  // 1. El dado, y entrar
  const erase = await texto(".my-name");
  await s.toca(".dice");
  await s.espera(`document.querySelector(".my-name")?.textContent.trim()!==${JS(erase)}`, 10_000, "que el dado dé otro nombre");
  await escena("dado", s.desde(), { quieta: 600 });
  const seLlama = await texto(".my-name");
  await mira();
  await s.toca(".sample-scene .scene-action .boton-primario");
  const entro = s.ultimo;
  await dormir(1300);
  await soloFoto("espera");

  // 2. La credencial, de noche. El QR se cambia solo cada veinte segundos.
  await s.espera(`document.querySelector(".pass .pass-qr svg")`, 120_000, "la credencial con su QR");
  await escena("credencial-noche", segundos(entro), { quieta: 1000 });
  nota(`se llamaba ${seLlama}; la credencial dice ${await texto(".pass-tag")}; ${await s.eval(`location.pathname+" "+document.querySelector(".pass").dataset.phase`)}`);
  const dibujo = `(()=>{const q=document.querySelector(".pass .pass-qr svg")?.innerHTML??"";return q.length+":"+[...q].reduce((h,c)=>(h*31+c.charCodeAt(0))|0,7)})()`;
  const primero = await s.eval(dibujo);
  const desdeQr = Date.now();
  await alPasar("el QR", async () => {
    await s.espera(`${dibujo}!==${JS(primero)}`, 40_000, "que el QR se renueve");
    nota(`el QR cambió solo a los ${segundos(desdeQr).toFixed(1)} s`);
    await soloFoto("credencial-otro-qr");
  });
  await alPasar("lo que sabe este navegador", async () => {
    await s.en(averigua);
    await s.espera("window.__sabe", 40_000, "lo que sabe este navegador");
    resumen.navegador = await s.eval("window.__sabe");
  });
  // Desde iOS 26 Safari pinta detrás de la hora con el fondo de la página, y no con theme-color: así se vería con el de la escena
  await alPasar("la franja de arriba", async () => {
    nota(`la escena pide ${await s.eval(`[...document.querySelectorAll('meta[name="theme-color"]')].map((m)=>m.content).join(" y ")`)}, y el fondo de la página es ${await s.eval("getComputedStyle(document.body).backgroundColor")}`);
    await s.eval(`(document.body.style.backgroundColor = document.querySelector('meta[name="theme-color"]').content, true)`);
    await dormir(900);
    await soloFoto("franja-de-prueba");
    await s.eval(`(document.body.style.backgroundColor = "", true)`);
  });

  // 3. La puerta, en otra pestaña
  const una = await s.pestanas();
  const enlace = await s.eval(`document.querySelector(".pass .scene-action .boton").href`);
  await s.toca(".pass .scene-action .boton");
  if (!(await s.nueva(una))) {
    await fallaConFoto("el botón de la puerta no abrió otra pestaña", "sin-pestana");
    await s.ir(enlace);
  }
  const BOTON = ".esc-muestra .esc-accion button";
  const VEREDICTO = ".esc-veredicto .esc-accion button";
  await s.espera(seVe(BOTON), 60_000, "la puerta con su botón");
  await escena("puerta", s.desde());
  const leer = async (que, clase, boton) => {
    await mira();
    await s.toca(boton);
    await s.espera(`document.querySelector(".esc-veredicto-${clase}")`, 30_000, que);
    await escena(que, s.desde(), { quieta: 300 });
  };
  await leer("entro", "ok", BOTON);
  await leer("ya-entro", "already", VEREDICTO);

  // 4. La mesa
  const lugar = await texto(".esc-frase");
  await mira();
  await s.toca(VEREDICTO);
  await s.espera(`document.querySelector(".esc-frase")?.textContent.replace(/\\s+/g," ").trim()!==${JS(lugar)}&&!document.querySelector(".esc-veredicto")&&${seVe(BOTON)}`, 45_000, "la mesa");
  await escena("mesa", s.desde(), { quieta: 600 });
  await leer("retiro", "ok", BOTON);
  await leer("ya-retiro", "already", VEREDICTO);

  // 5. Volver a la credencial: el escáner cierra su pestaña
  const anotaba = Date.now();
  await s.espera(`document.querySelector(${JS(VEREDICTO)})?.getAttribute("aria-busy")!=="true"`, 60_000, "que termine de anotar");
  nota(`el botón de volver dijo «anotando» ${segundos(anotaba).toFixed(1)} s`);
  const dos = await s.pestanas();
  await s.toca(VEREDICTO);
  const vuelta = s.ultimo;
  await soloFoto("volviendo");
  const cerro = await s.seCerro(dos);
  if (cerro === null) falla("volver: la pestaña del escáner no se cerró");
  else nota(`la pestaña del escáner se cerró sola en ${cerro} ms`);
  await s.espera(`location.pathname.startsWith("/p/")&&document.querySelector(".pass")`, 45_000, "la credencial de vuelta");
  nota(`al volver: ${await s.eval(`document.visibilityState+", "+(window.__vigia?"la misma página":"se volvió a cargar")+", "+document.querySelector(".pass").dataset.phase`)}; pestañas: ${(await s.pestanas()).length}`);

  // 6. Amanece, cae el puente y la persona cruza
  const FASE = `document.querySelector(".pass")?.dataset.phase`;
  await s.vigila();
  await s.espera(`${FASE}!=="night"`, 60_000, "que amanezca");
  const amanecio = segundos(vuelta);
  await soloFoto("amanece");
  await s.espera(`${FASE}==="inside"`, 45_000, "que quede adentro");
  await escena("adentro", amanecio, { quieta: 900 });
  nota(`quedó quieta a los ${segundos(vuelta).toFixed(1)} s; el botón dice «${await texto(".pass .scene-action .boton")}»`);

  // 7. La moneda del auspicio. Puede tardar un minuto: si no llega, se sigue votando.
  let cayo = false;
  await alPasar("la moneda", async () => {
    await s.espera(`document.querySelector(".pass-coin")`, 90_000, "la moneda del auspicio");
    cayo = true;
    await escena("moneda", segundos(vuelta), { quieta: 1800 });
  });
  nota(`las luces: ${await s.eval(`[...document.querySelectorAll(".pass-dial .dial-light")].map((l)=>l.dataset.lightIs).join(",")`)}`);

  // 8. Votar
  await mira();
  await s.toca(".pass .scene-action .boton");
  await s.espera(`(()=>{const v=document.querySelector(".vote");return v?.dataset.view==="choose"&&Math.abs(v.getBoundingClientRect().top)<innerHeight*.2})()`, 45_000, "la votación en pantalla");
  await escena("votar", s.desde(), { quieta: 900 });
  await s.toca(".vote .vote-flag:nth-of-type(2)");
  await s.espera(`document.querySelector(".vote-flags[data-chosen]")`, 10_000, "la bandera elegida");
  await escena("bandera", s.desde(), { quieta: 500 });
  await s.toca(".vote .scene-action .boton-primario");
  const voto = s.ultimo;
  await dormir(1600);
  await soloFoto("doblando");
  const etapas = [];
  let vista = "";
  for (const tope = Date.now() + 200_000; Date.now() < tope && Date.now() < s.limite; await dormir(80)) {
    const [como, linea] = await s.eval(`[document.querySelector(".vote")?.dataset.view, document.querySelector(".vote-line")?.childNodes[0]?.textContent??""]`).catch(() => ["", ""]);
    if (linea && linea !== etapas.at(-1)?.[0]) etapas.push([linea, +segundos(voto).toFixed(1)]);
    if ((vista = como) === "up" || como === "retry" || como === "choose" || como === "notice") break;
  }
  nota(`el voto: ${JS(etapas)}, y a los ${segundos(voto).toFixed(1)} s quedó en ${vista}`);
  if (vista !== "up") falla(`votar: quedó en ${vista}: ${await texto(".vote-problem,.vote-notice,.vote-line")}`);
  await escena("farol", segundos(voto), { quieta: 2400 });
  if (vista === "up") {
    await s.toca(".vote .scene-action .boton");
    await s.espera(`Math.abs(document.querySelector(".pass").getBoundingClientRect().top)<60&&${seVe(".pass .scene-action .boton")}`, 30_000, "la credencial después de votar");
    await escena("voto-hecho", s.desde(), { quieta: 1500 });
  }

  // 9. La página del auspicio: se llega tocando la moneda
  if (cayo) await ida("auspicio", ".pass-coin", seVe(".pool-count .big-number"));

  // 10. El informe, y la credencial encendida
  await ida("informe", ".pass .scene-action .boton", seVe(".report .scene-action .boton"));
  const volvio = s.ultimo;
  await s.espera(seVe(".glow .glow-actions .boton"), 60_000, "la credencial encendida");
  await escena("encendida", segundos(volvio), { quieta: 3000 });
  nota(`la luz de la placa de video: ${await s.eval(`(()=>{const g=document.querySelector(".glow");return g.dataset.lit===undefined?"no, queda el dibujo quieto":"prendida"})()`)}`);

  // 11. Compartir: la imagen y, si el teléfono puede, el video
  await s.toca(".glow-actions button.boton");
  await s.espera(`document.querySelector("dialog.story[open]")`, 60_000, "la imagen para compartir");
  await escena("compartir", s.desde(), { quieta: 1200 });
  await s.espera(`document.querySelector("dialog.story video")`, quieto ? 3000 : 60_000, "el video para compartir").then(() => nota(`el video estuvo a los ${s.desde().toFixed(1)} s`), () => nota("no hubo video: queda la imagen"));
  await dormir(1200);
  await soloFoto("compartir-video");
  await s.toca("dialog.story .boton-primario");
  await dormir(5000);
  await soloFoto("hoja-del-iphone");
  // Se cierra tocando afuera. Si queda abierta, tapa los botones de lo que sigue.
  await s.gesto("tap", { x: 200, y: s.corre.y + 40 });
}

/** Sale de la credencial a una página en otra pestaña, le saca una foto y vuelve con su botón, que la cierra. */
async function ida(que, desde, llegada) {
  await mira();
  const antes = await s.pestanas();
  await s.toca(desde);
  if (!(await s.nueva(antes))) await fallaConFoto(`${que}: no se abrió otra pestaña`, "sin-pestana");
  await s.espera(llegada, 60_000, que);
  await escena(que, s.desde(), { quieta: 1500 });
  await mira();
  const dos = await s.pestanas();
  await s.toca(".scene-action .boton");
  const cerro = await s.seCerro(dos);
  if (cerro === null) falla(`${que}: volver no cerró la pestaña`);
  else nota(`${que}: la pestaña se cerró en ${cerro} ms`);
  await s.espera(`location.pathname.startsWith("/p/")&&document.querySelector(".pass")`, 45_000, "la credencial de vuelta");
  await s.vigila();
}

async function auspiciar() {
  const antes = Date.now();
  await s.ir(`${BASE}/auspiciar?lang=en`);
  const PASO = `(document.querySelector(".game-end")?"end":document.querySelector(".game-trouble")?"trouble":document.querySelector(".game-scene")?.className.match(/step-(\\w+)/)?.[1]??"")`;
  const BOTON = ".scene-action button, .scene-action a";
  /** Hasta esa escena. Si el juego dice que algo no se pudo, se corta. */
  const hasta = async (paso, tope = 120_000) => {
    await s.espera(`["${paso}","trouble"].includes(${PASO})`, tope, `la escena ${paso}`);
    if ((await s.eval(PASO)) === "trouble") throw new Error(`el juego dijo: ${await texto(".game-trouble h1")}`);
  };
  await hasta("put", 60_000);
  await escena("poner", segundos(antes), { quieta: 1200 });
  await s.toca(BOTON);
  const puso = s.ultimo;
  await dormir(700);
  await soloFoto("guardando");
  await hasta("arrive", 150_000);
  await escena("llega", segundos(puso), { quieta: 1500 });
  for (let i = 1; i <= 3; i++) {
    await s.toca(BOTON);
    await dormir(150);
    await soloFoto(`leida-${i}`);
    await dormir(1500);
  }
  await hasta("trap");
  await escena("trampa", s.desde(), { quieta: 1300 });
  await s.toca(BOTON);
  await hasta("refused", 150_000);
  await escena("no", s.desde(), { quieta: 1700 });
  await s.toca(BOTON);
  await dormir(1200);
  await soloFoto("vuelve");
  await hasta("end", 150_000);
  await escena("final", s.desde(), { quieta: 1800 });
  await s.eval(`(document.querySelector("#comprobar").scrollIntoView(), true)`);
  await escena("hoja", null, { quieta: 900 });
}

async function vivo() {
  const antes = Date.now();
  await s.ir(`${BASE}/vivo/whole-day?dia=1&lang=en`);
  await s.espera(seVe(".live-stage"), 60_000, "la pared");
  await escena("pared", segundos(antes), { quieta: 1500 });
  await enTresDimensiones(antes);
  await dormir(6000);
  await escena("pared-andando", null, { quieta: 0 });
  await dormir(14_000);
  await escena("pared-mas-tarde", null, { quieta: 0 });
}

/** El dibujo ya está; el motor en tres dimensiones llega después, si el teléfono tiene con qué. */
const enTresDimensiones = (desde) =>
  s.espera(`document.querySelector(".world")?.dataset.engine==="on"`, 45_000, "la isla en tres dimensiones").then(
    () => nota(`la isla en tres dimensiones, a los ${segundos(desde).toFixed(1)} s`),
    () => nota("no arrancó el motor en tres dimensiones: queda el dibujo"),
  );

async function armar() {
  const antes = Date.now();
  await s.ir(`${BASE}/armar?lang=en&plantilla=hackaton`);
  await s.espera(seVe(".build:not([aria-busy]) .build-go"), 60_000, "la isla para armar");
  await escena("isla", segundos(antes), { quieta: 1500 });
  await enTresDimensiones(antes);
  await dormir(3500);
  await escena("isla-lista", null, { quieta: 0 });
  await alPasar("sumar un lugar", async () => {
    await s.toca(".build-piece:not([data-placed])");
    await escena("suma-un-lugar", s.desde(), { quieta: 1500 });
  });
  await alPasar("la ficha de la gente", async () => {
    await s.toca("#build-open-people");
    await s.espera(`document.querySelector(".build-card")`, 20_000, "que se abra la ficha");
    await escena("ficha-gente", s.desde(), { quieta: 900 });
    await s.toca(".build-close");
    await dormir(600);
  });
  // El teclado no puede tapar lo que se escribe ni agrandar la página
  await alPasar("escribir el nombre", async () => {
    await s.toca(".build-name textarea");
    await dormir(2000);
    await escena("escribiendo", null, { quieta: 0 });
    await s.eval("(document.activeElement.blur(), true)");
    await dormir(1200);
    await soloFoto("sin-teclado");
  });
  await s.toca(".build-go");
  await s.espera(`document.querySelector("dialog[open]")||!location.pathname.startsWith("/admin/nuevo")`, 45_000, "qué pasa al publicar");
  await escena("publicar", s.desde(), { quieta: 900 });
}

// ---------- Todo junto ----------

const TODOS = { portada, evento, auspiciar, vivo, armar };

async function abrir() {
  const empezo = Date.now();
  await s.abre();
  decir(`la sesión abrió en ${segundos(empezo).toFixed(1)} s`);
}

function escribir() {
  writeFileSync(`${SALIDA}/resumen.json`, JSON.stringify(resumen, null, 1));
  const lineas = [
    `${resumen.telefono}, iOS ${resumen.ios}${quieto ? ", con reducir movimiento" : ""}`,
    ...resumen.recorridos.map(({ nombre, seg, llego }) => `${nombre}: ${seg} s, ${llego}`),
    "", `Fallas (${resumen.fallas.length})`, ...resumen.fallas.map(({ recorrido, texto, foto }) => `- ${recorrido}: ${texto}${foto ? ` [${foto}]` : ""}`),
    "", `Consola (${resumen.consola.length})`, ...resumen.consola.map((x) => `- ${x}`),
    "", "Notas", ...resumen.notas.map((x) => `- ${x}`),
    "", "Lo que sabe este navegador", ...Object.entries(resumen.navegador ?? {}).map(([que, vale]) => `- ${que}: ${JSON.stringify(vale)}`),
  ];
  writeFileSync(`${SALIDA}/resumen.txt`, lineas.join("\n") + "\n");
  return lineas.join("\n");
}

try {
  await s.prende();
  await abrir().catch(async (error) => {
    nota(`la sesión no abrió a la primera: ${error.message}`);
    await s.cierra();
    await abrir();
  });
  await s.foto("00-listo");
  const arbol = await s.nativo();
  if (arbol) {
    writeFileSync(`${SALIDA}/nativo.xml`, arbol);
    // La cápsula de Safari, si está abajo: es lo que tapa la página
    const barra = [...arbol.matchAll(/name="(?:CapsuleNavigationBar|BottomBrowserToolbar|TabBarItemTitle)[^>]*? y="(\d+)"/g)].map(([, y]) => Number(y)).filter((y) => y > 300);
    if (barra.length) piso = Math.min(...barra) - s.corre.y;
    nota(`la barra de Safari ${piso === null ? "no está abajo" : `empieza en ${piso} de la página`}`);
  }
  resumen.pantalla = await s.en(medidas).catch(() => null);
  for (const cual of RECORRIDOS.split(",")) {
    recorrido = cual;
    const empezo = Date.now();
    s.limite = fin;
    let llego = "hasta el final";
    try {
      if (fin - empezo < 45_000) throw new Error("no alcanzó el tiempo");
      await TODOS[cual]();
    } catch (error) {
      llego = `se cortó: ${error.message}`;
      s.limite = Infinity;
      await fallaConFoto(llego, "se-corto");
      if (error instanceof SeColgo) {
        await s.cierra();
        await abrir().catch((otro) => nota(`no se pudo abrir otra sesión: ${otro.message}`));
      }
    }
    resumen.recorridos.push({ nombre: cual, seg: +segundos(empezo).toFixed(1), llego });
    for (const dicho of await s.consola()) if (!/"level":"(log|info|debug|ALL|INFO|DEBUG)"/.test(JSON.stringify(dicho))) resumen.consola.push(`${cual}, en la consola de Safari: ${JSON.stringify(dicho).slice(0, 400)}`);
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
