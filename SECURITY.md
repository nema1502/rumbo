# Security

[En castellano, abajo](#seguridad)

## How to report a problem

Do not open a public issue. Go to the **Security** tab of this repository and choose **Report a vulnerability**, or use [the form directly](https://github.com/nema1502/rumbo/security/advisories/new). Only the person who administers the repository, and whoever they add to the report, can read it. You need a GitHub account.

Try things on your own copy or on the demo event, not on someone else's event. Tell us what you did, what happened and what you expected. If the report needs a key, a station code or a link to someone's credential, blur it: we do not need the real one.

There is no bounty program. We are a small team, so we do not promise a response time.

## What is covered

- The `main` branch: the contract in `contracts/`, the app in `app/` and the landing page in `site/`. There are no older versions with support.
- Rumbo runs on test networks only (Stellar testnet and Solana devnet). The USDC it uses is test money. **The contract has not been audited.**
- What matters most to us: reading other people's names or emails, getting into someone else's event panel, entering or redeeming twice, and any path that exposes a server key.

## What is not a problem

- The gate and coffee table codes of the demo event in the README are public on purpose, so anyone can try the scanner.
- Account addresses, contract IDs and transaction hashes are public by design.

---

# Seguridad

## Cómo avisar

No abras un issue público. Entrá a la pestaña **Security** de este repositorio y elegí **Report a vulnerability**, o andá [directo al formulario](https://github.com/nema1502/rumbo/security/advisories/new). Solo lo leen quien administra el repositorio y las personas que sume al reporte. Hace falta una cuenta de GitHub.

Probá en tu propia copia o en el evento de demostración, no en el evento de otra persona. Contá qué hiciste, qué pasó y qué esperabas. Si hace falta mostrar una llave, un código de puesto o el enlace de una credencial, tapalo: el verdadero no lo necesitamos.

No hay recompensas. Somos un equipo chico y no prometemos un plazo de respuesta.

## Qué entra

- La rama `main`: el contrato (`contracts/`), la app (`app/`) y la landing (`site/`). No hay versiones anteriores con soporte.
- Rumbo corre solo en redes de prueba (testnet de Stellar y devnet de Solana). El USDC que usa es de prueba. **El contrato no tiene auditoría.**
- Lo que más nos importa: que alguien lea nombres o correos ajenos, que entre al panel de otro evento, que se pueda entrar o canjear dos veces, y cualquier camino que muestre una llave del servidor.

## Qué no es una falla

- Los códigos de la puerta y de la mesa del café del evento de demostración, que están en el README, son públicos a propósito para que cualquiera pruebe el escáner.
- Las direcciones de cuentas, los ID de contratos y los hashes de transacciones son públicos por diseño.
