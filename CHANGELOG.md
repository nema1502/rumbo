# Changelog

[En castellano, abajo](#cambios)

What changed for the people who use Rumbo or build on it. Dates are in Bolivia time (UTC-4). Nothing is tagged yet, so each section says which commits it covers.

## Unreleased, since 14 December 2026

Everything after commit `ac94e1d` (13 December): [see the full comparison](https://github.com/nema1502/rumbo/compare/ac94e1d...main). The five pull requests were merged on 18 December, which is 19 December in UTC.

### Added

- GitHub builds the contract on `main` and signs where that build came from. The testnet script checks the origin, the commit and the hash before it uses the file ([#120](https://github.com/nema1502/rumbo/pull/120)). The contracts deployed today are from 4 November, before this existed, so they are not covered by a signature.
- Organizers can edit a published event from the panel, with a warning when the change moves the expiry of the station codes ([#121](https://github.com/nema1502/rumbo/pull/121)).
- Organizers can cancel a credential without erasing its history. It needs migration 026; without it the scanner keeps working and the option stays off ([#121](https://github.com/nema1502/rumbo/pull/121)).
- An attendee can reopen their credential with no signal, and the last known entry and redemptions stay on screen ([#124](https://github.com/nema1502/rumbo/pull/124)). Tested in Chromium; the test on real phones, opening the link from chat and mail apps, is still open in [#45](https://github.com/nema1502/rumbo/issues/45).
- A script that reports which contracts and passes are about to expire on Stellar testnet. It sends transactions only with `--execute` ([#124](https://github.com/nema1502/rumbo/pull/124)). Tested against a simulated RPC, not yet with real transactions.
- CI also checks the format, the lint and the WASM build of the contract, with a fixed Rust version. Contribution guide, security policy, code of conduct, templates and this file.

### Changed

- One palette, one set of controls and one compass for light mode, dark mode and print, with measured contrast ([#122](https://github.com/nema1502/rumbo/pull/122)).
- That look applied to creating an event, the event page, the scanner, the panel and the landing page, with fixes for phones ([#123](https://github.com/nema1502/rumbo/pull/123)).

## 0.1.0, from 1 November to 13 December 2026

The starting point, up to commit `ac94e1d`.

- **13 December.** Winner of the raffle recorded with a link to its proof, action log per event, end date of the event, public page with each event's numbers, redemptions as CSV, and one command that runs every test ([#107](https://github.com/nema1502/rumbo/pull/107) to [#119](https://github.com/nema1502/rumbo/pull/119)).
- **5 December.** A steadier scanner: several phones at the same table, shared Wi-Fi, expired codes and a screen that stays on ([#89](https://github.com/nema1502/rumbo/pull/89) to [#98](https://github.com/nema1502/rumbo/pull/98)).
- **29 November.** The app also runs on Solana devnet, chosen with one variable. Continuous integration ([#83](https://github.com/nema1502/rumbo/pull/83)).
- **18 to 21 November.** Redemptions edited after publishing, credential links from the panel, teams, sponsor logos and the badge to share ([#75](https://github.com/nema1502/rumbo/pull/75) to [#81](https://github.com/nema1502/rumbo/pull/81)).
- **9 November.** Publishing step by step, and inviting others to run the event with you.
- **3 and 4 November.** First public version on Stellar testnet: the `rumbo-pass` contract, sign-up, the credential with its QR, the offline scanner, the panel and the report. Then sign-in with Google or email, Postgres and the MCP server.

---

# Cambios

Qué cambió para quien usa Rumbo o construye encima. Las fechas son de Bolivia (UTC-4). Todavía no hay versiones etiquetadas: cada sección dice qué commits abarca.

## Sin publicar, desde el 14 de diciembre de 2026

Todo lo que vino después del commit `ac94e1d` (13 de diciembre): [la comparación completa](https://github.com/nema1502/rumbo/compare/ac94e1d...main). Los cinco pull requests se fusionaron el 18 de diciembre, que en UTC ya era 19.

### Nuevo

- GitHub compila el contrato en `main` y firma de dónde salió esa compilación. El script de testnet comprueba el origen, el commit y el hash antes de usar el archivo ([#120](https://github.com/nema1502/rumbo/pull/120)). Los contratos desplegados hoy son del 4 de noviembre, de antes de esto: ninguna firma los cubre.
- Quien organiza edita un evento ya publicado desde el panel, con un aviso si el cambio mueve el vencimiento de los códigos de puesto ([#121](https://github.com/nema1502/rumbo/pull/121)).
- Quien organiza da de baja una credencial sin borrar su historial. Necesita la migración 026; sin ella el escáner sigue andando y la opción queda apagada ([#121](https://github.com/nema1502/rumbo/pull/121)).
- La persona vuelve a abrir su credencial sin señal, y en pantalla quedan la última entrada y los últimos canjes conocidos ([#124](https://github.com/nema1502/rumbo/pull/124)). Probado en Chromium; la prueba en celulares de verdad, abriendo el enlace desde un chat o el correo, sigue abierta en [#45](https://github.com/nema1502/rumbo/issues/45).
- Un script que informa qué contratos y pases están por vencer en la testnet de Stellar. Solo manda transacciones con `--execute` ([#124](https://github.com/nema1502/rumbo/pull/124)). Probado con un RPC simulado, todavía no con transacciones reales.
- El CI comprueba también el formato, el lint y la compilación a WASM del contrato, con la versión de Rust fijada. Guía para aportar, política de seguridad, código de conducta, plantillas y este archivo.

### Cambiado

- Una sola paleta, los mismos controles y una sola brújula para el tema claro, el oscuro y lo impreso, con el contraste medido ([#122](https://github.com/nema1502/rumbo/pull/122)).
- Esa línea gráfica en crear el evento, su página, el escáner, el panel y la landing, con arreglos para el celular ([#123](https://github.com/nema1502/rumbo/pull/123)).

## 0.1.0, del 1 de noviembre al 13 de diciembre de 2026

El punto de partida, hasta el commit `ac94e1d`.

- **13 de diciembre.** El ganador del sorteo queda anotado con el enlace a su comprobante, registro de acciones por evento, fecha de cierre, página pública con los números de cada evento, canjes en CSV y un solo comando que corre todas las pruebas ([#107](https://github.com/nema1502/rumbo/pull/107) a [#119](https://github.com/nema1502/rumbo/pull/119)).
- **5 de diciembre.** Un escáner más firme: varios celulares en la misma mesa, wifi compartido, códigos vencidos y la pantalla que no se apaga ([#89](https://github.com/nema1502/rumbo/pull/89) a [#98](https://github.com/nema1502/rumbo/pull/98)).
- **29 de noviembre.** La app corre también sobre la devnet de Solana, con una variable. Integración continua ([#83](https://github.com/nema1502/rumbo/pull/83)).
- **18 al 21 de noviembre.** Canjes que se editan después de publicar, enlaces de credenciales desde el panel, equipos, logos de auspiciantes y la insignia para compartir ([#75](https://github.com/nema1502/rumbo/pull/75) a [#81](https://github.com/nema1502/rumbo/pull/81)).
- **9 de noviembre.** Publicar por pasos e invitar a otras personas a llevar el evento.
- **3 y 4 de noviembre.** Primera versión pública en la testnet de Stellar: el contrato `rumbo-pass`, la inscripción, la credencial con su QR, el escáner sin conexión, el panel y el informe. Después, entrar con Google o con el correo, Postgres y el servidor MCP.
