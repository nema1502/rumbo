// Un Chrome sin interfaz con varias ventanas a la vista, que se tocan con el dedo y se filman. No sabe nada de Rumbo.
//
// Filmar una página que se mueve sale a los saltos: la misma máquina hace de celular y de cámara. Por eso las páginas tienen un
// reloj que se puede atrasar (`slow`): todo lo que se mueve va cuatro veces más despacio, se filma cada cuadro, y al montar vuelve a
// su velocidad. Las horas que salen de acá son siempre las de ese reloj. La fecha no se toca: el QR y el servidor usan la de verdad.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findChrome, sleep } from "../browser.mjs";

/** Lo que se le pone a cada página antes de que cargue: sus relojes, y a qué paso arrancan. */
const clockAt = (start) => `(() => {
  const real = performance.now.bind(performance), frame = requestAnimationFrame.bind(window), later = setTimeout.bind(window), every = setInterval.bind(window);
  let rate = ${start}, from = 0, shown = 0;
  const at = (time) => shown + (time - from) * rate;
  performance.now = () => at(real());
  // Atrasadas las animaciones, la hora que Chrome le da a cada cuadro ya viene atrasada: se le pasa la nuestra, y así es una sola.
  window.requestAnimationFrame = (step) => frame(() => step(performance.now()));
  window.setTimeout = (run, ms = 0, ...args) => later(run, ms / rate, ...args);
  window.setInterval = (run, ms = 0, ...args) => every(run, ms / rate, ...args);
  window.__setRate = (next) => { const now = real(); shown = at(now); from = now; rate = next; };
  // El destello celeste que pone Android al tocar no es de la app, y tapa la pantalla.
  const quiet = new CSSStyleSheet();
  quiet.replaceSync(":root { -webkit-tap-highlight-color: transparent }");
  document.adoptedStyleSheets.push(quiet);
})()`;

/** El video lleva treinta cuadros por segundo: guardar uno cada menos de estas milésimas llena el disco y no se ve. */
const CLOSEST_FRAMES = 14;
/** Cada tanto Chrome deja de mandar cuadros sin avisar, aunque algo se siga moviendo. Pasado este rato sin ninguno se los vuelve a pedir. */
const STALLED_MS = 350;

const FLAGS = [
  "--headless=new",
  "--no-first-run",
  "--no-default-browser-check",
  "--mute-audio",
  "--hide-scrollbars",
  "--force-color-profile=srgb",
  "--ignore-gpu-blocklist",
  "--enable-gpu-rasterization",
  "--disable-extensions",
  "--disable-sync",
  "--disable-component-update",
  "--disable-background-networking",
  "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
  "--disable-features=Translate,MediaRouter,OptimizationHints,CalculateNativeWinOcclusion",
  ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
];

export class Chrome {
  /**
   * `density`: píxeles por punto. Va para todo Chrome y no por página: con la densidad emulada, lo filmado sale a la mitad.
   * @param {{ port: number, lang?: string, density?: number, flags?: string[] }} options
   */
  static async open({ port, lang = "en", density = 2, flags = [] }) {
    const busy = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(800) }).then(() => true, () => false);
    if (busy) throw new Error(`el puerto ${port} ya tiene un Chrome: elegí otro con --port`);
    const profile = mkdtempSync(join(tmpdir(), "rumbo-video-"));
    const args = [...FLAGS, ...flags, `--force-device-scale-factor=${density}`, `--lang=${lang === "es" ? "es-BO" : "en-US"}`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank"];
    const child = spawn(findChrome(), args, { stdio: "ignore" });
    const stop = () => child.kill();
    process.once("exit", stop);
    const gone = new Promise((done) => child.once("exit", done));
    for (let tries = 0; ; tries++) {
      const version = await fetch(`http://127.0.0.1:${port}/json/version`).then((response) => response.json(), () => null);
      if (version) {
        const socket = new WebSocket(version.webSocketDebuggerUrl);
        await new Promise((done, fail) => {
          socket.addEventListener("open", done);
          socket.addEventListener("error", fail);
        });
        return new Chrome(socket, { profile, stop, gone, density });
      }
      if (child.exitCode !== null || tries > 100) throw new Error("Chrome no arrancó");
      await sleep(200);
    }
  }

  constructor(socket, { profile, stop, gone, density }) {
    Object.assign(this, { socket, profile, stop, gone, density });
    this.sent = 0;
    this.waiting = new Map();
    this.pages = [];
    /** Cada vez que cambió el paso del reloj: qué hora era afuera, qué hora era en las páginas, y a qué paso siguió. */
    this.turns = [{ real: Date.now(), shown: 0, rate: 1 }];
    socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      const waiting = this.waiting.get(message.id);
      if (waiting) {
        this.waiting.delete(message.id);
        clearTimeout(waiting.timer);
        if (message.error) waiting.fail(new Error(`${waiting.method}: ${message.error.message}`));
        else waiting.done(message.result);
      } else if (message.method) {
        this.pages.find(({ session }) => session === message.sessionId)?.hear(message);
      }
    });
    socket.addEventListener("close", () => {
      for (const { fail, timer } of this.waiting.values()) {
        clearTimeout(timer);
        fail(new Error("se cerró Chrome"));
      }
      this.waiting.clear();
    });
  }

  send(method, params = {}, sessionId = undefined, ms = 60_000) {
    if (this.socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("se cerró Chrome"));
    const id = ++this.sent;
    this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(new Error(`${method}: sin respuesta en ${ms / 1000} s`));
      }, ms);
      this.waiting.set(id, { method, done, fail, timer });
    });
  }

  /** Qué hora era, en el reloj de las páginas, en ese instante de la máquina. */
  at(real) {
    const turn = this.turns.findLast((each) => each.real <= real) ?? this.turns[0];
    return turn.shown + (real - turn.real) * turn.rate;
  }

  now() {
    return this.at(Date.now());
  }

  /** Atrasa el reloj de todas las páginas: con 4, lo que se mueve va cuatro veces más despacio. Con 1 vuelve a andar normal. */
  slow(times) {
    // De a uno: dos cosas que se esperan a la vez pueden pedirlo juntas.
    this.turning = (this.turning ?? Promise.resolve()).then(async () => {
      if (this.turns.at(-1).rate === 1 / times) return;
      await Promise.all(this.pages.map((page) => page.setRate(1 / times)));
      const real = Date.now();
      this.turns.push({ real, shown: this.at(real), rate: 1 / times });
    });
    return this.turning;
  }

  /** Espera ese rato, en el reloj de las páginas. */
  async hold(ms) {
    const until = this.now() + ms;
    while (this.now() < until) await sleep(Math.min(40, (until - this.now()) / this.turns.at(-1).rate + 1));
  }

  /**
   * Una ventana propia, para que todas queden a la vista: en una pestaña tapada la página se detiene.
   * @param {string} name
   * @param {{ width: number, height: number, isPhone?: boolean }} view
   */
  async page(name, view) {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const page = new Page(this, { name, view, session: sessionId, target: targetId });
    this.pages.push(page);
    await page.prepare();
    return page;
  }

  async close() {
    process.removeListener("exit", this.stop);
    try {
      this.socket.close();
    } catch {
      /* ya estaba cerrado */
    }
    this.stop();
    await Promise.race([this.gone, sleep(5000)]);
    try {
      rmSync(this.profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    } catch {
      /* queda en la carpeta temporal */
    }
  }
}

/** Corre en la página. */
function boxOf(selector) {
  const box = document.querySelector(selector)?.getBoundingClientRect();
  return box && { x: box.x, y: box.y, width: box.width, height: box.height };
}

export class Page {
  constructor(chrome, { name, view, session, target }) {
    Object.assign(this, { chrome, name, view, session, target });
    this.errors = [];
    /** Los toques, y por dónde anduvo el puntero: para dibujarlos en el montaje. */
    this.taps = [];
    this.pointer = [];
    this.reel = null;
  }

  send(method, params, ms) {
    return this.chrome.send(method, params, this.session, ms);
  }

  async prepare() {
    const { width, height, isPhone = false } = this.view;
    await Promise.all([
      this.send("Runtime.enable"),
      this.send("Page.enable"),
      this.send("Network.enable"),
      this.send("Animation.enable"),
      this.send("Emulation.setFocusEmulationEnabled", { enabled: true }),
      this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: this.chrome.density, mobile: isPhone }),
      ...(isPhone ? [this.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })] : []),
    ]);
    await this.setRate(this.chrome.turns.at(-1).rate);
  }

  /** A qué paso va el reloj de esta página, y con cuál arranca la que se abra después en esta ventana. */
  async setRate(rate) {
    const before = this.clock;
    const [{ identifier }] = await Promise.all([
      this.send("Page.addScriptToEvaluateOnNewDocument", { source: clockAt(rate) }),
      ...(before ? [this.send("Page.removeScriptToEvaluateOnNewDocument", { identifier: before })] : []),
      this.send("Animation.setPlaybackRate", { playbackRate: rate }),
      this.eval(`window.__setRate?.(${rate})`),
    ]);
    this.clock = identifier;
  }

  hear({ method, params }) {
    if (method === "Runtime.exceptionThrown") this.errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Page.javascriptDialogOpening") void this.send("Page.handleJavaScriptDialog", { accept: true });
    if (method !== "Page.screencastFrame") return;
    void this.send("Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => {});
    const { reel } = this;
    this.lastFrame = Date.now();
    const time = Math.round(this.chrome.at(params.metadata.timestamp * 1000));
    if (!reel || time - (reel.times.at(-1) ?? -Infinity) < (reel.closest ?? CLOSEST_FRAMES)) return;
    writeFileSync(join(reel.folder, `${reel.times.length}.jpg`), Buffer.from(params.data, "base64"));
    reel.times.push(time);
  }

  async eval(expression) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(`${this.name}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  }

  /**
   * Corre esa función en la página, con esos datos. Los datos viajan aparte, y nunca escritos adentro del código: ahí, una comilla de más
   * lo cambiaría.
   */
  async call(run, ...data) {
    const { result: page } = await this.send("Runtime.evaluate", { expression: "globalThis" });
    const { result, exceptionDetails } = await this.send("Runtime.callFunctionOn", {
      functionDeclaration: String(run),
      objectId: page.objectId,
      arguments: data.map((value) => ({ value })),
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(`${this.name}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  }

  /** Espera a que eso sea verdad y devuelve cuánto vale. Si no pasa, falla y dice qué se veía. */
  async until(expression, what, ms = 30_000) {
    const start = Date.now();
    // Un elemento de la página no viaja: alcanza con saber que está.
    const asked = `(async () => { const value = await (${expression}); return value instanceof Node ? true : value; })()`;
    while (Date.now() - start < ms) {
      const value = await this.eval(asked).catch(() => null);
      if (value) return value;
      await sleep(40);
    }
    const seen = await this.eval("document.body.innerText").catch(() => "");
    throw new Error(`${this.name}: no pasó en ${ms / 1000} s: ${what}. Se veía: ${seen.replace(/\s+/g, " ").slice(0, 300)}`);
  }

  async go(url) {
    await this.send("Page.navigate", { url });
    await this.until(`document.readyState === "complete" && document.fonts.status === "loaded" && location.href !== "about:blank"`, `que cargue ${new URL(url).pathname}`, 60_000);
  }

  /** Le corta la señal a esos pedidos, y a los demás no. Con la lista vacía vuelve todo. */
  block(...urls) {
    return this.send("Network.setBlockedURLs", { urls });
  }

  /** Dónde está algo en la pantalla, en píxeles de la página. */
  box(selector) {
    return this.call(boxOf, selector);
  }

  /** Toca el medio de algo, como un dedo o como un ratón. Falla si está fuera de la pantalla o si otra cosa lo tapa. */
  async tap(selector, options) {
    const point = await this.until(
      `(() => {
        const target = document.querySelector(${JSON.stringify(selector)});
        if (!target || target.disabled) return null;
        const { x, y, width, height } = target.getBoundingClientRect();
        const [cx, cy] = [x + width / 2, y + height / 2], top = document.elementFromPoint(cx, cy);
        return width > 0 && top && (target.contains(top) || top.contains(target)) ? { x: cx, y: cy } : null;
      })()`,
      `que se pueda tocar ${selector}`,
    );
    await this.tapAt(point, options);
  }

  /** Con `release` en falso se aprieta y no se suelta: el botón se hunde y no llega a hacer nada. */
  async tapAt({ x, y }, { release = true } = {}) {
    if (this.view.isPhone) {
      this.taps.push({ t: this.chrome.now(), x, y });
      await this.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await sleep(60);
      if (release) await this.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      return;
    }
    await this.glide({ x, y });
    this.taps.push({ t: this.chrome.now(), x, y });
    await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await sleep(60);
    if (release) await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  }

  /**
   * Toca algo que se abre en otra pestaña, y se queda del otro lado. Sin interfaz Chrome no le avisa a esta página que la taparon, y hay
   * cosas que pasan justo al volver: se lo dice esto. Devuelve qué se abrió, y cómo cerrarlo y volver.
   */
  async leaveBy(selector, what) {
    await this.tap(selector);
    const tell = (expression) => this.eval(`(${expression}, void document.dispatchEvent(new Event("visibilitychange")))`);
    for (let tries = 0; tries < 100; tries++) {
      const { targetInfos } = await this.chrome.send("Target.getTargets");
      const other = targetInfos.find(({ openerId, type, url }) => openerId === this.target && type === "page" && url && url !== "about:blank");
      if (other) {
        await tell('Object.defineProperty(document, "hidden", { configurable: true, get: () => true })');
        const back = async () => {
          await this.chrome.send("Target.closeTarget", { targetId: other.targetId });
          await tell("delete document.hidden");
        };
        return { url: other.url, back };
      }
      await sleep(200);
    }
    throw new Error(`${this.name}: no se abrió ${what} en otra pestaña`);
  }

  /** Lleva el ratón hasta un punto, frenando al llegar. */
  async glide(to, ms = 600) {
    const from = this.pointer.at(-1) ?? { x: this.view.width * 0.62, y: this.view.height * 0.78 };
    if (from.x === to.x && from.y === to.y) return;
    const start = this.chrome.now();
    for (let share = 0; share < 1; ) {
      share = Math.min(1, (this.chrome.now() - start) / ms);
      const eased = 1 - (1 - share) ** 3;
      const [x, y] = [from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased];
      this.pointer.push({ t: this.chrome.now(), x, y });
      await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await sleep(16);
    }
  }

  /** Empieza a filmar: cada cuadro que la página dibuja queda en la carpeta, con su hora. */
  async film(folder) {
    mkdirSync(folder, { recursive: true });
    this.reel = { folder, times: [] };
    const ask = () => this.send("Page.startScreencast", { format: "jpeg", quality: 92, everyNthFrame: 1 });
    // Con el reloj atrasado, lo que se mueve solo con estilos se queda quieto si la página no pide cuadros: se los pide esto.
    await this.eval("window.__isFilmed = true; (function beat() { if (window.__isFilmed) requestAnimationFrame(beat); })()");
    await ask();
    this.lastFrame = Date.now();
    this.watch = setInterval(() => {
      if (Date.now() - this.lastFrame < STALLED_MS) return;
      this.lastFrame = Date.now();
      this.send("Page.stopScreencast").then(ask).catch(() => {});
    }, STALLED_MS / 2);
  }

  /** Deja de filmar y devuelve la hora de cada cuadro. */
  async cut() {
    const { reel } = this;
    clearInterval(this.watch);
    await this.eval("window.__isFilmed = false").catch(() => {});
    await this.send("Page.stopScreencast").catch(() => {});
    this.reel = null;
    return reel?.times ?? [];
  }

  /** Una foto. Puede ir con más densidad que los cuadros, para acercarse después. */
  async shot(path, density = this.chrome.density) {
    const { width, height } = this.view;
    const { data } = await this.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: density / this.chrome.density } });
    writeFileSync(path, Buffer.from(data, "base64"));
  }

  async close() {
    this.chrome.pages.splice(this.chrome.pages.indexOf(this), 1);
    await this.chrome.send("Target.closeTarget", { targetId: this.target }).catch(() => {});
  }
}
