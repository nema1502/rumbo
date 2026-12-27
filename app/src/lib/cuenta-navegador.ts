// La cookie que avisa que hay una sesión (cuenta.ts), del lado del navegador: leerla, corregirla y enterarse cuando
// cambia. No abre nada; sirve para que la cabecera diga "Entrar" o "Mi cuenta" sin consultar la base en cada página.
import { ACCOUNT_COOKIE } from "./cuenta.ts";

const CHANGED = "rumbo:cuenta";
const MAX_AGE_S = 30 * 24 * 3600;

export function readAccountCookie(): boolean {
  return document.cookie.split("; ").includes(`${ACCOUNT_COOKIE}=1`);
}

/** Deja la cookie como dice el servidor: puede haber quedado de una sesión que venció, o faltar en una de antes. */
export function writeAccountCookie(signedIn: boolean): void {
  if (readAccountCookie() !== signedIn) {
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${ACCOUNT_COOKIE}=${signedIn ? "1" : ""}; path=/; max-age=${signedIn ? MAX_AGE_S : 0}; samesite=lax${secure}`;
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Avisa cuando cambia en esta pestaña, y al volver a ella: se pudo entrar o salir en otra. */
export function onAccountCookieChange(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  window.addEventListener("focus", callback);
  return () => {
    window.removeEventListener(CHANGED, callback);
    window.removeEventListener("focus", callback);
  };
}
