// In English: composes the music of the video out of plain arithmetic, with no samples and no dependencies. It takes what the scenes
// say is seen and when, and lands every hit on its second.
//
// La música del video, hecha entera con cuentas: nada grabado y nada bajado. Por eso no hay licencia que mirar.
//
// Recibe lo que las escenas dicen que se ve y en qué segundo (sus `beats`, en stage/scenes.js), y cada golpe cae con lo suyo. Si una
// escena cambia, la música cambia con ella; y con los mismos segundos da siempre el mismo sonido, muestra por muestra. Sale en 48 kHz,
// estéreo, y al volumen que piden las plataformas (-16 LUFS).
//
// En orden: las herramientas, las notas, los instrumentos, la sala, la música escrita (MIX, SCENES, MELODY y HITS: ahí se la cambia),
// tocar y mezclar.
import { writeFileSync } from "node:fs";

const RATE = 48_000;
const TAU = Math.PI * 2;
/** Los golpes grandes del video caen cada medio segundo: a 120 por minuto, justo en un tiempo. El paso es un dieciseisavo. */
const step = 15 / 120;

// ---------- Herramientas ----------

const clamp = (value, from = 0, to = 1) => Math.min(to, Math.max(from, value));
const mix = (from, to, share) => from + (to - from) * share;
/** Una subida sin esquinas, de cero a uno. */
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k));
const decibels = (value) => 10 ** (value / 20);

/** Azar que siempre da lo mismo. */
function dice(seed) {
  let state = (seed * 2654435761) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let k = Math.imul(state ^ (state >>> 15), 1 | state);
    k = (k + Math.imul(k ^ (k >>> 7), 61 | k)) ^ k;
    return ((k ^ (k >>> 14)) >>> 0) / 4294967296;
  };
}

/** Guarda lo que ya se calculó: una nota se toca muchas veces. */
const remember = (make) => {
  const known = new Map();
  return (...given) => {
    const key = JSON.stringify(given);
    if (!known.has(key)) known.set(key, make(...given));
    return known.get(key);
  };
};

/** Lo deja con ese pico, y se asegura de que termine en cero. */
function finish(sound, peak = 1, fade = 0.012) {
  let top = 0;
  for (const value of sound) top = Math.max(top, Math.abs(value));
  const [scale, tail] = [peak / (top || 1), Math.min(sound.length, Math.round(fade * RATE))];
  for (let i = 0; i < sound.length; i++) sound[i] *= scale * (i > sound.length - tail ? ease((sound.length - i) / tail) : 1);
  return sound;
}

/** La transformada de Fourier, en el lugar. El largo es una potencia de dos. */
function fourier(re, im) {
  const size = re.length;
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  const [cos, sin] = [new Float64Array(size / 2), new Float64Array(size / 2)];
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((TAU * i) / size);
    sin[i] = Math.sin((TAU * i) / size);
  }
  for (let span = 2; span <= size; span *= 2) {
    const [half, stride] = [span / 2, size / span];
    for (let from = 0; from < size; from += span) {
      for (let k = 0; k < half; k++) {
        const a = from + k;
        const b = a + half;
        const real = re[b] * cos[k * stride] - im[b] * sin[k * stride];
        const imaginary = re[b] * sin[k * stride] + im[b] * cos[k * stride];
        re[b] = re[a] - real;
        im[b] = im[a] - imaginary;
        re[a] += real;
        im[a] += imaginary;
      }
    }
  }
}

/** Un filtro de segundo orden, de los de siempre. */
function biquad([b0, b1, b2, a1, a2], sound, out = sound) {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < sound.length; i++) {
    const x = sound[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

const turning = (freq, q) => [Math.cos((TAU * freq) / RATE), Math.sin((TAU * freq) / RATE) / (2 * q)];

function highpass(freq, q = Math.SQRT1_2) {
  const [cos, alpha] = turning(freq, q);
  return [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2, -2 * cos, 1 - alpha].map((value) => value / (1 + alpha));
}

function lowpass(freq, q = Math.SQRT1_2) {
  const [cos, alpha] = turning(freq, q);
  return [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, -2 * cos, 1 - alpha].map((value) => value / (1 + alpha));
}

/** Sube o baja, de a poco, todo lo que está de ahí para arriba. */
function shelf(freq, gain) {
  const [cos, alpha] = turning(freq, 0.6);
  const [a, root] = [decibels(gain / 2), 2 * Math.sqrt(decibels(gain / 2)) * alpha];
  const scale = a + 1 - (a - 1) * cos + root;
  return [a * (a + 1 + (a - 1) * cos + root), -2 * a * (a - 1 + (a + 1) * cos), a * (a + 1 + (a - 1) * cos - root), 2 * (a - 1 - (a + 1) * cos), a + 1 - (a - 1) * cos - root].map((value) => value / scale);
}

// ---------- Las notas ----------

/** Re mayor en afinación justa: las notas de un acorde guardan proporciones enteras entre sí, y por eso no baten. */
const SCALE = [1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 15 / 8];
const RE = 146.832;
/** Una nota por su grado: 1 es el re de abajo, 5 el la, 8 el re del medio, 15 el de arriba. */
const note = (degree) => RE * 2 ** Math.floor((degree - 1) / 7) * SCALE[(((degree - 1) % 7) + 7) % 7];
/** Los grados sin cuarta ni séptima: en cualquier orden suenan bien. */
const FIVE = [8, 9, 10, 12, 13, 15, 16, 17, 19, 20, 22, 23, 24, 26, 27, 29];

/** Cada acorde: su bajo, sus tres notas y, si lleva, una cuarta que le da color. El abierto no tiene tercera: no dice si es alegre o triste. */
const CHORDS = {
  open: { root: 73.416, notes: [1, 5, 9] },
  I: { root: 73.416, notes: [1, 3, 5, 9] },
  home: { root: 73.416, notes: [1, 3, 5, 8] },
  IV: { root: 97.888, notes: [4, 6, 8, 12] },
  V: { root: 110.124, notes: [5, 7, 9, 12] },
  sus: { root: 110.124, notes: [5, 8, 9, 12] },
  vi: { root: 61.18, notes: [6, 8, 10, 12] },
};

/**
 * Las notas de un acorde metidas en ese registro, de grave a aguda: así, de un acorde al otro, cada voz se mueve lo menos posible. La
 * de color va solo arriba: grave y pegada a otra, ensucia.
 */
const voiced = remember((chord, low, high) => {
  const inside = new Set();
  const { notes } = CHORDS[chord];
  const plain = notes.slice(0, 3).map((degree) => degree % 7);
  for (const degree of notes) {
    let freq = note(degree);
    while (freq >= low * 2) freq /= 2;
    while (freq < low) freq *= 2;
    for (; freq < high; freq *= 2) if (freq > 260 || plain.includes(degree % 7)) inside.add(Number(freq.toFixed(4)));
  }
  return [...inside].sort((a, b) => a - b);
});

// ---------- Los instrumentos ----------

/** Algo que se golpea y suena con sus modos: cada uno con su altura, su fuerza y lo que tarda en apagarse. */
function struck(freq, modes, seconds, attack) {
  const sound = new Float32Array(Math.round(seconds * RATE));
  for (const [ratio, level, ring] of modes) {
    const turn = (TAU * freq * ratio) / RATE;
    if (turn > 2) continue;
    const keep = 10 ** (-3 / (ring * RATE));
    const [a, b] = [2 * keep * Math.cos(turn), keep * keep];
    let before = 0;
    let now = keep * Math.sin(turn);
    for (let i = 1; i < sound.length; i++) {
      sound[i] += level * now;
      const next = a * now - b * before;
      before = now;
      now = next;
    }
  }
  const rise = Math.round(attack * RATE);
  for (let i = 0; i < rise; i++) sound[i] *= ease(i / rise);
  return sound;
}

/** Un soplido corto y oscuro: el fieltro que toca la madera. */
function felt(sound, { level, cut, seconds, seed }) {
  const random = dice(seed);
  const open = 1 - Math.exp((-TAU * cut) / RATE);
  let [one, two] = [0, 0];
  for (let i = 0; i < Math.min(sound.length, seconds * RATE * 5); i++) {
    one += (random() * 2 - 1 - one) * open;
    two += (one - two) * open;
    sound[i] += two * level * ease(i / (0.0015 * RATE)) * Math.exp(-i / (seconds * RATE));
  }
  return sound;
}

/** Una marimba con baqueta blanda: el pulso. */
const marimba = remember((freq, hard, turn) => {
  const longer = (320 / freq) ** 0.6;
  const modes = [[1, 1, 0.7 * longer], [2, 0.12, 0.4 * longer], [3.98, 0.38 * hard, 0.3 * longer], [9.7, 0.09 * hard, 0.07 * longer]];
  return finish(felt(struck(freq, modes, 1.05 * longer, 0.003), { level: 0.6 * hard, cut: 1300, seconds: 0.006, seed: 11 + turn }));
});

/** Un vibráfono con baqueta de lana: las monedas. */
const vibraphone = remember((freq, ring = 1) => {
  const longer = (700 / freq) ** 0.4 * ring;
  const sound = struck(freq, [[1, 1, 2.3 * longer], [2, 0.12, 1.1 * longer], [3.99, 0.22, 0.7 * longer], [10.2, 0.03, 0.12]], 2.5 * longer, 0.0028);
  // El motor, que lo hace respirar
  for (let i = 0; i < sound.length; i++) sound[i] *= 1 - 0.16 * ease(i / RATE / 0.5) * (0.5 - 0.5 * Math.cos((TAU * 4.6 * i) / RATE));
  return finish(sound);
});

/** Lo mismo, al revés: crece y se corta. Es algo que se junta. */
const backwards = remember((freq, seconds) => {
  const sound = vibraphone(freq).slice(0, Math.round(seconds * RATE)).reverse();
  for (let i = 0; i < sound.length; i++) sound[i] *= ease(i / sound.length) ** 1.5;
  return finish(sound, 1, 0.006);
});

/** Un palito contra una tablilla: cada persona que falta. */
const tap = remember((freq) => finish(felt(struck(freq, [[1, 1, 0.1], [2.72, 0.42, 0.05], [5.1, 0.16, 0.025]], 0.2, 0.0014), { level: 0.9, cut: 2400, seconds: 0.003, seed: Math.round(freq) })));

/** Un golpe seco en una caja de madera, con cuerpo: el no. Lo del medio es lo que llega a un celular. */
const knock = remember((freq, seed) =>
  finish(felt(struck(freq, [[1, 0.9, 0.15], [1.53, 0.8, 0.12], [2.42, 1, 0.11], [3.71, 0.8, 0.08], [5.2, 0.45, 0.05], [7.3, 0.2, 0.025], [0.5, 0.45, 0.17]], 0.4, 0.0012), { level: 2.2, cut: 2800, seconds: 0.004, seed })),
);

/** Una campana de oro, con la tercera mayor adentro para que no pelee con el acorde: la medalla. */
const bell = remember((freq) =>
  finish(felt(struck(freq, [[0.5, 0.55, 2.6], [1, 1, 2.4], [1.25, 0.34, 1.7], [1.5, 0.4, 1.5], [2, 0.62, 1.3], [2.52, 0.3, 0.8], [3.01, 0.34, 0.6], [4.02, 0.26, 0.42], [5.43, 0.16, 0.22]], 2.8, 0.0014), { level: 1.4, cut: 3200, seconds: 0.004, seed: 41 })),
);

/** Un golpe en el pecho: el corazón del pulso. Lleva algo de medios para que se note en un parlante chico. `fall`: en cuánto se apaga. */
const heartbeat = remember((fall = 0.11) => {
  const sound = struck(196, [[1, 0.36, 0.1], [1.6, 0.17, 0.06]], fall * 4.5, 0.003);
  let phase = 0;
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE;
    phase += (TAU * (50 + 74 * Math.exp(-t / 0.032))) / RATE;
    sound[i] += (Math.sin(phase) + 0.24 * Math.sin(2 * phase) * Math.exp(-t / 0.06)) * Math.exp(-t / fall) * ease(t / 0.004);
  }
  return finish(felt(sound, { level: 0.7, cut: 900, seconds: 0.006, seed: 5 }), 1, fall / 2);
});

/** Semillas en la mano: el paso corto. */
const seeds = remember((turn) => {
  const random = dice(700 + turn);
  const sound = new Float32Array(Math.round(0.15 * RATE));
  for (let i = 0; i < sound.length; i++) sound[i] = (random() * 2 - 1) * ease(i / (0.009 * RATE)) * Math.exp(-i / (0.021 * RATE));
  return finish(biquad(lowpass(8600), biquad(highpass(3900), sound)));
});

/** Mucha gente aplaudiendo una vez: ninguna mano suena igual ni llega justo a la vez. */
const claps = remember((turn) => {
  const random = dice(400 + turn);
  const [L, R] = [new Float32Array(Math.round(0.2 * RATE)), new Float32Array(Math.round(0.2 * RATE))];
  for (let hand = 0; hand < 11; hand++) {
    const [late, freq, side, level] = [hand ? random() * 0.02 : 0, mix(850, 2100, random()), random(), hand ? mix(0.4, 0.8, random()) : 1];
    const g = Math.tan((Math.PI * freq) / RATE);
    let [one, two] = [0, 0];
    for (let i = 0, at = Math.round(late * RATE); at < L.length; i++, at++) {
      const band = (one + g * (random() * 2 - 1 - two)) / (1 + g * (g + 0.9));
      const low = two + g * band;
      one = 2 * band - one;
      two = 2 * low - two;
      const value = band * level * ease(i / (0.0012 * RATE)) * (Math.exp(-i / (0.0065 * RATE)) + 0.12 * Math.exp(-i / (0.03 * RATE)));
      L[at] += value * (1 - side);
      R[at] += value * side;
    }
  }
  return { L: finish(L), R: finish(R) };
});

/** Un bajo redondo. Los armónicos de arriba son los que se oyen en un celular. `fades`: en cuánto se va solo. */
const bass = remember((freq, seconds, fades = 60) => {
  const sound = new Float32Array(Math.round((seconds + 0.09) * RATE));
  [1, 0.55, 0.34, 0.17, 0.07].forEach((level, n) => {
    for (let i = 0; i < sound.length; i++) sound[i] += level * Math.sin((TAU * freq * (n + 1) * i) / RATE) * (n ? Math.exp(-i / (0.45 * RATE)) : 1);
  });
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE;
    sound[i] *= ease(t / 0.01) * (0.5 + 0.5 * Math.exp(-t / 0.2)) * Math.exp(-t / fades) * ease((seconds + 0.09 - t) / 0.09);
  }
  return finish(sound, 1, 0.004);
});

/**
 * Una cuerda pulsada: la vuelta que da la onda en la cuerda, con lo que pierde en cada una. `damp` apaga los agudos, `ring` es lo que
 * tarda en callarse y `point`, dónde se la pulsa. El arpa va suelta, y la cuerda tapada con la palma lleva la marcha.
 */
const string = remember((freq, { seconds, ring, damp, soft, point, turn }) => {
  const sound = new Float32Array(Math.round(seconds * RATE));
  const angle = (TAU * freq) / RATE;
  const lag = Math.atan2(damp * Math.sin(angle), 1 - damp * Math.cos(angle)) / angle;
  const loss = (1 - damp) / Math.sqrt(1 - 2 * damp * Math.cos(angle) + damp * damp);
  const period = RATE / freq;
  const whole = Math.floor(period - lag - 0.2);
  const rest = period - lag - whole;
  const c = (1 - rest) / (1 + rest);
  const keep = Math.min(0.9999, 10 ** (-3 / (ring * freq)) / loss);
  // Se la pulsa de a poco, en unas milésimas: así no hace clic
  const random = dice(31 + turn);
  const burst = Math.round(period * Math.max(2, Math.round(0.0042 * freq)));
  const pulse = new Float64Array(burst);
  for (let n = 1; n * freq < 10_000 && n < 48; n++) {
    const level = (Math.sin(n * Math.PI * point) / n ** soft) * mix(0.85, 1.15, random());
    const phase = random() * 2.6;
    for (let i = 0; i < burst; i++) pulse[i] += level * Math.sin(angle * n * i + phase) * (0.5 - 0.5 * Math.cos((TAU * i) / burst));
  }
  const loop = new Float64Array(whole);
  let [low, before, after] = [0, 0, 0];
  for (let i = 0, at = 0; i < sound.length; i++) {
    low = (1 - damp) * loop[at] + damp * low;
    const back = c * low + before - c * after;
    before = low;
    after = back;
    loop[at] = (i < burst ? pulse[i] : 0) + keep * back;
    sound[i] = loop[at];
    at = at + 1 === whole ? 0 : at + 1;
  }
  return finish(sound, 1, 0.05);
});
const harp = (freq, turn = 0) => string(freq, { seconds: 2.4, ring: clamp(900 / freq, 0.9, 3), damp: 0.22, soft: 1.55, point: 0.29, turn: turn % 3 });
const palm = (freq, turn = 0) => string(freq, { seconds: 0.36, ring: 0.28, damp: 0.46, soft: 1.4, point: 0.21, turn: turn % 4 });

/** Una nube tan angosta crece y se apaga sola, al azar. Esto la empareja: `share` es cuánto, de cero a uno. */
function steady(sound, share) {
  const [size, half] = [sound.length, Math.round(0.06 * RATE)];
  let power = Float64Array.from(sound, (value) => value * value);
  for (let turn = 0; turn < 2; turn++) {
    const smooth = new Float64Array(size);
    let sum = 0;
    for (let i = -half; i <= half; i++) sum += power[(i + size) % size];
    for (let i = 0; i < size; i++) {
      smooth[i] = sum / (2 * half + 1);
      sum += power[(i + half + 1) % size] - power[(i - half + size) % size];
    }
    power = smooth;
  }
  return sound.map((value, i) => value * Math.max(power[i], 1e-3) ** (-share / 2));
}

/**
 * Muchas voces cantando la misma nota: cada armónico es una nube angosta de frecuencias con fases al azar. No hay dos instantes
 * iguales, y vuelve a empezar sin que se note. Sale en dos canales, con la misma fuerza media.
 */
function cloud(freq, { levelOf, cents, size, seed, even }) {
  const [re, im, power] = [new Float64Array(size), new Float64Array(size), new Float64Array(size / 2)];
  const [random, bin] = [dice(seed), RATE / size];
  for (let n = 1; n * freq < 14_000; n++) {
    // De cuatro mil para arriba se va perdiendo, como en una sala
    const level = levelOf(n, n * freq) / (1 + ((n * freq) / 5200) ** 4);
    const center = (n * freq) / bin;
    const spread = Math.max(0.6, (center * (2 ** (cents / 1200) - 1)) / 2);
    for (let k = Math.max(1, Math.floor(center - 4 * spread)); k < center + 4 * spread && k < size / 2; k++) power[k] += (level * level * Math.exp(-(((k - center) / spread) ** 2))) / spread;
  }
  for (let k = 1; k < size / 2; k++) {
    if (power[k] < 1e-13) continue;
    const [level, left, right] = [Math.sqrt(power[k]), random() * TAU, random() * TAU];
    const [a, b, c, d] = [level * Math.cos(left), level * Math.sin(left), level * Math.cos(right), level * Math.sin(right)];
    re[k] = a - d;
    im[k] = b + c;
    re[size - k] = a + d;
    im[size - k] = c - b;
  }
  fourier(re, im);
  const [L, R] = [re, im].map((side) => {
    const loud = Math.sqrt(side.reduce((sum, value) => sum + value * value, 0) / size);
    return steady(Float32Array.from(side, (value) => value / loud), even);
  });
  return { L, R };
}

/** El coro, con la boca casi cerrada y con la boca abierta: es lo que abre el amanecer. */
const VOWELS = {
  closed: { tilt: 1.5, body: 0.3, mouth: [[350, 130, 1], [800, 190, 0.34], [2300, 420, 0.03]] },
  open: { tilt: 1, body: 0.16, mouth: [[640, 200, 1], [1100, 250, 0.75], [2650, 520, 0.24], [3500, 600, 0.12]] },
};
const choir = remember((freq, vowel) => {
  const { tilt, body, mouth } = VOWELS[vowel];
  const levelOf = (n, at) => n ** -tilt * (body + mouth.reduce((sum, [center, width, level]) => sum + level / (1 + ((at - center) / width) ** 2), 0));
  return cloud(freq, { levelOf, cents: 32, size: 2 ** 18, seed: Math.round(freq * 10) + (vowel === "open" ? 1 : 0), even: 0.75 });
});

/** El soplo de la zampoña: el aire también toma la altura del tubo. */
const breath = remember((freq) => cloud(freq, { levelOf: (n) => (n < 9 ? 1 / n ** 0.5 : 0.14), cents: 210, size: 2 ** 17, seed: Math.round(freq) + 1, even: 0.5 }).L);

/** Una zampoña: un tubo tapado suena casi solo con sus armónicos impares. Al empezar habla un instante en el tercero. */
const panpipe = remember((freq, seconds) => {
  const [air, sound] = [breath(freq), new Float32Array(Math.round((seconds + 0.16) * RATE))];
  let turn = 0;
  for (let i = 0; i < sound.length; i++) {
    const t = i / RATE;
    const vibrato = Math.sin(TAU * 5.1 * t) * ease((t - 0.3) / 0.5);
    turn += (TAU * freq * 2 ** ((-38 * Math.exp(-t / 0.03) + 6 * vibrato) / 1200)) / RATE;
    const third = 0.19 + 0.45 * Math.exp(-t / 0.035);
    const tube = Math.sin(turn) + 0.07 * Math.sin(2 * turn + 1) + third * Math.sin(3 * turn + 2) + 0.025 * Math.sin(4 * turn) + 0.06 * Math.sin(5 * turn + 1) + 0.016 * Math.sin(7 * turn);
    const sung = 1.35 * ease(t / 0.055) * (1 + 0.1 * vibrato) * tube;
    const blown = ease(t / 0.012) * (0.17 + 0.55 * Math.exp(-t / 0.05)) * air[i % air.length];
    // En una nota larga el aire se va acabando
    sound[i] = (sung + blown) * (1 - 0.45 * ease((t - 0.7) / 1.3)) * ease((seconds + 0.16 - t) / 0.16);
  }
  return finish(sound);
});

/** Aire que se mueve: ruido por una ventana que sube o baja. `peak` es en qué parte del camino está más fuerte. */
const wind = remember((seconds, { from, to, q, peak, rise = 0, seed }) => {
  const sides = [seed, seed + 1].map((each) => {
    const random = dice(each);
    const sound = new Float32Array(Math.round(seconds * RATE));
    let [one, two] = [0, 0];
    for (let i = 0; i < sound.length; i++) {
      const k = i / sound.length;
      const g = Math.tan((Math.PI * from * (to / from) ** ease(k)) / RATE);
      const band = (one + g * (random() * 2 - 1 - two)) / (1 + g * (g + 1 / q));
      const low = two + g * band;
      one = 2 * band - one;
      two = 2 * low - two;
      sound[i] = (band / q) * (k < peak ? mix(rise, 1, ease(k / peak)) * ease(i / RATE / 0.02) : ease((1 - k) / (1 - peak)));
    }
    return sound;
  });
  const top = Math.max(...sides.map((side) => side.reduce((most, value) => Math.max(most, Math.abs(value)), 0)));
  const [L, R] = sides.map((side) => side.map((value) => value / top));
  return { L, R };
});

// ---------- La sala ----------

const LINES = [1117, 1283, 1447, 1613, 1783, 1949, 2113, 2281, 2447, 2617, 2789, 2953, 3119, 3301, 3463, 3637];
const WALLS = [[229, 173, 613, 449], [241, 181, 593, 467]];

/** Una sala propia: dieciséis ecos que se mezclan entre sí hasta que no se distingue ninguno. `ring`: lo que tarda en callarse. */
function reverberate([left, right], { ring, bright, before, size = 1 }) {
  const lines = LINES.map((length) => new Float64Array(Math.round(length * size) + 16));
  const keep = LINES.map((length) => 10 ** ((-3 * length * size) / (ring * RATE)));
  const open = 1 - Math.exp((-TAU * bright) / RATE);
  const [low, at, now] = [new Float64Array(16), new Int32Array(16), new Float64Array(16)];
  const walls = WALLS.map((sizes) => sizes.map((length) => ({ held: new Float64Array(Math.round(length * size)), at: 0 })));
  const wait = Math.round(before * RATE);
  const out = [new Float32Array(left.length), new Float32Array(left.length)];
  const enter = (value, side) => {
    for (const wall of walls[side]) {
      const old = wall.held[wall.at];
      const next = value + 0.62 * old;
      wall.held[wall.at] = next;
      wall.at = wall.at + 1 === wall.held.length ? 0 : wall.at + 1;
      value = old - 0.62 * next;
    }
    return value;
  };
  for (let i = 0; i < left.length; i++) {
    const inLeft = i < wait ? 0 : enter(left[i - wait], 0);
    const inRight = i < wait ? 0 : enter(right[i - wait], 1);
    for (let l = 0; l < 16; l++) {
      const line = lines[l];
      let value;
      if (l < 6) {
        // Estos se mueven apenas: sin eso, la sala suena a lata
        const spot = at[l] + 8 + 6 * Math.sin((TAU * (0.31 + 0.13 * l) * i) / RATE + l);
        const whole = Math.floor(spot);
        value = mix(line[whole % line.length], line[(whole + 1) % line.length], spot - whole);
      } else value = line[(at[l] + 8) % line.length];
      low[l] += (value - low[l]) * open;
      now[l] = low[l] * keep[l];
    }
    let [sumLeft, sumRight] = [0, 0];
    for (let l = 0; l < 16; l += 4) {
      sumLeft += now[l] - now[l + 2];
      sumRight += now[l + 1] - now[l + 3];
    }
    out[0][i] = sumLeft;
    out[1][i] = sumRight;
    for (let half = 1; half < 16; half *= 2) {
      for (let from = 0; from < 16; from += half * 2) {
        for (let l = from; l < from + half; l++) {
          const one = now[l];
          const two = now[l + half];
          now[l] = one + two;
          now[l + half] = one - two;
        }
      }
    }
    for (let l = 0; l < 16; l++) {
      lines[l][at[l]] = now[l] * 0.25 + (l % 2 ? inRight : inLeft) * (l % 4 < 2 ? 1 : -1);
      at[l] = at[l] + 1 === lines[l].length ? 0 : at[l] + 1;
    }
  }
  return out;
}

/** Con cuánta fuerza contesta una sala: se la golpea una vez y se mide. */
const answerOf = remember((room) => {
  const hit = [new Float32Array(RATE * 3), new Float32Array(RATE * 3)];
  hit[0][0] = hit[1][0] = 1;
  return Math.sqrt(reverberate(hit, room)[0].reduce((sum, value) => sum + value * value, 0));
});

const HALL = { ring: 1.9, bright: 5600, before: 0.018 };
/** El no queda en un cuarto chico, y después, nada. */
const CLOSET = { ring: 0.28, bright: 3800, before: 0.004, size: 0.32 };

// ---------- La música, escrita ----------

/** Cuánto suena cada capa, en decibeles. Es la mesa de mezcla. */
const MIX = { pulse: -9.5, palm: -10.5, bass: -13.3, heart: -11.5, seeds: -19.5, claps: -18, harp: -16.8, choir: -38.5, panpipe: -17, chime: -14, tap: -12, knock: -3, wind: -27 };

/**
 * Cómo suena cada parte, desde que empieza: una escena entera, o desde un momento suyo (`escena/tipo`, y `#2` si es la segunda vez que
 * pasa). `chords`: sus acordes y cuántos dieciseisavos dura cada uno. Después, cuánto hay de cada capa al empezar y al terminar; `light`
 * es cuánto abre la boca el coro, `pattern`, el dibujo del pulso, y `sings`, qué tan fuerte canta la zampoña. Con `turns`, a cada vez le
 * toca el acorde que sigue. Lo que no se nombra, calla.
 */
const SCENES = {
  // De día, contento: el pulso arranca con la primera persona. Faltan catorce, y se hace de noche
  problem: { chords: [["I", 12]], pulse: [0.75, 0.85], palm: [0.2, 0.4], heart: [0.6, 0.65], bass: [0.5, 0.5], seeds: [0.2, 0.4], choir: [0.45, 0.6], light: [0.3, 0.5] },
  "problem/hit": { chords: [["vi", 8]], pulse: [0.6, 0.45], heart: [0.5, 0.5], bass: [0.4, 0.3], choir: [0.6, 0.5], light: [0.1, 0] },
  "problem/dark": { chords: [["IV", 16]], pulse: [0.45, 0.35], heart: [0.5, 0.35], bass: [0.3, 0.2], choir: [0.5, 0.85], light: [0, 0.15] },
  // La aguja: el logo suena por primera vez, y queda abierto
  intro: { chords: [["sus", 8]], choir: [0.2, 0.7], light: [0, 0.35] },
  "intro/hit": { chords: [["open", 16]], pulse: [0, 0.7], heart: [0.5, 0.6], choir: [0.9, 0.6], light: [0.5, 0.2], harp: [0, 0.3] },
  // Se arma la isla: cada lugar suma algo
  build: { chords: [["sus", 4]], pulse: [0.85, 0.9], palm: [0.6, 0.7], heart: [0.6, 0.6], choir: [0.6, 0.65], light: [0.15, 0.25], seeds: [0.1, 0.3] },
  "build/tap": { chords: [["I", 8], ["IV", 8], ["vi", 8]], pattern: "rising", pulse: [0.7, 0.9], palm: [0.3, 0.8], bass: [0.6, 0.85], heart: [0.7, 0.95], seeds: [0.2, 0.75], harp: [0, 0.55], choir: [0.55, 0.8], light: [0.2, 0.5] },
  "build/dice": { chords: [["IV", 4], ["vi", 4], ["V", 8]], turns: true, pulse: [0.9, 0.95], palm: [0.8, 0.9], bass: [0.85, 0.9], heart: [0.95, 1], seeds: [0.75, 0.9], harp: [0.5, 0.6], choir: [0.8, 0.9], light: [0.5, 0.65] },
  "build/tap#2": { chords: [["sus", 4]], pulse: [0.6, 0.7], seeds: [0.7, 1], choir: [0.7, 1], light: [0.4, 0.7] },
  // De noche, casi nada. Verde, y amanece
  gate: { chords: [["vi", 12]], pattern: "sparse", pulse: [0.9, 1.05], palm: [0.6, 1], heart: [0.65, 0.7], bass: [0.4, 0.4], choir: [0.6, 0.9], light: [0, 0.2] },
  "gate/green": { chords: [["I", 12]], pulse: [0.8, 0.9], palm: [0.5, 0.8], bass: [0.85, 0.9], heart: [0.8, 0.95], seeds: [0.4, 0.8], harp: [0.2, 0.55], choir: [0.85, 0.95], light: [0.5, 0.75] },
  "gate/dawn": { chords: [["IV", 16], ["I", 16], ["sus", 4]], pulse: [0.95, 1], palm: [0.85, 1], bass: [1, 1], heart: [1, 1], seeds: [0.8, 1], harp: [0.8, 0.95], choir: [1.05, 1.05], light: [0.9, 1] },
  again: { chords: [["sus", 4]], pulse: [0.9, 0.9], palm: [0.8, 0.8], bass: [0.8, 0.8], heart: [0.9, 0.9], seeds: [0.7, 0.7], choir: [0.9, 0.7], light: [0.7, 0.4] },
  // El último acorde pide volver a casa, y el no lo corta. Recién el logo le contesta
  "again/amber": { chords: [["sus", 8], ["V", 8]], pulse: [0.6, 0.95], palm: [0.5, 1.1], heart: [0.5, 0.7], bass: [0.4, 0.4], seeds: [0, 0.8], choir: [0.5, 1.1], light: [0, 0.35] },
  // Vuelve de a poco, con la moneda en el medio
  sponsor: { chords: [["IV", 8], ["sus", 8]], pulse: [0.85, 0.9], palm: [0.35, 0.6], bass: [0.45, 0.6], heart: [0.5, 0.65], seeds: [0, 0.3], harp: [0.15, 0.35], choir: [0.55, 0.7], light: [0.2, 0.4] },
  "sponsor/coin": { chords: [["I", 8]], pulse: [0.75, 0.8], palm: [0.35, 0.5], bass: [0.65, 0.7], heart: [0.65, 0.7], seeds: [0.3, 0.4], harp: [0.35, 0.45], choir: [0.75, 0.85], light: [0.45, 0.55] },
  "sponsor/gold": { chords: [["IV", 8], ["V", 8], ["I", 8]], pulse: [0.85, 0.9], palm: [0.6, 0.75], bass: [0.85, 0.9], heart: [0.85, 0.9], seeds: [0.5, 0.75], harp: [0.5, 0.7], choir: [0.95, 1], light: [0.65, 0.8] },
  "sponsor/night": { chords: [["vi", 12], ["IV", 8]], pulse: [0.6, 0.55], heart: [0.55, 0.5], bass: [0.4, 0.4], choir: [0.8, 0.75], light: [0.1, 0.45], harp: [0, 0.2] },
  // En secreto: bajito, y el farol se lleva todo para arriba
  vote: { chords: [["vi", 16], ["IV", 16], ["sus", 8]], pattern: "sparse", sings: 0.4, pulse: [0.6, 0.75], palm: [0.2, 0.45], heart: [0.5, 0.6], bass: [0.35, 0.4], choir: [0.65, 0.95], light: [0, 0.3] },
  "vote/lantern": { chords: [["I", 12], ["IV", 12]], pulse: [0, 0.3], bass: [0.35, 0.35], harp: [0.3, 0.55], choir: [1.3, 1.35], light: [0.75, 1] },
  // La credencial se enciende, y todo se va callando: el acorde queda pidiendo. La medalla le contesta
  badge: { chords: [["sus", 32]], pattern: "sparse", pulse: [0.4, 0.25], heart: [0.45, 0.45], choir: [0.75, 0.16], light: [0.2, 0] },
  "badge/strike": { chords: [["I", 16]], pulse: [0.5, 0.75], bass: [0.6, 0.6], heart: [0.5, 0.75], harp: [0.3, 0.5], choir: [1.5, 1.05], light: [1, 0.7] },
  "badge/opens": { chords: [["IV", 8], ["sus", 4]], pulse: [0.85, 0.95], palm: [0.6, 0.9], bass: [0.8, 0.9], heart: [0.8, 0.95], seeds: [0.3, 0.7], harp: [0.5, 0.75], choir: [1.15, 1.2], light: [0.75, 0.95] },
  // El día entero otra vez: todo junto
  wall: { chords: [["I", 8], ["V", 8]], pulse: [0.9, 0.95], palm: [0.75, 0.9], bass: [0.95, 1], heart: [0.95, 1], seeds: [0.6, 0.8], harp: [0.6, 0.8], choir: [0.95, 1], light: [0.6, 0.8] },
  "wall/rush": { chords: [["vi", 8], ["IV", 8]], pattern: "rising", claps: [0.8, 1], pulse: [1, 1.05], palm: [1, 1.2], bass: [1, 1.05], heart: [1, 1], seeds: [0.8, 1.1], harp: [0.8, 1], choir: [1, 1.1], light: [0.75, 0.9] },
  "wall/columns": { chords: [["I", 8], ["V", 8]], pattern: "rising", claps: [1, 1.1], pulse: [1.05, 1.1], palm: [1.2, 1.3], bass: [1.05, 1.1], heart: [1, 1], seeds: [1.1, 1.3], harp: [1, 1.15], choir: [1.2, 1.4], light: [0.85, 1] },
  "wall/hit": { chords: [["IV", 20]], pulse: [1, 0.5], palm: [1, 0.3], bass: [1, 0.6], heart: [1, 0.5], seeds: [1, 0.2], harp: [1, 0.3], choir: [1.2, 0.6], light: [1, 0.4] },
  // La terminal: el pulso solo, apretado
  race: { chords: [["vi", 12], ["sus", 12]], pattern: "tight", pulse: [0.65, 0.9], palm: [0.8, 1.1], heart: [0.55, 0.7], bass: [0.4, 0.55], seeds: [0.3, 0.8], choir: [0.2, 0.7], light: [0, 0.2] },
  "race/green": { chords: [["I", 8], ["IV", 8], ["sus", 4]], pulse: [0.75, 0.9], palm: [0.5, 0.9], heart: [0.7, 0.95], bass: [0.65, 0.8], seeds: [0.2, 0.8], choir: [0.8, 1.1], light: [0.45, 0.6], harp: [0.3, 0.6] },
  // La aguja otra vez, y ahora sí cierra
  end: { chords: [["sus", 8]], choir: [0.4, 1.1], light: [0.1, 0.7] },
  "end/hit": { chords: [["home", 64]], choir: [1.9, 0.35], light: [0.9, 0.3] },
};
/** Antes de estos golpes la marcha contiene la respiración: cuánto, en segundos. Así caen más limpios. */
const HUSH = { "gate/green": 0.26, "sponsor/coin": 0.3, "badge/strike": 0.8, "wall/space": 0.2 };
/** Estos golpes ya traen su acorde: la marcha no lo repite encima. */
const FULL = new Set(["intro/hit", "gate/green", "gate/dawn", "sponsor/coin", "sponsor/gold", "badge/strike", "badge/opens", "wall/space", "wall/hit"]);
/** Donde se corta todo. */
const CUTS = "again/no";

/**
 * Lo que canta la zampoña en cada parte: [dieciseisavo, grado, cuántos dura]. La frase del nombre es la, re, mi, fa sostenido: al
 * principio quedan dos notas en el aire, en el amanecer se la oye entera, y con el logo cierra.
 */
const MELODY = {
  "intro/hit": [[4, 12, 1.8], [6, 15, 7]],
  "gate/dawn": [[4, 12, 3.6], [8, 15, 3.6], [12, 16, 3.6], [16, 17, 7.4], [24, 16, 3.6], [28, 15, 3.6], [32, 16, 3.8]],
  "sponsor/gold": [[0, 15, 3.6], [4, 20, 3.6], [8, 19, 5.5], [14, 16, 1.8], [16, 17, 7]],
  vote: [[0, 13, 7], [16, 12, 7]],
  "badge/strike": [[4, 15, 1.8], [6, 17, 5]],
  "badge/opens": [[0, 20, 5.5], [6, 19, 1.8], [8, 16, 3.8]],
  wall: [[0, 17, 5.5], [6, 19, 1.8], [8, 16, 5.5], [14, 14, 1.8]],
  "wall/rush": [[0, 15, 3.6], [4, 17, 3.6], [8, 20, 5.5], [14, 19, 1.8]],
  "wall/columns": [[0, 19, 5.5], [6, 17, 1.8], [8, 16, 3.6], [12, 19, 3.6]],
  "wall/hit": [[0, 20, 7.6], [8, 19, 9]],
};

/** Lo que suena justo cuando se ve. Recibe la hora, qué número de su clase es (desde cero) y cuántos hay en esa escena. */
const HITS = {
  // ---------- El problema
  "problem/crowd": (t) => pops([8, 9, 10, 12, 13, 15, 16, 17, 19, 20, 22], t, 0.6, 0.045),
  "problem/number": (t) => strum("I", t, 0.5, { low: 440 }),
  "problem/hit"(t) {
    beat(t, 0.8);
    pluck(note(6), t, 0.7);
  },
  // Cada persona que falta es un toque de madera, y cada uno un poco más abajo
  wood: (t, i, count) => lay("tap", tap(note([24, 23, 22, 20, 19, 17, 16, 15, 13, 12, 10, 9, 8, 6][Math.floor((i * 14) / count)])), t, { gain: mix(0.8, 1, i / count), pan: i % 2 ? 0.32 : -0.32, send: 0.14 }),
  "problem/dark"(t) {
    beat(t, 0.7);
    pluck(note(4), t, 0.6);
    lay("wind", wind(0.8, { from: 2600, to: 260, q: 0.8, peak: 0.12, seed: 21 }), t, { gain: 0.6, send: 0.5 });
  },
  // Cada moneda, un poco más arriba
  "problem/coin"(t, i, count) {
    const freq = note(FIVE[Math.floor((i * 14) / count)]);
    const isLast = i === count - 1;
    lay("chime", vibraphone(freq, isLast ? 0.9 : 0.24), t, { gain: isLast ? 0.62 : mix(0.4, 0.5, i / count), pan: i % 2 ? 0.34 : -0.34, send: 0.3 });
    lay("palm", palm(freq, i), t, { gain: 0.6, pan: i % 2 ? 0.34 : -0.34, send: 0.2 });
  },
  gather(t) {
    const length = nextCut(t) - t;
    lay("wind", wind(length, { from: 420, to: 5200, q: 0.8, peak: 0.93, seed: 23 }), t, { gain: 1.5, send: 0.2 });
    voiced("sus", 440, 1500).forEach((freq, i) => lay("chime", backwards(freq, length), t, { gain: 0.34, pan: i % 2 ? 0.4 : -0.4, send: 0.2 }));
  },
  // ---------- La aguja, que gira y frena
  needle(t) {
    const length = nextOf("hit", t) - t;
    const turns = 12;
    for (let i = 0; i < turns; i++) lay("palm", palm(note(i % 2 ? 19 : 15), i), t + length * (i / turns) ** 1.5, { gain: i ? mix(0.45, 0.85, i / turns) : 0.8, pan: 0.6 * Math.sin(i * 1.25), send: 0.3 });
    lay("wind", wind(length, { from: 320, to: 2600, q: 0.9, peak: 0.86, rise: 0.15, seed: 25 }), t, { gain: 1.1, send: 0.3 });
  },
  "intro/hit"(t) {
    beat(t, 1.1);
    lay("bass", bass(73.416, 1.9, 0.7), t, { gain: 1, send: 0.1 });
    strum("open", t, 0.95, { every: 0.02 });
    chord("open", t, 0.55);
    lay("chime", vibraphone(note(15)), t, { gain: 0.5, send: 0.5 });
  },
  island: (t) => run([10, 12, 15, 17, 19, 22], t, 0.6, 0.05),
  thud(t) {
    beat(t, 0.5);
    lay("pulse", marimba(note(8), 1.1, 1), t, { gain: 0.8, send: 0.3 });
  },
  // ---------- Armar
  "build/tap"(t, i) {
    beat(t, 0.9);
    if (i === 0) return strum("I", t, 0.8, { low: 290 });
    lay("pulse", marimba(note(12), 1.2, 0), t, { gain: 0.9, send: 0.2 });
    lay("wind", wind(nextCut(t) - t, { from: 420, to: 4200, q: 0.8, peak: 0.94, rise: 0.1, seed: 27 }), t, { gain: 1.5, send: 0.25 });
  },
  // El primer lugar cae en su momento, y los demás, uno por corchea hasta la primera tirada
  places(t) {
    const until = nextOf("dice", t);
    const falls = [t];
    for (let at = Math.ceil((t + 0.2) / (2 * step)) * 2 * step; at < until - 0.05; at += 2 * step) falls.push(at);
    falls.forEach((at, i) => {
      const freq = note(FIVE[Math.min(i, FIVE.length - 1)]);
      lay("pulse", marimba(freq, 1.3, i % 3), at, { gain: 0.95, pan: i % 2 ? 0.34 : -0.34, send: 0.3 });
      pluck(freq * 2, at, 0.45);
    });
  },
  dice(t, i) {
    beat(t, 0.8);
    voiced(["IV", "vi", "V"][i % 3], 580 + 60 * i, 1700).forEach((freq, n) => pluck(freq, t + n * 0.03, 0.62));
    lay("chime", vibraphone(note([20, 22, 23][i % 3])), t, { gain: 0.42, pan: 0.2, send: 0.5 });
  },
  // ---------- La puerta
  "gate/night": (t) => beat(t, 0.9),
  "gate/green"(t) {
    beat(t, 1);
    strum("I", t, 0.8);
    chord("I", t, 0.55);
    lay("chime", vibraphone(note(17)), t, { gain: 0.6, pan: 0.15, send: 0.5 });
  },
  dawn(t) {
    beat(t, 1);
    strum("IV", t, 0.66, { high: 500 });
    chord("IV", t, 0.52);
    run([15, 16, 17, 19, 20, 22, 23, 24], t + step, 0.6, step / 2);
    lay("wind", wind(2, { from: 420, to: 3600, q: 0.7, peak: 0.4, rise: 0.15, seed: 51 }), t, { gain: 1, send: 0.5 });
  },
  bridge(t) {
    lay("pulse", marimba(note(17), 1.3, 0), t, { gain: 0.9, send: 0.3 });
    run([24, 22, 20, 19, 17, 15], t, 0.85, 0.035);
  },
  step(t) {
    lay("pulse", marimba(note(10), 1.3, 1), t, { gain: 1.2, send: 0.3 });
    lay("chime", vibraphone(note(17)), t, { gain: 1, send: 0.5 });
  },
  "gate/number"(t) {
    [19, 22].forEach((degree, i) => lay("chime", vibraphone(note(degree)), t, { gain: i ? 0.7 : 1, pan: i ? -0.2 : 0.2, send: 0.5 }));
    strum("I", t, 0.8, { low: 580, high: 1500, every: 0.01 });
  },
  // ---------- Una sola vez
  "again/amber"(t) {
    beat(t, 0.85);
    lay("knock", knock(392, 9), t, { gain: 0.36, send: 0.3 });
    strum("sus", t, 0.55, { high: 450 });
    const [until, pull] = [nextCut(t), 8 * step];
    lay("wind", wind(pull, { from: 380, to: 4600, q: 0.8, peak: 0.97, seed: 29 }), until - pull, { gain: 1.5, send: 0.1 });
    voiced("V", 440, 1300).forEach((freq, i) => lay("chime", backwards(freq, pull), until - pull, { gain: 0.42, pan: i % 2 ? 0.4 : -0.4, send: 0.1 }));
  },
  // Un sello: madera pesada, con un golpe de pecho abajo, y nada más
  no(t) {
    lay("heart", heartbeat(0.045), t, { gain: 1, send: 0 });
    lay("knock", knock(220, 3), t, { gain: 1.1, send: 0.4 });
  },
  // ---------- El auspicio
  "sponsor/coin"(t) {
    beat(t, 0.8);
    [[0, 22, 1], [0.085, 24, 0.72]].forEach(([after, degree, gain]) => echoed((at, share, pan) => lay("chime", vibraphone(note(degree)), at, { gain: share, pan, send: 0.5 }), t + after, gain, after ? 0.3 : -0.12));
    strum("I", t, 0.8, { low: 290 });
  },
  gold(t) {
    beat(t, 1);
    strum("IV", t, 0.7);
    chord("IV", t, 0.48);
    lay("wind", wind(1.1, { from: 500, to: 3000, q: 0.7, peak: 0.3, rise: 0.2, seed: 31 }), t, { gain: 0.8, send: 0.5 });
  },
  "sponsor/crowd"(t) {
    pops([12, 10, 11, 12, 13, 15, 17, 18, 19, 20, 22, 24], t, 1, 0.045);
    pluck(note(15), t, 0.8);
  },
  "sponsor/number"(t) {
    lay("chime", vibraphone(note(19)), t, { gain: 0.8, pan: 0.15, send: 0.5 });
    strum(chordAt(t), t, 0.95, { low: 580, high: 1500 });
  },
  "sponsor/night"(t) {
    beat(t, 0.8);
    lay("wind", wind(1.1, { from: 2200, to: 260, q: 0.8, peak: 0.12, seed: 33 }), t, { gain: 0.6, send: 0.5 });
  },
  lights(t, i) {
    const freq = note([15, 16, 17, 19, 20, 22][i % 6]);
    lay("chime", vibraphone(freq), t, { gain: 0.5, pan: mix(-0.4, 0.4, (i % 6) / 5), send: 0.5 });
    pluck(freq, t, 0.4);
  },
  // ---------- El voto
  dusk(t) {
    beat(t, 0.7);
    strum("vi", t, 0.7, { high: 500, every: 0.03 });
  },
  "vote/tap"(t, i) {
    lay("pulse", marimba(note(i ? 13 : 15), 1.1, i), t, { gain: 1, pan: i ? -0.2 : 0.2, send: 0.35 });
    pluck(note(i ? 20 : 22), t, 0.5);
    if (i === 0) return;
    lay("wind", wind(0.6, { from: 2600, to: 800, q: 0.8, peak: 0.25, seed: 61 }), t, { gain: 0.5, send: 0.4 });
    run([15, 17, 20, 22], t + 6 * step, 0.4, step * 2);
  },
  // El celular sella el voto: cada vez más arriba, hasta que el farol se suelta
  wait(t) {
    const until = nextOf("lantern", t);
    const ticks = [t];
    for (let at = Math.ceil((t + 0.06) / step) * step; at < until - 0.02; at += step) ticks.push(at);
    ticks.forEach((at, i) => lay("palm", palm(note(FIVE[Math.min(i + 3, FIVE.length - 1)]), i), at, { gain: mix(0.7, 1.3, i / ticks.length), pan: 0.5 * Math.sin(i * 1.4), send: 0.3 }));
    lay("wind", wind(until - t, { from: 300, to: 2400, q: 0.9, peak: 0.9, rise: 0.05, seed: 63 }), t, { gain: 0.9, send: 0.4 });
  },
  lantern(t) {
    const until = nextCut(t);
    lay("wind", wind(Math.min(3, until - t), { from: 330, to: 3200, q: 1, peak: 0.36, rise: 0.45, seed: 71 }), t, { gain: 1.35, send: 0.6 });
    strum("I", t, 0.75, { high: 900, every: 0.045 });
    [[0, 12, 0.46], [4, 15, 0.46], [8, 17, 0.46], [12, 19, 1.35]].forEach(([after, degree, length], i) => blow(degree, t + after * step, Math.min(length, until - t - after * step), mix(0.75, 1, i / 3), i % 2 ? 0.32 : -0.32));
    // Los otros faroles, lejos
    [24, 26, 22, 27, 24].forEach((degree, i) => t + (5 + i * 4) * step < until && lay("chime", vibraphone(note(degree)), t + (5 + i * 4) * step, { gain: 0.2, pan: i % 2 ? 0.5 : -0.5, send: 0.9 }));
  },
  // ---------- La medalla
  // Un eco de cuando la puerta dijo que sí
  "badge/door"(t) {
    beat(t, 0.7);
    [12, 17].forEach((degree, i) => lay("chime", vibraphone(note(degree)), t, { gain: i ? 0.42 : 0.3, pan: -0.25, send: 0.3 }));
  },
  // Las lámparas se prenden de a una, y se callan. Lo que cae viene creciendo desde lejos, y justo antes del golpe no hay nada
  ignite(t) {
    const strikes = nextOf("strike", t);
    beat(t, 0.6);
    [12, 15, 17, 20].forEach((degree, i) => lay("chime", vibraphone(note(degree), 0.24), t + (i * step) / 2, { gain: mix(0.3, 0.16, i / 3), pan: i % 2 ? 0.4 : -0.4, send: 0.35 }));
    const [pull, still] = [0.62, 0.09];
    lay("wind", wind(pull, { from: 260, to: 3800, q: 0.9, peak: 0.95, seed: 81 }), strikes - still - pull, { gain: 1.25, send: 0.05 });
    voiced("sus", 290, 900).forEach((freq, i) => lay("chime", backwards(freq, pull), strikes - still - pull, { gain: 0.26, pan: i % 2 ? 0.4 : -0.4, send: 0.05 }));
  },
  strike(t) {
    beat(t, 1.05);
    lay("bass", bass(73.416, 1.5, 0.6), t, { gain: 0.95, send: 0.1 });
    lay("knock", knock(196, 13), t, { gain: 0.42, send: 0.3 });
    strum("I", t, 0.86, { every: 0.014 });
    chord("I", t, 0.44);
    lay("chime", bell(note(8)), t, { gain: 0.95, send: 0.6 });
    lay("chime", vibraphone(note(17)), t, { gain: 0.5, pan: 0.2, send: 0.6 });
    // El polvo de oro
    run([29, 27, 26, 24, 23, 22, 20, 19], t + step, 0.4, step / 2);
  },
  opens(t) {
    beat(t, 0.9);
    strum("IV", t, 0.8);
    chord("IV", t, 0.45);
    lay("chime", vibraphone(note(20)), t, { gain: 0.6, pan: 0.15, send: 0.5 });
    lay("wind", wind(1, { from: 420, to: 2800, q: 0.7, peak: 0.3, rise: 0.2, seed: 85 }), t, { gain: 0.8, send: 0.5 });
  },
  // ---------- El día entero
  space(t) {
    beat(t, 1);
    strum("I", t, 0.8);
    chord("I", t, 0.5);
  },
  rush: (t) => run([12, 13, 15, 16, 17, 19, 20, 22], t, 0.6, step / 2),
  columns: (t) => run([12, 15, 17, 15, 17, 19, 17, 19, 22], t, 0.6, step / 2),
  "wall/hit"(t) {
    beat(t, 1);
    strum("IV", t, 0.78, { high: 1600 });
    chord("IV", t, 0.5);
    lay("chime", vibraphone(note(20)), t, { gain: 0.8, pan: -0.15, send: 0.6 });
    run([19, 20, 22, 23, 24, 26], t + 2 * step, 0.42, step);
  },
  // ---------- La terminal
  keys(t) {
    const every = (sectionAt(t).from + 4 * step - t) / 9;
    for (let i = 0; i < 9; i++) lay("palm", palm(note([22, 19, 20, 22, 17, 19, 22, 20, 24][i]), i), t + i * every, { gain: 0.8, pan: mix(-0.3, 0.3, i / 8), send: 0.12 });
  },
  "race/amber": (t) => lay("knock", knock(330, 7), t, { gain: 0.55, pan: -0.35, send: 0.3 }),
  "race/green"(t) {
    beat(t, 0.8);
    strum("I", t, 0.85, { low: 290 });
    lay("chime", vibraphone(note(17)), t, { gain: 0.45, pan: 0.3, send: 0.5 });
  },
  // ---------- El logo
  "end/hit"(t) {
    beat(t, 1.3);
    lay("bass", bass(73.416, 3.4, 1.1), t, { gain: 1.2, send: 0.1 });
    strum("home", t, 1.1, { every: 0.02 });
    chord("home", t, 0.6);
    lay("chime", vibraphone(note(15)), t, { gain: 0.6, send: 0.5 });
  },
  logo: (t) => sing(12, t, 2 * step),
  "end/text": (t, i) => (i === 0 ? [[0, 15, 2], [2, 16, 2]].forEach(([after, degree, length]) => sing(degree, t + after * step, length * step)) : sing(17, t, 1.8)),
  rest(t) {
    pluck(note(22), t, 0.5);
    pluck(note(26), t + 2 * step, 0.34);
    pluck(note(29), t + 4 * step, 0.24);
  },
};

// ---------- Tocar ----------

/** Lo de esta vuelta: se llena con la lista de cada video. */
let seconds, moments, sections, parts, harmony, hearts, turns, silent;

/** Lee la lista y arma las partes: cada una dura hasta que empieza la que sigue. */
function read({ cuts, beats, ...given }) {
  seconds = given.seconds;
  const seen = {};
  moments = beats.map(({ t, scene, kind }) => {
    const name = `${scene}/${kind}`;
    seen[name] = (seen[name] ?? 0) + 1;
    return { t, scene, kind, name, turn: seen[name] - 1 };
  });
  moments.forEach((moment) => Object.assign(moment, { count: seen[moment.name], play: HITS[moment.name] ?? HITS[moment.kind] }));
  sections = [
    ...cuts.map(({ scene, from }) => ({ key: scene, from, turn: 0 })),
    ...moments.map(({ name, t, turn }) => ({ key: turn && SCENES[`${name}#${turn + 1}`] ? `${name}#${turn + 1}` : name, from: t, turn })).filter(({ key, turn }) => key === CUTS || (SCENES[key] && (turn === 0 || key.includes("#") || SCENES[key].turns))),
  ].sort((a, b) => a.from - b.from);
  const mute = [...new Set(moments.filter(({ play, kind }) => !play && kind !== "text").map(({ name }) => name))];
  if (mute.length > 0) throw new Error(`esto se ve y no suena: ${mute.join(", ")}. Se agrega en HITS, en music.mjs`);
  const strange = sections.filter(({ key }) => !SCENES[key] && key !== CUTS);
  if (strange.length > 0) throw new Error(`no sé cómo suena ${strange.map(({ key }) => key).join(", ")}: falta en SCENES, en music.mjs`);
  sections.forEach((section, i) => (section.to = sections[i + 1]?.from ?? seconds));
  [hearts, turns] = [[], 0];

  // Los tramos con su propia sala. Después del corte queda el golpe solo y silencio, y lo que sigue entra desde un poco antes
  parts = [];
  let from = 0;
  for (const cut of sections.filter(({ key }) => key === CUTS)) {
    const back = Math.max(cut.from + 0.5, cut.to - step);
    parts.push({ from, to: cut.from, room: HALL }, { from: cut.from, to: back, room: CLOSET });
    from = back;
  }
  parts.push({ from, to: seconds, room: HALL });
  for (const part of parts) {
    const length = Math.round((part.to + SPILL) * RATE) - Math.round(part.from * RATE);
    part.dry = [new Float32Array(length), new Float32Array(length)];
    part.send = [new Float32Array(length), new Float32Array(length)];
  }
}
/** Lo que le sobra a cada tramo para apagarse sin hacer clic. */
const SPILL = 0.02;

const sectionAt = (t) => sections.findLast(({ from }) => from <= t + 0.001);
const chordAt = (t) => harmony.findLast(({ from }) => from <= t + 0.001).chord;
const nextCut = (t) => sections.find(({ from }) => from > t + 0.001)?.from ?? seconds;
const nextOf = (kind, t) => moments.find((moment) => moment.kind === kind && moment.t > t)?.t ?? nextCut(t);

/** Pone un sonido en su lugar. `send`: cuánto va a la sala. */
function lay(layer, sound, t, { gain = 1, pan = 0, send = 0.25 } = {}) {
  if (gain <= 0.001 || t < 0 || t >= seconds || silent.has(layer)) return;
  const part = parts.findLast(({ from }) => from <= t + 1e-6);
  const start = Math.round(t * RATE) - Math.round(part.from * RATE);
  const level = gain * decibels(MIX[layer]) * (sound.L ? Math.SQRT2 : 1);
  const turn = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  [Math.cos(turn), Math.sin(turn)].forEach((share, side) => {
    const from = sound.L ? [sound.L, sound.R][side] : sound;
    const [dry, wet, loud, echo] = [part.dry[side], part.send[side], level * share, level * share * send];
    for (let i = 0, at = start; i < from.length && at < dry.length; i++, at++) {
      dry[at] += from[i] * loud;
      wet[at] += from[i] * echo;
    }
  });
}

const beat = (t, gain) => {
  hearts.push({ t, gain });
  lay("heart", heartbeat(), t, { gain, send: 0.1 });
};
const pluck = (freq, t, gain) => lay("harp", harp(freq, turns++), t, { gain, pan: clamp(Math.log2(freq / 520) * 0.36, -0.6, 0.6), send: 0.34 });
/** Un acorde rasgueado: la primera nota cae justo, y las demás la siguen. */
const strum = (name, t, gain, { low = 146, high = 1200, every = 0.016 } = {}) => voiced(name, low, high).forEach((freq, i, all) => pluck(freq, t + i * every, gain * mix(1, 0.62, i / all.length)));
/** Un acorde de marimbas, casi junto. */
const chord = (name, t, gain) => voiced(name, 290, 760).forEach((freq, i) => lay("pulse", marimba(freq, 1.2, i % 3), t + i * 0.012, { gain, pan: i % 2 ? 0.35 : -0.35, send: 0.3 }));
const run = (degrees, t, gain, every) => degrees.forEach((degree, i) => pluck(note(degree), t + i * every, gain * mix(0.85, 1, i / degrees.length)));
/** Gente que aparece saltando: la primera se oye, y las demás la siguen de a montones. */
const pops = (degrees, t, gain, every) => degrees.forEach((degree, i) => lay("pulse", marimba(note(degree), 1.2, i % 3), t + i * every, { gain: gain * (i ? 0.62 : 1), pan: 0.55 * Math.sin(i * 2.1), send: 0.28 }));
/** Entre dos que se turnan las notas, uno de cada lado: así se toca la zampoña. */
const blow = (degree, t, length, gain, pan) => lay("panpipe", panpipe(note(degree), Number(length.toFixed(3))), t, { gain, pan, send: 0.5 });
/** Lo mismo, dos veces más, lejos y del otro lado. */
const echoed = (play, t, gain, pan) => [[0, 1, pan], [3, 0.32, -pan], [6, 0.13, pan]].forEach(([after, share, side]) => play(t + after * step, gain * share, side));
/** Una nota del nombre: la zampoña, el vibráfono y el arpa juntos. */
const sing = (degree, t, length) => {
  blow(degree, t, length, 1, degree % 2 ? 0.25 : -0.25);
  lay("chime", vibraphone(note(degree)), t, { gain: 0.75, pan: degree % 2 ? -0.18 : 0.18, send: 0.5 });
  pluck(note(degree) / 2, t, 0.5);
};

/** El dibujo del pulso, una corchea por lugar: qué voz del acorde y cuánta fuerza. Donde no hay nada, respira. */
const PATTERNS = {
  usual: [[0, 1], [2, 0.55], [1, 0.74], [2, 0.5], [3, 0.88], [2, 0.55], [1, 0.72], [2, 0.52]],
  sparse: [[0, 1], null, [2, 0.6], [1, 0.45], [3, 0.8], null, [2, 0.6], null],
  tight: [[0, 1], [0, 0.6], [2, 0.8], [0, 0.55], [0, 0.95], [0, 0.6], [3, 0.8], [2, 0.6]],
  rising: [[0, 1], [1, 0.62], [2, 0.76], [3, 0.6], [1, 0.9], [2, 0.62], [3, 0.8], [2, 0.6]],
};
const SEEDS = [0.55, 0.28, 0.95, 0.42];
/** El corazón: firme cuando todo anda, y con su eco, como un pecho, cuando está tranquilo. */
const FIRM = [1, 0, 0, 0, 0.72, 0, 0, 0, 0.94, 0, 0, 0, 0.72, 0, 0.3, 0];
const CALM = [1, 0, 0, 0.45, 0, 0, 0, 0, 0.9, 0, 0, 0.4, 0, 0, 0, 0];
const BASS = { 0: [5, 1], 6: [2, 0.75], 8: [5, 0.95], 14: [2, 0.7] };

/** Cuánto hay de esa capa en ese momento de esa parte. */
const levelAt = (layer, { key, from, to }, t) => {
  const range = SCENES[key][layer];
  return range ? mix(range[0], range[1], clamp((t - from) / (to - from))) : 0;
};

/** Los acordes, con su hora. */
function harmonize() {
  harmony = [];
  for (const section of sections.filter(({ key }) => key !== CUTS)) {
    const { chords, turns: byTurn } = SCENES[section.key];
    let from = section.from;
    for (const [chord, length] of byTurn ? [chords[section.turn % chords.length]] : chords) {
      if (from > section.to - step) break;
      harmony.push({ chord, from, to: Math.min(section.to, from + length * step), section });
      from += length * step;
    }
    harmony.at(-1).to = section.to;
  }
}

/** La marcha: lo que sigue sonando entre un golpe y el otro. */
function march() {
  const sway = dice(77);
  const struckAt = new Set(moments.filter(({ play }) => play).map(({ t }) => t.toFixed(3)));
  const full = new Set(moments.filter(({ name }) => FULL.has(name)).map(({ t }) => t.toFixed(3)));
  const loose = moments.filter(({ play, count, t }) => play && count < 10 && Math.abs(t / step - Math.round(t / step)) > 0.02);
  const human = () => mix(0.93, 1.05, sway());
  for (const { chord, from, to, section } of harmony) {
    const level = (layer, t) => levelAt(layer, section, t);
    for (let i = Math.round((from - section.from) / step); section.from + i * step < to - 0.01; i++) {
      const spot = section.from + i * step;
      const isHit = struckAt.has(spot.toFixed(3));
      const t = isHit ? spot : spot + (sway() - 0.5) * 0.006;
      const bar = i % 16;
      // Si un golpe suelto cae pegado a este tiempo, lo liviano le deja el lugar: dos toques casi juntos suenan a error
      if (moments.some((moment) => HUSH[moment.name] && spot < moment.t - 0.001 && spot > moment.t - HUSH[moment.name])) continue;
      const isFree = !full.has(spot.toFixed(3)) && !loose.some((moment) => Math.abs(moment.t - spot) < 0.095);
      const pulse = i % 2 === 0 && PATTERNS[SCENES[section.key].pattern ?? "usual"][(i / 2) % 8];
      if (level("pulse", spot) > 0.02 && pulse && isFree) {
        const [voice, accent] = pulse;
        const notes = voiced(chord, 290, 600);
        const [freq, gain] = [notes[voice % notes.length], level("pulse", spot) * accent * human()];
        lay("pulse", marimba(freq, Number(mix(0.5, 1.1, gain).toFixed(1)), i % 3), t, { gain, pan: voice % 2 ? 0.22 : -0.22, send: 0.2 });
        if (SCENES[section.key].pattern === "sparse") lay("pulse", marimba(freq, 0.7, i % 3), t + 3 * step, { gain: gain * 0.3, pan: voice % 2 ? -0.6 : 0.6, send: 0.5 });
        lay("palm", palm(freq, i), t, { gain: gain * 0.5, pan: voice % 2 ? 0.22 : -0.22, send: 0.16 });
      }
      // Una larga y dos cortas, como se camina bailando en el Altiplano
      if (level("palm", spot) && i % 4 !== 1 && isFree) {
        const notes = voiced(chord, 145, 300);
        lay("palm", palm(notes[i % 4 === 0 ? 0 : (i >> 2) % notes.length], i), t, { gain: level("palm", spot) * [1, 0, 0.55, 0.75][i % 4] * human(), pan: i % 4 === 0 ? -0.35 : 0.35, send: 0.14 });
      }
      if (level("seeds", spot) && isFree) lay("seeds", seeds(i % 5), t, { gain: level("seeds", spot) * SEEDS[i % 4], pan: i % 2 ? 0.45 : -0.2, send: 0.12 });
      if (level("claps", spot) && i % 8 === 4) lay("claps", claps((i >> 3) % 4), t, { gain: level("claps", spot), send: 0.35 });
      if (level("harp", spot) && !isHit && isFree && (level("harp", spot) > 0.5 || i % 2 === 0)) {
        const notes = voiced(chord, 390, 1250);
        const wave = i % (notes.length * 2 - 2);
        pluck(notes[wave < notes.length ? wave : notes.length * 2 - 2 - wave], t, level("harp", spot) * [0.62, 0.4, 0.52, 0.42][i % 4]);
      }
      if (level("heart", spot) && !isHit) {
        const push = (level("heart", spot) > 0.75 ? FIRM : CALM)[bar];
        if (push) beat(t, level("heart", spot) * push);
      }
      const isNew = Math.abs(spot - from) < 0.01;
      if (level("bass", spot) && (BASS[bar] || isNew)) {
        const [length, push] = isNew ? [Math.min(5, Math.round((to - from) / step)), 1] : BASS[bar];
        if (level("bass", spot) > 0.6 || length === 5) lay("bass", bass(CHORDS[chord].root, Number((Math.min(length * step, to - spot) * 0.92).toFixed(2))), t, { gain: level("bass", spot) * push, send: 0.05 });
      }
    }
  }
}

/** El coro: cada acorde entra mientras el anterior se va. */
function chant() {
  if (silent.has("choir")) return;
  /** Con cada latido, el coro se aparta un poco: es lo que hace que todo respire junto. */
  const breath = new Float32Array(Math.round((seconds + 0.1) * RATE)).fill(1);
  for (const { t, gain } of hearts) {
    const start = Math.round(t * RATE);
    for (let i = 0; i < 0.5 * RATE && start + i < breath.length; i++) breath[start + i] *= 1 - 0.32 * clamp(gain) * ease(i / (0.012 * RATE)) * Math.exp(-i / (0.12 * RATE));
  }
  harmony.forEach(({ from, to, chord, section }, i) => {
    const part = parts.findLast((each) => each.from <= from + 1e-6);
    const isFirst = i === 0 || harmony[i - 1].to < from - 0.01;
    // Si viene de un silencio, entra desde antes, de a poco
    const starts = isFirst ? part.from : from - 0.1;
    const rise = isFirst ? from - part.from + 0.3 : 0.26;
    const ends = i === harmony.length - 1 ? seconds : to + 0.18;
    const [offset, last] = [Math.round(part.from * RATE), Math.round(Math.min(ends, part.to + SPILL) * RATE)];
    const random = dice(900 + i);
    const notes = voiced(chord, 175, 800);
    notes.forEach((freq, n) => {
      const [closed, open] = [choir(freq, "closed"), choir(freq, "open")];
      const [spin, high, pan] = [Math.floor(random() * closed.L.length), n / notes.length, (random() - 0.5) * 0.5];
      for (let at = Math.round(starts * RATE); at < last; at++) {
        const t = at / RATE;
        const light = clamp(levelAt("light", section, t));
        // Las voces de arriba aparecen cuando se abre
        const level = levelAt("choir", section, t) * mix(1, mix(0.15, 1, light), high) * ease((t - starts) / rise) * ease((ends - t) / 0.4) * breath[at] * decibels(MIX.choir);
        const [shut, wide, spot] = [Math.cos((light * Math.PI) / 2), Math.sin((light * Math.PI) / 2), (at + spin) % closed.L.length];
        const [one, two] = [shut * closed.L[spot] + wide * open.L[spot], shut * closed.R[spot] + wide * open.R[spot]];
        // Cada lado tiene algo del otro: en un solo parlante no se pierde nada
        const left = level * (1 - pan) * (0.9 * one + 0.44 * two);
        const right = level * (1 + pan) * (0.9 * two + 0.44 * one);
        part.dry[0][at - offset] += left;
        part.dry[1][at - offset] += right;
        part.send[0][at - offset] += left * 0.35;
        part.send[1][at - offset] += right * 0.35;
      }
    });
  });
}

function tune() {
  for (const { key, from, to } of sections) {
    for (const [i, [at, degree, length]] of (MELODY[key] ?? []).entries()) {
      const t = from + at * step;
      // La zampoña tarda en hablar: se la sopla un poco antes
      if (t < to - 0.1) blow(degree, Math.max(from, t - 0.025), Math.min(length * step, to - t), SCENES[key].sings ?? 0.9, i % 2 ? 0.34 : -0.34);
    }
  }
}

// ---------- La mezcla ----------

/** En cuánto se apaga todo al final: un tercio de lo que queda después del logo. */
const leaving = () => (seconds - sections.at(-1).from) / 3;

/** Lo que suena y lo que contesta cada sala, en una sola cinta. */
function mixdown() {
  const total = Math.round(seconds * RATE);
  const master = [new Float32Array(total), new Float32Array(total)];
  for (const part of parts) {
    const wet = part.send.map((side) => biquad(lowpass(7800), biquad(highpass(240), side)));
    const room = reverberate(wet, part.room);
    const [loud, offset, length] = [1 / answerOf(part.room), Math.round(part.from * RATE), part.dry[0].length];
    const leave = Math.round((part.to === seconds ? leaving() : SPILL + 0.008) * RATE);
    const stop = part.to === seconds ? length - Math.round((SPILL + 0.03) * RATE) : length;
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < stop && offset + i < total; i++) master[side][offset + i] += (part.dry[side][i] + room[side][i] * loud) * (i < stop - leave ? 1 : ease((stop - i) / leave));
    }
  }
  for (const side of master) biquad(shelf(2300, 5), biquad(highpass(32), side));
  return master;
}

/** El volumen como lo mide la norma (BS.1770): lo que se oye, sin contar los silencios. */
function loudness(sides) {
  const [block, hop] = [0.4 * RATE, 0.1 * RATE];
  const energy = [];
  for (const side of sides) {
    const heard = biquad([1, -2, 1, -1.99004745483398, 0.99007225036621], biquad([1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], side, new Float64Array(side.length)));
    for (let from = 0, n = 0; from + block <= heard.length; from += hop, n++) {
      let sum = 0;
      for (let i = from; i < from + block; i++) sum += heard[i] * heard[i];
      energy[n] = (energy[n] ?? 0) + sum / block;
    }
  }
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const level = (value) => -0.691 + 10 * Math.log10(value);
  const heard = energy.filter((value) => level(value) > -70);
  return level(mean(heard.filter((value) => level(value) > level(mean(heard)) - 10)));
}

/** Los picos entre dos muestras, que son los que saturan al convertirlo. */
const BETWEEN = [0.25, 0.5, 0.75].map((share) => Array.from({ length: 8 }, (_, n) => ((x) => (Math.sin(Math.PI * x) / (Math.PI * x)) * (0.5 + 0.5 * Math.cos((Math.PI * x) / 4.5)))(n - 3 - share)));

/** Frena los picos sin que se note: mira cinco milésimas para adelante y suelta despacio. Devuelve cuánto llegó a bajar. */
function limit(sides, ceiling) {
  const [length, ahead] = [sides[0].length, 240];
  const need = new Float32Array(length).fill(1);
  for (const side of sides) {
    for (let i = 4; i < length - 5; i++) {
      let top = Math.abs(side[i]);
      if (top > ceiling * 0.6) for (const taps of BETWEEN) top = Math.max(top, Math.abs(taps.reduce((sum, value, n) => sum + value * side[i - 3 + n], 0)));
      if (top > ceiling) need[i] = Math.min(need[i], ceiling / top);
    }
  }
  const lowest = new Float32Array(length);
  const queue = [];
  let head = 0;
  for (let i = length - 1; i >= 0; i--) {
    while (queue.length > head && need[queue.at(-1)] >= need[i]) queue.pop();
    queue.push(i);
    while (queue[head] > i + ahead) head++;
    lowest[i] = need[queue[head]];
  }
  const trail = new Float32Array(ahead).fill(1);
  const freed = 1 - Math.exp(-1 / (0.16 * RATE));
  let [gain, sum, most] = [1, ahead, 1];
  for (let i = 0; i < length; i++) {
    gain = Math.min(lowest[i], gain + (1 - gain) * freed);
    sum += gain - trail[i % ahead];
    trail[i % ahead] = gain;
    const smooth = Math.min(sum / ahead, need[i]);
    most = Math.min(most, smooth);
    for (const side of sides) side[i] *= smooth;
  }
  return 20 * Math.log10(most);
}

const WANTED = -16;
const CEILING = decibels(-2.2);

/** Lo lleva al volumen pedido sin que ningún pico se pase. Prueba siempre desde el original: los picos se frenan una sola vez. */
function level(master) {
  let [gain, held, sides] = [WANTED - loudness(master), 0, master];
  for (let turn = 0; turn < 4; turn++) {
    sides = master.map((side) => side.map((value) => value * decibels(gain)));
    held = limit(sides, CEILING);
    gain += WANTED - loudness(sides);
  }
  return { sides, held };
}

/** La guarda en un WAV de 24 bits, estéreo. */
export function save(file, [left, right]) {
  const data = Buffer.alloc(44 + left.length * 6);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + left.length * 6, 4);
  data.write("WAVEfmt ", 8);
  [[16, 4], [1, 2], [2, 2], [RATE, 4], [RATE * 6, 4], [6, 2], [24, 2]].reduce((at, [value, size]) => (data.writeUIntLE(value, at, size), at + size), 16);
  data.write("data", 36);
  data.writeUInt32LE(left.length * 6, 40);
  for (let i = 0; i < left.length; i++) {
    data.writeIntLE(Math.round(clamp(left[i], -1, 1) * 8388607), 44 + i * 6, 3);
    data.writeIntLE(Math.round(clamp(right[i], -1, 1) * 8388607), 47 + i * 6, 3);
  }
  writeFileSync(file, data);
}

/**
 * La música de un video. `seconds`: lo que dura; `cuts`: en qué segundo empieza cada escena; `beats`: qué se ve caer, en cuál y cuándo.
 * Con `without` se le sacan capas, por si alguna molesta: ["heart", "claps"] son los golpes graves y las palmas (están en MIX).
 *
 * Devuelve los dos lados, cuánto suenan, cuánto hubo que frenar los picos, y el plan con que se la puede medir: dónde tiene que caer
 * cada golpe y dónde tiene que haber silencio.
 */
export function perform(score, { without = [] } = {}) {
  silent = new Set(without);
  read(score);
  harmonize();
  march();
  for (const { t, play, turn, count } of moments) play?.(t, turn, count);
  tune();
  chant();
  const { sides, held } = level(mixdown());
  const plan = {
    seconds,
    beats: moments.filter(({ play }) => play).map(({ t, name }) => ({ t, name })),
    sections: sections.map(({ key, from, to }) => ({ key, from, to })),
    silences: parts.filter(({ room }) => room === CLOSET).map(({ from, to }) => ({ from, to })),
  };
  return { sides, loudness: loudness(sides), held, plan };
}
