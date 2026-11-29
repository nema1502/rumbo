<div align="center">

# Rumbo

### Eventos de comunidad sobre Solana. Inscripción gratis o entradas pagas, y todo el evento operado desde un QR.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Hecho sobre Solana](https://img.shields.io/badge/hecho%20sobre-Solana-14f195?style=flat-square)](https://solana.com)
[![Red: devnet](https://img.shields.io/badge/red-devnet-ffc629?style=flat-square)](#evidencia-en-devnet)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-14b8a6?style=flat-square)](LICENSE)

**[Demo en vivo](https://rumbo-solana.vercel.app)** | [English](README.md) | [Qué resuelve](#qué-resuelve) | [Lo hecho en la hackatón](#lo-hecho-en-la-hackatón-y-lo-que-existía-antes) | [Cómo funciona en Solana](#cómo-funciona-en-solana) | [Evidencia en devnet](#evidencia-en-devnet) | [Cómo correrlo](#cómo-correrlo) | [Pruebas y CI](#pruebas-y-ci) | [Quiénes](#quiénes)

</div>

---

Un evento de comunidad hoy son seis herramientas y una planilla. La inscripción vive en una, las credenciales en otra, los vales del almuerzo son papelitos o una columna que alguien tilda a mano, el merch se vende por mensajes y el informe para quien auspicia se arma de memoria.

**Rumbo pone todo el evento en un solo lugar.** Inscribirse es gratis, y lo pago (entrada, merch, taller) es opcional. Cada asistente recibe una credencial con un QR. El voluntariado lo escanea para marcar la entrada y para entregar lo que le corresponde a cada persona: el almuerzo, una polera, un premio. Cada entrada y cada canje ocurre una sola vez, y quien auspicia ve exactamente qué se entregó.

Rumbo corre en Solana. Su capa de Solana la construimos para la hackatón global de Dev3pack. **No hay programa propio.** Rumbo llama a los programas nativos de Solana (System, Memo y SPL Token) desde TypeScript, y la propia red rechaza la segunda inscripción, la segunda entrada y el segundo canje.

## Qué resuelve

- **Una herramienta para todo el evento:** inscripción, credencial, entrada, canjes, premios, equipos e informe para quien auspicia.
- **Entradas pagas sin pasarela de pagos:** quien compra le paga a quien organiza y la comisión va a la tesorería en una sola transacción. Si algo falla, no se cobra nada.
- **Una "sola vez" que nadie puede editar:** cada entrada y cada canje es una cuenta en la cadena. Una fila de base de datos la cambia cualquiera que tenga acceso. Una cuenta no se puede crear dos veces.
- **Nada que instalar para quien asiste:** sin billetera y sin saldo. El servidor paga las comisiones y la renta.
- **Nada personal en la cadena:** los nombres y los correos quedan en la base. La cadena ve una cuenta por persona.

## Lo hecho en la hackatón, y lo que existía antes

**Antes de la hackatón.** La app de eventos: la página pública del evento, la inscripción, la credencial con un QR que rota, el escáner que funciona sin conexión, el panel de quien organiza, los stands de quien auspicia, los equipos, los premios, la insignia para LinkedIn, la importación de la lista de Luma, la API y el servidor MCP. Corría en otra red (la red de prueba de Stellar) y se usó en un evento real de 136 personas el 21 de noviembre de 2026. Ese contrato sigue en [contracts/rumbo-pass](contracts/rumbo-pass/README.md), y sin `RUMBO_CHAIN` la app sigue corriendo en esa red. En Solana no se usa.

**Durante la hackatón.** Todo lo que hace que corra en Solana:

- Toda la capa de Solana, en `app/src/server/solana/`: los registros de cada tipo, las credenciales, las entradas, los canjes, la compra paga con su reparto, el estado y la lista de quienes entraron.
- Su cableado en la app, que se elige con `RUMBO_CHAIN=solana`, con enlaces al explorador para direcciones y firmas.
- Sus pruebas, que corren sin red, y el CI que las corre en cada push y en cada pull request.
- El script del recorrido en devnet, `app/scripts/solana-recorrido.mjs`.
- Esta documentación.

## Cómo funciona en Solana

Cada registro es una cuenta derivada de la llave del servidor con `createAccountWithSeed`. El System Program no puede crear dos veces la misma cuenta, y esa es la garantía.

| Paso | Qué se crea | Qué hace cumplir la red | Memo |
|---|---|---|---|
| Un tipo de credencial nuevo | El registro del tipo, una cuenta derivada. Su configuración (precio, cupo, 64 lugares para canjes, comisión, quién organiza, tesorería) va en el memo de la transacción que lo crea | La dirección del registro es el tipo | La configuración |
| Inscripción gratis | Una cuenta derivada por credencial. El número de credencial queda en sus lamports | La segunda inscripción de la misma persona falla: la cuenta ya existe | `rumbo\|pass` |
| Entrada paga | La misma cuenta de credencial, más dos transferencias de tokens en la misma transacción: el precio a quien organiza y la comisión a la tesorería (USDC de prueba, un mint SPL de 6 decimales) | Atómico: si falla el pago o la cuenta, no se cobra nada | `rumbo\|buy` |
| Entrada al evento | Una cuenta derivada por entrada. Las entradas se cuentan en los lamports del registro | La segunda entrada falla: la cuenta ya existe | `rumbo\|in` |
| Canje | Una cuenta derivada por credencial y beneficio | El segundo canje del mismo beneficio falla: la cuenta ya existe | `rumbo\|rd` |

Cada transacción lleva un memo legible y toca el registro del tipo, así que toda la historia de un tipo se lista desde el explorador, en la dirección del registro.

```
celular de quien asiste     servidor                        Solana devnet
-----------------------  ---------------------------  --------------------------------------
 credencial con QR  ---->  revisa cupo y orden     --->  createAccountWithSeed + memo
 escaneo del voluntario    paga comisiones y renta       System Program: "ya está en uso"
                           firma como el servidor        = el segundo intento se rechaza
                                                         SPL Token: quien organiza + tesorería, una tx
```

Dos límites, dichos sin vueltas. El servidor revisa el cupo y la regla "entrar antes de canjear" antes de mandar la transacción. La red hace cumplir el "una sola vez", no esas dos reglas. Y todavía no hay programa propio: es el siguiente paso, y pasaría esas dos reglas a la cadena. El detalle está en [docs/solana.md](docs/solana.md).

## Evidencia en devnet

La dirección del servidor firma cada registro, credencial, entrada y canje:

[`44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr`](https://explorer.solana.com/address/44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr?cluster=devnet)

Las transacciones del recorrido (inscripción gratis, entrada paga, entrada al evento, canje y los repetidos rechazados):

| Paso | En el explorador |
|---|---|
| Registro de un tipo de credencial gratis (cupo 5, 64 lugares para canjes) | [`6dP4YEWRupYrKdfk5pjNYqXZTfmhqCJUhznwV8hLZPK6`](https://explorer.solana.com/address/6dP4YEWRupYrKdfk5pjNYqXZTfmhqCJUhznwV8hLZPK6?cluster=devnet) |
| Inscripción gratis, credencial número 1 | [`5KV8RnZYqF...`](https://explorer.solana.com/tx/5KV8RnZYqFYCY9D8D5Ns9kVENErdYm7dyCVXH3mVdFRH14HedvYy3beWZxxWXyVE4vy7c24RWyoPRwCEANz7ptDE?cluster=devnet) |
| Entrada por la puerta | [`2oFBRE3Nem...`](https://explorer.solana.com/tx/2oFBRE3NemAMyPT4P1fTLrjpuuDChZjKvhhJzTRUxhWPAT8nZMmNGvyz31b4kYbZdXxqTVAHoeRemUxZ3YiqwBWy?cluster=devnet) |
| Canje del beneficio 0 | [`3qbiFiBjr3...`](https://explorer.solana.com/tx/3qbiFiBjr3zhJbyhznxynYZm4bkQyYeirfn4Rtah1cMiPfFGnX8a8FxAUkFDjVd9i74HYTMyywtqt1CLxRkqdgRb?cluster=devnet) |
| Registro de un tipo pago (10 USDC de prueba, comisión de 2,5 por ciento) | [`AmfLwd3XeUvfeAP2WJugUMM4Yx8QQGVh19KGhNJoCQ45`](https://explorer.solana.com/address/AmfLwd3XeUvfeAP2WJugUMM4Yx8QQGVh19KGhNJoCQ45?cluster=devnet) |
| Entrada paga: 9,75 a quien organiza y 0,25 a la tesorería, en una sola transacción | [`V2ta76ECis...`](https://explorer.solana.com/tx/V2ta76ECisQwd69dDP32k5ajMGUkV2QoJvuBiM7mRm4PQfoAkJueJFgtcjujjSdSyVfebkyVujnb8hj5zJdYt9S?cluster=devnet) |
| Mint del USDC de prueba | [`9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe`](https://explorer.solana.com/address/9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe?cluster=devnet) |

En la misma corrida se rechazaron la segunda inscripción, la segunda entrada, el segundo canje y un canje antes de entrar. La transcripción entera está en [app/demo/solana-devnet.txt](app/demo/solana-devnet.txt).

## Cómo correrlo

La app está en `app/`. Hace falta Node 24 y pnpm.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
cp .env.example .env.local
```

Poné estas variables en `app/.env.local`:

| Variable | Qué hace |
|---|---|
| `RUMBO_CHAIN=solana` | El servidor usa la capa de Solana |
| `NEXT_PUBLIC_RUMBO_CHAIN=solana` | Las páginas muestran direcciones de Solana y enlaces al explorador |
| `SOLANA_RPC_URL` | El endpoint RPC (una URL de devnet) |
| `SOLANA_SECRET_KEY` | La llave del servidor. Firma y paga. Nunca se sube al repositorio |

```bash
pnpm dev                            # la app en http://localhost:3000
node scripts/solana-recorrido.mjs   # el recorrido en devnet, imprime cada firma
```

La cuenta del servidor necesita SOL de devnet para las comisiones y la renta. El USDC de prueba es un mint SPL de 6 decimales en devnet.

## Pruebas y CI

```bash
cd app
pnpm typecheck
pnpm test        # node --test, con una cadena de mentira en memoria: sin red
pnpm test:pg     # las mismas pruebas sobre Postgres: pglite y el driver de producción
pnpm build
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre estos pasos, después de `pnpm install --frozen-lockfile`, con Node 24 en cada push a `main` y en cada pull request. No usa secretos, corre con el evento `pull_request` y cancela las corridas viejas de la misma rama.

## Quiénes

Rumbo se hace en Santa Cruz de la Sierra, Bolivia. Lo fundan [Nicolás Emir Mejía Agreda](https://github.com/nema1502), producto y contratos, y [Guido Salazar](https://github.com/GuidoSV7), desarrollo full stack. En marketing y producto está [María Aguilera](https://www.linkedin.com/in/mar%C3%ADa-aguilera-82a494381/).

Preguntas e ideas: abrí un issue.

## Licencia

[MIT](LICENSE).
