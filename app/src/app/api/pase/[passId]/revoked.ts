/** Solo después de verificar la clave personal. */
export function revoked() {
  return Response.json({ error: "revoked" }, { status: 403, headers: { "Cache-Control": "no-store" } });
}
