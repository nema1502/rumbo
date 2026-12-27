// Lo que decide un cobro sin tocar la base ni la red: los montos, el teclado, la cuenta que se arma tocando, en qué fase
// está, y qué firma el celular de quien paga.
import assert from "node:assert/strict";
import { test } from "node:test";

const { CHARGE_TTL_MS, MAX_CHARGE_CENTS, MAX_QTY, isChargeAmount, isSettled, nextTone, parseChargeCode, phaseOf } = await import("../src/lib/cobros/reglas.ts");
const { centsOf, moneyText, press, typedFrom, typedText } = await import("../src/lib/cobros/monto.ts");
const { EMPTY_BILL, addOne, billCents, billItems, isEmpty, keepKnown, qtyOf, roomForLoose, takeOne, withLoose } = await import("../src/lib/cobros/cuenta.ts");
const { lookMessage, payMessage, provePay } = await import("../src/lib/cobros/firma.ts");
const { ed25519NewKey, ed25519Verify } = await import("../src/lib/ed25519.ts");
const { base64urlToBytes, bytesToBase64url, windowMessage } = await import("../src/lib/qr-codec.ts");

const teclas = (texto, max) => [...texto].reduce((escrito, t) => press(escrito, t === "<" ? "back" : t === "," ? "." : t, max), "");

test("los montos se leen como se dicen: los centavos salen solo si hay, y entonces los dos", () => {
  assert.deepEqual([1200, 1250, 5, 100000].map((c) => moneyText("es", c)), ["12", "12,50", "0,05", "1.000"]);
  assert.deepEqual([1200, 1250, 5, 100000].map((c) => moneyText("en", c)), ["12", "12.50", "0.05", "1,000"]);
});

test("el teclado: se escribe el monto como se dice, y lo que no vale no hace nada", () => {
  assert.equal(centsOf(teclas("12")), 1200);
  assert.equal(centsOf(teclas("12,5")), 1250);
  assert.equal(centsOf(teclas("12,55")), 1255);
  assert.equal(teclas("12,559"), "12.55", "un tercer decimal no entra");
  assert.equal(teclas("1,2,3"), "1.23", "la segunda coma no hace nada");
  assert.equal(teclas("007"), "7", "sin ceros adelante");
  assert.equal(centsOf(teclas(",5")), 50, "empezar con la coma es cero y algo");
  assert.equal(teclas("12<"), "1");
  assert.equal(teclas("1<<<"), "");
  assert.equal(centsOf(""), 0);
  assert.equal(centsOf(teclas("5000")), MAX_CHARGE_CENTS, "un cero de más no cobra diez veces");
  assert.equal(centsOf(teclas("90", 5000)), 900, "con lo que queda lugar para sumar");
  assert.equal(typedText("es", "12."), "12,");
  assert.equal(typedText("en", "12.5"), "12.5");
  assert.equal(typedText("es", ""), "0");
  for (const cents of [1, 10, 99, 100, 1250, 49999]) assert.equal(centsOf(typedFrom(cents)), cents, `${cents} vuelve igual`);
  assert.equal(typedFrom(0), "");
});

test("un monto que se cobra: centavos enteros, más que cero y hasta el tope", () => {
  for (const bien of [1, 1200, MAX_CHARGE_CENTS]) assert.equal(isChargeAmount(bien), true, String(bien));
  for (const mal of [0, -1, 0.0000001, 12.5, NaN, Infinity, MAX_CHARGE_CENTS + 1, 2 ** 53, "12", "1200", null, undefined, [1200], {}, true, 12n]) assert.equal(isChargeAmount(mal), false, String(mal));
});

const mesa = [
  { id: "a", name: "Sticker", cents: 150, tone: 0 },
  { id: "b", name: "Print", cents: 1000, tone: 1 },
];

test("la cuenta se arma tocando: sumar, sacar, un monto suelto, y nunca más que el tope", () => {
  let cuenta = addOne(mesa, addOne(mesa, addOne(mesa, EMPTY_BILL, "a"), "b"), "a");
  assert.deepEqual([qtyOf(cuenta, "a"), qtyOf(cuenta, "b"), billCents(mesa, cuenta)], [2, 1, 1300]);
  cuenta = withLoose(mesa, cuenta, 250);
  assert.equal(billCents(mesa, cuenta), 1550);
  assert.deepEqual(billItems(mesa, cuenta), [
    { name: "Sticker", cents: 150, qty: 2, tone: 0 },
    { name: "Print", cents: 1000, qty: 1, tone: 1 },
    { name: null, cents: 250, qty: 1 },
  ]);
  cuenta = takeOne(takeOne(cuenta, "a"), "a");
  assert.deepEqual([qtyOf(cuenta, "a"), cuenta.lines.length], [0, 1], "sin ninguno, la línea se va");
  assert.equal(takeOne(cuenta, "a").lines.length, 1, "sacar lo que no está no hace nada");
  assert.equal(isEmpty(takeOne(withLoose(mesa, cuenta, 0), "b")), true);

  const muchos = Array.from({ length: 120 }).reduce((c) => addOne(mesa, c, "a"), EMPTY_BILL);
  assert.equal(qtyOf(muchos, "a"), MAX_QTY);
  const lleno = Array.from({ length: 80 }).reduce((c) => addOne(mesa, c, "b"), EMPTY_BILL);
  assert.equal(billCents(mesa, lleno), MAX_CHARGE_CENTS);
  assert.equal(addOne(mesa, lleno, "a"), lleno, "la misma cuenta: el toque no entró");
  assert.equal(withLoose(mesa, lleno, 1), lleno);
  assert.equal(roomForLoose(mesa, lleno), 0);
  assert.equal(addOne(mesa, EMPTY_BILL, "no-existe"), EMPTY_BILL);
});

test("lo que otro celular sacó de la mesa se va también de la cuenta", () => {
  const cuenta = addOne(mesa, addOne(mesa, EMPTY_BILL, "a"), "b");
  const quedan = keepKnown([mesa[1]], cuenta);
  assert.deepEqual(quedan.lines, [{ id: "b", qty: 1 }]);
  assert.equal(keepKnown(mesa, cuenta), cuenta);
});

test("cada pegatina nueva toma el color que menos se usó", () => {
  assert.equal(nextTone([]), 0);
  assert.deepEqual([[0], [0, 1, 2, 3, 4, 5], [0, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 0, 1]].map(nextTone), [1, 0, 1, 2]);
});

test("la fase: vence sola si nadie la tomó, y una que se está pagando no vence", () => {
  const ahora = Date.now();
  const cobro = (status, extra = {}) => ({ status, seenAt: null, expiresAt: new Date(ahora + CHARGE_TTL_MS).toISOString(), ...extra });
  const vencida = { expiresAt: new Date(ahora).toISOString() };
  assert.equal(phaseOf(cobro("open"), ahora), "open");
  assert.equal(phaseOf(cobro("open", { seenAt: "x" }), ahora), "seen");
  assert.equal(phaseOf(cobro("open", vencida), ahora), "expired", "justo a la hora ya venció");
  assert.equal(phaseOf(cobro("paying", vencida), ahora), "paying");
  assert.equal(phaseOf(cobro("paid", vencida), ahora), "paid");
  assert.deepEqual(["open", "seen", "paying", "paid", "cancelled", "expired"].filter(isSettled), ["paid", "cancelled", "expired"]);
});

test("el código del QR se acepta en minúsculas, y otra cosa no es un código", () => {
  assert.equal(parseChargeCode(" abcdefgh23 "), "ABCDEFGH23");
  for (const mal of ["", "ABC", "ABCDEFGH23A", "ABCDEFGH21", "ABCDEFGH2/", null, 5, undefined]) assert.equal(parseChargeCode(mal), null, String(mal));
});

test("pagar se firma con el monto a la vista: ni la firma de mirar, ni la de otro monto, ni la del QR de la puerta sirven", async () => {
  const { publicKey, privateKey } = await ed25519NewKey({ readable: true });
  const pase = { passId: "AAAAAAA2", seed: bytesToBase64url(privateKey) };
  const { signature } = await provePay(pase, "ABCDEFGH23", 1200);
  const vale = (mensaje) => ed25519Verify(publicKey, mensaje, base64urlToBytes(signature));
  assert.equal(await vale(payMessage("ABCDEFGH23", 1200, "AAAAAAA2")), true);
  for (const otro of [lookMessage("ABCDEFGH23", "AAAAAAA2"), payMessage("ABCDEFGH23", 120000, "AAAAAAA2"), payMessage("ABCDEFGH24", 1200, "AAAAAAA2"), payMessage("ABCDEFGH23", 1200, "AAAAAAA3"), windowMessage("AAAAAAA2", 1200)]) {
    assert.equal(await vale(otro), false);
  }
});
