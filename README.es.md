<div align="center">

# Rumbo

### Armá tu evento jugando. Rumbo maneja el día.

Una sola lectura en la puerta abre el almuerzo, la polera y un voto secreto, y quien auspicia paga por cada persona que fue.<br>
Para eventos de comunidad, sobre Stellar. Asistir es gratis. Sigue andando cuando se cae el wifi del lugar.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clon limpio en Linux, macOS y Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Hecho sobre Stellar](https://img.shields.io/badge/hecho%20sobre-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-14b8a6?style=flat-square)](LICENSE)

**[Probalo en dos minutos](https://rumbo-eventos.vercel.app/e/hackaton-de-la-comunidad?lang=es)** | [Miralo](https://rumbo-eventos.vercel.app/assets/mvp-es.mp4) | [Correlo](#correlo) | [Evidencia](docs/evidence.md) | [English](README.md)

<img src="docs/img/event-day-es.webp" alt="Cuatro pantallas de celular: la página del evento con inscripción gratis, la credencial con su QR, el escáner en verde que dice Entró y el escáner en amarillo que dice Ya se canjeó" width="100%">

</div>

## Probalo en dos minutos

**[Abrí el evento de muestra](https://rumbo-eventos.vercel.app/e/hackaton-de-la-comunidad?lang=es).** Sin billetera y sin instalar nada. La página te lleva por los dos lados:

1. **Inscribite** con un nombre inventado. El código de la puerta de este evento es público, así que cualquiera puede leer los nombres.
2. **Hacé de voluntario.** Abrí la puerta en otra pestaña y leé tu propia credencial. Entrás una vez: la segunda te dice que ya entraste.
3. **Mirá lo que acaba de pagar el auspicio.** Tu visita le soltó 1 USDC de prueba a quien organiza, desde un contrato que cualquiera puede leer.
4. **Retirá tu polera**, una vez. **Votá** en secreto. **Abrí el informe** que recibe quien auspicia, con números y ningún nombre.

Para que sea fácil, en este evento cualquier celular que abra la puerta puede contar gente, y quien auspicia es una cuenta de prueba que guarda nuestro servidor. O sea que muestra cómo funciona, no la garantía completa. Esa es [`pnpm presence`](docs/presence.md), donde cada parte guarda sus propias llaves.

## El problema

Invitar es fácil: para eso hay buenas herramientas. El resto del día sigue en papel y en una planilla, y una semana después quien auspicia recibe un número que alguien recuerda.

**Lo conocemos desde adentro.** En el equipo hay quien organizó, por su cuenta o en grupo, [18 eventos de comunidad](https://luma.com/user/usr-SGB2SamT5N12kpW) en Santa Cruz, La Paz y El Alto desde octubre de 2025. Al taller del 22 de agosto confirmaron 49 personas, y a 35 les anotaron la entrada. [Repetimos ese sábado en Rumbo](docs/replay.md), con sus minutos reales y nombres inventados: quien auspicia y paga por persona paga por 35, y la plata de las otras 14 vuelve.

**Otras personas ya lo contaron en público.** Ninguna usa Rumbo:

- "Lo más importante de todo es llevar bien la cuenta para el almuerzo, y en el registro de la entrada eso nos costó." [Andy Warren](https://www.sqlservercentral.com/blogs/notes-on-went-well-what-we-could-have-done-better-from-sqlsaturday-8), organizador de SQLSaturday en Orlando, 2008 (traducción nuestra).
- "Los voluntarios no podían estar en la puerta todo el tiempo, así que el número oficial estaba corto." [Sebastián Acuña](https://builder.aws.com/content/3GxyEFDs4y78GsXjcCiNTLtXnrd/todo-el-evento-en-un-solo-lugar-como-construi-la-plataforma-del-aws-student-community-day-colombia-2026), AWS Student Community Day Colombia, 2026. Para ese evento hizo [su propia plataforma de código abierto](https://github.com/heysebitas/aws-community-day-kit).

Rumbo es para **quienes organizan eventos gratis de comunidad, de unas 30 a 500 personas, con alguien que auspicia**: meetups, hackatones, clubes universitarios, capítulos de Stellar.

**Para algunos programas, la cantidad de gente ya pesa en la plata.** El programa de embajadores de Stellar solo cuenta un evento con [al menos veinte asistentes verificados](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). MLH les devuelve a los Hack Days de Hacktoberfest [hasta una tarifa por cada persona que marcó su entrada](https://hacktoberfest-handbook.mlh.com/reimbursements), en su propia plataforma. Una [oferta de Microsoft para grupos de usuarios](https://plainsightevents.com/microsoft) cubre la comida a 15 dólares por persona que fue, y pide el número y una foto. Ninguno usa Rumbo. **Que alguien que auspicia pague por persona con esto sigue siendo una hipótesis**, y es lo próximo que queremos probar.

## Qué hace

- **Tu evento se arma como un juego, no como un formulario.** Tocás "Hackatón" y aparece una isla con su puerta, su comida, su votación y su auspicio ya puestos. Cambiás lo que quieras tocando, y publicás.
- **Inscribe gratis** en su propia página, o trae la lista de invitados que ya tenés, de Luma o de Bevy. Nadie necesita una billetera.
- **Maneja la puerta y cada mesa desde el celular de quienes ayudan**, con un QR que cambia cada 20 segundos. También sin señal: sincroniza después.
- **Entrega cada cosa una sola vez:** el almuerzo, el café, la polera. Un contrato rechaza la segunda, la mande quien la mande.
- **Deja votar en secreto a quienes fueron**, una vez, con una prueba hecha en su propio celular.
- **Hace que quien auspicia pague por cada persona que fue.** Su USDC espera en un contrato, y lo que sobra vuelve.
- **Muestra el día mientras pasa.** En la pared, cada persona que entra cruza el puente hacia la isla. Cuando termina, el día entero se repite en un minuto.
- **Le da un informe a quien auspicia**, con números y ningún nombre, que cualquiera puede volver a contar en Stellar.

<p align="center">
  <img src="docs/img/organizer-panel-es.webp" alt="El panel de quien organiza: 12 credenciales, 10 entradas, la comparación con los contratos y cuánto se entregó de cada beneficio" width="49%">
  <img src="docs/img/sponsor-report-es.webp" alt="El informe para quien auspicia: refrigerios canjeados, credenciales emitidas, personas que entraron y canjes por beneficio, sin ningún nombre" width="49%">
</p>

## Qué es nuevo y qué no

**Lo nuevo en Stellar, hasta donde pudimos encontrar, hecho en esta hackatón:**

- **La puerta es el padrón.** Nadie lo escribe. Nuestro contrato [`rumbo-vote`](contracts/rumbo-vote/README.es.md) le pregunta a [`rumbo-pass`](contracts/rumbo-pass/README.es.md) si entraste, y si no entraste te rechaza. El voto no dice de quién es.
- **Quien auspicia paga por la gente que fue, y puede autorizar el celular que la cuenta.** Una persona cuenta solo si [firmaron dos celulares](docs/presence.md), el suyo y el que la leyó. Los dos lo pueden hacer sin conexión.

**Lo que no es nuevo.** Si con uno de estos te alcanza, usalo:

- [pretix](https://pretix.eu/about/en/features/checkin) lee la puerta, la comida y el merch, cada entrada una vez por lista, también sin conexión. [Luma](https://help.luma.com/p/check-in) lee rápido la puerta.
- [Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) da sellos por entrar, visitar stands e ir a talleres. Declara más de 2.000 lecturas en Meridian 2025. Rumbo todavía no operó ningún evento real.
- [Fewticket](https://communityfund.stellar.org/submissions/recV2lnVEljSRjLjo) vende entradas, tiene su propio escáner para la puerta, y el Stellar Community Fund la financió para cobrar en USDC sobre Stellar. Si vendés muchas entradas, nos lleva mucha ventaja.
- [ShowUp](https://github.com/Don-Vicks/showup) le pagó a quien organiza por invitado, con el depósito de quien auspicia, en noviembre de 2026 y en la red de prueba de NEAR, y su recibo dice por qué contó o no cada persona. Ahí, la llave de la puerta la registra quien organiza.
- [Inowo](https://github.com/inowo-labs/inowo-Contract) guarda auspicios en un contrato en la red de prueba de Stellar, y muestra en qué se gastó la plata. Rumbo no.
- [OneOfUs](https://weijiek.medium.com/private-voting-and-whistleblowing-in-ethereum-using-semaphore-449b376808e) y [Zupoll](https://github.com/efdevcon/DIPs/blob/master/DIPs/DIP-31.md) hicieron votos secretos de quienes estaban en un evento. En Stellar, [Booth](https://github.com/stetang98/booth) congela el padrón antes de abrir la votación y [ShadowKit](https://github.com/Batuhan4/shadowKit) esconde el conteo hasta el cierre. Rumbo todavía no hace ninguna de las dos cosas.

**Lo que Rumbo suma es la unión.** El registro que te deja retirar el almuerzo una sola vez es el mismo que decide si podés votar y si quien auspicia paga, y cualquiera lo puede contar.

## Correlo

Necesitás [Node 24](https://nodejs.org) y [pnpm](https://pnpm.io/installation). Sin billetera, sin llaves y sin Rust.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install && pnpm demo
```

Tarda uno o dos minutos. Crea cuentas de prueba, contratos y un evento de muestra tuyo en la red de prueba, e imprime los enlaces para abrir. Si el puerto 3000 está ocupado: `pnpm demo --port 3001`.

Después comprobá lo que decimos. Cada comando corre contra la red de prueba de Stellar, imprime sus transacciones y termina con error si algo no da:

| Comando | Qué muestra | Tarda |
|---|---|---|
| `pnpm verify` | El recorrido entero: inscripción, entrada paga, puerta, almuerzo, y todo lo repetido rechazado. Al final, el panel y los contratos tienen que decir lo mismo | 2 min 30 s |
| `pnpm door` | Quien auspicia paga por persona en la puerta de la app. Ocho intentos de trampa | 2 min 30 s |
| `pnpm replay` | Un taller de verdad, otra vez: 49 confirmaron, 35 entraron, y se pagan 35 USDC. Con nombres inventados | 5 min |
| `pnpm presence` | Lo mismo, sin tener que creerle a nadie: cada parte guarda sus llaves. Seis intentos de trampa, mandados de verdad y rechazados por el contrato | 3 min |
| `pnpm vote` | La votación secreta, con cinco intentos de trampa | 1 min 30 s |
| `pnpm race` | Dos mesas, la misma persona, el mismo instante: el contrato acepta una | 30 s |
| `pnpm crowd` | Veinte personas se inscriben en el mismo momento, y un solo celular las lee a todas en la puerta | 1 min |

GitHub los corre todos en una [máquina limpia de Linux, de macOS y de Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), cada vez que cambia la demo y una vez por día.

## Evidencia en testnet

| Qué pasó | Transacción |
|---|---|
| Una entrada paga: 9,75 USDC a quien organiza y 0,25 a Rumbo, a la vez | [`58ed1aba…`](https://stellar.expert/explorer/testnet/tx/58ed1aba01462b39c0676edaf7da992be6cedee89582d419c8f432266cd4e217) |
| Dos mesas canjean el mismo almuerzo en el mismo instante: uno aceptado, | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) |
| y el otro rechazado por el contrato, en el mismo ledger | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2) |
| Un voto secreto, que no dice de quién es | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| El pozo de quien auspicia: tres personas contadas, cada una con la firma de dos celulares | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| Ese pozo termina, y lo que sobra vuelve a quien auspicia | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

El código que está en la red es el que compiló GitHub desde este repositorio, y lo firmó. [**La evidencia completa**](docs/evidence.md), en inglés, tiene cada contrato y cada transacción, cómo comprobar esa firma, y cómo contar los almuerzos con la CLI de Stellar y sin nosotros.

## Hecho durante Full Orbit (14 al 29 de diciembre de 2026)

Rumbo existía antes de esta hackatón. Esto es lo nuevo, y acá está [cada cambio desde el último commit del 13 de diciembre](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| Qué | Cuándo | Dónde |
|---|---|---|
| Tu evento es una isla: se arma tocando, se mira en vivo y el día se repite | 27 y 28 dic | [[ISLA]] |
| La votación secreta: el circuito, el contrato y las pantallas | 26 y 27 dic | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |
| La presencia firmada por dos celulares y el pozo que paga por ella: dos contratos, y la puerta de la app | 27 dic | [#185](https://github.com/nema1502/rumbo/pull/185), [#190](https://github.com/nema1502/rumbo/pull/190) |
| Una sola web, un solo ingreso, y un evento de muestra que se juega en dos minutos | 26 y 27 dic | [#173](https://github.com/nema1502/rumbo/pull/173), [#200](https://github.com/nema1502/rumbo/pull/200) |
| Un enlace para que quien auspicia abra el informe, y una sesión del panel que ya no lleva la clave | 27 dic | [#179](https://github.com/nema1502/rumbo/pull/179), [#180](https://github.com/nema1502/rumbo/pull/180) |
| El USDC de Circle en la red de prueba, comprado en el propio mercado de Stellar, y contratos que GitHub compila y firma | 18 y 26 dic | [#120](https://github.com/nema1502/rumbo/pull/120), [#174](https://github.com/nema1502/rumbo/pull/174) |
| Un taller de verdad del 22 de agosto, repetido minuto a minuto | 27 dic | [#197](https://github.com/nema1502/rumbo/pull/197), [#199](https://github.com/nema1502/rumbo/pull/199) |
| Ocho cuentas que se turnan, para que mucha gente a la vez no haga una sola fila, al inscribirse ni en la puerta | 27 dic | [#186](https://github.com/nema1502/rumbo/pull/186), [#189](https://github.com/nema1502/rumbo/pull/189) |
| Rumbo se instala en el celular, como una app | 27 dic | [#195](https://github.com/nema1502/rumbo/pull/195) |
| Editar un evento publicado, dar de baja una credencial, y abrir la credencial sin señal | 18 dic | [#121](https://github.com/nema1502/rumbo/pull/121), [#124](https://github.com/nema1502/rumbo/pull/124) |
| Una sola línea gráfica, para el celular, de noche y en papel | 18 dic | [#122](https://github.com/nema1502/rumbo/pull/122), [#123](https://github.com/nema1502/rumbo/pull/123) |
| Un comando para correrlo, seis para comprobarlo, y GitHub que hace las dos cosas en tres sistemas | 26 y 27 dic | [#158](https://github.com/nema1502/rumbo/pull/158), [#171](https://github.com/nema1502/rumbo/pull/171), [#183](https://github.com/nema1502/rumbo/pull/183) |

**Lo que existía antes del 14 de diciembre:** el contrato `rumbo-pass`, cuyo código no cambió desde entonces; la inscripción, la credencial con su QR que cambia, el escáner sin conexión, el panel, el informe para quien auspicia, la importación de Luma, los stands, los equipos, la lista del sorteo, la API y el servidor MCP, el ingreso con Pollar y la edición de Solana. Siete mejoras que Guido escribió entre el 3 y el 6 de diciembre se fusionaron el 26 ([#161](https://github.com/nema1502/rumbo/pull/161)): también son de antes.

## Qué anda y qué no

**Rumbo todavía no operó ningún evento real, y no tiene clientes.** Corre solo en la red de prueba, con plata de prueba y sin auditoría externa.

- **Anda:** todo lo de la lista de arriba, y también la API, el servidor MCP, los stands, los equipos y la lista del sorteo.
- **Anda, pero hay que saberlo:** nuestro servidor guarda la llave de la puerta y, en la app, la cuenta de prueba de quien auspicia. Con pocos votantes, un voto secreto se puede adivinar. El escáner sin conexión se probó en Chrome, todavía no en muchos celulares de verdad en un lugar de verdad. El ingreso con Google depende de [Pollar](https://pollar.xyz).
- **Falta:** el correo con la credencial, que quien auspicia firme con su propia billetera, una llave de la puerta que guarde quien organiza, devoluciones, pagos en moneda local y la red principal.

[**La lista completa**](docs/status.md), pieza por pieza, y el [modelo de amenazas](docs/threat-model.md), los dos en inglés.

## Cómo funciona en Stellar

```mermaid
flowchart LR
  A["Celular de quien asiste<br/>su propia llave, un QR que cambia"] -- lectura --> V["Celular de la puerta<br/>decide solo, firma y guarda la cola"]
  V -- "cuando hay señal" --> S["Servidor de Rumbo<br/>paga cada comisión"]
  S -- "register, buy, check_in, redeem" --> P["rumbo-pass<br/>uno por tipo de entrada"]
  P -- "cobra y reparte" --> U["USDC (SAC)"]
  S -- "una prueba, sin nombre" --> W["rumbo-vote"]
  W -- "¿entró?" --> P
  S -- "lecturas con dos firmas" --> G["rumbo-gate"]
  O["rumbo-pool<br/>el USDC de quien auspicia"] -- "¿cuánta gente fue?" --> G
  O -- "paga por persona" --> U
```

- **Cuatro contratos chicos en Rust**, que no se pueden actualizar. Cada uno tiene [su propia página](contracts).
- **Los nombres y los correos nunca tocan la cadena**, ni siquiera como hash. Los contratos ven una cuenta por persona.
- **Quien asiste nunca necesita XLM.** El servidor paga cada comisión, unos 0,05 XLM por persona en la red de prueba.
- **Lo que prueba la cadena es "una sola vez", y quién contó.** No prueba por sí sola que alguien estuvo en el lugar: [a quién hay que creerle todavía](docs/threat-model.md).

[**La arquitectura**](docs/architecture.md), en inglés, enlaza cada afirmación con su archivo.

## También en Solana

Hay una edición de Solana, en devnet, hecha en noviembre con los programas nativos de Solana y sin programa propio. Es un despliegue aparte, que se elige con `RUMBO_CHAIN=solana`, y no tiene la votación ni el pozo de quien auspicia. [Los detalles](docs/solana.md).

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| [`contracts`](contracts) | Los cuatro contratos y sus pruebas, y [`circuits/vote`](circuits/vote/README.es.md), el circuito del voto |
| [`app`](app/MANUAL.md) | La app, en Next.js y TypeScript, con su manual |
| [`site`](site) | La portada, que la app sirve en `/` |
| [`docs`](docs) | La [arquitectura](docs/architecture.md), el [modelo de amenazas](docs/threat-model.md), la [presencia](docs/presence.md), la [evidencia](docs/evidence.md) y la [guía para quien organiza](docs/guia/organizar.md) |

`pnpm test` corre más de 900 pruebas sin red, `pnpm test:pg` las mismas sobre Postgres, y `cargo test --workspace` las de los contratos. El [CI](.github/workflows/ci.yml) las corre en cada pull request, sin secretos.

## Usalo en tu próximo evento

Si llevás un meetup, un taller o una hackatón y querés probar Rumbo, [abrí un issue](https://github.com/nema1502/rumbo/issues/new) y contanos qué tipo de evento es, más o menos cuánta gente va, y qué parte del día duele más. Podés seguir con tu página de Luma.

## Quiénes

Rumbo se hace en Santa Cruz de la Sierra, Bolivia, y lo hacen sus dos fundadores: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), producto y contratos, y [Guido Salazar](https://github.com/GuidoSV7), desarrollo full stack. [Moisés Reyes](https://github.com/muimui69) trabaja en el backend.

Para ayudar con código, empezá por [CONTRIBUTING.md](CONTRIBUTING.md). Para avisar una falla de seguridad en privado, mirá [SECURITY.md](SECURITY.md).

## Licencia

[MIT](LICENSE), con una excepción: la prueba del voto la arma [snarkjs](https://github.com/iden3/snarkjs), que es GPL-3.0. Corre en su propio Web Worker, y ese archivo se distribuye con GPL-3.0. Su código está en [`app/src/lib/voto`](app/src/lib/voto).
