<div align="center">

<img src="docs/img/banner.png" alt="Rumbo: todo un evento desde un QR. Tres pantallas de celular: la credencial con su QR, el escáner que dice que entró y el escáner que dice que ya estaba canjeado." width="100%">

# Rumbo

### Eventos de comunidad sobre Solana. Inscripción gratis o entradas pagas, y todo el evento operado desde un QR.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Hecho sobre Solana](https://img.shields.io/badge/hecho%20sobre-Solana-14f195?style=flat-square)](https://solana.com)
[![Red: devnet](https://img.shields.io/badge/red-devnet-ffc629?style=flat-square)](#evidencia-en-devnet)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-14b8a6?style=flat-square)](LICENSE)

**[Demo en vivo](https://rumbo-solana.vercel.app)** | [Video de la demo](https://youtu.be/5msUKPw5pb4) | [English](README.md) | [Probalo](#probalo-vos) | [Para quién es](#hecho-para-los-eventos-de-la-comunidad-de-solana) | [Qué resuelve](#qué-resuelve) | [Lo hecho en la hackatón](#lo-hecho-en-la-hackatón-y-lo-que-existía-antes) | [Cómo funciona en Solana](#cómo-funciona-en-solana) | [Evidencia en devnet](#evidencia-en-devnet) | [Cómo correrlo](#cómo-correrlo) | [Pruebas y CI](#pruebas-y-ci) | [Usalo](#usalo-en-tu-próximo-evento) | [Quiénes](#quiénes)

</div>

---

Un evento de comunidad hoy son seis herramientas y una planilla. La inscripción vive en una, las credenciales en otra, los vales del almuerzo son papelitos o una columna que alguien tilda a mano, el merch se vende por mensajes y el informe para quien auspicia se arma de memoria.

**Rumbo pone todo el evento en un solo lugar.** Inscribirse es gratis, y lo pago (entrada, merch, taller) es opcional. Cada asistente recibe una credencial con un QR. El voluntariado lo escanea para marcar la entrada y para entregar lo que le corresponde a cada persona: el almuerzo, una polera, un premio. Cada entrada y cada canje ocurre una sola vez, y quien auspicia ve exactamente qué se entregó.

Rumbo corre en Solana. Su capa de Solana la construimos para la hackatón global de Dev3pack. **No hay programa propio.** Rumbo llama a los programas nativos de Solana (System, Memo y SPL Token) desde TypeScript, y aunque el servidor se equivoque o dos voluntarios escaneen a la vez, la propia red rechaza la segunda inscripción, la segunda entrada y el segundo canje.

<p align="center">
  <img src="docs/img/credential-and-scanner.png" alt="Tres pantallas de celular: la credencial con su QR, el escáner en la puerta que dice que entró, y el escáner que dice que ya estaba canjeado en el segundo intento" width="100%">
</p>
<p align="center">
  <img src="docs/img/organizer-panel.png" alt="El panel de quien organiza con los números en vivo del evento de demostración" width="49%">
  <img src="docs/img/explorer-history.png" alt="El explorador de Solana con la lista de transacciones de un tipo de credencial, cada una con su memo" width="49%">
</p>

## Probalo vos

Probá el día del evento en unos tres minutos: hacés de asistente y de voluntario. El evento de demostración está andando en devnet, la red de práctica de Solana, y su puerta está abierta para cualquiera:

1. Abrí el [evento de demostración](https://rumbo-solana.vercel.app/e/rumbo-demo-day) e inscribite como participante. Es gratis y pide un nombre y un correo. La demo no manda correos, así que sirve una dirección `@example.com`.
2. Recibís tu credencial con su QR, que cambia cada 20 segundos.
3. En otro dispositivo abrí [el escáner](https://rumbo-solana.vercel.app/scan) y poné el código de la puerta `ZZ3PAXPREA3Y`. Escaneá tu QR y quedás adentro. Escanealo otra vez y la segunda entrada se rechaza. Con un solo dispositivo, tocá "Copiar el código" en la credencial y usá "Escribir el código" en el escáner.
4. Abrí el escáner de nuevo con el código de la mesa del café `VR3WD5OBFTAK` y escaneá: la primera vez se canjea y la segunda se rechaza.
5. Cada uno de esos pasos es una transacción con su memo en la [historia de ese tipo de credencial](https://explorer.solana.com/address/HMuiXMVPsSoF2BtBrZTQLajcCpYKxRjoJP5xTSRpjyC4?cluster=devnet).

## Hecho para los eventos de la comunidad de Solana

Rumbo es para quienes organizan los eventos donde una comunidad se encuentra de verdad: meetups, hacker houses, talleres, clubes universitarios y hackatones, como los que arman los capítulos de Superteam y las comunidades locales de Solana en todo el mundo.

- **Una persona que organiza, un puñado de voluntarios, cien personas.** Para ese evento está hecho Rumbo. Se publica en minutos y la puerta funciona desde cualquier celular, aunque se caiga el Wi-Fi del lugar.
- **Gratis para asistir, como los propios eventos.** Nadie necesita instalar una billetera ni tener plata para entrar. Si alguien ingresa con Google o con su correo, se le crea por detrás una cuenta de Solana y la credencial queda a su nombre.
- **Todo lo que se entrega queda contado.** El almuerzo, las poleras, el merch y los premios se canjean una vez por persona, así que quien auspicia ve qué se entregó y a cuánta gente.
- **Entradas pagas donde las tarjetas no funcionan.** En muchos países una comunidad no puede cobrar con tarjeta. Una entrada pagada en USDC (un dólar digital) le llega a quien organiza en una sola transacción, con una comisión de la plataforma de 2,5 por ciento que se reparte en el mismo paso. Hoy corre en devnet, la red de práctica de Solana, con USDC de prueba, así que todavía no se mueve plata real. Las entradas pagas no pasan por el ingreso con Google.
- **En el idioma de la comunidad.** Toda la app está en castellano y en inglés desde el primer día.
- **¿Ya tenés tu lista en otro lado?** Importá la lista de asistentes desde Luma y seguí.
- **Conectalo con tus propias herramientas.** Rumbo tiene una API y un servidor MCP (una forma de que asistentes y agentes de software trabajen con tu evento), gratis para tus propios eventos. Si no programás, podés ignorarlo.

## Qué resuelve

- **Una herramienta para todo el evento:** inscripción, credencial, entrada, canjes, premios, equipos e informe para quien auspicia.
- **Entradas pagas sin pasarela de pagos:** el precio va a quien organiza y la comisión de la plataforma a la tesorería, en una sola transacción. Si algo falla, no se cobra nada. En devnet, la cuenta de quien compra es una cuenta de prueba cuya llave guarda el servidor, y el servidor le acuña el USDC de prueba que le falta, así que la demo puede comprar con saldo cero.
- **Por qué una cadena y no una restricción única:** una base de datos también puede rechazar un segundo canje. Lo que no puede es probárselo a alguien de afuera. Quien auspició 100 almuerzos puede contar los canjes en el explorador, donde cada uno es una transacción pública que nadie puede borrar, en vez de confiar en una planilla de quien organiza.
- **Nada que instalar para quien asiste:** sin billetera y sin saldo. El servidor paga las comisiones y la renta.
- **Nada personal en la cadena:** los nombres y los correos quedan en la base. La cadena ve una cuenta por persona.

## Lo hecho en la hackatón, y lo que existía antes

**Antes de la hackatón.** La app de eventos: la página pública del evento, la inscripción, la credencial con un QR que rota, el escáner que funciona sin conexión, el panel de quien organiza, los stands de quien auspicia, los equipos, los premios, la insignia para LinkedIn, la importación de la lista de Luma, la API y el servidor MCP. Corría en otra red (la red de prueba de Stellar) y emitió las 136 credenciales de un evento real el 21 de noviembre de 2026. Ese contrato sigue en [contracts/rumbo-pass](contracts/rumbo-pass/README.md), y sin `RUMBO_CHAIN` la app sigue corriendo en esa red. En Solana no se usa.

**Durante la hackatón.** Todo lo que hace que corra en Solana:

- Toda la capa de Solana, en `app/src/server/solana/`: los registros de cada tipo, las credenciales, las entradas, los canjes, la compra paga con su reparto, el estado y la lista de quienes entraron.
- Su cableado en la app, que se elige con `RUMBO_CHAIN=solana`, con enlaces al explorador para direcciones y firmas.
- Sus pruebas, que corren sin red, y el CI que las corre en cada push y en cada pull request.
- El ingreso con Pollar en Solana, con Google o con el correo: la credencial gratis queda a nombre de la cuenta de Solana que Pollar le crea a la persona, y el servidor comprueba con Pollar de quién es esa cuenta.
- El script del recorrido en devnet, `app/scripts/solana-recorrido.mjs`.
- Esta documentación.

## Cómo funciona en Solana

Cada registro es una cuenta de 1 byte derivada de la llave del servidor, armada con `allocateWithSeed`, que pide la firma del servidor. El System Program no asigna dos veces la misma cuenta, y esa es la garantía. Los conteos (credenciales emitidas, entradas) son el saldo de dos mints SPL por tipo que solo acuña el servidor, nunca lamports, que cualquiera le puede mandar a cualquier cuenta.

| Paso | Qué se crea | Qué hace cumplir la red | Memo |
|---|---|---|---|
| Un tipo de credencial nuevo | El registro del tipo, una cuenta derivada. Su configuración (precio, cupo, 64 lugares para canjes, comisión, quién organiza, tesorería) va en el memo de la transacción que lo crea | La dirección del registro es el tipo | La configuración |
| Inscripción gratis | Una cuenta derivada por credencial. El número de credencial queda en sus lamports | La segunda inscripción de la misma persona falla: la cuenta ya existe | `rumbo\|pass` |
| Entrada paga | La misma cuenta de credencial, más las transferencias de tokens en la misma transacción: su parte a quien organiza y la comisión a la tesorería, o una sola si no hay comisión o no hay quien organiza aparte (USDC de prueba, un mint SPL de 6 decimales) | Atómico: si falla el pago o la cuenta, no se cobra nada | `rumbo\|buy` |
| Entrada al evento | Una cuenta derivada por entrada. Las entradas se cuentan en un contador aparte, un mint SPL que solo acuña el servidor, creado justo después del registro | La segunda entrada falla: la cuenta ya existe | `rumbo\|in` |
| Canje | Una cuenta derivada por credencial y beneficio | El segundo canje del mismo beneficio falla: la cuenta ya existe | `rumbo\|rd` |

Cada transacción que registra algo lleva un memo legible y toca el registro del tipo, así que toda la historia de un tipo se lista en el explorador, en la dirección del registro. Justo después del registro, una segunda transacción crea sus dos contadores, con el memo `rumbo|count`. La única transacción sin memo es la de preparación de una compra, que abre las cuentas de token que falten y no toca el registro.

**Cuánto cuesta.** Medido en devnet: una inscripción gratis es una transacción con 5 instrucciones, una entrada lleva 6 y un canje 4. Cada una le cuesta al servidor unos 0,00066 SOL, que es la renta de una cuenta de 1 byte (655.320 lamports) más la comisión de 5.000 lamports. Un evento de 100 personas que se inscriben, entran y canjean dos veces sale unos 0,26 SOL. Esa renta queda inmovilizada: sin un programa no hay forma de cerrar esas cuentas.

```
celular de quien asiste     servidor                        Solana devnet
-----------------------  ---------------------------  --------------------------------------
 credencial con QR  ---->  revisa cupo y orden     --->  allocateWithSeed + memo
 escaneo del voluntario    paga comisiones y renta       System Program: "ya está en uso"
                           firma como el servidor        = el segundo intento se rechaza
                                                         SPL Token: quien organiza + tesorería, una tx
```

Dos límites, dichos sin vueltas. El servidor revisa el cupo y la regla "entrar antes de canjear" antes de mandar la transacción. La red hace cumplir el "una sola vez", no esas dos reglas. Y todavía no hay programa propio: es el siguiente paso ([#85](https://github.com/nema1502/rumbo/issues/85)), y pasaría esas dos reglas a la cadena. Después viene la insignia de asistencia como un token que no se puede transferir, emitido a la cuenta de la persona al entrar ([#86](https://github.com/nema1502/rumbo/issues/86)). El detalle está en [docs/solana.md](docs/solana.md).

**¿Y si el servidor miente?** Tiene la única llave, así que podría anotar una entrada que no pasó, igual que quien organiza puede mentir en su propia base. Lo que no puede es cambiar el registro después sin que se note. La dirección de cada registro se deriva del tipo de credencial, del paso y de la cuenta de la persona, así que cualquiera puede recalcularla y buscarla, y la transacción que la creó queda en la historia pública.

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

En la misma corrida se rechazaron la segunda inscripción, la segunda entrada, el segundo canje y un canje antes de entrar. La transcripción entera está en [app/demo/solana-devnet.txt](app/demo/solana-devnet.txt).

## Cómo correrlo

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
| `RUMBO_CHAIN=solana` | El servidor usa la capa de Solana |
| `NEXT_PUBLIC_RUMBO_CHAIN=solana` | Las páginas nombran a Solana y muestran sus direcciones y enlaces al explorador; si falta, se toma de `RUMBO_CHAIN` al compilar (hay que definirla antes del build) |
| `SOLANA_RPC_URL` | El endpoint RPC (una URL de devnet) |
| `SOLANA_SECRET_KEY` | La llave del servidor: el JSON con los 64 bytes (el formato de la CLI de Solana). Firma y paga. Nunca se sube al repositorio |

```bash
pnpm seed                           # el evento de muestra, con sus registros en Solana
pnpm dev                            # la app en http://localhost:3000
node scripts/solana-recorrido.mjs   # el recorrido en devnet, imprime cada firma
```

La cuenta del servidor necesita SOL de devnet para las comisiones y la renta (https://faucet.solana.com); sin eso, `pnpm seed` no crea los registros. El USDC de prueba es un mint SPL de 6 decimales en devnet.

## Pruebas y CI

```bash
cd app
pnpm typecheck
pnpm test        # node --test, con una cadena de mentira en memoria: sin red
pnpm test:pg     # las mismas pruebas sobre Postgres: pglite y el driver de producción
pnpm build
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre estos pasos, después de `pnpm install --frozen-lockfile`, con Node 24 en cada push a `main` y en cada pull request. No usa secretos, corre con el evento `pull_request` y cancela las corridas viejas de la misma rama.

## Usalo en tu próximo evento

Si organizás un meetup, una hacker house, un taller o una hackatón y querés probar Rumbo en el próximo, [abrí un issue](https://github.com/nema1502/rumbo/issues/new) y contanos tres cosas: qué tipo de evento es, más o menos cuánta gente va, y qué parte del día te duele más (la inscripción, la puerta, el almuerzo, los auspiciantes). Te respondemos y te ayudamos a armarlo.

## Quiénes

Rumbo se hace en Santa Cruz de la Sierra, Bolivia. Lo fundan [Nicolás Emir Mejía Agreda](https://github.com/nema1502), producto y contratos, y [Guido Salazar](https://github.com/GuidoSV7), desarrollo full stack. En marketing y producto está [María Aguilera](https://www.linkedin.com/in/mar%C3%ADa-aguilera-82a494381/).

Preguntas e ideas: abrí un issue.

## Licencia

[MIT](LICENSE).
