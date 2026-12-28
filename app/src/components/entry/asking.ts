// Pedirle algo al servidor desde una escena, sin que se rompa si la conexión se corta en el medio.

/** El redirect de una acción del servidor llega como un error, y no lo es: es la navegación a la credencial. */
export function isNavigation(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

interface CanFail {
  /** Lo que falló, ya traducido. */
  error?: string;
}

/** La misma acción, pero si el servidor no llega a contestar vuelve con ese texto: la persona sigue en la escena y prueba otra vez. */
export function orSay<State extends CanFail>(action: (prev: State, form: FormData) => Promise<State>, error: string): (prev: State, form: FormData) => Promise<State | CanFail> {
  return async (prev, form) => {
    try {
      return await action(prev, form);
    } catch (cause) {
      if (isNavigation(cause)) throw cause;
      console.warn("[inscripcion] El servidor no contestó", cause);
      return { error };
    }
  };
}
