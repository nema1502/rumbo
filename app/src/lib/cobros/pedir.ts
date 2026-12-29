// Un pedido que se corta solo si no contesta a tiempo, o cuando ya no hace falta. A mano y no con AbortSignal.any ni
// AbortSignal.timeout: faltan en celulares que todavía se usan.
export async function pedir<A>(url: string, { body, timeoutMs, stop, headers = {} }: { body?: unknown; timeoutMs: number; stop?: AbortSignal; headers?: Record<string, string> }): Promise<{ status: number; data: A }> {
  const control = new AbortController();
  const cut = () => control.abort();
  const timer = setTimeout(cut, timeoutMs);
  stop?.addEventListener("abort", cut);
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: control.signal,
      ...(body === undefined ? { headers } : { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }),
    });
    return { status: res.status, data: (await res.json()) as A };
  } finally {
    clearTimeout(timer);
    stop?.removeEventListener("abort", cut);
  }
}

/** Un id al azar para un pedido que se puede repetir. También sin https, donde crypto.randomUUID no está. */
export const newRequestId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
