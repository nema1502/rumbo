// Lo primero que corre el servidor de Next al levantar, una vez por instancia. Si a la base le falta lo que
// necesita (con Postgres: DATABASE_URL y RUMBO_DATA_KEY), la instancia no arranca y el registro dice qué falta,
// en vez de fallar después, en el primer pedido. Durante el build no se comprueba: ahí la base no se usa.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { assertDataConfig } = await import("./server/base/index.ts");
    assertDataConfig();
    if (process.env.VERCEL_ENV === "production") {
      const { hasPublicBaseUrl } = await import("./server/env.ts");
      if (!hasPublicBaseUrl()) throw new Error("NEXT_PUBLIC_BASE_URL debe ser el origen público de la app. Set it to the app's public origin.");
    }
  }
}
