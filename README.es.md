<div align="center">

# Rumbo

### Quien auspicia paga por la gente que fue. Armá tu evento jugando.

Una app web para eventos gratis de comunidad, en la red de prueba de Stellar: una sola lectura en la puerta abre el almuerzo, la polera y un voto secreto.<br>
Por cada persona firman dos celulares, uno elegido por quien auspicia, y el pago va en USDC de prueba.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clon limpio en Linux, macOS y Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Hecho sobre Stellar](https://img.shields.io/badge/hecho%20sobre-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-14b8a6?style=flat-square)](LICENSE)

**[Jugalo en un minuto](https://rumbo-eventos.vercel.app/e/hackaton-de-la-comunidad?lang=es)** | **[Auspiciá vos](https://rumbo-eventos.vercel.app/auspiciar?lang=es)** | [Miralo](https://rumbo-eventos.vercel.app/assets/mvp-es.mp4) | [Correlo](#correlo) | [Qué es nuevo](#hecho-durante-full-orbit-14-de-diciembre-de-2026-al-1-de-enero-de-2027) | [Evidencia](docs/evidence.md) | [Para el jurado](docs/for-judges.md) | [English](README.md)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/rumbo-es-still.webp">
  <img src="docs/img/rumbo-es.webp" alt="Tres celulares en el mismo momento. Quien llega muestra un QR, de noche. La puerta lo lee y se pone verde: Entró. Amanece, la persona cruza un puente hacia la isla y la cuenta dice: Con vos somos 16. La puerta lee otra vez la misma credencial y se pone amarilla: Ya entró. Cae una moneda, y en el tercer celular quien auspicia pasa de 15 a 16 personas contadas, cada una parada en su moneda." width="100%">
</picture>

</div>

## Probalo: sin billetera y sin instalar nada

Alcanza con un solo aparato, una computadora o un celular, y no hace falta la cámara.

**1. [Jugá el evento de muestra](https://rumbo-eventos.vercel.app/e/hackaton-de-la-comunidad?lang=es).** Te toca una credencial con un nombre inventado, y es de noche. Abrí la puerta y leé tu propia credencial: sí. Leela otra vez: no. Amanece, y quien auspicia acaba de pagar 1 USDC de prueba por tu visita. Debajo de tu número, **En Stellar** abre la transacción de tu propia entrada. Después votá en secreto, abrí el informe que recibe quien auspicia y llevate tu insignia.

<img src="docs/img/event-day-es.webp" alt="Seis pantallas de celular: el evento como una isla, y después el día de una persona: la credencial de noche con su QR, la puerta en verde que dice Entró, la puerta en amarillo que dice Ya entró, la isla de día con una moneda que paga quien auspicia, y un cielo de faroles que dice que Stellar no dice cuál es el tuyo" width="100%">

**2. [Ahora auspiciá vos](https://rumbo-eventos.vercel.app/auspiciar?lang=es).** Poné 5 USDC de prueba, con una llave que nace en tu celular y nunca llega a nuestro servidor. Cada persona que leés te cuesta uno. Después quien organiza quiere sumar a alguien que no vino, y Stellar contesta que no conoce ese celular.

<img src="docs/img/sponsor-game-es.webp" alt="Seis pantallas de celular del juego. Una mano tiene cinco monedas debajo de un frasco vacío: Esta vez pagás vos. Las monedas vuelan al frasco: Solo tu celular lo abre. Llega alguien con su QR: Llegó Lía. Quien organiza empuja una figura de madera contra el frasco: Alguien que no vino. Una pantalla roja: No. Tu celular no la leyó. Stellar contestó 102: no conoce ese celular. El final: Pagaste por 3 personas, 3 USDC pagados y 2 que volvieron" width="100%">

**3. [Mirá un día entero en un minuto](https://rumbo-eventos.vercel.app/vivo/whole-day?dia=1&lang=es).** 142 personas inventadas llegan, comen, votan y se van. Fueron tres horas, el 27 de diciembre, y [1.115 transacciones de verdad en la red de prueba](docs/evidence.md) (en inglés). Al final, la app, los contratos y los saldos dijeron lo mismo.

En el evento de muestra cualquier celular puede abrir la puerta, y la cuenta de prueba de quien auspicia la guarda nuestro servidor: muestra cómo es el día. Donde auspiciás vos, la llave está en tu celular. Si invitás a alguien a auspiciar tu evento, está en el suyo. Sin un celular que esa llave autorizó, ni quien organiza ni nuestro servidor pueden sumar a una persona. [Qué hay que creernos todavía](docs/presence.md#at-the-door-of-the-app), en inglés.

## Por qué

A nuestro taller del 22 de agosto **confirmaron 49 personas y entraron 35**. Si alguien auspicia y paga por persona, ¿a quién le cree? La lista la escribe quien organiza, que es también quien cobra. **Acá firman dos celulares por cada persona.** [Repetimos ese sábado en Rumbo](docs/replay.md), con nombres inventados: quien auspicia paga por 35, y la plata de las otras 14 vuelve.

Pagar por quien fue no lo inventamos nosotros. MLH les devuelve a quienes organizan [hasta un tope por cada entrada verificada](https://hacktoberfest-handbook.mlh.com/reimbursements), solo en su propia plataforma. [Microsoft](https://plainsightevents.com/microsoft) cubre la comida a 15 dólares por persona, y pide los recibos, el número y una foto.

**A Stellar le pasa lo mismo.** Su programa de embajadores admite [hasta 25 dólares de comida y bebida por persona](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/budget-setting-and-review), y cuenta un evento solo si tuvo [al menos veinte asistentes verificados](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). Hoy un capítulo lo demuestra con fotos, y con planillas de correos de la gente.

Rumbo es para quienes organizan eventos gratis de comunidad, de 30 a 500 personas, con alguien que auspicia: meetups, hackatones, clubes universitarios, capítulos de Stellar. En el equipo hay quien organizó [18 eventos de comunidad](docs/why.md#what-we-have-seen-ourselves) desde octubre de 2025. [Quién más tiene este problema, y qué sigue siendo una hipótesis](docs/why.md), en inglés.

## Qué es nuevo y qué no

Dos cosas que no encontramos en Stellar, las dos hechas en esta hackatón:

- **Quien auspicia paga por la gente que fue, y elige los celulares que la cuentan,** desde el suyo, con una llave que nuestro servidor nunca ve. Una persona cuenta solo si [firmaron dos celulares](docs/presence.md), el suyo y el que la leyó. Los dos lo pueden hacer sin conexión.
- **La puerta es el padrón.** Nuestro contrato [`rumbo-vote`](contracts/rumbo-vote/README.es.md) le pregunta a [`rumbo-pass`](contracts/rumbo-pass/README.es.md) si entraste, y si no entraste te rechaza. El voto no dice de quién es. Nadie escribe la lista a mano, pero quien tiene la llave de la puerta podría sumar a alguien, y hoy la tiene nuestro servidor.

Las partes no son nuevas. pretix, Luma, Stellar Passport, Fewticket, ShowUp, Zupoll y otros hicieron algunas antes, y [acá está quién hizo qué](docs/alternatives.md), en inglés. **Lo que Rumbo suma es la unión:** una sola lectura en la puerta te deja retirar el almuerzo, te deja votar, te cuenta para quien auspicia y te deja llevarte una insignia. Y cualquiera lo puede contar en Stellar.

## Qué hace

- **Se arma tocando.** Elegís "Hackatón" y aparece una isla con su puerta, su comida, su votación y su auspicio ya puestos.
- **Inscribe gratis**, o trae tu lista de invitados de Luma o de Bevy. Nadie necesita una billetera.
- **Maneja la puerta y cada mesa desde el celular de quienes ayudan**, con un QR que cambia cada 20 segundos. Si se cae el wifi, sigue andando y sincroniza después.
- **Entrega cada cosa una sola vez.** Un contrato rechaza el segundo almuerzo, lo mande quien lo mande.
- **Quien auspicia paga por cada persona que fue.** Le mandás un enlace, pone el USDC en un contrato, y lo que sobra vuelve. Si pedís un anticipo, esa parte [no vuelve aunque no vaya nadie](contracts/rumbo-pool/README.md#an-example) (en inglés).
- **Deja votar en secreto a quienes fueron**, con una prueba hecha en su propio celular.
- **Cada stand cobra con su propio QR**, en dólares de prueba. Ni al stand ni a quien organiza se les dice quién compró qué.
- **Te llevás tu insignia, como un POAP.** No hay enlace para pedirla: el contrato le pregunta a la puerta si te leyó, y [sin eso no la da](docs/badge.md) (en inglés).
- **Muestra el día en la pared, y lo repite.** Cada persona que entra cruza el puente hacia la isla.

<p align="center">
  <a href="https://rumbo-eventos.vercel.app/armar?lang=es&plantilla=hackaton"><img src="docs/img/build-es.webp" alt="Armando una hackatón: una isla en el espacio con su puerta, su comida, su café, su sorteo, su escenario, su votación, sus equipos y su auspicio puestos, y dos lugares vacíos para sumar poleras y stands" width="49%"></a>
  <a href="https://rumbo-eventos.vercel.app/vivo/whole-day?lang=es"><img src="docs/img/live-wall-es.webp" alt="La pared casi al final del día: 142 personas adentro de 167, llenando la isla. 132 almuerzos, 93 poleras, 87 cafés y 70 votos. El auspicio ya pagó 62,50 de sus 75 dólares de prueba, y en la pantalla está el proyecto que ganó la votación" width="49%"></a>
</p>

<img src="docs/img/badge-es.webp" alt="Seis pantallas de celular. Una credencial encendida en negro: un número de oro delante de un eclipse, una mujer con capa y un sombrero de palma de ala ancha, y un lugar vacío para una medalla. Una medalla de oro cae y llena la pantalla. La medalla queda pegada en la esquina de la credencial. Al tocarla dice Estuviste, Ganada en la puerta. Después está adentro de una billetera. La última es su página pública: Estuvo en Hackatón de muestra, y una línea que dice Evento de muestra: la puerta la abre cualquiera" width="100%">

Un evento que cruza el año [termina como una película](https://rumbo-eventos.vercel.app/vivo/whole-day?ensayo=20&lang=es), en la pared y en cada celular. Esto es un ensayo con gente inventada:

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/midnight-es-still.webp">
  <img src="docs/img/midnight-es.webp" alt="La pared de una fiesta de muestra y un celular, a la vez, en un ensayo con gente inventada. Personas con capas negras, de espaldas, miran un número que arde como un sol: cinco, cuatro, tres. Queda todo a oscuras. Se abre un fuego dorado sin ningún ruido, y medio segundo después saltan todos. La pared escribe Feliz 2027 en luces y dice Llegamos 15. En el celular, la silueta de una persona con sombrero ancho y capa está parada en una puerta de luz, y termina siendo un afiche de película: Zoe Cóndor en Fiesta de muestra." width="100%">
</picture>

## Modelo de negocio

**Quien vende paga 2,5% de cada venta hecha con Rumbo. Si no hay venta, no hay comisión. Organizar un evento e ir a uno es gratis.** Todavía nadie pagó: es un precio a probar.

En un collar de 5 dólares, a la tienda le llegan 4,875 y a Rumbo 0,125, en la misma transacción que el pago. No hay paquetes ni cuota por mes, y de la plata de quien auspicia Rumbo no se queda con nada. Hoy el contrato de la entrada paga ya lo reparte, con plata de prueba. Los stands todavía cobran al 0%.

**Lo que sigue: el mundo de Rumbo.** Cada evento es una isla con sus stands. Queremos que sigan abiertos después del evento, como tienditas que cobran en USDC sobre Stellar, con un descuento para quien entró por la puerta. Esa parte todavía no está hecha.

[La regla, qué aprendimos de otras empresas, la cuenta y qué nos haría cambiar de idea](docs/business.es.md).

## Correlo

Necesitás [Node 24](https://nodejs.org/en/download/archive/v24) y [pnpm](https://pnpm.io/installation). Sin billetera, sin llaves, sin Rust y sin variables que completar.

```bash
git clone --depth 1 https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
pnpm demo
```

`pnpm demo` crea cuentas de prueba, contratos y un evento de muestra tuyo en la red de prueba, guarda su configuración en `app/.env.local` e imprime los enlaces para abrir. La app abre en uno o dos minutos. El auspicio de ese evento queda listo un poco después, y la terminal avisa. Si el puerto 3000 está ocupado: `pnpm demo --port 3001`. Para un servidor propio, las variables están en [`app/.env.example`](app/.env.example).

Después comprobá lo que decimos. Cada comando corre contra la red de prueba de Stellar y termina con error si algo no da:

| Comando | Qué muestra | Tarda |
|---|---|---|
| `pnpm verify` | El recorrido entero, y todo lo repetido rechazado. Al final, el panel y los contratos tienen que decir lo mismo | 1 min 30 s |
| `pnpm race` | Dos mesas, la misma persona, el mismo instante: el contrato acepta una | 30 s |
| `pnpm presence` | Quien auspicia paga por persona, y cada parte guarda sus llaves. Seis intentos de trampa, mandados de verdad y rechazados | 3 min |
| `pnpm vote` | La votación secreta, con cinco intentos de trampa: dos se mandan de verdad y quedan rechazados, y los otros tres se rechazan en la simulación, antes de mandar nada | 1 min 40 s |

<details>
<summary><b>Seis más: la puerta de la app, la insignia, mucha gente a la vez, un taller de verdad, una feria y un día entero</b></summary>

| Comando | Qué muestra | Tarda |
|---|---|---|
| `pnpm door` | Lo mismo, en la puerta de la app: también con alguien que entró con la credencial impresa y cuenta recién cuando la puerta lee su celular, y con alguien que auspicia y tiene su llave solo en el suyo. Catorce intentos de trampa: tres salen a la red y no cuentan a nadie, y los demás se frenan antes | 5 min |
| `pnpm badge` | Una insignia para quien pasó por la puerta, y para nadie más. Cinco intentos de trampa, mandados de verdad y rechazados | 1 min |
| `pnpm crowd` | Veinte personas se inscriben en el mismo momento, y un solo celular las lee a todas | 1 min |
| `pnpm replay` | Un taller de verdad, otra vez: confirmaron 49, entraron 35, se pagan 35 USDC. Con nombres inventados | 4 min |
| `pnpm fair` | Una feria entera: seis stands le cobran con su propio QR a veinte personas inventadas, sesenta veces, y alguien intenta cobrar dos veces, cambiar el precio y averiguar quién compró. Cada centavo tiene que coincidir, en el panel y en la red | 2 min 30 s |
| `pnpm day --people 24 --minutes 6` | Una hackatón entera con gente inventada, para mirar en la pared. Sin opciones, 150 personas en tres horas | 8 min |

</details>

GitHub corre los diez en una [máquina limpia de Linux, de macOS y de Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), cada vez que cambia la demo y una vez por día.

## Evidencia en testnet

| Qué pasó | Transacción |
|---|---|
| Dos mesas canjean el mismo almuerzo en el mismo instante: uno aceptado, | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) |
| y el otro rechazado por el contrato, en el mismo ledger | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2) |
| Un voto secreto, que no dice de quién es | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| Tres personas contadas para quien auspicia, cada una con la firma de dos celulares | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| Caro entra con la credencial impresa, y no cuenta para quien auspicia. Después la puerta lee su celular, y el contrato la cuenta | [`a3106587…`](https://stellar.expert/explorer/testnet/tx/a310658724dec69ae34321a0bc84ab4e97db95d6610f2bca417e8ca9de2437b1) |
| Quien auspicia pone 5 USDC, con una llave que nuestro servidor nunca vio | [`643abb53…`](https://stellar.expert/explorer/testnet/tx/643abb53d52e5c5edce739f985b056e25095cc5f05f9c02eabd31e80dc02456e) |
| Nuestro servidor dice que vino alguien más. El contrato contesta 102, no conoce ese celular, y no cuenta a nadie. El explorador dice Successful, porque el contrato contestó: el 102 está al final de la llamada | [`62eeed48…`](https://stellar.expert/explorer/testnet/tx/62eeed484c0e2142898f180b556019c54e3bd77741805ae3219cf3356239b40d) |
| La puerta leyó a Ana. Alguien de afuera pide la insignia de Ana, y el contrato se la da a ella | [`79a1303b…`](https://stellar.expert/explorer/testnet/tx/79a1303bb1ab9f8b2ee6aee3ed1aa463422dd7af024655b72375cfc178978083) |
| Beto sacó su entrada y se quedó en su casa. Pide su insignia, y el contrato se la niega | [`4ff00cdd…`](https://stellar.expert/explorer/testnet/tx/4ff00cdd1321ace54434f4b5bad7a34482cf55e3405513501d4d806dbcafe279) |
| Termina el auspicio, y lo que sobra vuelve | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

El código que está en la red es el que compiló GitHub desde este repositorio, y lo firmó: el propio Lab de Stellar marca los cinco contratos como **Verified Build**. [La evidencia completa](docs/evidence.md), en inglés, muestra cómo comprobarlo, y cómo contar los almuerzos con la CLI de Stellar y sin nosotros.

| Uno de cada uno, en la red de prueba | En el Lab |
|---|---|
| `rumbo-pass` | [`CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR`](https://lab.stellar.org/r/testnet/contract/CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR) |
| `rumbo-gate` | [`CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6`](https://lab.stellar.org/r/testnet/contract/CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6) |
| `rumbo-pool` | [`CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B`](https://lab.stellar.org/r/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) |
| `rumbo-vote` | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://lab.stellar.org/r/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| `rumbo-badge` | [`CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M`](https://lab.stellar.org/r/testnet/contract/CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M) |

## Cómo funciona en Stellar

```mermaid
flowchart LR
  A["Celular de quien asiste<br/>su propia llave, un QR que cambia"] -- lectura --> V["Celular de la puerta<br/>decide solo, firma y guarda la cola"]
  V -- "cuando hay señal" --> S["Servidor de Rumbo<br/>paga cada comisión"]
  S -- "register, buy, check_in, redeem" --> P["rumbo-pass<br/>uno por tipo de entrada"]
  P -- "cobra y reparte" --> U["USDC (SAC)"]
  S -- "una prueba, sin nombre" --> W["rumbo-vote"]
  W -- "¿entró?" --> P
  B["rumbo-badge<br/>una por persona que fue"] -- "¿entró?" --> P
  S -- "lecturas con dos firmas" --> G["rumbo-gate"]
  O["rumbo-pool<br/>el USDC de quien auspicia"] -- "¿cuánta gente fue?" --> G
  O -- "paga por persona" --> U
```

- **Cinco contratos chicos en Rust**, que no se pueden actualizar. Cada uno tiene [su propia página](contracts).
- **Los nombres y los correos nunca tocan la cadena**, ni siquiera como hash.
- **Quien asiste nunca necesita XLM.** El servidor paga cada comisión, unos 0,09 XLM por persona en la red de prueba, y 0,21 más si se lleva la insignia. La insignia de la evidencia de arriba costó 17,58, porque además pagó para que el código del contrato siga en la red los próximos 120 días.
- **Lo que prueba la cadena es "una sola vez", y quién contó.** No prueba por sí sola que alguien estuvo en el lugar: [a quién hay que creerle todavía](docs/threat-model.md).

[La arquitectura](docs/architecture.md), en inglés, enlaza cada afirmación con su archivo. [El documento técnico](docs/paper/rumbo.es.pdf) cuenta en ocho páginas qué firma cada celular, por qué la plata de quien auspicia siempre cierra y cuánta gente necesita un voto secreto.

## Hecho durante Full Orbit (14 de diciembre de 2026 al 1 de enero de 2027)

Rumbo existía antes de esta hackatón. Esto es lo nuevo, y acá está [cada cambio desde el último commit del 13 de diciembre](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| Qué | Cuándo | Dónde |
|---|---|---|
| **Quien auspicia paga desde su propio celular, con una llave que nuestro servidor nunca ve.** Y un juego donde quien auspicia sos vos | 27 y 28 dic | [#260](https://github.com/nema1502/rumbo/pull/260) |
| **Cada stand de una feria cobra con su propio QR, en dólares de prueba.** La gente paga con un toque desde su credencial, y nadie ve quién compró qué | 27 al 29 dic | [#330](https://github.com/nema1502/rumbo/pull/330) |
| **Una insignia, como un POAP, que sale de la puerta y no de un enlace.** Y la credencial encendida en negro, con otros acabados y una persona que va con tu nombre | 28 dic | [#284](https://github.com/nema1502/rumbo/pull/284), [#302](https://github.com/nema1502/rumbo/pull/302) |
| Dos contratos que cuentan a una persona solo si firmaron dos celulares, y le pagan por cada una a quien organiza. Y la puerta de la app, que los usa | 27 dic | [#185](https://github.com/nema1502/rumbo/pull/185), [#190](https://github.com/nema1502/rumbo/pull/190) |
| Una votación secreta para quienes entraron: el circuito, el contrato y las pantallas | 26 y 27 dic | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |

[Los otros diecinueve cambios](docs/full-orbit.es.md), con su fecha y sus pull requests.

**Lo que existía antes del 14 de diciembre:** el contrato `rumbo-pass`, cuyo código no cambió desde entonces, solo sus comentarios; la inscripción, la credencial con su QR que cambia, el escáner sin conexión, el panel, el informe para quien auspicia, las plantillas de evento, la importación de Luma y de Bevy, los stands, los equipos, la lista del sorteo, la pantalla en vivo (la isla que se ve ahí es nueva), los certificados, la imagen para compartir en LinkedIn, la API y el servidor MCP, el ingreso con Pollar y la edición de Solana. Guido escribió el 3 de diciembre ocho mejoras que se fusionaron más tarde, así que también son de antes: siete [el 26](https://github.com/nema1502/rumbo/pull/161), y la mesa que entrega varias cosas [el 29](https://github.com/nema1502/rumbo/pull/106), con arreglos del 27 y del 28.

## Qué anda y qué no

**Rumbo todavía no operó ningún evento real, y no tiene clientes.** Corre solo en la red de prueba, con plata de prueba y sin auditoría externa.

**Anda:** todo lo de [Qué hace](#qué-hace), y también la API, el servidor MCP, los stands, los equipos y la lista del sorteo. Pero hay que saberlo:

- **Las llaves.** Nuestro servidor guarda la llave de la puerta. En el evento de muestra, y en uno donde no invitás a quien auspicia, guarda también su cuenta de prueba. Cuando mandás la invitación, la llave de quien auspicia vive en un solo navegador, sin copia, y no comprobamos quién abrió el enlace.
- **La cuenta.** Para quien auspicia cuentan solo las personas que abren su credencial en su propio celular: con una lista importada pueden ser pocas. Y puede pagar por menos gente de la que fue, si no autoriza un celular.
- **El voto.** Si vota poca gente, se puede adivinar: por eso la app pide diez personas anotadas como mínimo. Los votos los manda nuestro servidor, que puede cerrar una votación antes, y nadie de afuera del equipo aportó todavía a la llave con la que se arma la prueba de cada voto: [todos sus límites](contracts/rumbo-vote/README.es.md#qué-no-garantiza).
- **Los stands.** Cobran solo dólares de prueba. Sus cuentas, y las cuentas con las que la gente compra, las guarda nuestro servidor: un stand todavía no puede sacar su plata, y no hay devoluciones.
- **Sin señal.** Dos celulares que no se pueden hablar entre ellos pueden decirle que sí a la misma persona. Cuando vuelve la señal, el contrato rechaza el segundo y el panel lo muestra. [Cómo se podrían avisar](https://github.com/nema1502/rumbo/issues/349).
- **Celulares de verdad.** El escáner sin conexión se probó en [un Android](https://github.com/nema1502/rumbo/issues/165), y el juego de quien auspicia anduvo de punta a punta en [uno barato, con 2 GB de memoria](https://github.com/nema1502/rumbo/issues/165#issuecomment-8221991544). En un iPhone, solo en el simulador de Apple, que no tiene cámara. Lo demás se probó en Chrome, con el tamaño de un celular.
- **El ingreso con Google** depende de [Pollar](https://pollar.xyz).

**Falta:** el correo con la credencial (está hecho y apagado: hoy sale por WhatsApp, o como un enlace), que quien auspicia firme con una billetera que ya tiene, una llave de la puerta que guarde quien organiza, devoluciones, pagos en moneda local y la red principal.

[La lista completa](docs/status.md), pieza por pieza, y el [modelo de amenazas](docs/threat-model.md), los dos en inglés.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| [`contracts`](contracts) | Los cinco contratos, en Rust, cada uno con su página |
| [`circuits/vote`](circuits/vote/README.es.md) | El circuito del voto secreto |
| [`app`](app/MANUAL.md) | La app, en Next.js y TypeScript, con su manual |
| [`site`](site) | La portada |
| [`docs`](docs) | El resto, con una [guía para quien organiza](docs/guia/organizar.md), [dos animaciones](docs/animations) y la [edición de Solana](docs/solana.md), en devnet, hecha en noviembre |

`pnpm test` corre más de 2.500 pruebas sin red, `pnpm test:pg` las mismas sobre Postgres, y `cargo test --workspace` las 110 de los contratos. El [CI](.github/workflows/ci.yml) corre las dos primeras en cada pull request, y [las últimas](.github/workflows/contracts.yml) cuando cambia un contrato, sin secretos.

## Usalo en tu próximo evento

Si llevás un meetup, un taller o una hackatón y querés probar Rumbo, [abrí un issue](https://github.com/nema1502/rumbo/issues/new) y contanos qué tipo de evento es, cuánta gente va, y qué parte del día duele más. Podés seguir con la página de invitación que ya usás.

## Quiénes

Rumbo se hace en Santa Cruz de la Sierra, Bolivia, y lo hacen sus dos fundadores: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), producto y contratos, y [Guido Salazar](https://github.com/GuidoSV7), desarrollo full stack. [Moisés Reyes](https://github.com/muimui69) trabaja en el backend.

Para ayudar con código, empezá por [CONTRIBUTING.md](CONTRIBUTING.md). Para avisar una falla de seguridad en privado, mirá [SECURITY.md](SECURITY.md).

[MIT](LICENSE), con una excepción: la prueba del voto la arma [snarkjs](https://github.com/iden3/snarkjs), que es GPL-3.0. Corre en su propio Web Worker, y ese archivo se distribuye con GPL-3.0. Su código está en [`app/src/lib/voto`](app/src/lib/voto).
