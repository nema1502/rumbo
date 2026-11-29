# Rumbo en Solana: la arquitectura

Cómo guarda Rumbo en Solana las inscripciones, las entradas y los canjes sin un programa propio. Es la edición de la hackatón de Dev3pack. El resto de la app (escáner sin conexión, panel, importación de la lista de Luma, equipos, premios, insignia para LinkedIn, API y servidor MCP) es la misma de siempre y se describe en [docs/stack.md](stack.md), escrito para la edición anterior, en la red de prueba de Stellar.

El código vive en `app/src/server/solana/`. Su interfaz es `index.ts`; la app usa la cadena solo a través de lo que ese archivo exporta, y se elige con `RUMBO_CHAIN=solana`.

## La idea

Solana trae programas nativos que cualquiera puede llamar: el System Program (crea cuentas y mueve SOL), el Memo Program (guarda un texto en la transacción) y el SPL Token Program (mueve tokens). Rumbo usa solo esos tres, desde TypeScript con `@solana/web3.js` y `@solana/spl-token`.

La pieza que importa es `createAccountWithSeed`. Crea una cuenta en una dirección que se calcula a partir de una llave base y un texto corto, la semilla. Esa dirección es siempre la misma para la misma base y la misma semilla, y una cuenta no se puede crear dos veces. Si cada hecho que debe pasar una sola vez es una cuenta con una semilla que lo nombra, la red rechaza el segundo intento sin que Rumbo programe nada.

## Las cuentas

La llave base es siempre la del servidor, y el dueño de cada cuenta es el System Program. La dirección de cada cuenta se calcula con `PublicKey.createWithSeed(base, semilla, SystemProgram.programId)`. Una semilla mide hasta 32 bytes, así que las semillas de Rumbo son identificadores cortos que combinan la clase de registro y a quien corresponde.

| Cuenta | Una por | Qué guarda | Para qué sirve |
|---|---|---|---|
| El registro del tipo | Tipo de credencial de un evento | Sus lamports cuentan las credenciales emitidas y las entradas. Su configuración va en el memo de la transacción que lo crea | Es la dirección del tipo: todas las transacciones lo tocan, así que su historia se lista desde el explorador |
| La credencial | Persona y tipo | Su número de credencial, en los lamports | Que no haya dos inscripciones de la misma persona en el mismo tipo |
| La entrada | Persona y tipo | Que la persona entró. El orden de llegada se lee del conteo de entradas en el registro | Que no haya dos entradas |
| El canje | Credencial y beneficio | Que ese beneficio se entregó a esa credencial | Que no haya dos canjes del mismo beneficio. Cada tipo admite hasta 64 beneficios |

En la cadena no va nada que identifique a una persona: ni nombre ni correo. La app identifica a la persona con una cuenta, y la base guarda a quién corresponde esa cuenta.

## Qué error da cada caso

| Caso | Quién lo rechaza | Qué se ve |
|---|---|---|
| Segunda inscripción de la misma persona | La red: el System Program | La creación de la cuenta falla porque ya está en uso (error 0 del System Program, `AccountAlreadyInUse`; en el registro de la transacción dice `already in use`) |
| Segunda entrada | La red: el System Program | El mismo error, sobre la cuenta de la entrada |
| Segundo canje del mismo beneficio | La red: el System Program | El mismo error, sobre la cuenta del canje |
| Inscripción o compra cuando el cupo está lleno | El servidor, antes de mandar | Rechaza el pedido por cupo agotado. No se manda ninguna transacción |
| Canje de quien todavía no entró | El servidor, antes de mandar | Rechaza el pedido porque falta la entrada. No se manda ninguna transacción |
| Compra sin saldo suficiente de USDC de prueba | La red: el SPL Token Program | La transferencia falla y la transacción entera se revierte: no se crea la credencial y no se cobra nada |
| Beneficio fuera de rango (más de 64) | El servidor, antes de mandar | Rechaza el pedido por beneficio inválido. No se manda ninguna transacción |

El error de cuenta en uso significa "esto ya pasó", no "falló la red".

## Los memos

Cada transacción lleva un memo legible, y toca el registro del tipo. Con eso, abrir la dirección del registro en el explorador muestra toda la historia del tipo, en orden, con una línea que dice qué pasó.

| Memo | Cuándo | Qué dice |
|---|---|---|
| (la configuración) | Al crear el registro del tipo | Precio, cupo, 64 lugares para canjes, comisión, quién organiza y la tesorería. No cambia |
| `rumbo\|pass` | Una inscripción gratis | La credencial emitida |
| `rumbo\|buy` | Una entrada paga | La credencial emitida y el pago |
| `rumbo\|in` | Una entrada al evento | La entrada marcada |
| `rumbo\|rd` | Un canje | El beneficio entregado |

Los memos nunca llevan nombres ni correos.

## El pago en una transacción

Una entrada paga es una sola transacción con tres instrucciones:

1. Crear la cuenta de la credencial (`createAccountWithSeed`).
2. Transferir a quien organiza su parte del precio (SPL Token).
3. Transferir la comisión a la tesorería (SPL Token).

El memo `rumbo|buy` viaja en la misma transacción. Una transacción de Solana es atómica: si cualquier instrucción falla, no se aplica ninguna. Por eso, si el pago falla, no queda credencial, y si la credencial ya existía, no se cobra. La comisión se fija al crear el registro del tipo, en puntos básicos (250 son 2,5 por ciento), y cualquiera puede leerla en su memo. Rumbo no guarda saldo de nadie: el dinero va de quien compra a quien organiza y a la tesorería. El token es USDC de prueba, un mint SPL de 6 decimales en devnet.

Las comisiones de red y la renta de las cuentas las paga el servidor. Quien compra firma con su propia llave la transferencia de sus tokens.

## Quién paga y quién firma

- **Inscripción gratis, entrada al evento y canje:** los firma y los paga el servidor. La persona no necesita saldo ni billetera.
- **Entrada paga:** la firman el servidor (pagador y dueño de la cuenta nueva) y quien compra (la transferencia de sus tokens).
- **La llave del servidor** (`SOLANA_SECRET_KEY`) vive solo en el entorno del servidor, nunca en el repositorio ni en el navegador.

## Los límites honestos

- **La red hace cumplir la "una sola vez".** Una inscripción, una entrada y un canje por persona y por beneficio: el System Program lo rechaza solo, aunque se caiga o se equivoque el servidor, y aunque dos voluntarios canjeen a la vez.
- **El servidor comprueba, antes de mandar, el cupo y el orden "entrada antes de canje".** Son reglas de Rumbo, no de la red. Quien tenga la llave del servidor podría saltárselas, y dos inscripciones simultáneas en el último lugar podrían pasar el cupo.
- **El servidor es quien firma y paga.** Quien opera el servidor tiene que cuidar su llave. Que la red rechace los repetidos protege contra errores y contra voluntarios que escanean dos veces, no contra quien tenga esa llave.
- **No hay programa propio todavía.** Es el siguiente paso: un programa que haga cumplir también el cupo y el orden, y que reciba el pago, la comisión y el reparto como una sola instrucción verificada en la cadena.
- **Devnet.** La red es de prueba y el USDC no vale plata. Pasar a mainnet pide cambiar el mint y revisar las comisiones.
- **Lo que no va a la cadena.** Nombres, correos, lo que compró cada persona y los equipos viven en la base de datos, con acceso por fila.

## Cómo se prueba

Las pruebas de la app (`pnpm test` y `pnpm test:pg`, en `app/`) corren sin red: ponen en `globalThis.__rumboSolanaPass` una capa de mentira en memoria que cumple la misma interfaz que la de verdad. El recorrido real sobre devnet lo hace `node scripts/solana-recorrido.mjs`, que imprime la firma de cada transacción. El CI está en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).
