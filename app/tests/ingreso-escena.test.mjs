// El ingreso muestra un paso a la vez. Qué paso toca sale de lo que contesta Pollar y de lo que la persona eligió.
import assert from "node:assert/strict";
import { test } from "node:test";

const { loginStep } = await import("../src/components/login/step.ts");

const AFUERA = { isInside: false, auth: "idle", hasAccount: false, wantsEmail: false, asksCode: false, asksConsent: false, isOpening: false };
const paso = (cambios) => loginStep({ ...AFUERA, ...cambios });

test("se empieza por los dos botones, y con una sesión abierta se dice que ya está adentro", () => {
  assert.equal(paso({}), "welcome");
  assert.equal(paso({ isInside: true }), "inside");
  // Aunque Pollar siga con la cuenta abierta: no se le pide nada a quien ya entró.
  assert.equal(paso({ isInside: true, auth: "authenticated", hasAccount: true }), "inside");
});

test("con Google se espera a la otra pestaña, y mientras se prepara siguen los botones", () => {
  assert.equal(paso({ auth: "creating_session" }), "welcome");
  assert.equal(paso({ auth: "opening_oauth" }), "google");
});

test("con el correo: primero el correo, después el código, también si el código estaba mal", () => {
  assert.equal(paso({ wantsEmail: true }), "email");
  assert.equal(paso({ wantsEmail: true, auth: "sending_email" }), "email");
  assert.equal(paso({ wantsEmail: true, asksCode: true, auth: "entering_code" }), "code");
  assert.equal(paso({ wantsEmail: true, asksCode: true, auth: "error" }), "code");
  // Un error que no es del código deja a la persona donde estaba.
  assert.equal(paso({ wantsEmail: true, auth: "error" }), "email");
  assert.equal(paso({ auth: "error" }), "welcome");
});

test("entre que Pollar dice que sí y manda la cuenta no vuelven los botones de entrar", () => {
  for (const auth of ["authenticating", "authenticated"]) assert.equal(paso({ auth, wantsEmail: true }), "opening", auth);
});

test("con la cuenta: decir que es esa, dar el permiso y esperar a que abra, en ese orden", () => {
  const conCuenta = { auth: "authenticated", hasAccount: true };
  assert.equal(paso(conCuenta), "account");
  assert.equal(paso({ ...conCuenta, asksConsent: true }), "consent");
  assert.equal(paso({ ...conCuenta, isOpening: true }), "opening");
});
