<div align="center">

# Rumbo

### Seguí invitando con Luma. Rumbo maneja el día.

Una sola lectura en la puerta abre el almuerzo, la polera y una votación secreta, y deja una cuenta que quien auspicia puede comprobar. Para eventos de comunidad, sobre Stellar.<br>
Asistir es gratis. Hecho para seguir andando si se cae el Wi-Fi del lugar.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clon limpio en Linux, macOS y Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Hecho sobre Stellar](https://img.shields.io/badge/hecho%20sobre-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![Red: testnet](https://img.shields.io/badge/red-testnet-69788b?style=flat-square)](#evidencia-en-testnet)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-14b8a6?style=flat-square)](LICENSE)

**[Probalo ya](#probalo-ya)** | [Miralo en 90 segundos](https://rumbo-eventos.vercel.app/assets/mvp-es.mp4) | [Correlo](#cómo-correrlo) | [Comprobalo](#comprobalo-vos) | [Evidencia](#evidencia-en-testnet) | [Lo nuevo de Full Orbit](#hecho-durante-full-orbit-14-al-29-de-diciembre-de-2026) | [Qué anda y qué no](#qué-anda-y-qué-no) | [Arquitectura](docs/architecture.md) | [English](README.md)

<img src="docs/img/event-day-es.webp" alt="Cuatro pantallas de celular: la credencial con su QR, la puerta en verde que dice que entró y que cuenta para el auspicio, la mesa en amarillo que dice que el almuerzo ya se canjeó, y la página del auspicio con 24 de 40 personas contadas y 24 USDC de prueba para quien organiza" width="100%">

</div>

## Probalo ya

**[rumbo-eventos.vercel.app](https://rumbo-eventos.vercel.app)**, en la red de prueba de Stellar. Sin billetera y sin instalar nada. En cinco a ocho minutos hacés de las dos partes en un [evento de muestra](https://rumbo-eventos.vercel.app/e/hackaton-comunidad?lang=es), abierto hasta el 31 de enero:

1. **Inscribite** con un nombre inventado y un correo `@example.com`: el código de la puerta es público acá, así que cualquiera puede leer los nombres de este evento. Tarda unos 15 segundos. Tocá **Ver mi credencial** y después **Copiar el código**.
2. **Hacé de voluntario en la puerta.** En otra pestaña, abrí el [escáner](https://rumbo-eventos.vercel.app/scan?lang=es) con el código `VLDM-CIXS-J7AV`, elegí escribir el código, pegalo y comprobalo. Probá de nuevo: ya entró.
3. **Entregá la polera.** Cerrá el puesto y abrí el de la polera con `5VRF-TQTO-CBIO`. Copiá tu código otra vez, porque cambia cada 20 segundos. La segunda vez el escáner lo rechaza en el momento, y si otra mesa lo manda igual, [lo rechaza el contrato](#evidencia-en-testnet). (La mesa del almuerzo es `Q5IU-XJPX-EI3D`, para la entrada paga.)
4. **Votá en secreto**, ahora que entraste: volvé a tu credencial, tocá **Anotarme**, esperá de dos a cuatro minutos o tocá **Votar ahora igual**, y votá. [Esta página](https://rumbo-eventos.vercel.app/votacion/c088025f-8254-4ae7-aecc-bee9894bb128?lang=es) los cuenta. El voto no lleva ni nombre ni credencial, pero con tan poca gente el orden en que cada quien se anota todavía puede delatar alguno ([por qué](contracts/rumbo-vote/README.es.md#qué-no-garantiza)). Dos de las personas de la lista son de muestra, para que no tengas que esperar a otras.
5. **Mirá lo que recibe quien auspicia.** [Este informe](https://rumbo-eventos.vercel.app/informe/IPmRW6dRkaGp74nTrFREmQ?lang=es) ya cuenta tu entrada y tu polera. Tiene números y ningún nombre, y **Cómo comprobarlo** lleva a los contratos de donde salen. También hay [un auspicio que pagó por persona](https://rumbo-eventos.vercel.app/pozo/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B/1): entraron 50 USDC de prueba, se pagaron 15 y volvieron 35. Esa es una corrida de muestra: a las tres personas y a sus celulares los hizo un guion.

Estos códigos son públicos a propósito, solo para este evento. ¿Preferís tu propia copia? [Un comando](#cómo-correrlo).

## Qué es nuevo y qué no

**Lo nuevo en Stellar, hasta donde pudimos encontrar, hecho en esta hackatón:**

- **La puerta es el padrón.** Nuestro contrato [`rumbo-vote`](contracts/rumbo-vote/README.es.md) le pregunta a [`rumbo-pass`](contracts/rumbo-pass/README.es.md) si entraste, y si no entraste te rechaza. Te anotás con tu cuenta y votás sin ella, con una prueba de conocimiento cero hecha en tu propio celular.
- **Quien auspicia paga por la gente que fue, y puede autorizar el celular que la cuenta.** Un contrato guarda el USDC de quien auspicia y lo libera por cada persona cuya presencia firmaron dos celulares: el suyo y el que la leyó. Lo que sobra vuelve. [Un comando](docs/presence.md) lo muestra en la red de prueba, con seis intentos de trampa, todos rechazados. La app también lo hace en su propia puerta, por ahora con una cuenta de prueba como quien auspicia.

**Lo que no es nuevo:**

- **Leer la puerta, la comida y el merch.** [pretix](https://pretix.eu/about/en/features/checkin) hace las tres cosas, cada entrada una vez por lista, también sin conexión. Además exporta cada lectura y [les da su propio escáner a quienes exponen](https://pretix.eu/about/en/lead). [Luma](https://help.luma.com/p/check-in) lee rápido la puerta y [guarda quién dejó pasar a cada persona](https://help.luma.com/p/audit-logs-and-activity-tracking). Si con eso te alcanza, usalos.
- **La asistencia en Stellar.** [Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) da sellos por entrar, visitar stands e ir a talleres y charlas. Declara más de 2.000 lecturas en Meridian 2025, donde la gente cambió sellos por merch. Rumbo todavía no operó ningún evento real.
- **Pagarle a quien organiza por cada persona que fue.** [ShowUp](https://github.com/Don-Vicks/showup) lo hizo en la red de prueba de NEAR en noviembre de 2026. Quien auspicia deposita, cada persona firma en la puerta y lo que sobra vuelve. Su ingreso firmado ya funciona en su web, y [su recibo](https://showup-lake.vercel.app/e/4/receipt) dice por qué contó o no cada persona. Lo de Rumbo corre con un comando y en la puerta de la app, donde por ahora quien auspicia es una cuenta de prueba que guardamos nosotros.
- **Guardar en un contrato la plata de quien auspicia.** [Inowo](https://github.com/inowo-labs/inowo-Contract) lo hace en la red de prueba de Stellar, con un presupuesto publicado antes de que alguien ponga plata. Muestra en qué se gastó. Rumbo no.
- **El voto secreto de quienes están en un evento.** [OneOfUs](https://weijiek.medium.com/private-voting-and-whistleblowing-in-ethereum-using-semaphore-449b376808e) lo probó en un taller de Devcon 5, y [Zupoll](https://github.com/efdevcon/DIPs/blob/master/DIPs/DIP-31.md) hizo consultas en Zuzalu en las que solía votar más del 30 por ciento de los residentes. En Stellar, [Booth](https://github.com/stetang98/booth) congela el padrón antes de abrir la votación y [ShadowKit](https://github.com/Batuhan4/shadowKit) esconde el conteo hasta el cierre. Rumbo todavía no hace ninguna de las dos cosas.

**Lo que Rumbo suma es la unión.** El registro en Stellar que te deja retirar el almuerzo y la polera una sola vez es el mismo que decide si podés votar, y cualquiera lo puede contar. Y en los contratos que pagan por persona, quien auspicia puede autorizar el celular que confirma cada visita. En ShowUp, esa llave la registra quien organiza.

**El detalle, en ocho páginas:** el [documento técnico](docs/paper/rumbo.es.pdf) dice qué firma cada celular, por qué la plata siempre cierra, cuánta gente necesita una votación secreta y qué es lo que nada de eso prueba. [Dos animaciones](docs/animations/README.md) lo muestran en medio minuto cada una.

## El problema

La invitación está resuelta: Luma lo hace bien, y también lee la puerta. En los eventos de comunidad que conocemos, el resto del día sigue en papel y en una planilla. Los vales del almuerzo son papelitos, las poleras son una columna que alguien tilda a mano y nadie sabe quién comió dos veces. Una semana después, quien auspicia recibe un número que alguien recuerda.

Rumbo es para **quienes organizan eventos gratis de comunidad, de unas 50 a 500 personas, con alguien que auspicia**: meetups, hackatones, clubes universitarios, días de mujeres en tecnología, capítulos de Stellar.

**Para algunos programas, la cantidad de gente ya pesa en la plata.** El programa de embajadores de Stellar solo cuenta un evento para las metas de un capítulo si tuvo [al menos veinte asistentes verificados](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting), y [puede recuperar los fondos](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/budget-setting-and-review) si el informe está incompleto. MLH les devuelve a los Hack Days de Hacktoberfest [lo que gastaron](https://hacktoberfest-handbook.mlh.com/reimbursements), hasta una tarifa por país multiplicada por las personas que marcaron su entrada en el lugar, con un tope de cincuenta. Una [oferta de Microsoft para grupos de usuarios](https://plainsightevents.com/microsoft) cubre la comida a 15 dólares por persona que fue, hasta 750 por reunión, y pide el número y una foto.

**Eso es lo que podemos mostrar. El resto es una hipótesis.** Ninguno de estos programas usa Rumbo, y MLH solo acepta los ingresos marcados en su propia plataforma. No sabemos si los otros aceptarían nuestro conteo, ni si alguien que auspicia depositaría plata antes del evento para pagar por persona. Ningún auspiciante lo probó. Es lo próximo que hay que poner a prueba.

## Qué hace

- **Trae a tus invitados de Luma**, con el CSV que Luma exporta, o recibe inscripciones en su propia página. Cada quien tiene su enlace personal, que hoy descargás y mandás vos. A quien llega solo con el QR que le mandó Luma, la puerta lo busca por su nombre. Inscribirse es gratis, y nadie necesita billetera ni plata para ir.
- **Le da a cada persona una credencial** con un QR que cambia cada 20 segundos: una captura vieja no entra.
- **Maneja la puerta y cada mesa desde los celulares del voluntariado.** Verde, ya usado o no corresponde. Sigue andando sin conexión y sincroniza después.
- **Entrega cada cosa una sola vez:** almuerzo, café, polera, premio.
- **Vende una entrada paga, opcional,** en USDC. La parte de quien organiza y la comisión del 2,5 por ciento se reparten en la misma transacción.
- **Deja votar en secreto a quienes fueron.** Vota solo quien pasó por la puerta, una vez, y el voto no lleva ni nombre ni credencial. La prueba se hace en su propio celular y la comprueba un contrato. Sirve para el premio del público de una hackatón.
- **Le muestra el día en vivo a quien organiza**, y a quien auspicia le da el enlace a un informe con números y sin nombres.

<p align="center">
  <img src="docs/img/organizer-panel-es.webp" alt="El panel de quien organiza: 12 credenciales, 10 entraron, el contraste con los contratos y cuánto se entregó de cada cosa" width="49%">
  <img src="docs/img/sponsor-report-es.webp" alt="El informe para quien auspicia: refrigerios canjeados, credenciales emitidas, cuántos entraron y los canjes por beneficio, sin nombres" width="49%">
</p>

<p align="center"><sub>Pantallas reales de la app sobre testnet, con personas de ejemplo.</sub></p>

**Quién paga.** Todavía nadie. Los eventos gratis lo van a usar gratis. Lo primero que vamos a probar es si quien auspicia, o el programa que está detrás del evento, paga por una cuenta que puede comprobar.

**Por qué Stellar, y no solo una base de datos.** Una base también puede rechazar un segundo almuerzo. Lo que no puede es mostrarle a quien auspicia que nadie cambió la cuenta después. Quien tiene la llave de la puerta todavía puede anotar algo que no pasó, pero nadie puede cambiar en silencio lo que ya quedó anotado. Para quien auspicia y quiere más que eso, [la segunda firma](docs/presence.md) es la suya.

- El contrato rechaza la segunda credencial, la segunda entrada y el segundo canje, los mande quien los mande. [`pnpm race`](#comprobalo-vos) lo muestra con dos mesas en el mismo instante.
- Deja votar a una sala, y cualquiera puede volver a contar sin preguntarnos nada. [Un contrato propio](contracts/rumbo-vote/README.es.md) lee quién entró, comprueba una prueba de conocimiento cero (Groth16 sobre BLS12-381) y suma el voto. El voto que queda en la red no dice de quién es.
- La entrada se cobra y se reparte en una operación que ocurre entera o no ocurre. Rumbo nunca tiene la plata.
- Quien asiste nunca necesita XLM: cada comisión de red la paga el servidor.

La cadena prueba que algo pasó *una sola vez*. No prueba que alguien estuvo en la sala, porque [hoy la llave de la puerta la tiene nuestro servidor](docs/threat-model.md).

## Cómo correrlo

Hacen falta [Node 24](https://nodejs.org) y [pnpm](https://pnpm.io/installation). Sin billetera, sin claves de API y sin Rust.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install && pnpm demo
```

**Tarda entre dos y tres minutos la primera vez.** `pnpm demo` crea tus propias cuentas de prueba, las fondea con friendbot, despliega dos contratos para vos en testnet, crea un evento de muestra y levanta la app. Después muestra los enlaces para abrir, con los códigos de la puerta y de las mesas. Si lo corrés de nuevo, hace solo lo que falta. La salida de los comandos está en inglés.

Después hacé los dos papeles, en unos cinco minutos:

1. Abrí la página del evento e inscribite con cualquier nombre y correo. No se manda ningún correo, así que sirve una dirección `@example.com`. Tarda entre 10 y 40 segundos, porque crea una cuenta y una transacción de verdad en testnet.
2. Tocá **Ver mi credencial** y después **Copiar el código**. Abrí el escáner en otra pestaña con el código de la puerta (Gate), pegalo y tocá **Verificar**. Entraste. Probá otra vez: ya entró.
3. Prendé **Simular sin conexión** y verificá una credencial de nuevo. El escáner decide igual, y sincroniza cuando lo apagás.
4. Cerrá el puesto, abrí el del stand de poleras (T-shirt stand) con su código y verificá la credencial (copiá el código otra vez, porque cambia). Probá de nuevo: ya canjeado.
5. Abrí el panel de quien organiza y tocá **Verificar el registro del evento**: compara el panel con los contratos.

Si el puerto 3000 está ocupado: `pnpm demo --port 3001`. Las variables están explicadas en [`app/.env.example`](app/.env.example), y no hace falta poner ninguna. La [copia publicada](#probalo-ya) corre este mismo código.

## Comprobalo vos

```bash
pnpm verify     # en rumbo/app, con la demo levantada o sin ella
pnpm race       # dos mesas, la misma persona, el mismo instante: medio minuto
pnpm vote       # la votación secreta, con cinco intentos de trampa: un minuto y medio
pnpm presence   # quien auspicia paga por cada persona que fue, con seis intentos de trampa: tres minutos
pnpm door       # lo mismo en la puerta de la app, desde publicar el evento hasta el pago: dos minutos y medio
pnpm crowd      # veinte personas se inscriben en el mismo momento: menos de un minuto
```

Ninguno pide una llave. GitHub corre todo esto en una [máquina limpia de Linux, de macOS y de Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), cada vez que cambia la demo y una vez por día. `pnpm verify` hace el recorrido entero contra testnet en **unos dos minutos y medio**: 97 comprobaciones (100 si tiene que levantar la app) y 11 transacciones, cada una con su enlace a stellar.expert. Dos personas se inscriben gratis y dos pagan. La puerta y la mesa del almuerzo las escanean, lo repetido se rechaza, y al final el panel, el informe y los contratos tienen que decir lo mismo.

**Quien auspicia paga por cada persona que fue.** `pnpm presence` deposita 50 USDC de prueba. Por cada una de tres personas firman, sin conexión, su celular y el de quien auspicia (en este comando los celulares son llaves dentro del guion). El contrato le paga 15 a quien organiza y los otros 35 vuelven a quien auspicia. Seis intentos de trampa se mandan de verdad y no pasan: el servidor que inventa una visita, quien organiza que inventa una persona, la misma lectura dos veces, y tres más. `pnpm door` lo hace desde la app: entran tres personas, cuentan las dos que mostraron su celular, y el pozo paga por ellas. Ahí, quien auspicia es una cuenta de prueba que guarda nuestro servidor. Para pasar por esa puerta vos, corré `pnpm demo:sponsor` con `pnpm demo` corriendo. [Cómo funciona, una corrida con sus enlaces y sus límites](docs/presence.md), en inglés.

Si algo falla, todos terminan con error. La salida de nuestro último `pnpm verify` está en [`app/demo/e2e-testnet.txt`](app/demo/e2e-testnet.txt).

## Evidencia en testnet

Todo es de la madrugada del 27 de diciembre de 2026 en Bolivia. Las primeras seis son de esa corrida de `pnpm verify` (04:40 UTC), el voto es de la votación de muestra, y el pozo es el que publicamos:

| Paso | Función del contrato | Transacción |
|---|---|---|
| Inscripción gratis | `register` | [`d31e2799…`](https://stellar.expert/explorer/testnet/tx/d31e2799db29760c3e3c7fb0de58fbf3521abe7ea4fb71d08aea1b07effdcb58) |
| Inscripción gratis, firmada con la llave de la propia persona | `register` | [`13b6e9f5…`](https://stellar.expert/explorer/testnet/tx/13b6e9f5bd2076e3d3f19cb8e12404c28851d3e357fb55eabff3ffdb57e24a06) |
| Quien compra cambia XLM de prueba por 20 USDC en la propia red de Stellar | path payment | [`117c490c…`](https://stellar.expert/explorer/testnet/tx/117c490c7fa07f9a9342ea0d93f70cce2408c96a1aa13b25cabb280b62d4730f) |
| Entrada paga: 9,75 USDC a quien organiza y 0,25 a Rumbo, a la vez | `buy` | [`58ed1aba…`](https://stellar.expert/explorer/testnet/tx/58ed1aba01462b39c0676edaf7da992be6cedee89582d419c8f432266cd4e217) |
| Entrada al evento, firmada por la puerta | `check_in` | [`d387230b…`](https://stellar.expert/explorer/testnet/tx/d387230b2559f284d1b9d1eee12ded6569ace7cc40a9aeb0cad9a192417e6bbf) |
| Almuerzo, firmado por la puerta | `redeem` | [`dc51bad5…`](https://stellar.expert/explorer/testnet/tx/dc51bad5b802347c8918c3022c343d7f0bfcbdcdc91766f6d1545e64e794b3f9) |
| Un voto secreto: la transacción no dice quién votó | `vote` | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| El pozo de quien auspicia: tres personas contadas en una transacción, cada una con la firma de dos celulares | `record_many` | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| Ese pozo termina, y los 35 USDC que sobran vuelven a quien auspicia | `cancel` | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

**Y la que importa: dos mesas, la misma persona, el mismo instante.** `pnpm race` no pasa por nuestro servidor. Cada mesa manda con su propia cuenta, la red simula las dos transacciones como válidas y salen a la vez. El contrato aceptó una y rechazó la otra, en el mismo ledger:

| Función | Aceptada | Rechazada |
|---|---|---|
| `check_in` | [`8a1d5bdc…`](https://stellar.expert/explorer/testnet/tx/8a1d5bdcc52902e658f1d1b4c876d65b83040eb825a279a0980a599b12abb361) | [`bd7ace47…`](https://stellar.expert/explorer/testnet/tx/bd7ace47531a468b4994a546cce72fb3b30a31d6c977587f1ac6e6faeb14f078), `AlreadyCheckedIn` (#4) |
| `redeem` | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2), `AlreadyRedeemed` (#6) |

| Contrato | Dirección |
|---|---|
| `rumbo-pass`, entrada gratis de esa corrida | [`CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC`](https://stellar.expert/explorer/testnet/contract/CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC) |
| `rumbo-pass`, entrada paga de esa corrida | [`CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2`](https://stellar.expert/explorer/testnet/contract/CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2) |
| `rumbo-pass`, las dos mesas a la vez | [`CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG`](https://stellar.expert/explorer/testnet/contract/CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG) |
| `rumbo-pass`, el despliegue de muestra, solo con la CLI de Stellar | [`CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S`](https://stellar.expert/explorer/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) |
| `rumbo-vote`, la votación de muestra, abierta | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://stellar.expert/explorer/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| `rumbo-pool`, el que publicamos | [`CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B`](https://stellar.expert/explorer/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) |
| `rumbo-gate`, la puerta de su evento de muestra | [`CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP`](https://stellar.expert/explorer/testnet/contract/CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP) |
| USDC, el que emite Circle en la red de prueba | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

**El código que corre en la red es el de este repositorio, y no hace falta que nos creas.** GitHub lo compiló desde `main`, en [esta corrida pública](https://github.com/nema1502/rumbo/actions/runs/52035919111), y firmó el resultado. Desplegamos esos mismos bytes. Para comprobarlo:

```bash
stellar contract fetch --network testnet --id CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S --out-file rumbo_pass.wasm
gh attestation verify rumbo_pass.wasm -R nema1502/rumbo
```

Sirve igual para todos los contratos de Rumbo de la tabla de arriba, también la votación, el pozo y la puerta: cambiá la dirección.

**Contá los almuerzos sin nosotros.** Solo con la [CLI de Stellar](https://developers.stellar.org/docs/tools/cli), preguntale al contrato pago de esa corrida quiénes entraron y qué canjeó cada persona. Lee la red, no nuestro servidor, y no firma nada. La dirección larga es la cuenta de la puerta de ese evento, porque la CLI pide una:

```bash
rumbo() { stellar contract invoke --quiet --network testnet --source-account GDFTVD5JHNTK2M27I4UHYJWERIPQ43XKLSKKIQJJEPQLHHQN4TUHINZ5 --id CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2 --send no -- "$@"; }
rumbo info
for who in $(rumbo attendees | tr -d '[]"' | tr , ' '); do rumbo status --who $who; done
```

Cada línea es una persona que entró. `redeemed` dice qué se llevó: en este contrato, 0 es el almuerzo y 1 es la polera. El informe para quien auspicia dice qué es cada número en su evento, en **Cómo comprobarlo**.

## Hecho durante Full Orbit (14 al 29 de diciembre de 2026)

Rumbo existía antes de esta hackatón. Esto es lo nuevo, en hora de Bolivia (UTC-4). Para comprobarlo: [todos los cambios desde el último commit del 13 de diciembre](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| Qué | Fecha | Dónde |
|---|---|---|
| GitHub compila el contrato y firma de dónde salió esa compilación | 18 dic | [#120](https://github.com/nema1502/rumbo/pull/120) |
| Editar un evento publicado, y dar de baja una credencial sin borrar su historia | 18 dic | [#121](https://github.com/nema1502/rumbo/pull/121) |
| Una sola línea gráfica, con el contraste medido, de día, de noche y en papel | 18 dic | [#122](https://github.com/nema1502/rumbo/pull/122) |
| Esa línea en los cinco flujos principales, con arreglos para el celular | 18 dic | [#123](https://github.com/nema1502/rumbo/pull/123) |
| La credencial vuelve a abrir sin señal, con el último estado que conoció | 18 dic | [#124](https://github.com/nema1502/rumbo/pull/124) |
| Un script que encuentra los datos del contrato por vencer y los renueva | 18 dic | [#124](https://github.com/nema1502/rumbo/pull/124) |
| Una sola web: la landing, los eventos, un solo ingreso y el panel de quien organiza, todo en la misma app | 26 y 27 dic | [#173](https://github.com/nema1502/rumbo/pull/173) |
| El CI en paralelo: de seis a diez minutos, a dos | 26 dic | [#158](https://github.com/nema1502/rumbo/pull/158) |
| Un comando para correrlo, uno para comprobarlo, y la arquitectura y el modelo de amenazas en inglés | 26 dic | [#171](https://github.com/nema1502/rumbo/pull/171) |
| Las entradas cobran en el USDC de Circle, comprado con XLM en la red, y el contrato en la red es el que firmó GitHub | 26 dic | [#174](https://github.com/nema1502/rumbo/pull/174) |
| Una votación secreta para quienes entraron: el circuito, el contrato, las pantallas y un comando que la corre en la red de prueba | 26 y 27 dic | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |
| Un enlace propio para que quien auspicia abra el informe, y un comando que manda el mismo almuerzo desde dos mesas en el mismo instante | 27 dic | [#179](https://github.com/nema1502/rumbo/pull/179) |
| La sesión del panel ya no lleva la clave de quien organiza, y la clave se guarda cifrada | 27 dic | [#180](https://github.com/nema1502/rumbo/pull/180) |
| La presencia firmada por dos celulares y un pozo que le paga a quien organiza por persona y devuelve lo que sobra: dos contratos, una página pública y un comando | 27 dic | [#185](https://github.com/nema1502/rumbo/pull/185) |
| Lo mismo en la puerta de la app: el pozo abierto desde el panel, los dos celulares que firman sin conexión, y la credencial que dice que la visita contó | 27 dic | [#184](https://github.com/nema1502/rumbo/issues/184) |
| Ocho cuentas que se turnan, para que quienes se inscriben gratis en el mismo momento no hagan una sola fila: ocho personas en 10 segundos en vez de 44 | 27 dic | [#186](https://github.com/nema1502/rumbo/pull/186) |

**Lo que existía antes del 14 de diciembre:** el contrato `rumbo-pass`, cuyo código no cambió desde entonces; la inscripción, la credencial con el QR que rota, el escáner sin conexión, el panel, el informe para quien auspicia, la importación desde Luma, los stands, los equipos, la lista del sorteo, la API y el servidor MCP, el ingreso con Pollar y la edición de Solana. Siete mejoras que Guido escribió entre el 3 y el 6 de diciembre se fusionaron el 26 ([#161](https://github.com/nema1502/rumbo/pull/161)): también son de antes.

## Qué anda y qué no

**Rumbo todavía no operó ningún evento real y no tiene clientes.** Todo está en testnet, con plata de prueba.

| Pieza | Estado | Para saber |
|---|---|---|
| Inscripción gratis, credencial, puerta, mesas, y lo repetido rechazado por el contrato | **Anda** | Lo comprueba `pnpm verify` |
| Panel, contraste con la cadena, informe, CSV, importación desde Luma y Bevy, stands, equipos, lista del sorteo, API, servidor MCP | **Anda** | La lista del sorteo se congela con su huella, pero Rumbo no elige al ganador |
| Escanear sin conexión, y la credencial sin señal | **Anda, probado en Chromium** | Falta probarlo en muchos celulares de verdad, en un lugar de verdad |
| Votación secreta para quienes entraron | **Anda en la red de prueba** | `pnpm vote` la corre entera. Con poca gente un voto se puede adivinar. Los votos salen por nuestro servidor. El teléfono lee la lista en la red, y busca ahí su voto antes de decir que cuenta, pero le tiene que creer a la página que le servimos. Quien maneja la puerta decide quién entra. Para inventar votos haría falta el azar que tiró Rumbo y también el de una máquina de GitHub. Los [límites](contracts/rumbo-vote/README.es.md#qué-no-garantiza) están escritos |
| Pozo que paga por cada persona que fue | **Anda en testnet, también en la puerta de la app** | En la app, quien auspicia es una cuenta de prueba que guarda nuestro servidor: todavía no puede usar su propia billetera, así que hay que creernos a nosotros y a quien organiza. La garantía completa la muestra `pnpm presence`. Está apagado si el servidor no lo prende. Nadie que auspicie lo usó: que lo quieran es una hipótesis |
| Más de una transacción a la vez | **Anda en la red de prueba** | El servidor manda por ocho cuentas que se turnan. El 27 de diciembre, ocho personas que se inscribieron gratis en el mismo momento terminaron en 10 segundos, y veinte en 20. Con una sola cuenta eran 44 y 105. Después de las primeras ocho se sigue esperando el turno, unos cinco segundos por tanda. Las entradas pagas siguen de a una: ocho a la vez tardaron 49 segundos, porque conseguirle el USDC de prueba a cada cuenta va por una sola. `pnpm crowd` lo vuelve a medir ([#62](https://github.com/nema1502/rumbo/issues/62)) |
| Entrada paga, repartida en una transacción | **Solo plata de prueba** | Cobra en el USDC que Circle emite en la red de prueba. Cada cuenta nueva lo compra con su XLM de prueba, así que no hay que pedirle nada a nadie |
| Cuentas para quien no trae una | **Solo de prueba** | Las crea nuestro servidor y guarda la llave. En mainnet no va a ser así ([#61](https://github.com/nema1502/rumbo/issues/61)) |
| Renovar los datos del contrato antes de que venzan | **Solo de prueba** | Un script que se corre a mano. Probado contra una red simulada |
| Entrar con Google o con el correo, con una cuenta tuya | **Depende de [Pollar](https://pollar.xyz)** | Apagado por defecto. `pnpm verify` hace ese camino con una llave local en lugar de la billetera |
| Entrada gratis sin cuenta, en un servidor que tiene ingreso | **Apagado por defecto** | Nada prueba que el correo sea de quien lo escribe: si alguien escribe el tuyo primero, tiene la misma credencial que vas a encontrar en tu cuenta. Por eso `RUMBO_GUEST_SIGNUP` viene apagada |
| Correo con el enlace de la credencial | **Falta** | El enlace se muestra en pantalla o se baja en CSV ([#60](https://github.com/nema1502/rumbo/issues/60)) |
| Una llave de la puerta en manos de quien organiza, no de nuestro servidor | **Falta** | Por qué importa: [modelo de amenazas](docs/threat-model.md) |
| Mainnet, auditoría externa, devoluciones, cobro en moneda local | **Falta** | El servidor se niega a correr en una red que no sea testnet |

## Cómo funciona en Stellar

```mermaid
flowchart LR
  A["Credencial<br/>QR firmado sin conexión"] -- escaneo --> V["Celular del voluntariado<br/>decide solo y guarda una cola"]
  V -- "cuando hay señal" --> S["Servidor de Rumbo<br/>paga cada comisión"]
  S -- "register, buy, check_in, redeem" --> C["Contrato rumbo-pass<br/>uno por tipo de entrada"]
  C -- "buy: dos transferencias" --> U["USDC (SAC)"]
  D["Quien auspicia, o cualquiera"] -- "lee info y attendees" --> C
```

- **Un contrato de Soroban por tipo de entrada**, con el precio, el cupo y la comisión fijos desde que se crea. No tiene dueño ni función para actualizarlo.
- **Un contrato por votación**, que le pregunta al de la entrada quién vino. **Y dos para quien auspicia**, la puerta y el pozo, solo en los eventos que eligieron uno.
- **Dos firmas que importan.** Quien asiste autoriza `register` o `buy`. La cuenta de la puerta autoriza `check_in` y `redeem`. El servidor paga las dos cosas.
- **Los nombres y los correos nunca van a la cadena**, ni siquiera como huella. El contrato ve una cuenta por persona.
- **Unos 0,05 XLM por persona** en comisiones de red, por una inscripción, una entrada y dos canjes. Medido en testnet. La primera persona de cada contrato cuesta más, unos 0,12 XLM solo la inscripción, porque además renueva el contrato ([las cifras, en inglés](docs/architecture.md#8-measured-costs-and-times)).

El detalle, con cada afirmación enlazada a su archivo, está en **[docs/architecture.md](docs/architecture.md)** (en inglés). Los cuatro contratos están en [`contracts`](contracts), cada uno con su propia página.

## También en Solana

Stellar es la red principal de Rumbo. También hay una edición en Solana, en devnet, hecha en noviembre con los programas nativos de Solana y sin programa propio. Ahí la red rechaza lo repetido, pero el cupo y la regla de "entrar antes de canjear" los cuida nuestro servidor. Es un despliegue aparte, que se elige con `RUMBO_CHAIN=solana`. El detalle está en [docs/solana.md](docs/solana.md).

## Pruebas y CI

```bash
cd app
pnpm typecheck
pnpm test           # más de 900 pruebas sobre SQLite, sin red
pnpm test:pg        # las mismas pruebas sobre Postgres, con dos motores
pnpm build

cd ..
cargo test --workspace     # las pruebas de los contratos. Hace falta Rust
```

El [CI](.github/workflows/ci.yml) corre los tipos, el build y las pruebas en los tres motores de base en cada pull request. [Contracts](.github/workflows/contracts.yml) prueba y compila los cuatro contratos cuando cambian. Ninguno usa secretos.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| [`contracts/rumbo-pass`](contracts/rumbo-pass/README.es.md) | El contrato, en Rust, y sus pruebas |
| [`contracts/rumbo-vote`](contracts/rumbo-vote/README.es.md) | El contrato de la votación, y [`circuits/vote`](circuits/vote/README.es.md), su circuito y la ceremonia de su llave |
| [`contracts/rumbo-gate`](contracts/rumbo-gate/README.md), [`contracts/rumbo-pool`](contracts/rumbo-pool/README.md) | La presencia firmada por dos celulares y el pozo que paga por ella. [En una página](docs/presence.md), en inglés |
| [`app`](app/MANUAL.md) | La app, en Next.js y TypeScript, con su manual |
| [`site`](site) | La landing. La app la copia y la sirve en `/` |
| [`docs`](docs) | La [arquitectura](docs/architecture.md) y el [modelo de amenazas](docs/threat-model.md), en inglés, y la [guía para quien organiza](docs/guia/organizar.md) |

## Usalo en tu próximo evento

Si organizás un meetup, un taller o una hackatón y querés probar Rumbo, [abrí un issue](https://github.com/nema1502/rumbo/issues/new) y contanos tres cosas: qué tipo de evento es, más o menos cuánta gente va, y qué parte del día te duele más. Podés seguir con tu página de Luma.

## Quiénes

Rumbo se hace en Santa Cruz de la Sierra, Bolivia. Lo fundan [Nicolás Emir Mejía Agreda](https://github.com/nema1502), producto y contratos, y [Guido Salazar](https://github.com/GuidoSV7), desarrollo full stack. En backend está [Moisés Reyes](https://github.com/muimui69).

Preguntas e ideas: abrí un issue. Para ayudar con el código, empezá por [CONTRIBUTING.md](CONTRIBUTING.md). Para avisar de una falla de seguridad en privado, mirá [SECURITY.md](SECURITY.md).

## Licencia

[MIT](LICENSE), con una excepción: la prueba del voto la hace [snarkjs](https://github.com/iden3/snarkjs), que es GPL-3.0. Corre en su propio Web Worker, y ese archivo se distribuye con GPL-3.0. Su código está en [`app/src/lib/voto`](app/src/lib/voto).
