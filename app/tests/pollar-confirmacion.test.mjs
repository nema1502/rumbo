import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { Account, Address, Asset, Keypair, Networks, Operation, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import ts from "typescript";
import { confirmacionesPollar } from "../src/lib/pollar-confirmacion.ts";

const address = Keypair.random().publicKey();
const issuer = Keypair.random().publicKey();
const linea = { tipo: "usdc", address, code: "USDC", issuer };
const prueba = { tipo: "prueba", address };
const tick = () => new Promise((resolve) => setImmediate(resolve));
function entorno() {
  let listener, authListener, wallet = { address };
  let mostrar = null;
  const client = {
    getWallet: () => wallet,
    getAuthState: () => ({ step: wallet ? "authenticated" : "idle" }),
    onConfirmationRequest: (cb) => { listener = cb; cb([]); return () => {}; },
    onAuthStateChange: (cb) => { authListener = cb; return () => {}; },
  };
  const controller = confirmacionesPollar(client);
  const show = (value) => { mostrar = value; };
  return {
    client, controller, show,
    get visible() { return mostrar; },
    emit: (...requests) => listener(requests),
    salir() { wallet = null; authListener({ step: "idle" }); },
    run: (intent, action) => controller.ejecutar(intent, action, show),
  };
}
function pedido(patch = {}) {
  let confirmed = 0, rejected = 0;
  const req = {
    id: "id-1", kind: "build_sign_submit", network: "STELLAR", operation: "change_trust",
    details: { asset: { type: "credit_alphanum4", code: "USDC", issuer } }, createdAt: new Date().toISOString(),
    confirm: () => { confirmed++; }, reject: () => { rejected++; }, ...patch,
  };
  return { req, counts: () => [confirmed, rejected] };
}
function envelope(operations, source = address, fee = "100") {
  const builder = new TransactionBuilder(new Account(source, "1"), { fee, networkPassphrase: Networks.TESTNET });
  for (const op of operations) builder.addOperation(op);
  return builder.setTimeout(60).build().toXDR();
}

test("0.12.0 exacto y prompt explícito; inscripción y organizador muestran la confirmación", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.dependencies["@pollar/core"], "0.12.0");
  const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  assert.match(source("components/evento/usePollar.ts"), /confirmation: "prompt"/);
  // En las dos, lo que se ve y lo que se firma van en archivos aparte. El ingreso la muestra como un paso más de su escena.
  const shows = { "entry/AccountSignUp.tsx": [/<ConfirmacionPollar/], "login/LoginSteps.tsx": [/onClick=\{consent\?\.accept\}/, /onClick=\{consent\?\.refuse\}/] };
  assert.match(source("components/panel/EntrarOrganizador.tsx"), /consent=\{confirmacion && \{ accept: confirmacion\.confirmar, refuse: confirmacion\.cancelar \}\}/);
  assert.match(source("components/panel/EntrarOrganizador.tsx"), /asksConsent: confirmacion !== null/);
  for (const files of [["entry/AccountSignUp.tsx", "entry/useWalletSignUp.ts"], ["login/LoginSteps.tsx", "panel/EntrarOrganizador.tsx"]]) {
    const text = files.map((file) => source(`components/${file}`)).join("\n");
    for (const button of shows[files[0]]) assert.match(text, button);
    assert.match(text, /pollar\.confirmar\(/);
    assert.match(text, /(prueba|proof)\.signerAddress !==/);
    assert.match(text, /cerrarSesion\(/);
  }
  assert.match(source("lib/cerrar-sesion.ts"), /\.logout\(/);
  const login = source("components/evento/IngresoPollar.tsx");
  assert.match(login, /login\(\{ provider: "google" \}\)/);
  assert.match(login, /login\(\{ provider: "email", email: correoIngreso.trim\(\) \}\)/);
  assert.match(login, /verifyEmailCode\(codigo.trim\(\)\)/);
  assert.match(login, /cancelLogin\(\)/);
});

test("SEP-53 de inscripción y organizador, y autorización: nada firma hasta aceptar; un clic una firma", async () => {
  for (const tipo of ["prueba", "organizador", "autorizacion"]) {
    const e = entorno();
    let signatures = 0;
    const result = e.run({ tipo, address }, async () => { signatures++; return "firmada"; });
    await tick();
    assert.equal(signatures, 0);
    assert.equal(e.visible.tipo, tipo);
    const prompt = e.visible;
    prompt.confirmar(); prompt.confirmar();
    assert.equal(await result, "firmada");
    assert.equal(signatures, 1);
    assert.equal(e.visible, null);
  }
});

test("cancelar, desmontar o cerrar sesión no firma y no deja botones vivos", async () => {
  for (const cancel of [(e) => e.visible.cancelar(), (e) => e.controller.cancelar(e.show), (e) => e.salir()]) {
    const e = entorno();
    let signatures = 0;
    const result = e.run(prueba, async () => { signatures++; });
    const rejected = assert.rejects(result, /cancelada/);
    await tick();
    const old = e.visible;
    cancel(e);
    old.confirmar();
    await rejected;
    assert.equal(signatures, 0);
    assert.equal(e.visible, null);
  }
});

test("SDK: sin intención rechaza, deduplica por id y no muestra nada", () => {
  const e = entorno(), p = pedido();
  e.emit(p.req); e.emit({ ...p.req });
  assert.deepEqual(p.counts(), [0, 1]);
  assert.equal(e.visible, null);
  assert.equal(confirmacionesPollar(e.client), e.controller, "un controlador por cliente");
});

test("USDC interno: valida el pedido real sin inventar unsignedXdr; aceptar o cancelar una vez", async () => {
  for (const accept of [true, false]) {
    const e = entorno(), p = pedido();
    let finish;
    const result = e.run(linea, () => new Promise((resolve) => { finish = resolve; e.emit(p.req); }));
    await tick();
    const prompt = e.visible;
    assert.equal(prompt.tipo, "usdc");
    e.emit({ ...p.req });
    assert.equal(e.visible, prompt);
    assert.deepEqual(p.counts(), [0, 0]);
    if (accept) prompt.confirmar(); else prompt.cancelar();
    prompt.confirmar();
    assert.deepEqual(p.counts(), accept ? [1, 0] : [0, 1]);
    finish("resultado");
    assert.equal(await result, "resultado");
    assert.equal(e.visible, null);
    e.emit({ ...p.req });
    assert.deepEqual(p.counts(), accept ? [1, 0] : [0, 1]);
  }
});

test("SDK: rechaza red, operación, activo, monto, XDR ausente/roto/ajeno y pedidos adicionales", async () => {
  const bad = [
    { network: "SOLANA" }, { operation: "payment" }, { details: {} },
    { details: { asset: { type: "credit_alphanum4", code: "USDC", issuer: address } } },
    { details: { asset: { type: "credit_alphanum4", code: "USDC", issuer }, limit: "0" } },
    { kind: "sign", operation: undefined, details: undefined },
    { kind: "sign", unsignedXdr: "broken" },
    { kind: "sign", unsignedXdr: new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
          contractAddress: new Address(StrKey.encodeContract(new Uint8Array(32))).toScAddress(), functionName: "register", args: [],
        })), subInvocations: [],
      }),
    }).toXdr("base64") },
    { kind: "sign_and_send", unsignedXdr: "broken" },
    { kind: "sign", unsignedXdr: envelope([Operation.payment({ destination: issuer, asset: Asset.native(), amount: "1" })]) },
    { kind: "sign", operation: undefined, details: undefined, unsignedXdr: envelope([Operation.changeTrust({ asset: new Asset("OTHER", issuer) })]) },
    ...[
      envelope([Operation.changeTrust({ asset: new Asset("USDC", issuer), source: issuer })]),
      envelope([Operation.changeTrust({ asset: new Asset("USDC", issuer), limit: "0" })]),
      envelope([Operation.changeTrust({ asset: new Asset("USDC", issuer) })], address, "100001"),
      envelope([Operation.changeTrust({ asset: new Asset("USDC", issuer) }), Operation.payment({ destination: issuer, asset: Asset.native(), amount: "1" })]),
    ].map((unsignedXdr) => ({ kind: "sign", operation: undefined, details: undefined, unsignedXdr })),
  ];
  for (const patch of bad) {
    const e = entorno(), p = pedido(patch);
    await e.run(linea, async () => { e.emit(p.req); });
    assert.deepEqual(p.counts(), [0, 1], JSON.stringify(patch));
    assert.equal(e.visible, null);
  }
  const e = entorno(), first = pedido(), extra = pedido({ id: "id-2" });
  await e.run(linea, async () => {
    e.emit(first.req, extra.req);
    assert.deepEqual(extra.counts(), [0, 1]);
    e.visible.cancelar();
  });
  assert.deepEqual(first.counts(), [0, 1]);
});

test("SDK: un envelope válido de changeTrust solo confirma desde el botón, nunca una autorización Soroban", async () => {
  const e = entorno();
  const p = pedido({ kind: "sign", operation: undefined, details: undefined,
    unsignedXdr: envelope([Operation.changeTrust({ asset: new Asset("USDC", issuer) })]) });
  await e.run(linea, async () => {
    e.emit(p.req);
    assert.deepEqual(p.counts(), [0, 0]);
    assert.equal(e.visible.tipo, "usdc");
    e.visible.confirmar();
  });
  assert.deepEqual(p.counts(), [1, 0]);
});

test("una línea patrocinada conserva el origen de cada operación y pide el mismo consentimiento", async () => {
  const e = entorno(), sponsor = Keypair.random().publicKey();
  const p = pedido({ kind: "sign", operation: undefined, details: undefined, unsignedXdr: envelope([
    Operation.beginSponsoringFutureReserves({ sponsoredId: address }),
    Operation.changeTrust({ asset: new Asset("USDC", issuer), source: address }),
    Operation.endSponsoringFutureReserves({ source: address }),
  ], sponsor) });
  await e.run(linea, async () => { e.emit(p.req); e.visible.confirmar(); });
  assert.deepEqual(p.counts(), [1, 0]);
});

test("cancelar una línea pendiente rechaza al SDK; salir durante una firma descarta su resultado", async () => {
  const e = entorno(), p = pedido();
  let finish;
  const result = e.run(linea, () => new Promise((resolve) => { finish = resolve; e.emit(p.req); }));
  const rejected = assert.rejects(result, /cancelada/);
  e.controller.cancelar(e.show);
  finish("no usar");
  await rejected;
  assert.deepEqual(p.counts(), [0, 1]);
  assert.equal(e.visible, null);

  const e2 = entorno();
  const signed = e2.run(prueba, () => new Promise((resolve) => { finish = resolve; }));
  const discarded = assert.rejects(signed, /cancelada/);
  e2.visible.confirmar();
  await tick();
  e2.salir(); finish("firmada");
  await discarded;
  assert.equal(e2.visible, null);
});

test("Google, correo/código y volver conservan sus llamadas al SDK sin pedir firmas", () => {
  // Ejecutar el hook público con estado React mínimo, sin navegador, red ni credenciales.
  const code = ts.transpileModule(readFileSync(new URL("../src/components/evento/IngresoPollar.tsx", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const states = [];
  let index = 0;
  const react = {
    useEffect: () => {},
    useState(initial) {
      const i = index++;
      if (!(i in states)) states[i] = initial;
      return [states[i], (value) => { states[i] = value; }];
    },
  };
  const exports = {};
  new Function("require", "exports", code)((name) => name === "react" ? react : {}, exports);
  const calls = [];
  const pollar = { ready: true, auth: { step: "idle" }, client: {
    login: (...args) => calls.push(["login", ...args]),
    verifyEmailCode: (...args) => calls.push(["verify", ...args]),
    cancelLogin: () => calls.push(["cancel"]),
  } };
  const render = () => { index = 0; return exports.useIngresoPollar(pollar); };
  let ingreso = render();
  ingreso.google(); ingreso.abrirCorreo(); ingreso.setCorreoIngreso(" test@example.com ");
  ingreso = render();
  assert.equal(ingreso.conElCorreo, true);
  ingreso.mandarCodigo(); ingreso.setCodigo(" 123456 ");
  ingreso = render(); ingreso.verificar(); ingreso.volver();
  ingreso = render();
  assert.equal(ingreso.conElCorreo, false);
  assert.equal(ingreso.codigo, "");
  ingreso.reiniciar();
  assert.deepEqual(calls, [["login", { provider: "google" }], ["login", { provider: "email", email: "test@example.com" }], ["verify", "123456"], ["cancel"]]);
});

test("no se mezclan dos acciones; una firma fallida libera la siguiente", async () => {
  const e = entorno();
  const first = e.run(prueba, async () => { throw new Error("red"); });
  const failed = assert.rejects(first, /red/);
  await assert.rejects(e.run(linea, async () => assert.fail("no debe empezar")), /curso/);
  e.visible.confirmar();
  await failed;
  assert.equal(e.visible, null);
  const next = e.run(prueba, async () => 7);
  e.visible.confirmar();
  assert.equal(await next, 7);
});
