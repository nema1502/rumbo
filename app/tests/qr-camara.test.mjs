// El lector de la puerta con cuadros difíciles: sol sobre la pantalla, poco brillo y un código claro sobre fondo oscuro.
import assert from "node:assert/strict";
import { test } from "node:test";
import { aimSquare, readFrame } from "../src/lib/qr-camara.ts";
import { renderQrMatrix } from "../src/lib/qr-svg.ts";

const TEXT = "ABCDEFGH.123456.1.G" + "QWERTYUIOPASDFGHJKLZXCVBNM234567".repeat(10);

/** Un cuadro de 720 de lado con el QR en el medio, girado. `light(x, y, isDark)` dice cuánta luz llega de cada punto. */
function frameWith(text, light, turn = 0.12) {
  const side = 720;
  const matrix = renderQrMatrix(text);
  const cell = 6;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [dx, dy] = [x - side / 2, y - side / 2];
      const column = Math.floor((dx * Math.cos(turn) + dy * Math.sin(turn)) / cell + matrix.length / 2);
      const row = Math.floor((dy * Math.cos(turn) - dx * Math.sin(turn)) / cell + matrix.length / 2);
      const at = (y * side + x) * 4;
      data[at] = data[at + 1] = data[at + 2] = light(x, y, Boolean(matrix[row]?.[column]));
    }
  }
  return { data, width: side, height: side };
}

test("lee la credencial con buena luz, y también clara sobre fondo oscuro", () => {
  assert.equal(readFrame(frameWith(TEXT, (_x, _y, isDark) => (isDark ? 20 : 235))), TEXT);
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

test("se lee alrededor de la mira, aunque no esté en el medio, y nunca afuera de la cámara", () => {
  const camera = { width: 720, height: 1280 };
  // Un marco cuadrado con la mira en el centro.
  assert.deepEqual(aimSquare(camera, { left: 16, top: 90, width: 360, height: 360 }, { left: 66, top: 140, width: 260, height: 260 }), { side: 720, x: 0, y: 280 });
  // La cámara de borde a borde, con la mira más arriba del medio.
  const full = aimSquare(camera, { left: 0, top: 0, width: 390, height: 844 }, { left: 135, top: 320, width: 120, height: 120 });
  assert.equal(Math.round(full.side), Math.round((120 * 1.4 * 1280) / 844));
  assert.ok(full.y + full.side / 2 < 640 && full.x > 0);
  // Pegada a un borde, el cuadrado no se sale.
  const corner = aimSquare(camera, { left: 0, top: 0, width: 390, height: 844 }, { left: 300, top: 760, width: 120, height: 120 });
  assert.ok(corner.x + corner.side <= 720 && corner.y + corner.side <= 1280);
  // Sin medidas todavía, el cuadrado del medio.
  assert.deepEqual(aimSquare(camera, { left: 0, top: 0, width: 0, height: 0 }, { left: 0, top: 0, width: 0, height: 0 }), { side: 720, x: 0, y: 280 });
});
