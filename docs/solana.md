# Rumbo en Solana: la arquitectura

Cómo guarda Rumbo en Solana las inscripciones, las entradas y los canjes sin un programa propio. Es la edición de la hackatón de Dev3pack. El resto de la app (escáner sin conexión, panel, importación de la lista de Luma, equipos, premios, insignia para LinkedIn, API y servidor MCP) es la misma de siempre y se describe en [docs/stack.md](stack.md), escrito para la edición anterior, en la red de prueba de Stellar.

El código vive en `app/src/server/solana/`. Su interfaz es `index.ts`; la app usa la cadena solo a través de lo que ese archivo exporta, y se elige con `RUMBO_CHAIN=solana`.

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
| Compra sin saldo suficiente de USDC de prueba | Nadie en una red de prueba: el servidor acuña antes a quien compra lo que le falta. En mainnet-beta, el servidor, antes de mandar | En una red de prueba la compra sigue con el saldo acuñado. En mainnet-beta rechaza el pedido porque no le alcanza el USDC (código 10). No se manda ninguna transacción |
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

Antes de cobrar, si hace falta, el servidor manda aparte una transacción de preparación, sin memo, que firma y paga solo él. Esa transacción crea las cuentas de token que falten (de quien compra, de quien organiza y de la tesorería). En una red de prueba, además, acuña a quien compra el USDC de prueba que le falte para el precio. Por eso la demo puede comprar con saldo cero. En mainnet-beta no se acuña nada: si no alcanza, el servidor rechaza el pedido antes de mandar.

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
- **Devnet.** La red es de prueba y el USDC no vale plata. Pasar a mainnet pide cambiar el mint y revisar las comisiones.
- **Lo que no va a la cadena.** Nombres, correos, lo que compró cada persona y los equipos viven en la base de datos, con acceso por fila.

## Cómo se prueba

Las pruebas de la app (`pnpm test` y `pnpm test:pg`, en `app/`) corren sin red: ponen en `globalThis.__rumboSolanaPass` una capa de mentira en memoria que cumple la misma interfaz que la de verdad. El recorrido real sobre devnet lo hace `node scripts/solana-recorrido.mjs`, que imprime la firma de cada transacción. El CI está en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).
