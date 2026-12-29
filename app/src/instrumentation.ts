// Lo primero que corre el servidor de Next al levantar, una vez por instancia. Si a la base le falta lo que
// necesita (con Postgres: DATABASE_URL y RUMBO_DATA_KEY), la instancia no arranca y el registro dice qué falta,
// en vez de fallar después, en el primer pedido. Durante el build no se comprueba: ahí la base no se usa.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    // Los enlaces: se avisa y se sigue, porque salen igual con el dominio que Vercel le dio al proyecto (baseUrl). Next guarda un
    // arranque que falló, y por esta variable no contestaría ni la página del evento.
    if (process.env.VERCEL_ENV === "production") {
      const { hasPublicBaseUrl } = await import("./server/env.ts");
      if (!hasPublicBaseUrl()) console.error("[enlaces] NEXT_PUBLIC_BASE_URL falta o no es pública: tiene que ser la dirección de la app, como https://rum.bo.");
    }
    const { assertDataConfig } = await import("./server/base/index.ts");
    assertDataConfig();
    if (process.env.RUMBO_CHAIN?.trim().toLowerCase() === "solana") {
      const { OtherSolanaNetwork, assertSolanaTestnet } = await import("./server/solana/red.ts");
      // En otra red no arranca. Con el nodo caído sí: Next guarda un arranque que falló, y esa instancia ya no contestaría
      // ni la página del evento. Nada sale sin comprobar la red: cada operación vuelve a preguntar (getSolanaPass).
      await assertSolanaTestnet().catch((error: Error) => {
        if (error instanceof OtherSolanaNetwork) throw error;
        console.warn(`[solana] ${error.message} El servidor arranca igual, y no opera hasta comprobarlo.`);
      });
    }
    if (process.env.RUMBO_RETENTION === "enabled") {
      const { programarRetencion } = await import("./server/retencion/tarea.ts");
      programarRetencion();
    }
  }
}
