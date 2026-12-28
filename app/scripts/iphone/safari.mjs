// El Safari de un iPhone simulado, manejado por WebDriver: pedidos HTTP con JSON, sin ninguna librería. Hay dos motores:
//   safaridriver  el de Apple, que ya viene con macOS. Safari se abre en modo automático.
//   appium        Safari queda como lo abre cualquiera, y cada toque es un dedo en la pantalla del teléfono (XCUITest).
// Las fotos son de la pantalla entera, con las barras de Safari: las saca simctl, y no el navegador.
import { execFile, spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { enPagina, punto, vigila } from "./pagina.mjs";

const correr = promisify(execFile);
const PUERTO = 4723;
const PUERTO_PROPIO = 4173;
/** Con este nombre viaja un elemento en WebDriver. */
const ELEMENTO = "element-6066-11e4-a52e-4f735466cecf";
/** Una página propia, que anota dónde la tocan: con ella se sabe en qué parte de la pantalla cae cada punto de la web. */
const PAGINA_PROPIA = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Rumbo</title><body style="margin:0;height:100svh;background:#16264a"><script>window.tocada=[];addEventListener("pointerdown",(e)=>tocada.push([e.clientX,e.clientY]),true)</script>`;

export const dormir = (ms) => new Promise((listo) => setTimeout(listo, ms));

const MOTORES = {
  safaridriver: {
    arranca: () => ["safaridriver", "--port", PUERTO, "--diagnose"],
    pide: ({ udid }) => ({ browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceType": "iPhone", "safari:deviceUDID": udid }),
  },
  appium: {
    arranca: ({ carpeta }) => ["appium", "--port", PUERTO, "--log", `${carpeta}/appium.log`, "--log-level", "error:debug"],
    pide: ({ udid, version, nombre, wda }) => ({
      browserName: "Safari",
      platformName: "iOS",
      pageLoadStrategy: "eager",
      ...Object.fromEntries(
        Object.entries({
          automationName: "XCUITest", udid, platformVersion: version, deviceName: nombre, noReset: true, isHeadless: true, newCommandTimeout: 600,
          simulatorStartupTimeout: 240_000, wdaLaunchTimeout: 200_000, wdaConnectionTimeout: 240_000, wdaStartupRetries: 2,
          ...(wda && { usePreinstalledWDA: true, prebuiltWDAPath: wda }),
          // Safari sigue dibujando siempre: si hubiera que esperar a que se quede quieto, no se tocaría nunca
          waitForIdleTimeout: 0,
          webviewConnectTimeout: 60_000, webviewConnectRetries: 30, webviewAtomWaitTimeout: 30_000,
          safariInitialUrl: `http://127.0.0.1:${PUERTO_PROPIO}/`, showSafariConsoleLog: true, disableAutomaticScreenshots: true,
        }).map(([que, valor]) => [`appium:${que}`, valor]),
      ),
    }),
  },
};

/** El motor dejó de contestar: no tiene sentido seguir con esa sesión. */
export class SeColgo extends Error {}

export class Safari {
  /** `telefono`: { motor, udid, version, nombre, carpeta, wda }. */
  constructor(telefono) {
    Object.assign(this, telefono, { telefono, base: `http://127.0.0.1:${PUERTO}`, sesion: "", toques: 0, ultimo: Date.now(), corre: { x: 0, y: 0 }, notas: [], limite: Infinity, mudos: 0 });
  }

  // ---------- Prenderlo y apagarlo ----------

  async prende() {
    this.servidor = createServer((_, respuesta) => respuesta.writeHead(200, { "content-type": "text/html" }).end(PAGINA_PROPIA)).listen(PUERTO_PROPIO, "127.0.0.1");
    const [programa, ...datos] = MOTORES[this.motor].arranca(this.telefono).map(String);
    const salida = createWriteStream(`${this.carpeta}/motor.log`);
    this.proceso = spawn(programa, datos, { stdio: ["ignore", "pipe", "pipe"] });
    this.proceso.on("error", (error) => this.notas.push(`${programa} no arrancó: ${error.message}`));
    for (const lado of [this.proceso.stdout, this.proceso.stderr]) lado.pipe(salida, { end: false });
    for (let i = 0; i < 120; i++) {
      if (await this.pide("GET", "/status", null, 3000).then(() => true, () => false)) return;
      await dormir(500);
    }
    throw new Error(`${programa} no quedó escuchando`);
  }

  async abre() {
    this.mudos = 0;
    const { sessionId, capabilities } = await this.pide("POST", "/session", { capabilities: { alwaysMatch: MOTORES[this.motor].pide(this.telefono) } }, 290_000);
    this.sesion = `/session/${sessionId}`;
    await this.pide("POST", `${this.sesion}/timeouts`, { script: 30_000, pageLoad: 45_000, implicit: 0 }).catch((error) => this.notas.push(`tiempos: ${error.message}`));
    if (this.motor === "appium") {
      await this.calibra().catch((error) => {
        // Arriba va la hora: lo que falte se corrige solo con el primer toque (toca)
        this.corre = { x: 0, y: 60 };
        this.notas.push(`sin calibrar: ${error.message}`);
      });
    }
    return capabilities;
  }

  async cierra() {
    if (this.sesion) await this.pide("DELETE", this.sesion, null, 30_000).catch(() => {});
    this.sesion = "";
  }

  async apaga() {
    await this.cierra();
    this.proceso?.kill();
    this.servidor?.close();
  }

  /** Un pedido al motor. Si no contesta a tiempo falla: nada se queda esperando para siempre. */
  async pide(metodo, ruta, cuerpo, tope = 40_000) {
    const pedir = () => fetch(this.base + ruta, {
      method: metodo,
      ...(metodo === "POST" && { headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo ?? {}) }),
      signal: AbortSignal.timeout(tope),
    });
    let respuesta;
    try {
      respuesta = await pedir().catch((error) => {
        // Una conexión vieja que se cerró: si el pedido solo mira, se repite
        if (error.name === "TimeoutError" || !(metodo === "GET" || cuerpo?.script?.startsWith("return "))) throw error;
        return pedir();
      });
    } catch (error) {
      if (error.name !== "TimeoutError") throw new Error(`${metodo} ${ruta.split("/").slice(3).join("/") || ruta}: ${error.cause?.message ?? error.message}`);
      this.mudos++;
      throw new SeColgo(`${this.motor} no contestó en ${tope / 1000} s: ${metodo} ${ruta.split("/").slice(3).join("/") || ruta}`);
    }
    this.mudos = 0;
    const { value } = await respuesta.json();
    if (!respuesta.ok) throw new Error(`${value?.error ?? respuesta.status}: ${String(value?.message ?? "").split("\n")[0].slice(0, 300)}`);
    return value;
  }

  // ---------- La página ----------

  eval(js, tope) {
    return this.pide("POST", `${this.sesion}/execute/sync`, { script: `return (${js})`, args: [] }, tope);
  }
  /** Corre en la página una función de pagina.mjs. */
  en(funcion, ...datos) {
    return this.eval(enPagina(funcion, ...datos));
  }
  vigila() {
    return this.en(vigila).catch(() => false);
  }
  async ir(direccion) {
    await this.pide("POST", `${this.sesion}/url`, { url: direccion }, 60_000);
    this.ultimo = Date.now();
    await this.vigila();
  }
  /** Segundos desde el último toque. */
  desde() {
    return (Date.now() - this.ultimo) / 1000;
  }

  /** Espera a que algo de la página sea verdad. */
  async espera(js, tope, que = js) {
    await this.hasta(() => this.eval(`!!(${js})`), tope, que);
  }
  async hasta(pregunta, tope, que) {
    const fin = Math.min(Date.now() + tope, this.limite);
    let ultimo;
    while (Date.now() < fin) {
      try {
        if (await pregunta()) return;
      } catch (error) {
        // Mientras cambia de página contesta mal un momento. Si no contesta nada, dos veces, se acabó.
        ultimo = error;
        if (error instanceof SeColgo && this.mudos > 1) throw error;
      }
      await dormir(50);
    }
    const seLee = await this.eval("location.pathname + ' ' + document.body.innerText", 8000).catch((error) => error.message);
    throw new Error(`no pasó en ${Math.round(tope / 1000)} s: ${que}.${ultimo ? ` Lo último: ${ultimo.message}.` : ""} Se lee: ${String(seLee).replace(/\s+/g, " ").slice(0, 400)}`);
  }

  // ---------- El dedo ----------

  gesto(nombre, datos) {
    return this.pide("POST", `${this.sesion}/execute/sync`, { script: `mobile: ${nombre}`, args: [datos] });
  }

  /** Toca dos puntos de la página propia y mira dónde dice que la tocaron: la diferencia es lo que ocupa la barra de arriba. */
  async calibra() {
    await this.pide("POST", `${this.sesion}/url`, { url: `http://127.0.0.1:${PUERTO_PROPIO}/` });
    await this.espera("window.tocada", 30_000, "la página propia");
    const [ancho, alto] = await this.eval("[innerWidth, innerHeight]");
    const puntos = [[0.3, 0.45], [0.7, 0.75]].map(([x, y]) => [Math.round(ancho * x), Math.round(alto * y)]);
    for (const [x, y] of puntos) await this.gesto("tap", { x, y });
    await this.espera("tocada.length > 1", 15_000, "que la página propia sienta los toques");
    const sentidos = await this.eval("tocada");
    this.corre = { x: puntos[0][0] - sentidos[0][0], y: puntos[0][1] - sentidos[0][1] };
    this.notas.push(`calibrado en ${ancho}x${alto}: se tocó ${JSON.stringify(puntos)}, se sintió ${JSON.stringify(sentidos)}; la página empieza en ${JSON.stringify(this.corre)}`);
  }

  /**
   * Toca en el medio de algo, como un dedo. No lo acerca salvo que se lo pidan: si hay que deslizar, eso se dice. `sale`: el toque
   * lleva a otra página o a otra pestaña, así que después no hay a quién preguntarle dónde cayó.
   */
  async toca(selector, { acerca = false, sale = false, tope = 20_000 } = {}) {
    let a;
    await this.hasta(async () => (a = await this.en(punto, selector, acerca)), tope, `que se pueda tocar ${selector}`);
    if (a.fuera && !acerca) throw new Error(`«${a.dice}» está fuera de la pantalla: hay que deslizar`);
    if (a.tapa) throw new Error(`algo tapa «${a.dice}»: ${a.tapa}`);
    const antes = Date.now();
    if (this.motor === "appium") {
      await this.gesto("tap", { x: a.x + this.corre.x, y: a.y + this.corre.y });
    } else {
      const cosa = await this.pide("POST", `${this.sesion}/element`, { using: "css selector", value: selector });
      await this.pide("POST", `${this.sesion}/element/${cosa[ELEMENTO]}/click`);
    }
    this.ultimo = Date.now();
    this.toques++;
    if (sale) return a;
    // El toque lo sintió la página: esa es la hora buena, y también dónde cayó de verdad
    const sentido = await this.eval("window.__vigia?.toques.at(-1) ?? null", 8000).catch(() => null);
    if (!sentido || sentido.t < antes - 1500) return a;
    this.ultimo = sentido.t;
    const [x, y] = [sentido.x - a.x, sentido.y - a.y];
    if (Math.hypot(x, y) > 8 && this.motor === "appium") {
      this.notas.push(`el toque en «${a.dice}» cayó corrido ${Math.round(x)},${Math.round(y)}`);
      this.corre = { x: this.corre.x - x, y: this.corre.y - y };
    }
    return a;
  }

  /** Desliza hacia arriba con el dedo, esa parte de la pantalla. */
  async desliza(cuanto = 0.6) {
    const [ancho, alto] = await this.eval("[innerWidth, innerHeight]");
    if (this.motor !== "appium") return void (await this.eval(`(scrollBy({ top: innerHeight * ${cuanto}, behavior: "instant" }), true)`));
    const x = Math.round(ancho * 0.5);
    const [desde, hasta] = [this.corre.y + alto * 0.82, this.corre.y + alto * (0.82 - cuanto)].map(Math.round);
    await this.gesto("dragFromToWithVelocity", { pressDuration: 0, holdDuration: 0.1, velocity: 1100, fromX: x, fromY: desde, toX: x, toY: hasta });
  }

  // ---------- Las pestañas ----------

  pestanas() {
    return this.pide("GET", `${this.sesion}/window/handles`);
  }
  mira(pestana) {
    return this.pide("POST", `${this.sesion}/window`, { handle: pestana });
  }

  /** La pestaña que abrió el último toque, ya con el foco. Null si no se abrió ninguna. */
  async nueva(antes, tope = 12_000) {
    const fin = Date.now() + tope;
    while (Date.now() < fin) {
      const otra = (await this.pestanas()).find((una) => !antes.includes(una));
      if (otra) {
        await this.mira(otra);
        await this.vigila();
        return otra;
      }
      await dormir(150);
    }
    return null;
  }

  /** Si la pestaña que se miraba se cerró sola. Queda mirando la que se ve. Devuelve en cuántos milisegundos, o null. */
  async seCerro(antes, tope = 8000) {
    const desde = Date.now();
    while (Date.now() - desde < tope) {
      const ahora = await this.pestanas();
      if (ahora.length < antes.length) {
        const cuanto = Date.now() - desde;
        await this.mira(ahora.at(-1));
        return cuanto;
      }
      await dormir(120);
    }
    return null;
  }

  // ---------- Lo que se ve ----------

  async foto(archivo) {
    await correr("xcrun", ["simctl", "io", this.udid, "screenshot", "--type=jpeg", `${this.carpeta}/${archivo}.jpg`], { timeout: 30_000 }).catch((error) => this.notas.push(`sin foto ${archivo}: ${error.message.split("\n")[0]}`));
  }

  /** Lo que hay en la pantalla según el teléfono, con las barras de Safari. Null con safaridriver, que solo ve la página. */
  async nativo() {
    if (this.motor !== "appium") return null;
    return this.gesto("source", { format: "xml" }).catch((error) => void this.notas.push(`árbol nativo: ${error.message}`));
  }

  /** Lo que Safari escribió en su consola desde la última vez. */
  async consola() {
    if (this.motor !== "appium") return [];
    const dichos = await this.pide("POST", `${this.sesion}/se/log`, { type: "safariConsole" }).catch((error) => void this.notas.push(`consola: ${error.message}`));
    return dichos ?? [];
  }
}
