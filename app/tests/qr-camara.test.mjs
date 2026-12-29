// El lector de la puerta con cuadros difíciles: sol sobre la pantalla, poco brillo, un código claro sobre fondo oscuro, y el celular en
// diagonal o lejos. Los cuadros se arman acá, sin navegador: se dibuja el QR como lo vería la cámara y se lo lee como lo lee la pantalla.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DECODE_SIDE, aimSquare, lookAt, readFrame } from "../src/lib/qr-camara.ts";
import { renderQrMatrix } from "../src/lib/qr-svg.ts";

const TEXT = "ABCDEFGH.123456.1.G" + "QWERTYUIOPASDFGHJKLZXCVBNM234567".repeat(10);

/** Un cuadro de 720 de lado con el QR en el medio, girado. `light(x, y, isDark)` dice cuánta luz llega de cada punto. */
function frameWith(text, light, { turn = 0.12, cell = 6, lean = 0 } = {}) {
  const side = 720;
  const matrix = renderQrMatrix(text);
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [dx, dy] = [x - side / 2, y - side / 2];
      const [across, down] = [dx * Math.cos(turn) + dy * Math.sin(turn), dy * Math.cos(turn) - dx * Math.sin(turn)];
      // Con el celular inclinado, un lado del QR queda más lejos que el otro.
      const depth = 1 + (lean * down) / side;
      const column = Math.floor((across * depth) / cell + matrix.length / 2);
      const row = Math.floor((down * depth) / cell + matrix.length / 2);
      const at = (y * side + x) * 4;
      data[at] = data[at + 1] = data[at + 2] = light(x, y, Boolean(matrix[row]?.[column]));
    }
  }
  return { data, width: side, height: side };
}

const clear = (_x, _y, isDark) => (isDark ? 20 : 235);

/** Lo que hace el lienzo de Camara.tsx en ese intento: cada punto de lo que se lee sale de un punto de la cámara. */
function lookOf(camera, square, attempt) {
  const [a, b, c, d, e, f] = lookAt(square, attempt);
  const area = a * d - b * c;
  const data = new Uint8ClampedArray(DECODE_SIDE * DECODE_SIDE * 4);
  for (let v = 0; v < DECODE_SIDE; v++) {
    for (let u = 0; u < DECODE_SIDE; u++) {
      const [du, dv] = [u + 0.5 - e, v + 0.5 - f];
      const x = Math.floor((d * du - c * dv) / area);
      const y = Math.floor((a * dv - b * du) / area);
      if (x < 0 || y < 0 || x >= camera.width || y >= camera.height) continue;
      const at = (v * DECODE_SIDE + u) * 4;
      data[at] = data[at + 1] = data[at + 2] = camera.data[(y * camera.width + x) * 4];
    }
  }
  return { data, width: DECODE_SIDE, height: DECODE_SIDE };
}


test("la cámara reutiliza contexto y tamaño y borra todo antes de cada giro", async () => {
  const { cameraFrames } = await import("../src/lib/qr-camara.ts");
  const calls = [];
  const image = {};
  const video = { videoWidth: 1280, videoHeight: 720 };
  const ctx = {
    resetTransform: () => calls.push("identity"),
    clearRect: (...args) => calls.push(["clear", ...args]),
    setTransform: (...args) => calls.push(["turn", ...args]),
    drawImage: (...args) => calls.push(["draw", ...args]),
    getImageData: (...args) => { calls.push(["pixels", ...args]); return image; },
  };
  const canvas = new Proxy({
    width: 300, height: 150,
    getContext: (...args) => { calls.push(["context", ...args]); return ctx; },
  }, {
    set(target, key, value) {
      calls.push([key, value]);
      return Reflect.set(target, key, value);
    },
  });
  const capture = cameraFrames(canvas);
  const square = { x: 280, y: 0, side: 720 };
  const expected = [["width", 960], ["height", 960], ["context", "2d", { willReadFrequently: true }]];
  for (const attempt of [0, 1, 2]) {
    assert.equal(capture(video, square, attempt), image);
    expected.push("identity", ["clear", 0, 0, 960, 960], ["turn", ...lookAt(square, attempt)],
      ["draw", video, 0, 0, 1280, 720], ["pixels", 0, 0, 960, 960]);
  }
  assert.deepEqual(calls, expected);
});

test("el lector reutilizado no arrastra una lectura al cuadro vacío siguiente", async () => {
  const { cameraReader } = await import("../src/lib/qr-camara.ts");
  const read = cameraReader();
  const dim = (_x, _y, dark) => dark ? 30 : 41;
  for (const light of [clear, dim]) {
    assert.equal(read(frameWith(TEXT, light)), TEXT);
    assert.equal(read(frameWith(TEXT, () => 128)), null);
  }
});

const WHOLE = { x: 0, y: 0, side: 720 };
const readsAt = (camera, attempt) => readFrame(lookOf(camera, WHOLE, attempt)) === TEXT;

test("lee la credencial con buena luz, y también clara sobre fondo oscuro", () => {
  assert.equal(readFrame(frameWith(TEXT, clear)), TEXT);
  assert.equal(readFrame(frameWith(TEXT, (_x, _y, isDark) => (isDark ? 235 : 20))), TEXT);
});

test("lee con el sol encima de la pantalla, donde el negro de un lado es más claro que el blanco del otro", () => {
  const sun = (x, y) => 150 * Math.exp(-((x - 470) ** 2 + (y - 300) ** 2) / 190 ** 2);
  assert.equal(readFrame(frameWith(TEXT, (x, y, isDark) => (isDark ? 60 : 90) + sun(x, y))), TEXT);
});

test("lee con la pantalla casi sin brillo", () => {
  assert.equal(readFrame(frameWith(TEXT, (x, y, isDark) => (isDark ? 30 : 41) + ((x * 7 + y * 13) % 3))), TEXT);
});

test("un cuadro sin código no inventa nada", () => {
  assert.equal(readFrame(frameWith(TEXT, (x, y) => 128 + 60 * Math.sin((x + y) / 31))), null);
});

test("con el celular en diagonal, que a la biblioteca le cuesta, alguno de los tres intentos lo lee", () => {
  for (const degrees of [45, 135, 225, 315]) {
    const camera = frameWith(TEXT, clear, { turn: (degrees * Math.PI) / 180, cell: 4.2, lean: 0.35 });
    assert.ok([0, 1, 2].some((attempt) => readsAt(camera, attempt)), `${degrees} grados`);
  }
});

/** Lo que hace una lente: cada punto se mezcla con sus vecinos. */
function throughLens({ data, width, height }) {
  const mixed = new Uint8ClampedArray(data.length).fill(255);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += data[((y + j) * width + x + i) * 4];
      const at = (y * width + x) * 4;
      mixed[at] = mixed[at + 1] = mixed[at + 2] = sum / 9;
    }
  }
  return { data: mixed, width, height };
}

test("con el brazo estirado también lee: cada cuadrito ocupa menos de tres puntos de la cámara", () => {
  const camera = throughLens(frameWith(TEXT, clear, { cell: 2.8 }));
  assert.ok([0, 1, 2].some((attempt) => readsAt(camera, attempt)));
});

test("en los tres intentos la mira queda en el medio de lo que se lee, y entera", () => {
  const square = { x: 0, y: 216, side: 720 };
  for (const attempt of [0, 1, 2, 3]) {
    const [a, b, c, d, e, f] = lookAt(square, attempt);
    assert.ok(Math.abs(a * 360 + c * 576 + e - DECODE_SIDE / 2) < 1e-6 && Math.abs(b * 360 + d * 576 + f - DECODE_SIDE / 2) < 1e-6);
    assert.ok(Math.hypot(a, b) > 1.2 && Math.abs(Math.hypot(a, b) - Math.hypot(c, d)) < 1e-9, "agrandada, y sin deformarla");
  }
  assert.deepEqual(lookAt(square, 3), lookAt(square, 0));
});

test("se lee alrededor de la mira, aunque no esté en el medio, y nunca afuera de la cámara", () => {
  const phone = { width: 720, height: 1280 };
  // Un marco cuadrado con la mira en el centro.
  assert.deepEqual(aimSquare(phone, { left: 16, top: 90, width: 360, height: 360 }, { left: 66, top: 140, width: 260, height: 260 }), { side: 720, x: 0, y: 280 });
  // La cámara de borde a borde, con la mira más arriba del medio.
  const { side, x, y } = aimSquare(phone, { left: 0, top: 0, width: 390, height: 844 }, { left: 25, top: 210, width: 340, height: 340 });
  assert.deepEqual([side, x, Math.round(y)], [720, 0, 216]);
  // Pegada a un borde, el cuadrado no se sale.
  assert.deepEqual(aimSquare(phone, { left: 0, top: 0, width: 390, height: 844 }, { left: 300, top: 760, width: 120, height: 120 }), { side: 720, x: 0, y: 560 });
  // La cámara de una computadora, apaisada.
  assert.deepEqual(aimSquare({ width: 1280, height: 720 }, { left: 0, top: 0, width: 1440, height: 900 }, { left: 509, top: 194, width: 422, height: 422 }), { side: 720, x: 280, y: 0 });
  // Sin medidas todavía, el cuadrado del medio.
  assert.deepEqual(aimSquare(phone, { left: 0, top: 0, width: 0, height: 0 }, { left: 0, top: 0, width: 0, height: 0 }), { side: 720, x: 0, y: 280 });
});
