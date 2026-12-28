# Rumbo en Solana: la arquitectura

Cómo guarda Rumbo en Solana las inscripciones, las entradas y los canjes sin un programa propio. La red principal de Rumbo es Stellar ([docs/architecture.md](architecture.md), en inglés): esta es una segunda edición, en devnet, hecha para la hackatón de Dev3pack, de noviembre de 2026. El resto de la app (escáner sin conexión, panel, importación de la lista de Luma, equipos, premios, insignia para LinkedIn, API y servidor MCP) es la misma de siempre y se describe en [docs/stack.md](stack.md), escrito para la edición de Stellar.

El código vive en `app/src/server/solana/`. Su interfaz es `index.ts`; la app usa la cadena solo a través de lo que ese archivo exporta. Para un tipo de credencial ya publicado, `rumboPass` elige la red por la dirección del contrato. Cambiar `RUMBO_CHAIN` no convierte los contratos existentes a otra red. Los enlaces a contratos y transacciones reconocibles también siguen el identificador. La dirección no configura proveedores por sí sola.

## Elegir al publicar

En la web de Stellar, si el servidor tiene configurada la cuenta de Solana, quien organiza puede elegir la red de prueba antes del primer paso de publicación. Stellar queda seleccionada por defecto. Sin configuración adicional no aparece el selector. Una puerta de dos firmas requiere Stellar. La edición anterior con `RUMBO_CHAIN=solana` sigue siendo exclusiva de Solana.

La pantalla manda `x-rumbo-chain: stellar` o `x-rumbo-chain: solana` en el POST de publicación. Una opción desconocida o Solana sin configurar devuelve 422 (`network_unavailable`). El primer contrato fija la red: los reintentos y las credenciales del equipo usan esa misma red aunque se cierre la pestaña. No hace falta migrar los borradores. La verificación de la red de prueba sigue siendo obligatoria al operar.

## La idea

Solana trae programas nativos que cualquiera puede llamar: el System Program (crea cuentas y mueve SOL), el Memo Program (guarda un texto en la transacción) y el SPL Token Program (mueve tokens). Rumbo usa solo esos tres, desde TypeScript con `@solana/web3.js` y `@solana/spl-token`.

La pieza que importa es `allocateWithSeed` (de la familia de `createAccountWithSeed`). Le da datos y dueño a una cuenta en una dirección que se calcula a partir de una llave base y un texto corto, la semilla. Esa dirección es siempre la misma para la misma base y la misma semilla, pide la firma de la base, y falla si la cuenta ya tiene datos. Si cada hecho que debe pasar una sola vez es una cuenta con una semilla que lo nombra, la red rechaza el segundo intento sin que Rumbo programe nada.

## Las cuentas

La llave base es siempre la del servidor, y el dueño de cada cuenta es el System Program, salvo los mints de los contadores, que son del SPL Token Program. La dirección de cada cuenta se calcula con `PublicKey.createWithSeed(base, semilla, SystemProgram.programId)`. Una semilla mide hasta 32 bytes, así que las semillas de Rumbo son identificadores cortos que combinan la clase de registro y a quien corresponde.

| Cuenta | Una por | Qué guarda | Para qué sirve |
|---|---|---|---|
| El registro del tipo | Tipo de credencial de un evento | Su configuración, en el memo de la transacción que lo crea | Es la dirección del tipo: todas las transacciones lo tocan, así que su historia se lista desde el explorador |
| Los dos contadores | Tipo de credencial de un evento | Un mint SPL para las credenciales emitidas y otro para las entradas, con el servidor como única autoridad. El conteo es el saldo de la cuenta de token del servidor en cada mint | Dar el cupo, el número de credencial y el orden de llegada. No se cuentan en lamports porque cualquiera le puede mandar lamports a cualquier cuenta; tokens de esos mints solo acuña el servidor |
| El contador de entradas de antes | Tipo de credencial de un evento | Se crea junto con el registro (semilla de sha256(registro\|door)). En los tipos publicados antes de los contadores, sus lamports contaban las entradas | Leer esos tipos viejos |
| La credencial | Persona y tipo | Su número de credencial, en los lamports | Que no haya dos inscripciones de la misma persona en el mismo tipo |
| La entrada | Persona y tipo | Que la persona entró. El número de llegada sale del contador de entradas y va en su memo | Que no haya dos entradas |
| El canje | Credencial y beneficio | Que ese beneficio se entregó a esa credencial | Que no haya dos canjes del mismo beneficio. Cada tipo admite hasta 64 beneficios |

La credencial, la entrada y el canje son cuentas de 1 byte. El servidor las fondea y les asigna ese byte con `allocateWithSeed`, que pide su firma y falla si la cuenta ya tiene datos. Una dirección que alguien fondeó desde afuera queda sin datos, así que no cuenta como hecha y el servidor la puede completar igual.

En la cadena no va nada que identifique a una persona: ni nombre ni correo. La app identifica a la persona con una cuenta, y la base guarda a quién corresponde esa cuenta.

## Qué error da cada caso

| Caso | Quién lo rechaza | Qué se ve |
|---|---|---|
| Segunda inscripción de la misma persona | El servidor, antes de mandar; la red, si dos pedidos llegan a la vez | El servidor ve que la cuenta de la credencial ya existe y rechaza el pedido sin mandar ninguna transacción. Si dos pedidos corren a la vez, la asignación de la cuenta falla en la red porque ya está en uso (error 0 del System Program, `AccountAlreadyInUse`; en el registro de la transacción dice `already in use`), y la app lo traduce al mismo rechazo |
| Segunda entrada | El servidor, antes de mandar; la red, si dos pedidos llegan a la vez | Lo mismo, sobre la cuenta de la entrada |
| Segundo canje del mismo beneficio | El servidor, antes de mandar; la red, si dos pedidos llegan a la vez | Lo mismo, sobre la cuenta del canje |
| Inscripción o compra cuando el cupo está lleno | El servidor, antes de mandar | Rechaza el pedido por cupo agotado. No se manda ninguna transacción |
| Canje de quien todavía no entró | El servidor, antes de mandar | Rechaza el pedido porque falta la entrada. No se manda ninguna transacción |
| Compra sin saldo suficiente de USDC de prueba | Nadie: el servidor acuña antes a quien compra lo que le falta | La compra sigue con el saldo acuñado |
| Beneficio fuera de rango (más de 64) | El servidor, antes de mandar | Rechaza el pedido por beneficio inválido. No se manda ninguna transacción |

El error de cuenta en uso significa "esto ya pasó", no "falló la red".

## Los memos

Cada transacción lleva un memo legible, y toca el registro del tipo. Con eso, abrir la dirección del registro en el explorador muestra toda la historia del tipo, en orden, con una línea que dice qué pasó.

| Memo | Cuándo | Qué dice |
|---|---|---|
| (la configuración) | Al crear el registro del tipo | Precio, cupo, 64 lugares para canjes, comisión, quién organiza y la tesorería. No cambia |
| `rumbo\|count` | Justo después de crear el registro | Los dos contadores del tipo, creados |
| `rumbo\|pass` | Una inscripción gratis | La credencial emitida |
| `rumbo\|buy` | Una entrada paga | La credencial emitida y el pago |
| `rumbo\|in` | Una entrada al evento | La entrada marcada |
| `rumbo\|rd` | Un canje | El beneficio entregado |

Los memos nunca llevan nombres ni correos.

La única transacción sin memo es la de preparación de una compra (ver "El pago en una transacción"): no toca el registro del tipo.

## El pago en una transacción

Antes de cobrar, si hace falta, el servidor manda aparte una transacción de preparación, sin memo, que firma y paga solo él. Esa transacción crea las cuentas de token que falten (de quien compra, de quien organiza y de la tesorería). En una red de prueba, además, acuña a quien compra el USDC de prueba que le falte para el precio. Por eso la demo puede comprar con saldo cero.

Una entrada paga es una sola transacción, con sus instrucciones en este orden:

1. Las transferencias de USDC de prueba (SPL Token): a quien organiza, el precio menos la comisión, y a la tesorería, la comisión. Si la comisión es 0, va solo la primera. Si el tipo no tiene quien organiza (o es la misma cuenta que la tesorería), va una sola, por el precio entero, a la tesorería.
2. Si la cuenta de token de quien compra se abrió para esta compra, su cierre: queda en cero y el alquiler vuelve al servidor.
3. La cuenta de la credencial (fondearla y asignarle su byte con `allocateWithSeed`).
4. El aumento del contador de emitidas y una transferencia de 1 lamport al registro, que deja la transacción en su historia.
5. El memo `rumbo|buy`.

Una transacción de Solana es atómica: si cualquier instrucción falla, no se aplica ninguna. Por eso, si el pago falla, no queda credencial, y si la credencial ya existía, no se cobra. La comisión se fija al crear el registro del tipo, en puntos básicos (250 son 2,5 por ciento), y cualquiera puede leerla en su memo. Rumbo no guarda saldo de nadie: el dinero va de quien compra a quien organiza y a la tesorería. El token es USDC de prueba, un mint SPL de 6 decimales en devnet.

Las comisiones de red y la renta de las cuentas las paga el servidor. La transferencia de los tokens la firma la llave de la cuenta de quien compra, que en esta edición guarda el servidor (son cuentas de prueba).

## Quién paga y quién firma

- **Inscripción gratis, entrada al evento y canje:** los firma y los paga el servidor. La persona no necesita saldo ni billetera.
- **Entrada paga:** la firman el servidor (pagador y base de la cuenta nueva) y la llave de la cuenta de quien compra (la transferencia de sus tokens), que en esta edición también guarda el servidor. La persona no necesita billetera.
- **La llave del servidor** (`SOLANA_SECRET_KEY`) vive solo en el entorno del servidor, nunca en el repositorio ni en el navegador.

## Los límites honestos

- **La red hace cumplir la "una sola vez".** Una inscripción, una entrada y un canje por persona y por beneficio: el System Program lo rechaza solo, aunque se caiga o se equivoque el servidor, y aunque dos voluntarios canjeen a la vez.
- **El servidor comprueba, antes de mandar, el cupo y el orden "entrada antes de canje".** Son reglas de Rumbo, no de la red. Quien tenga la llave del servidor podría saltárselas. Las inscripciones y compras de un mismo tipo se ponen en fila (dentro del proceso y, con Postgres, entre instancias con un turno en la base), así que dos simultáneas en el último lugar no pasan el cupo.
- **El número de llegada se calcula antes de mandar.** Las entradas no se ponen en fila: si dos estaciones de la puerta escanean a la vez a dos personas del mismo tipo, las dos pueden quedar con el mismo número de llegada en el memo. El conteo de entradas sí queda bien: cada entrada suma uno.
- **Los tipos publicados antes de los contadores y de las marcas de 1 byte.** Sus marcas tienen 0 bytes y se leen como vacías: hay que volver a publicar esos eventos de prueba en devnet. Sus contadores se crean la primera vez que hacen falta, desde lo que digan en ese momento sus lamports.
- **El servidor es quien firma y paga.** Quien opera el servidor tiene que cuidar su llave. Que la red rechace los repetidos protege contra errores y contra voluntarios que escanean dos veces, no contra quien tenga esa llave.
- **No hay programa propio todavía.** Es el siguiente paso: un programa que haga cumplir también el cupo y el orden, y que reciba el pago, la comisión y el reparto como una sola instrucción verificada en la cadena.
- **Devnet.** La red es de prueba y el USDC no vale plata. Pasar a mainnet pide cambiar el mint y revisar las comisiones. Hasta entonces el servidor se queda en las redes de prueba: al levantar le pregunta al nodo su bloque génesis, si no es el de devnet ni el de testnet no arranca, y mientras el nodo no conteste no manda nada.
- **Lo que no va a la cadena.** Nombres, correos, lo que compró cada persona y los equipos viven en la base de datos, con acceso por fila.

## Lo que cuesta

Medido en devnet: una inscripción gratis, una entrada y un canje cuestan unos 0,00066 SOL cada uno, que es la renta de una cuenta de 1 byte (655.320 lamports) más la comisión de 5.000. Los paga el servidor. Esa renta queda inmovilizada: sin un programa no hay forma de cerrar esas cuentas.

## La demo publicada

Está en <https://rumbo-solana.vercel.app>. Su evento de muestra fue en noviembre: los códigos de sus puestos vencieron el 1 de diciembre de 2026, así que el escáner ya no abre ahí.

## Evidencia en devnet

La dirección del servidor firma cada registro, credencial, entrada y canje:

[`44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr`](https://explorer.solana.com/address/44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr?cluster=devnet)

Las transacciones del recorrido (inscripción gratis, entrada paga, entrada al evento, canje y los repetidos rechazados):

| Paso | En el explorador |
|---|---|
| Registro de un tipo de credencial gratis (cupo 5, 64 lugares para canjes) | [`2LgVctouTTtkJtUD9xiXmjTNqdBoi5BM8FM18TF7oFaa`](https://explorer.solana.com/address/2LgVctouTTtkJtUD9xiXmjTNqdBoi5BM8FM18TF7oFaa?cluster=devnet) |
| Inscripción gratis, credencial número 1 | [`4dDdYwtLrG...`](https://explorer.solana.com/tx/4dDdYwtLrGH4KV6FKEdkpHxodkDX8tiWu58SQuzAwmbzHfaKpoaiC3M4Ld4MdjyzdVxPE4RaoE7Pj3JzAfMtzxb6?cluster=devnet) |
| Entrada por la puerta | [`5oLMaw6b22...`](https://explorer.solana.com/tx/5oLMaw6b22911XCHXHDt47BByzK4746Szh1vZ7YLN84SuzTH9qTi25B166L22t9kpxdiPQvhk22ZCxczhwvN2D6a?cluster=devnet) |
| Canje del beneficio 0 | [`568WeojdsC...`](https://explorer.solana.com/tx/568WeojdsCKKeZZg2G1Q1g2qVZEuop3AAp2rFQksUNC2642e9p8iazQcFbzVccf3PnNxyx1hpPWhAf85XaPy5Av?cluster=devnet) |
| Registro de un tipo pago (10 USDC de prueba, comisión de 2,5 por ciento) | [`CSzjA88gdWLqce7C4fZomKSK7AgBPrmXqmx26ARU7FhT`](https://explorer.solana.com/address/CSzjA88gdWLqce7C4fZomKSK7AgBPrmXqmx26ARU7FhT?cluster=devnet) |
| Entrada paga: 9,75 a quien organiza y 0,25 a la tesorería, en una sola transacción | [`64QxmqXbno...`](https://explorer.solana.com/tx/64QxmqXbno3BAnzZ5oYyEhXTGxtLvyxQf6p6fFZvbTSyhTt7iGmkiAR1gFqLpn13DEV8DWp7j4grTZ4jUQ1HGnEm?cluster=devnet) |
| Mint del USDC de prueba | [`9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe`](https://explorer.solana.com/address/9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe?cluster=devnet) |

En la misma corrida se rechazaron la segunda inscripción, la segunda entrada, el segundo canje y un canje antes de entrar. La transcripción entera está en [app/demo/solana-devnet.txt](../app/demo/solana-devnet.txt).

## Cómo correrla

La app está en `app/`. Hace falta Node 24 y pnpm.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
pnpm setup:dev   # crea tu .env.local con cuentas propias; no copies uno de otra máquina
```

Poné estas variables en `app/.env.local` (no lo pises con `cp .env.example .env.local` si ya existe):

| Variable | Qué hace |
|---|---|
| `RUMBO_CHAIN=solana` | Configura la edición de Solana, sin cambiar la red de los contratos existentes |
| `NEXT_PUBLIC_RUMBO_CHAIN=solana` | Las páginas nombran a Solana y muestran sus direcciones y enlaces al explorador; si falta, se toma de `RUMBO_CHAIN` al compilar (hay que definirla antes del build) |
| `SOLANA_RPC_URL` | El endpoint RPC (una URL de devnet) |
| `SOLANA_SECRET_KEY` | La llave del servidor: el JSON con los 64 bytes (el formato de la CLI de Solana). Firma y paga. Nunca se sube al repositorio |

```bash
pnpm seed                           # el evento de muestra, con sus registros en Solana
pnpm dev                            # la app en http://localhost:3000
node scripts/solana-recorrido.mjs   # el recorrido en devnet, imprime cada firma
```

La cuenta del servidor necesita SOL de devnet para las comisiones y la renta (https://faucet.solana.com); sin eso, `pnpm seed` no crea los registros. El USDC de prueba es un mint SPL de 6 decimales en devnet.

## Cómo se prueba

Las pruebas de la app (`pnpm test` y `pnpm test:pg`, en `app/`) corren sin red: ponen en `globalThis.__rumboSolanaPass` una capa de mentira en memoria que cumple la misma interfaz que la de verdad. El recorrido real sobre devnet lo hace `node scripts/solana-recorrido.mjs`, que imprime la firma de cada transacción. El CI está en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).
