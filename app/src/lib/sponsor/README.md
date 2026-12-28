# Auspiciar desde el celular

El lado del celular de quien pone la plata. Las pantallas llaman a una función por gesto y dibujan `view`; todo lo demás (las llaves, qué se firma, insistir, retomar) pasa acá adentro. El lado del servidor está en [`server/presencia/celular`](../../server/presencia/celular).

```ts
// El juego de /auspiciar. `deal` viene con la página (gameDeal) o de GET /api/auspiciar; null es que no se ofrece.
const game = createGame({ deal, onChange: setView });
await game.resume();        // al abrir: si este celular ya jugó, vuelve a ese paso. No crea nada
void game.warmUp();         // baja la librería y prepara las llaves. No le pide nada al servidor
void game.prepare();        // con el primer gesto: crea su cuenta en la red, y el toque espera cinco segundos menos
await game.deposit();       // pone 5 USDC. Mientras tanto `view.doing` dice qué está pasando
const who = await game.next();   // quien llega: { person, name, code }. `code` es su QR de este momento
await game.read(who);       // se la ve adentro desde el toque, y termina cuando la red la contó. A la que sigue se la puede leer sin esperar
await game.cheat();         // alguien quiere sumar a una persona sin este celular: `state.cheat.code` es 102
await game.finish();        // lo que sobra vuelve: `state.returned`

// Un evento de verdad, con el enlace que mandó quien organiza.
const sponsor = createEventSponsor({ token, eventId, deal, onChange: setView });
await sponsor.deposit();
await sponsor.setPhone(key, true);   // ese celular de la puerta cuenta. Con false, deja de contar
```

Si algo no se pudo, lanzan `SponsorFailed` con el motivo en `error` (`SponsorError` en [`types.ts`](types.ts), más `offline` y `wont_sign`). Llamar otra vez a la misma función sigue desde donde quedó: nunca deposita dos veces. Lo que adelanta trabajo, `warmUp` y `prepare`, no lanza nunca: si algo no se puede, lo dice el toque.

| Archivo | Qué es |
|---|---|
| [`game.ts`](game.ts), [`event.ts`](event.ts) | Los dos usos, con sus gestos |
| [`desk.ts`](desk.ts) | Lo que comparten: pedir, firmar lo que falta, insistir |
| [`signing.ts`](signing.ts) | Lo que se firma. Es lo que trae la librería de Stellar, y se importa recién cuando hace falta |
| [`phone-keys.ts`](phone-keys.ts) | Las llaves, que nacen en el navegador y no salen |
| [`ownership.ts`](ownership.ts) | La prueba de que la cuenta es de este celular |
| [`types.ts`](types.ts) | Lo que se dicen el celular y el servidor |

Para verlo sin esperar a la red: `node scripts/auspiciar-local.mjs`, desde `app/`.
