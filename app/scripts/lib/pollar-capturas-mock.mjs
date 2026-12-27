// Cliente falso de las capturas, extraído para probarlo sin abrir un navegador.
// La función no puede depender de imports: también se instala como texto mediante DevTools.
export function instalarPollarFalso(window) {
  const subs = { auth: new Set(), wallet: new Set(), confirmation: new Set() };
  const s = { auth: { step: "idle" }, wallet: null, provisioning: null, profile: null };
  const pendientes = new Map();
  const confirmations = new Map();
  const getPendingConfirmations = () => [...confirmations.values()];
  const emitir = () => { for (const cb of subs.confirmation) cb(getPendingConfirmations()); };
  const declined = () => ({ status: "error", code: "SDK_CONFIRMATION_DECLINED" });
  let n = 0;
  function confirmar(input) {
    if (!subs.confirmation.size) return Promise.resolve({ status: "error", code: "SDK_CONFIRMATION_UNAVAILABLE" });
    const id = `confirmacion-${++n}`;
    return new Promise((resolve) => {
      const settle = (answer) => () => {
        if (!confirmations.delete(id)) return;
        emitir();
        resolve(answer);
      };
      confirmations.set(id, { ...input, id, createdAt: new Date().toISOString(), confirm: settle({ status: "confirmed" }), reject: settle(declined()) });
      emitir();
    });
  }
  const pedir = (tipo, datos) => new Promise((resolve) => {
    const id = ++n;
    pendientes.set(id, resolve);
    window.rumboFirmar(JSON.stringify({ id, tipo, ...datos }));
  });
  window.__pollarRespuesta = (id, valor) => { const r = pendientes.get(id); pendientes.delete(id); if (r) r(valor); };
  window.__rumboPollarFalso = {
    ready: async () => undefined,
    getAuthState: () => s.auth,
    getPendingConfirmations,
    onConfirmationRequest: (cb) => { subs.confirmation.add(cb); cb(getPendingConfirmations()); return () => subs.confirmation.delete(cb); },
    onAuthStateChange: (cb) => { subs.auth.add(cb); cb(s.auth); return () => subs.auth.delete(cb); },
    onWalletStateChange: (cb) => { subs.wallet.add(cb); if (s.provisioning) cb(s.provisioning); return () => subs.wallet.delete(cb); },
    getWallet: () => s.wallet,
    getUserProfile: () => s.profile,
    login: () => undefined,
    verifyEmailCode: () => undefined,
    cancelLogin: () => undefined,
    logout: async () => window.__pollarFalso.set({ auth: { step: "idle" }, wallet: null, profile: null }),
    setTrustline: async ({ code, issuer }) => {
      const address = s.wallet?.address;
      if (!address) return { status: "error", code: "SDK_WALLET_REQUIRED" };
      const answer = await confirmar({ kind: "build_sign_submit", network: "STELLAR", operation: "change_trust",
        details: { asset: { type: code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12", code, issuer } } });
      if (answer.status !== "confirmed") return answer;
      if (s.auth.step !== "authenticated" || s.wallet?.address !== address) return declined();
      return pedir("linea", { address, code, issuer });
    },
    signAuthEntry: (entryXdr, opciones) => pedir("autorizacion", { entryXdr, validUntilLedger: opciones.validUntilLedger }),
    stellar: { sep53: { signMessage: (message) => pedir("sep53", { message }) }, sep10: { sign: async () => ({ status: "error" }) } },
  };
  window.__pollarFalso = {
    set(patch) {
      const address = s.wallet?.address;
      Object.assign(s, patch);
      if (s.auth.step !== "authenticated" || s.wallet?.address !== address) {
        for (const p of getPendingConfirmations()) p.reject();
        for (const id of [...pendientes.keys()]) window.__pollarRespuesta(id, declined());
      }
      if ("provisioning" in patch) for (const cb of subs.wallet) cb(s.provisioning);
      for (const cb of subs.auth) cb(s.auth);
    },
  };
}
export const POLLAR_FALSO = `(${instalarPollarFalso.toString()})(window)`;

/** Donde se da el permiso: en la inscripción va adentro de la zona del botón, y en el ingreso es esa zona. */
const PERMISO = ':is(.scene-action [role="group"], .scene-action[role="group"], .pantalla-accion [role="group"])';
export const ACCION_CONFIRMACION = `${PERMISO} .boton-primario`;
/** La misma secuencia en Chrome y en Node: ver permiso, capturarlo, pulsar y recién entonces responder.
 * SEP-53 y Soroban usan el permiso local de Rumbo; la línea usa onConfirmationRequest del falso. */
export async function resolverConfirmacion({ cdp, capturar, sinPedidos, proximoPedido, contestar }, { nombre, autorizar, cancelar, tipo, llave, aceptar = true }) {
  const buttons = `[...document.querySelectorAll(${JSON.stringify(`${PERMISO} button`)})]`;
  const find = `${buttons}.find((b) => !b.disabled && b.textContent.trim() === ${JSON.stringify(aceptar ? autorizar : cancelar)})`;
  if (!(await cdp.waitFor(`!!(${find})`, 30_000)).ok) throw new Error(`${nombre}: no apareció el permiso`);
  sinPedidos();
  await capturar(nombre, ACCION_CONFIRMACION);
  if (!await cdp.eval(`(() => { const b = ${find}; if (!b) return false; b.click(); return true; })()`)) {
    throw new Error(`${nombre}: no se pulsó el botón del permiso`);
  }
  if (!aceptar) {
    if (!(await cdp.waitFor(`${buttons}.length === 0`, 30_000)).ok) throw new Error(`${nombre}: el permiso no se cerró`);
    sinPedidos();
    return;
  }
  const pedido = await proximoPedido();
  if (pedido.tipo !== tipo) throw new Error(`${nombre}: pedido inesperado (${pedido.tipo}, se esperaba ${tipo})`);
  await contestar(pedido, llave);
}
