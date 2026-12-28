// In English: what this browser lets a page keep, for all its tabs or for this one. With cookies blocked, even naming localStorage
// throws, and some browsers that come inside other apps do not have it.
//
// Lo que este navegador deja guardar, para todas sus pestañas o para esta sola. Con las cookies bloqueadas, hasta nombrar
// localStorage falla, y en algún navegador de los que vienen adentro de otra app ni existe.
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function open(name: "localStorage" | "sessionStorage"): Store | null {
  try {
    return globalThis[name] ?? null;
  } catch {
    return null;
  }
}

/** Lo de este navegador, que ven todas sus pestañas. Null si no deja ni nombrarlo. */
export const browserStore = (): Store | null => open("localStorage");

const PROBE = "rumbo.guarda";

/** Si lo que se anota ahí queda anotado: hay navegadores que lo muestran y no dejan escribir. */
export function keeps(store: Store | null): store is Store {
  if (!store) return false;
  try {
    store.setItem(PROBE, "1");
    const isKept = store.getItem(PROBE) === "1";
    store.removeItem(PROBE);
    return isKept;
  } catch {
    return false;
  }
}

/** Si las cookies quedan. Se prueba: con todas bloqueadas, `navigator.cookieEnabled` puede decir igual que sí. */
export function keepsCookies(): boolean {
  document.cookie = `${PROBE}=1; path=/; samesite=lax`;
  const isKept = document.cookie.includes(`${PROBE}=1`);
  document.cookie = `${PROBE}=; path=/; max-age=0`;
  return isKept;
}

/** El nombre de la ventana: pasa de una página a la que sigue en la misma pestaña, y ninguna otra lo ve. */
const windowName: Store = {
  getItem: () => window.name || null,
  setItem: (_key, text) => void (window.name = text),
  removeItem: () => void (window.name = ""),
};

/** Lo de esta pestaña, que se va con ella. Donde no dejan guardar nada queda su nombre, y entra una sola cosa. */
export function tabStore(): Store {
  const own = open("sessionStorage");
  return keeps(own) ? own : windowName;
}
