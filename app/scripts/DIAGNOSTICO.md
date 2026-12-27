# Antes de abrir la puerta

Desde `app/`, con el entorno del despliegue, corré **`pnpm diagnostico`** (en inglés, `pnpm diagnostico --en`). Lee las variables del proceso y, si existe, completa las que faltan con `.env.local`. Usá las mismas variables de Stellar y de la base que usa la app. No pegues claves en la línea de comandos.

**Salida:** 0 si todo da SÍ, 1 si hay algún NO (cada uno indica qué revisar), 2 si el diagnóstico no pudo terminar. Corregí lo indicado y repetí. No muestra direcciones, claves ni errores de los proveedores.

Solo hace lecturas. Requiere `RUMBO_REPO=postgres` y la base ya migrada: abrir SQLite o PGlite desde la app aplicaría migraciones. No crea cuentas, no recarga saldo y no manda transacciones.

| Comprobación | Qué significa SÍ |
| --- | --- |
| Red de prueba | El RPC devuelve un estado saludable y confirma que es Stellar testnet. Si falla no se consultan contratos. |
| Friendbot | Responde a HEAD sin destinatario (2xx, 400 por falta de cuenta o 405 por el método). No prueba que pueda entregar fondos. |
| Saldo disponible | Horizon muestra suficiente XLM después de descontar reservas y compromisos de venta. Ver estimación abajo. |
| Firma de la puerta | La puerta que declara cada contrato de pase coincide con la que usa el servidor o con la puerta de dos firmas, según corresponda. Lee `info` por simulación; no firma. |
| Enlaces | `NEXT_PUBLIC_BASE_URL` es un origen HTTP o HTTPS no local. No consulta DNS. Vercel exige ese valor al arrancar en producción, no durante el build ni en capturas locales. |
| Solo por lista | Las entradas de `RUMBO_LIST_ONLY_EVENTS` coinciden con direcciones actuales, incluidos borradores. Vacía también es válida: comprobá aparte que estén todos los eventos que querías cerrar. |

## Cómo se estima el saldo

Se cuentan los eventos publicados que todavía no terminaron, incluidos los de lista. Si falta el cierre se usa el vencimiento de los códigos de puesto, como en la pantalla en vivo. Sin eventos abiertos no hay contratos que comparar y solo se exige el piso de saldo.

- Se reserva una sola vez el piso de **1.000 XLM** para comisiones (`SPONSOR_FLOOR_XLM`).
- Se suman **2 XLM por plaza** de cada evento (`NEW_ACCOUNT_XLM`, lo que cuesta preparar una cuenta). Por ejemplo, con cupos de 100 y 50 se exigen 1.300 XLM disponibles. Sin cupo positivo el resultado es NO: no se puede estimar un máximo.
- Es una previsión, no una garantía: cuenta incluso plazas ya cubiertas, sin suponer recargas ni cuentas de repuesto. No estima compras de USDC, roles fuera del cupo ni variaciones de las comisiones.

Si el panel muestra una demora del servidor, ya recibió lecturas y encontró errores al sincronizarlas. No hace este diagnóstico al mostrar el panel ni atribuye la demora a una causa sin comprobarla.
