// En el proyecto de ensayo, el destino autorizado se fija aparte de la cadena que trae la clave.
// En un pooler, el servidor y la base pueden ser idénticos para dos proyectos: importa el usuario entero.
export function rehearsalConfigured(): boolean {
  return process.env.RUMBO_ENSAYO !== undefined || process.env.RUMBO_ENSAYO_DESTINO !== undefined;
}

/** Una conexión ya entregada tampoco puede pasar de un entorno a otro. Los motores locales no tienen destino de ensayo. */
export function assertCurrentTarget(expected?: string): void {
  assertRehearsalTarget(process.env.DATABASE_URL);
  if (expected !== process.env.RUMBO_ENSAYO_DESTINO) {
    throw new Error("Cambió el destino de ensayo: cerrá la base antes de cambiar de entorno.");
  }
}

export function assertRehearsalTarget(raw: string | undefined): void {
  if (!rehearsalConfigured()) return;
  const { RUMBO_ENSAYO, RUMBO_ENSAYO_DESTINO, RUMBO_REPO } = process.env;
  if (RUMBO_ENSAYO !== "1" || !RUMBO_ENSAYO_DESTINO || RUMBO_REPO !== "postgres") {
    throw new Error("Configuración de ensayo incompleta: se requieren RUMBO_ENSAYO=1, RUMBO_ENSAYO_DESTINO y RUMBO_REPO=postgres.");
  }
  // Validar la cadena cruda: URL normaliza rutas y el driver admite varios hosts y opciones en la consulta.
  const parts = /^postgres(?:ql)?:\/\/([\w.-]+):([^@/?#\s\\]+)@([\w.-]+):([1-9]\d{0,4})\/([\w-]+)$/.exec(raw ?? "");
  if (parts) {
    const [, user, password, host, port, database] = parts;
    if (Number(port) <= 65535 && `${user}@${host}:${port}/${database}` === RUMBO_ENSAYO_DESTINO) {
      try {
        if (!decodeURIComponent(password).includes("\0")) return;
      } catch {
        // No propagar errores de decodificación de la clave.
      }
    }
  }
  throw new Error("DATABASE_URL no corresponde al destino autorizado del ensayo (usuario@servidor:puerto/base, sin parámetros).");
}
