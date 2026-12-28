// Lo que usan todas las escenas: las cuentas del movimiento, lo filmado, los celulares, las palabras y la luz que cambia.

export const clamp = (value, from = 0, to = 1) => Math.min(to, Math.max(from, value));
/** Qué parte del camino entre esos dos segundos ya pasó. */
export const part = (t, from, to) => (t <= from ? 0 : t >= to ? 1 : (t - from) / (to - from));
export const mix = (from, to, share) => from + (to - from) * share;
export const easeOut = (k) => 1 - (1 - k) ** 3;
export const easeIn = (k) => k ** 3;
export const easeBoth = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
/** Sale rápido, se pasa apenas y se queda quieto, como la aguja de una brújula. `k` puede pasar de uno. */
export const settle = (k) => (k <= 0 ? 0 : 1 - Math.exp(-6.5 * k) * Math.cos(8.5 * k));

/** Un valor que va pasando por varios: `path(t, [[0, 1], [2, 1.4, easeBoth]])`. Cada tramo lleva su curva. */
export function path(t, stops) {
  const next = stops.findIndex(([at]) => at > t);
  if (next === 0) return stops[0][1];
  if (next < 0) return stops.at(-1)[1];
  const [[from, before], [to, after, ease = easeBoth]] = [stops[next - 1], stops[next]];
  const share = ease((t - from) / (to - from));
  if (typeof before === "number") return mix(before, after, share);
  return Object.fromEntries(Object.keys(before).map((key) => [key, mix(before[key], after[key], share)]));
}

export function add(parent, tag, className = "", inside = "") {
  const element = document.createElement(tag);
  element.className = className;
  if (inside) element.innerHTML = inside;
  parent.append(element);
  return element;
}

/** Lo que falta que el navegador termine de abrir antes de sacarle la foto a este cuadro. */
const opening = [];
export const allOpen = () => Promise.all(opening.splice(0));

// ---------- Lo filmado ----------

/** Una toma: a qué hora de verdad fue cada momento, y cuánto se acelera un tramo. */
export class Take {
  constructor({ url, marks, facts, clock, reels }) {
    Object.assign(this, { url, marks, facts, clock, reels });
  }

  /** De la hora de las páginas a la de afuera: al filmar, su reloj va más despacio. */
  real(time) {
    const { real, shown, rate } = this.clock.findLast((turn) => turn.shown <= time) ?? this.clock[0];
    return real + (time - shown) / rate;
  }

  /** Cuántas veces más rápido se ve ese tramo de lo que fue de verdad. */
  speed(from, to, seconds) {
    return (this.real(to) - this.real(from)) / 1000 / seconds;
  }
}

/** Una película: el cuadro que se veía a cada hora. */
export class Reel {
  constructor(parent, take, name) {
    const { times, taps, pointer, view } = take.reels[name];
    Object.assign(this, { times, taps, pointer, view, folder: `${take.url}/${name}` });
    this.box = add(parent, "div", "reel");
    this.image = add(this.box, "img");
    this.image.decoding = "sync";
    this.touches = taps.map(() => add(this.box, "i", "touch"));
  }

  show(time) {
    const { times, image } = this;
    let [low, high] = [0, times.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (times[middle] <= time) low = middle;
      else high = middle - 1;
    }
    if (low !== this.shown) {
      this.shown = low;
      image.src = `${this.folder}/${low}.jpg`;
      opening.push(image.decode());
    }
  }

  /** La hora del primer cuadro que ya muestra lo que pasó a esa hora. */
  after(time) {
    return this.times.find((each) => each > time + 10) ?? this.times.at(-1);
  }

  /** El dedo: un círculo donde se tocó, que se abre y se va. */
  touch(time, isPhone = true) {
    this.taps.forEach(({ t, x, y }, i) => {
      const age = (time - t + 90) / 520;
      const { style } = this.touches[i];
      style.display = isPhone && age > 0 && age < 1 ? "block" : "none";
      style.transform = `translate(${x}px, ${y}px) scale(${mix(1.3, 0.72, easeOut(clamp(age * 3))) + 0.5 * easeOut(clamp(age * 1.4 - 0.4))})`;
      style.opacity = String(Math.min(1, age * 8, 2.2 * (1 - age)));
    });
  }
}

/** Un celular con su película. Se ubica por el centro de la pantalla y por lo que mide de alto. */
export class Phone {
  constructor(parent, take, name) {
    this.element = add(parent, "div", "phone");
    add(this.element, "i", "case");
    this.reel = new Reel(this.element, take, name);
  }

  /** `lean` lo inclina y `turn` lo gira de costado, en grados. */
  put({ x, y, height, lean = 0, turn = 0 }) {
    const scale = height / 844;
    this.element.style.transform = `translate(${x}px, ${y}px) perspective(2600px) rotateY(${turn}deg) rotate(${lean}deg) scale(${scale}) translate(-195px, -422px)`;
  }

  show(time) {
    this.reel.show(time);
    this.reel.touch(time);
  }
}

const ARROW = '<svg viewBox="0 0 24 24"><path d="M4 2 20 11.4 12.6 13.2 9.4 20.4Z" fill="#fff" stroke="#0f1c2e" stroke-width="1.6" stroke-linejoin="round"/></svg>';

/** Una página ancha, de borde a borde, con una cámara que se acerca. */
export class Screen {
  constructor(parent, take, name) {
    this.reel = new Reel(parent, take, name);
    const { width, height } = this.reel.view;
    Object.assign(this.reel.box.style, { left: "0", top: "0", width: `${width}px`, height: `${height}px`, transformOrigin: "0 0" });
    /** La página entera, sin acercarse. */
    this.whole = { x: width / 2, y: height / 2, zoom: 1 };
    this.arrow = add(this.reel.box, "i", "pointer", ARROW);
  }

  /** `x` e `y` son el punto de la página que queda en el medio; con `zoom` en uno, la página llena el cuadro. */
  look({ x, y, zoom }, frame) {
    const { width, height } = this.reel.view;
    const scale = Math.max(frame.width / width, frame.height / height) * zoom;
    // Nunca se sale de la página: en el borde, la cámara se queda.
    const across = clamp(frame.width / 2 - x * scale, frame.width - width * scale, 0);
    const down = clamp(frame.height / 2 - y * scale, frame.height - height * scale, 0);
    this.reel.box.style.transform = `translate(${across}px, ${down}px) scale(${scale})`;
    this.scale = scale;
    /** Dónde quedó en el cuadro un punto de la página. */
    this.onFrame = (point) => ({ x: across + point.x * scale, y: down + point.y * scale });
  }

  show(time) {
    const { reel, arrow } = this;
    reel.show(time);
    reel.touch(time, false);
    const at = reel.pointer.findLast((point) => point.t <= time);
    const pressed = reel.taps.some(({ t }) => time >= t && time < t + 150);
    arrow.style.display = at ? "" : "none";
    if (at) arrow.style.transform = `translate(${at.x - 8}px, ${at.y - 5}px) scale(${(pressed ? 0.8 : 1) * (1.15 / this.scale ** 0.4)})`;
  }
}

/** De un segundo de la escena a la hora de una toma: `[[0, 1000], [2, 3000]]`. Entre dos, parejo. */
export const cutting = (points) => (t) => path(t, points.map(([at, time]) => [at, time, (k) => k]));

// ---------- Lo que se lee ----------

/** El tamaño de esos renglones para que entren en ese ancho. Lo mismo no mide igual en los dos idiomas. */
export function fitted(lines, size, width) {
  const ruler = add(document.body, "p", "words");
  ruler.style.fontSize = `${size}px`;
  for (const line of lines) add(ruler, "span", "line").textContent = line.replaceAll("*", "");
  const natural = ruler.offsetWidth;
  ruler.remove();
  return natural > width ? (size * width) / natural : size;
}

/** Palabras grandes. Un renglón por texto; lo que va entre asteriscos lleva el color del acento. Con `width`, se achican para entrar. */
export class Words {
  constructor(parent, lines, { x, y, size: wanted, width = Infinity, color, accent, align = "left" }) {
    const size = fitted(lines, wanted, width);
    this.element = add(parent, "p", "words");
    this.words = lines.flatMap((line) => {
      const row = add(this.element, "span", "line");
      return line.split(" ").map((word) => add(add(row, "span", "word"), "b", "", word.replace(/^\*(.*)\*$/, "<em>$1</em>")));
    });
    Object.assign(this.element.style, { left: `${x}px`, top: `${y}px`, fontSize: `${size}px`, textAlign: align, ...(color ? { color } : {}) });
    if (align === "center") this.element.style.translate = "-50% 0";
    if (accent) this.element.style.setProperty("--accent", accent);
    this.draw(-1, 0, 0);
  }

  /** Suben de a una desde el segundo `from`, y en `to` se van para arriba. */
  draw(t, from, to = Infinity, every = 0.075) {
    this.words.forEach((word, i) => {
      const [rise, leave] = [settle(Math.max(0, t - from - i * every) / 0.62), easeIn(part(t, to + i * 0.03, to + 0.22 + i * 0.03))];
      word.style.transform = `translateY(${(1 - rise) * 118 - leave * 118}%) rotate(${(1 - clamp(rise)) * 9}deg)`;
    });
    this.element.style.visibility = t < from ? "hidden" : "";
  }
}

/** El cartel de lo que se acelera. Se escribe solo, con lo que de verdad se aceleró. */
export class Speed {
  constructor(parent, { x, y }) {
    this.element = add(parent, "div", "speed", '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 5v14l10-7zM12 5v14l10-7z"/></svg><span></span>');
    Object.assign(this.element.style, { left: `${x}px`, top: `${y}px` });
  }

  /** Menos de una vez y media no se nota, y no hace falta decirlo. */
  draw(t, from, to, times) {
    const isShown = times >= 1.5 && t >= from && t < to;
    this.element.style.visibility = isShown ? "" : "hidden";
    this.element.lastChild.textContent = `x${Math.round(times)}`;
    this.element.style.transform = `scale(${settle((t - from) / 0.4)})`;
  }
}

// ---------- La luz ----------

/** El cielo en aros de la app, con los colores que tenía la pantalla. `steps`: hasta dónde llega cada uno, en centésimas del alto. */
export const rings = (colors, { x, y, steps }) =>
  `radial-gradient(circle at ${x}px ${y}vh, ${colors.map((color, i) => `${color} ${i === 0 ? 0 : steps[i - 1] + 0.2}vh${i < steps.length ? ` ${steps[i]}vh` : ""}`).join(", ")})`;

/** Un color que tapa todo desde un punto, como en la app. */
export class Wave {
  constructor(parent, color = "") {
    this.element = add(parent, "div", "fill");
    this.element.style.background = color;
    this.grow(0, { x: 0, y: 0 });
  }

  grow(share, { x, y }) {
    const { clientWidth: width, clientHeight: height } = this.element;
    const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 4;
    this.element.style.visibility = share > 0 ? "" : "hidden";
    this.element.style.clipPath = share >= 1 ? "" : `circle(${share * reach}px at ${x}px ${y}px)`;
  }
}
