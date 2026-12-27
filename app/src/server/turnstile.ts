// Las dos variables se leen en el servidor. A la página solo se le pasa la clave pública.
export function turnstileSiteKey(): string | null {
  return (process.env.TURNSTILE_SECRET_KEY?.trim() && process.env.TURNSTILE_SITE_KEY?.trim()) || null;
}

export async function verifyTurnstile(token: unknown): Promise<boolean> {
  if (!turnstileSiteKey()) return true;
  if (typeof token !== "string" || token.length > 2048 || !token.trim()) return false;

  // Una caída de Siteverify no frena la fila. Una respuesta negativa sí, incluso si el token ya se usó.
  try {
    const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response: token }),
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
      redirect: "error",
    });
    if (result.status >= 500) return true;
    if (!result.ok) return false;
    return (await result.json())?.success === true;
  } catch (error) {
    return !(error instanceof SyntaxError);
  }
}
