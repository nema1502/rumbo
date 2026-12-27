// El ingreso a Rumbo, en lo que comparten el servidor y el navegador: la cookie que solo avisa que hay una sesión,
// y a dónde se puede volver después de entrar. Sin dependencias.

/**
 * Vale "1" mientras hay una sesión abierta. La puede leer el navegador (la portada y la cabecera eligen con ella
 * entre "Entrar" y "Mi cuenta") y no abre nada: quien da acceso es la cookie de la sesión, que no se puede leer.
 */
export const ACCOUNT_COOKIE = "rumbo.cuenta";

export const LOGIN_PATH = "/entrar";
export const ACCOUNT_PATH = "/cuenta";

/** Las partes de la app a las que se vuelve después de entrar: el panel, la cuenta y los eventos. */
const RETURN_ROOTS: ReadonlySet<string> = new Set(["admin", "cuenta", "e", "eventos"]);
/**
 * Una ruta propia, tramo por tramo: letras, números y guiones, que es lo que tienen las direcciones de Rumbo. Quedan
 * afuera "//otro.sitio", la barra invertida, los puntos ("..") y el signo de porcentaje, y con él cualquier cosa
 * escondida con una codificación o con dos.
 */
const RETURN_PATH_RE = /^\/([A-Za-z0-9_-]+)(?:\/[A-Za-z0-9_-]+)*\/?$/;
const RETURN_MAX = 300;
/** Lo que no viaja en la vuelta: la clave de un panel o de una credencial, y otra vuelta adentro de esta. */
const RETURN_DROPS = ["k", "volver"] as const;

/**
 * A dónde se vuelve después de entrar (?volver=): solo una ruta de la propia app, y sin la clave que traiga. Con la
 * clave, un enlace armado por otra persona dejaría en este navegador un panel que no es de quien entra. Null si no
 * sirve: se va a la cuenta.
 */
export function safeAppPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > RETURN_MAX) return null;
  const [beforeHash = ""] = raw.split("#", 1);
  const at = beforeHash.indexOf("?");
  const path = at < 0 ? beforeHash : beforeHash.slice(0, at);
  const root = RETURN_PATH_RE.exec(path)?.[1];
  if (!root || !RETURN_ROOTS.has(root)) return null;
  const query = new URLSearchParams(at < 0 ? "" : beforeHash.slice(at + 1));
  for (const name of RETURN_DROPS) query.delete(name);
  const rest = query.toString();
  return rest ? `${path}?${rest}` : path;
}

/** El enlace para entrar y volver a `back`; sin una vuelta que sirva, el ingreso a secas (que lleva a la cuenta). */
export function loginHref(back?: string | null): string {
  const path = safeAppPath(back);
  return path ? `${LOGIN_PATH}?volver=${encodeURIComponent(path)}` : LOGIN_PATH;
}
