# Changelog

[En castellano, abajo](#cambios)

What changed for the people who use Rumbo or build on it. Dates are in Bolivia time (UTC-4). Nothing is tagged yet, so each section says which commits it covers.

## Unreleased, since 14 December 2026

Everything after commit `ac94e1d` (13 December): [see the full comparison](https://github.com/nema1502/rumbo/compare/ac94e1d...main). Pull requests #120 to #124 were merged on the night of 18 December, which is already 19 December in UTC.

### Added

- **One website and one sign-in.** The landing page, the events, the scanner, the panel and the pass live at the same address. `/entrar` is the same for attendees and organizers, and `/cuenta` gathers your passes, your events and the button to leave. Only an email that the sign-in service confirms gives access to a pass: typing somebody else's shows nothing ([#173](https://github.com/nema1502/rumbo/pull/173), 27 December).
- The report and the panel say which number each benefit has in the contract, so a sponsor can count the lunches with the Stellar CLI, without our server ([#173](https://github.com/nema1502/rumbo/pull/173)).
- The sponsor report can be sent as a link. It opens without a key or an account, shows only numbers, and can be cut off at any time ([#179](https://github.com/nema1502/rumbo/pull/179), 27 December).
- `pnpm race` shows two tables sending the same check-in and the same redemption at once: the network accepts one and refuses the other ([#179](https://github.com/nema1502/rumbo/pull/179)).
- The door recognizes the QR that Luma sends and opens the search by name, instead of saying that it is not a pass ([#179](https://github.com/nema1502/rumbo/pull/179)).
- The video on the front page was recorded again on the published site, with nothing simulated, and now shows the vote and the sponsor report ([#182](https://github.com/nema1502/rumbo/pull/182), 27 December).
- **A sponsor can pay for each person who came.** Two new contracts. `rumbo-gate` counts a person only with the signatures of two phones, theirs and the one that read them, made without a connection and sent later, up to ten people per transaction. `rumbo-pool` holds the sponsor's USDC, pays the organizer for each person counted and returns the rest. `pnpm presence` runs it whole on testnet with six attempts to cheat, `/pozo/<contract>/<number>` shows any pool, and [docs/presence.md](docs/presence.md) explains it, with its limits ([#185](https://github.com/nema1502/rumbo/pull/185), 27 December).
- **The door of the app can do it too.** If the organizer chose it before publishing, they open the sponsor's pool from the panel and authorize the phones at the door, both phones sign without a connection, and the pass tells each person that their visit counted. Everyone gets in as always, whether they count or not. The sponsor is a test account that our server keeps: using their own wallet is still missing. It is off unless the server has `RUMBO_PRESENCE=1`, and it needs migration 032. `pnpm door` runs it whole on testnet, with eight attempts to cheat, and `pnpm demo:sponsor` makes a sample event to try it by hand ([#184](https://github.com/nema1502/rumbo/issues/184), 27 December).
- **`pnpm replay` repeats a real workshop on Rumbo, minute by minute.** It is one that a founder organized in August, before Rumbo existed: 49 confirmed seats and 35 recorded entries. The counts and the minutes are real; the names and the sponsor are invented. A test pool pays for the 35 and returns the rest, and the command compares the app, the contracts and the balances. [docs/replay.md](docs/replay.md) says what that day's list does not tell (27 December).
- **A secret vote for the people who checked in.** A new contract, `rumbo-vote`, reads who went through the door, checks a zero-knowledge proof made on the voter's phone and counts the vote, once per person. It comes with its circuit, the ceremony of its key, the screens for the organizer and the attendee, a public results page, and `pnpm vote`, which runs it whole on testnet ([#175](https://github.com/nema1502/rumbo/pull/175), 26 December). The key then took a second contribution, made and signed on a GitHub machine, and the phone stopped trusting our server: it reads the list from a Stellar node and looks for its own vote there ([#176](https://github.com/nema1502/rumbo/pull/176), 27 December).
- **`pnpm demo` starts everything from a clean clone** and `pnpm verify` runs the whole journey on testnet and fails if anything is off. The README opens with Stellar, and the architecture and threat model are in English ([#171](https://github.com/nema1502/rumbo/pull/171), 26 December).
- From the panel, remove one phone from a station without changing its code, and open a sheet with every credential to print. The scanner forgets the guest list when the server says the event is over. The live screen counts every redemption. An account is created even if friendbot does not answer. Written by Guido between 3 and 6 December and merged on the 26th with fixes on top ([#161](https://github.com/nema1502/rumbo/pull/161)).
- GitHub builds the contract on `main` and signs where that build came from. The testnet script checks the origin, the commit and the hash before it uses the file ([#120](https://github.com/nema1502/rumbo/pull/120)). Since 26 December the sample contracts on testnet are that signed build ([#174](https://github.com/nema1502/rumbo/pull/174)).
- Organizers can edit a published event from the panel, with a warning when the change moves the expiry of the station codes ([#121](https://github.com/nema1502/rumbo/pull/121)).
- Organizers can cancel a credential without erasing its history. It needs migration 026; without it the scanner keeps working and the option stays off ([#121](https://github.com/nema1502/rumbo/pull/121)).
- An attendee can reopen their credential with no signal, and the last known entry and redemptions stay on screen ([#124](https://github.com/nema1502/rumbo/pull/124)). Tested in Chromium; the test on real phones, opening the link from chat and mail apps, is still open in [#45](https://github.com/nema1502/rumbo/issues/45).
- A script that reports which contracts and passes are about to expire on Stellar testnet. It sends transactions only with `--execute` ([#124](https://github.com/nema1502/rumbo/pull/124)). Tested against a simulated RPC, not yet with real transactions.
- CI also checks the format, the lint and the WASM build of the contract on every pull request that touches it, with a fixed Rust version. Contribution guide, security policy, code of conduct, templates and this file.

### Changed

- **People who sign up for free at the same moment no longer wait for each other one by one.** The calls to the contracts go out through eight accounts that take turns, instead of one. Measured on testnet with free sign-ups: eight people at once, from 44 to 10 seconds; twenty, from 105 to 20. Paid tickets still go one by one, because getting each account its test USDC goes through a single account: eight at once took 49 seconds. `pnpm crowd` measures it without any key, and `STELLAR_CHANNELS` says how many accounts there are ([#62](https://github.com/nema1502/rumbo/issues/62), 27 December).
- **One phone at the door gets its queue onto the chain about five times faster.** It sent its check-ins one by one, about 12 per minute, although the server could already send eight at a time. Now the server tells the phone how many it can take. Measured on testnet with one phone: twenty people, from 99.7 to 19.5 seconds, and fifty in 33.2. It matters for the vote, which only takes people whose check-in is on the chain. `pnpm crowd` measures this part too ([#62](https://github.com/nema1502/rumbo/issues/62), 27 December).
- Signing up for free takes about 10 seconds instead of 16: the account accepts and gets the USDC only when the person buys something ([#173](https://github.com/nema1502/rumbo/pull/173), 27 December).
- Paid tickets charge in the USDC that Circle issues on testnet, instead of one of our own. New accounts buy it on the network with the XLM that friendbot gives them ([#174](https://github.com/nema1502/rumbo/pull/174), 26 December).
- `pnpm test` runs four files at a time. One per processor core took about 10 GB of memory on a 16-core computer ([#170](https://github.com/nema1502/rumbo/pull/170), 26 December).
- One palette, one set of controls and one compass for light mode, dark mode and print, with measured contrast ([#122](https://github.com/nema1502/rumbo/pull/122)).
- That look applied to creating an event, the event page, the scanner, the panel and the landing page, with fixes for phones ([#123](https://github.com/nema1502/rumbo/pull/123)).
- CI runs the type check, the build and the tests on each database engine at the same time instead of in a row ([#158](https://github.com/nema1502/rumbo/pull/158), 26 December).
- Once a day, GitHub clones Rumbo on a clean Linux, macOS and Windows machine and runs every command of the README, with no keys ([#183](https://github.com/nema1502/rumbo/pull/183), 27 December). On Linux it also opens the scanner in Chrome and cuts its network halfway. That test had been broken since the accounts stopped buying test USDC at birth, and nothing was running it ([#62](https://github.com/nema1502/rumbo/issues/62), 27 December).
- The threat model now says that whoever steals the sponsor key can close any open vote for good ([#62](https://github.com/nema1502/rumbo/issues/62), 27 December).
- The Contracts workflow also builds and signs `rumbo-gate` and `rumbo-pool`, and fails if the pass, the gate or the pool come out different from the files saved in the repository ([#185](https://github.com/nema1502/rumbo/pull/185), 27 December).

## 0.1.0, from 1 November to 13 December 2026

The starting point, up to commit `ac94e1d`.

- **13 December.** Winner of the raffle recorded with a link to its proof, action log per event, end date of the event, public page with each event's numbers, redemptions as CSV, and one command that runs every test ([#107](https://github.com/nema1502/rumbo/pull/107) to [#119](https://github.com/nema1502/rumbo/pull/119)).
- **5 December.** A steadier scanner: several phones at the same table, shared Wi-Fi, expired codes and a screen that stays on ([#89](https://github.com/nema1502/rumbo/pull/89) to [#98](https://github.com/nema1502/rumbo/pull/98)).
- **29 November.** The app also runs on Solana devnet, chosen with `RUMBO_CHAIN`. Continuous integration ([#83](https://github.com/nema1502/rumbo/pull/83)).
- **21 November.** Teams, sponsor logos on the credential and the badge to share.
- **18 November.** Redemptions edited after publishing, and credential links from the panel ([#75](https://github.com/nema1502/rumbo/pull/75) to [#81](https://github.com/nema1502/rumbo/pull/81)).
- **9 November.** Publishing step by step, and inviting others to run the event with you.
- **3 and 4 November.** First public version on Stellar testnet: the `rumbo-pass` contract, sign-up, the credential with its QR, the offline scanner, the panel and the report. Then sign-in with Google or email, Postgres and the MCP server.
- **1 and 2 November.** The README and the landing page.

---

# Cambios

Qué cambió para quien usa Rumbo o construye encima. Las fechas son de Bolivia (UTC-4). Todavía no hay versiones etiquetadas: cada sección dice qué commits abarca.

## Sin publicar, desde el 14 de diciembre de 2026

Todo lo que vino después del commit `ac94e1d` (13 de diciembre): [la comparación completa](https://github.com/nema1502/rumbo/compare/ac94e1d...main). Los pull requests #120 a #124 se fusionaron la noche del 18 de diciembre, que en UTC ya era 19.

### Nuevo

- **Una sola web y un solo ingreso.** La landing, los eventos, el escáner, el panel y la credencial viven en la misma dirección. `/entrar` es el mismo para quien asiste y para quien organiza, y `/cuenta` reúne tus credenciales, tus eventos y el botón de salir. Solo un correo que confirma el servicio de ingreso da acceso a una credencial: escribir el de otra persona no muestra nada ([#173](https://github.com/nema1502/rumbo/pull/173), 27 de diciembre).
- El informe y el panel dicen qué número tiene cada canje en el contrato, para que quien auspicia cuente los almuerzos con la CLI de Stellar, sin nuestro servidor ([#173](https://github.com/nema1502/rumbo/pull/173)).
- El informe para quien auspicia se puede mandar con un enlace, que abre sin clave y sin cuenta, muestra solo números y se corta cuando quieras ([#179](https://github.com/nema1502/rumbo/pull/179), 27 de diciembre).
- `pnpm race` muestra a dos mesas mandando la misma entrada y el mismo canje a la vez: la red acepta uno y rechaza el otro ([#179](https://github.com/nema1502/rumbo/pull/179)).
- La puerta reconoce el QR que manda Luma y abre la búsqueda por nombre, en vez de decir que no es una credencial ([#179](https://github.com/nema1502/rumbo/pull/179)).
- El video de la portada se grabó de nuevo sobre lo publicado, sin nada simulado, y suma la votación y el informe para quien auspicia ([#182](https://github.com/nema1502/rumbo/pull/182), 27 de diciembre).
- **Quien auspicia puede pagar por cada persona que fue.** Dos contratos nuevos. `rumbo-gate` cuenta a una persona solo con la firma de dos celulares, el suyo y el que la leyó, hechas sin conexión y mandadas después, hasta diez personas por transacción. `rumbo-pool` guarda el USDC de quien auspicia, le paga a quien organiza por cada persona contada y devuelve lo que sobra. `pnpm presence` lo corre entero en la red de prueba con seis intentos de trampa, `/pozo/<contrato>/<número>` muestra cualquier pozo, y [docs/presence.md](docs/presence.md) lo explica, con sus límites ([#185](https://github.com/nema1502/rumbo/pull/185), 27 de diciembre).
- **La puerta de la app también lo puede hacer.** Si se eligió antes de publicar, quien organiza abre el pozo desde el panel y autoriza los celulares de la puerta, los dos celulares firman sin conexión, y la credencial le dice a cada persona que su visita contó. Todas entran como siempre, cuenten o no. Quien auspicia es una cuenta de prueba que guarda nuestro servidor: falta que pueda usar su propia billetera. Está apagado si el servidor no tiene `RUMBO_PRESENCE=1`, y necesita la migración 032. `pnpm door` lo corre entero en la red de prueba, con ocho intentos de trampa, y `pnpm demo:sponsor` crea un evento de muestra para probarlo a mano ([#184](https://github.com/nema1502/rumbo/issues/184), 27 de diciembre).
- **`pnpm replay` repite en Rumbo un taller de verdad, minuto a minuto.** Es uno que organizó uno de los fundadores en agosto, antes de que Rumbo existiera: 49 lugares confirmados y 35 ingresos anotados. Las cuentas y los minutos son de verdad; los nombres y quien auspicia son inventados. Un pozo de prueba paga por los 35 y devuelve el resto, y el comando compara la app, los contratos y los saldos. [docs/replay.md](docs/replay.md) dice qué es lo que la lista de ese día no cuenta (27 de diciembre).
- **Una votación secreta para quienes entraron.** Un contrato nuevo, `rumbo-vote`, lee quién pasó por la puerta, comprueba una prueba de conocimiento cero hecha en el celular de quien vota y cuenta el voto, una vez por persona. Viene con su circuito, la ceremonia de su llave, las pantallas para quien organiza y para quien asiste, una página pública con el resultado y `pnpm vote`, que la corre entera en la red de prueba ([#175](https://github.com/nema1502/rumbo/pull/175), 26 de diciembre). Después la llave sumó un segundo aporte, hecho y firmado en una máquina de GitHub, y el celular dejó de creerle a nuestro servidor: lee la lista en un nodo de Stellar y busca ahí su propio voto ([#176](https://github.com/nema1502/rumbo/pull/176), 27 de diciembre).
- **`pnpm demo` levanta todo desde un clon limpio** y `pnpm verify` hace el recorrido entero en la red de prueba y termina con error si algo no da. El README abre con Stellar, y la arquitectura y el modelo de amenazas están en inglés ([#171](https://github.com/nema1502/rumbo/pull/171), 26 de diciembre).
- Desde el panel se saca un solo celular de un puesto sin cambiar su código, y se abre una hoja con todas las credenciales para imprimir. El escáner olvida la lista de personas cuando el servidor dice que el evento terminó. La pantalla en vivo cuenta todos los canjes. La cuenta de una persona se crea aunque friendbot no conteste. Lo escribió Guido entre el 3 y el 6 de diciembre, y se fusionó el 26 con arreglos encima ([#161](https://github.com/nema1502/rumbo/pull/161)).
- GitHub compila el contrato en `main` y firma de dónde salió esa compilación. El script de testnet comprueba el origen, el commit y el hash antes de usar el archivo ([#120](https://github.com/nema1502/rumbo/pull/120)). Desde el 26 de diciembre, los contratos de muestra en la red de prueba son esa compilación firmada ([#174](https://github.com/nema1502/rumbo/pull/174)).
- Quien organiza edita un evento ya publicado desde el panel, con un aviso si el cambio mueve el vencimiento de los códigos de puesto ([#121](https://github.com/nema1502/rumbo/pull/121)).
- Quien organiza da de baja una credencial sin borrar su historial. Necesita la migración 026; sin ella el escáner sigue andando y la opción queda apagada ([#121](https://github.com/nema1502/rumbo/pull/121)).
- La persona vuelve a abrir su credencial sin señal, y en pantalla quedan la última entrada y los últimos canjes conocidos ([#124](https://github.com/nema1502/rumbo/pull/124)). Probado en Chromium; la prueba en celulares de verdad, abriendo el enlace desde un chat o el correo, sigue abierta en [#45](https://github.com/nema1502/rumbo/issues/45).
- Un script que informa qué contratos y pases están por vencer en la testnet de Stellar. Solo manda transacciones con `--execute` ([#124](https://github.com/nema1502/rumbo/pull/124)). Probado con un RPC simulado, todavía no con transacciones reales.
- El CI comprueba también el formato, el lint y la compilación a WASM del contrato en cada pull request que lo toca, con la versión de Rust fijada. Guía para aportar, política de seguridad, código de conducta, plantillas y este archivo.

### Cambiado

- **Quienes se inscriben gratis en el mismo momento ya no se esperan de a uno.** Las llamadas a los contratos salen por ocho cuentas que se turnan, en vez de una. Medido en la red de prueba con inscripciones gratis: ocho personas a la vez, de 44 a 10 segundos; veinte, de 105 a 20. Las entradas pagas siguen de a una, porque conseguirle el USDC de prueba a cada cuenta va por una sola: ocho a la vez tardaron 49 segundos. `pnpm crowd` lo mide sin ninguna llave, y `STELLAR_CHANNELS` dice cuántas cuentas son ([#62](https://github.com/nema1502/rumbo/issues/62), 27 de diciembre).
- Las entradas pagas cobran en el USDC que Circle emite en la red de prueba, en vez de uno nuestro. Las cuentas nuevas lo compran en la propia red con el XLM que les da friendbot ([#174](https://github.com/nema1502/rumbo/pull/174), 26 de diciembre).
- **Un solo celular en la puerta lleva su cola a la red unas cinco veces más rápido.** Mandaba las entradas de a una, unas 12 por minuto, aunque el servidor ya podía mandar ocho a la vez. Ahora el servidor le dice al celular cuántas puede llevar. Medido en la red de prueba con un celular: veinte personas, de 99,7 a 19,5 segundos, y cincuenta en 33,2. Importa para la votación, que solo anota a quien ya tiene su entrada en la red. `pnpm crowd` mide también esta parte ([#62](https://github.com/nema1502/rumbo/issues/62), 27 de diciembre).
- Inscribirse gratis tarda unos 10 segundos en vez de 16: la cuenta acepta y consigue el USDC recién cuando la persona compra algo ([#173](https://github.com/nema1502/rumbo/pull/173), 27 de diciembre).
- `pnpm test` corre de a cuatro archivos. Con uno por núcleo se llevaba unos 10 GB de memoria en una computadora de 16 ([#170](https://github.com/nema1502/rumbo/pull/170), 26 de diciembre).
- Una sola paleta, los mismos controles y una sola brújula para el tema claro, el oscuro y lo impreso, con el contraste medido ([#122](https://github.com/nema1502/rumbo/pull/122)).
- Esa línea gráfica en crear el evento, su página, el escáner, el panel y la landing, con arreglos para el celular ([#123](https://github.com/nema1502/rumbo/pull/123)).
- El CI corre a la vez los tipos, el build y las pruebas en cada motor de base, en vez de todo en fila ([#158](https://github.com/nema1502/rumbo/pull/158), 26 de diciembre).
- Una vez por día, GitHub clona Rumbo en una máquina limpia de Linux, de macOS y de Windows y corre todos los comandos del README, sin ninguna llave ([#183](https://github.com/nema1502/rumbo/pull/183), 27 de diciembre). En Linux, además, abre el escáner en Chrome y le corta la red a la mitad. Esa prueba estaba rota desde que las cuentas dejaron de comprar USDC de prueba al nacer, y nadie la corría ([#62](https://github.com/nema1502/rumbo/issues/62), 27 de diciembre).
- El modelo de amenazas ahora dice que quien robe la llave de la patrocinadora puede cerrar para siempre cualquier votación abierta ([#62](https://github.com/nema1502/rumbo/issues/62), 27 de diciembre).
- El workflow de los contratos también compila y firma `rumbo-gate` y `rumbo-pool`, y falla si el pase, la puerta o el pozo salen distintos de los guardados en el repositorio ([#185](https://github.com/nema1502/rumbo/pull/185), 27 de diciembre).

## 0.1.0, del 1 de noviembre al 13 de diciembre de 2026

El punto de partida, hasta el commit `ac94e1d`.

- **13 de diciembre.** El ganador del sorteo queda anotado con el enlace a su comprobante, registro de acciones por evento, fecha de cierre, página pública con los números de cada evento, canjes en CSV y un solo comando que corre todas las pruebas ([#107](https://github.com/nema1502/rumbo/pull/107) a [#119](https://github.com/nema1502/rumbo/pull/119)).
- **5 de diciembre.** Un escáner más firme: varios celulares en la misma mesa, wifi compartido, códigos vencidos y la pantalla que no se apaga ([#89](https://github.com/nema1502/rumbo/pull/89) a [#98](https://github.com/nema1502/rumbo/pull/98)).
- **29 de noviembre.** La app corre también sobre la devnet de Solana, que se elige con `RUMBO_CHAIN`. Integración continua ([#83](https://github.com/nema1502/rumbo/pull/83)).
- **21 de noviembre.** Equipos, logos de auspiciantes en la credencial y la insignia para compartir.
- **18 de noviembre.** Canjes que se editan después de publicar y enlaces de credenciales desde el panel ([#75](https://github.com/nema1502/rumbo/pull/75) a [#81](https://github.com/nema1502/rumbo/pull/81)).
- **9 de noviembre.** Publicar por pasos e invitar a otras personas a llevar el evento.
- **3 y 4 de noviembre.** Primera versión pública en la testnet de Stellar: el contrato `rumbo-pass`, la inscripción, la credencial con su QR, el escáner sin conexión, el panel y el informe. Después, entrar con Google o con el correo, Postgres y el servidor MCP.
- **1 y 2 de noviembre.** El README y la landing.
