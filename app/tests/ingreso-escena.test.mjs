// El ingreso muestra un paso a la vez. Qué paso toca sale de lo que contesta Pollar y de lo que la persona eligió.
import assert from "node:assert/strict";
import { test } from "node:test";
import { componente, nodes, SCENE_PARTS } from "./lib/componente.mjs";

const { loginStep } = await import("../src/components/login/step.ts");
const { inviteStep } = await import("../src/components/login/invite.ts");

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

const INVITACION = { state: "open", eventName: "Festival del Oriente", ownerName: "Nicolás", role: null, panelPath: null, signedIn: false };
const invitacion = (cambios, { hasFailed = false, pollarKey = "pk" } = {}) => inviteStep(cambios && { ...INVITACION, ...cambios }, { hasFailed, pollarKey });

test("una invitación que vale: primero se entra, y con la sesión abierta uno se suma", () => {
  assert.equal(invitacion(null).kind, "looking");
  assert.deepEqual(invitacion({}), { kind: "signIn", event: "Festival del Oriente", from: "Nicolás", pollarKey: "pk" });
  assert.deepEqual(invitacion({ signedIn: true, ownerName: null }), { kind: "open", event: "Festival del Oriente", from: null });
  // Con la sesión ya abierta no hace falta que este Rumbo tenga cuentas para entrar.
  assert.equal(invitacion({ signedIn: true }, { pollarKey: null }).kind, "open");
  assert.equal(invitacion({}, { pollarKey: null }).kind, "noAccounts");
});

test("quien ya está en el equipo pasa a su panel aunque la invitación esté usada; a los demás se les dice por qué no sirve", () => {
  const adentro = { signedIn: true, role: "coorganizer", panelPath: "/admin/festival" };
  assert.deepEqual(invitacion({ ...adentro, state: "used" }), { kind: "inside", event: "Festival del Oriente", path: "/admin/festival", isOwner: false });
  assert.equal(invitacion({ ...adentro, role: "owner" }).isOwner, true);
  for (const state of ["used", "expired", "revoked", "missing"]) assert.deepEqual(invitacion({ state }), { kind: "gone", state });
  assert.equal(invitacion({ state: "missing", eventName: null }).kind, "gone");
});

test("si no se pudo preguntar por la invitación se dice, y no queda buscando", () => {
  assert.equal(invitacion(null, { hasFailed: true }).kind, "failed");
  // Un error al sumarse no borra la invitación que ya se veía.
  assert.equal(invitacion({ signedIn: true }, { hasFailed: true }).kind, "open");
});

/** La puerta del panel de un evento, dibujada: cada pieza con lo que lleva. */
const puerta = (props) => {
  const t = (key) => key;
  const door = componente("components/panel/AccesoPanel.tsx", {
    ...SCENE_PARTS,
    "@/components/aura/Scene.tsx": { Scene: ({ children, action }) => ({ type: "Scene", props: { children: [children, action] } }) },
    "@/components/login/LoginIsland.tsx": { LoginIsland: "LoginIsland" },
    "@/i18n/client.tsx": { useT: () => t },
    "next/link": { default: "a" },
  });
  // Lo que va adentro de otra pieza sale dos veces: como suyo y como dibujado.
  const drawn = [...new Set(nodes(door.render("AccesoPanel", { slug: "festival", eventName: "Festival del Oriente", t, ...props })))];
  return (type) => drawn.filter((node) => node.type === type).map((node) => node.props);
};

test("la clave del panel es un formulario común detrás de un toque: anda sin JavaScript", () => {
  const de = puerta({ conCuenta: true, next: "informe" });
  assert.deepEqual(de("details").map(({ className, open }) => [className, open]), [["login-key", false]]);
  assert.deepEqual(de("form").map(({ method, action }) => [method, action]), [["post", "/api/admin/festival/entrar"]]);
  assert.deepEqual(de("input").map(({ name, value }) => [name, value]), [["k", undefined], ["next", "informe"]]);
  assert.deepEqual(de("a").map(({ href }) => href), [`/admin?volver=${encodeURIComponent("/admin/festival/informe")}`], "con la cuenta se vuelve a donde se iba");
  assert.equal(puerta({})("a").length, 0, "sin cuentas, la clave es la única puerta");
});

test("con una clave equivocada la puerta vuelve abierta, con el foco en el campo y el porqué atado a él", () => {
  const de = puerta({ error: true });
  assert.equal(de("details")[0].open, true);
  const [campo] = de("input");
  assert.deepEqual([campo.autoFocus, campo["aria-invalid"], campo["aria-describedby"]], [true, true, "k-error"]);
  assert.ok(de("p").some(({ id, role }) => id === "k-error" && role === "alert"));
});
