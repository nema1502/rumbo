# rumbo-pass

[In English](README.md)

El pase de un evento de Rumbo, en Stellar. Rust sobre Soroban (`soroban-sdk` 28), compilado y desplegado con `stellar-cli` 28.

Cada evento despliega su propio contrato con la configuración fija: quién organiza, la cuenta de Rumbo que recibe la comisión, la cuenta de puerta (el escáner de los voluntarios), el activo con el que se paga, el precio (0 si el evento es gratis), la comisión en puntos básicos, el cupo y cuántos beneficios canjeables hay. El beneficio 0 es el almuerzo.

## Qué garantiza la red

- **Un pase por cuenta, y nunca más que el cupo.** Gratis con `register`, pago con `buy`.
- **El reparto en la misma operación.** `buy` cobra el precio en el activo y, dentro de la misma invocación, le pasa a quien organiza su parte y a Rumbo la comisión. El contrato nunca retiene saldo: si una transferencia falla, no hay pase y nadie pagó nada.
- **Se entra una sola vez**, y la marca la pone solo la cuenta de puerta (el escáner del voluntario). La propia persona no puede marcar su entrada: así nadie entra a la lista, ni al sorteo, sin haber pasado por la puerta.
- **Cada beneficio se canjea una sola vez por pase**, y lo marca la cuenta de puerta. Para canjear hay que haber entrado.
- **`attendees()` es la lista de quienes de verdad entraron**, en orden de llegada. Es la lista que se sortea.

En la cadena viven cuentas, números de beneficio y marcas de uso. Nombres, correos y todo lo personal quedan fuera, en la base de datos de la app.

## Las funciones

| Función | Quién firma | Qué hace |
|---|---|---|
| `__constructor(organizer, treasury, gate, asset, price, fee_bps, capacity, benefits)` | quien despliega | Fija la configuración una sola vez. `price` en la unidad mínima del activo (siete decimales en USDC), de 0 a `MAX_PRICE` (`i128::MAX / 10000`, para que la comisión nunca desborde), `fee_bps` de 0 a 10000, `capacity` de 1 a 1000, `benefits` de 0 a 64. Una configuración inválida hace fallar el despliegue |
| `register(attendee) -> u32` | la persona | Emite un pase gratis. Solo en eventos con `price` 0. Devuelve el número de pase (el primero es 1) |
| `buy(buyer) -> u32` | quien compra | Cobra `price` y reparte: `price * fee_bps / 10000` a `treasury` (redondeado hacia abajo) y el resto a `organizer`. Devuelve el número de pase |
| `check_in(attendee, by) -> u32` | `by`, que tiene que ser `gate` | Marca la entrada, una sola vez. Devuelve en qué lugar entró (el primero es 1) |
| `redeem(attendee, benefit)` | `gate` | Canjea el beneficio `benefit` (de 0 a `benefits - 1`), una sola vez por pase y beneficio. Hay que haber entrado |
| `extend_ttl(holders) -> u32` | nadie | Mantiene vivo el evento: deja en 120 días la vida de la instancia (con el código), de la lista de quienes entraron y del pase de cada cuenta de `holders` que tenga uno. No cambia nada más. Devuelve cuántos pases extendió |
| `status(who) -> PassStatus` | nadie, es lectura | `has_pass`, `number`, `checked_in` y `redeemed` (los beneficios canjeados, en el orden en que se canjearon) |
| `attendees() -> Vec<Address>` | nadie, es lectura | Quienes entraron, en orden de llegada |
| `info() -> EventInfo` | nadie, es lectura | La configuración entera (`organizer`, `treasury`, `gate`, `asset`, `price`, `fee_bps`, `capacity`, `benefits`) y los contadores `issued` y `checked_in` |

`check_in` lleva el parámetro `by` porque en Soroban la autorización se pide a una cuenta concreta, y si un día hay varias puertas la firma tiene que seguir siendo de una de ellas. Hoy `by` tiene que ser la cuenta de puerta: si es otra (también la propia cuenta del pase), falla con `NotAuthorized` antes de pedir ninguna firma. `attendee` es solo el dato de quién entró.

## Los errores

Los códigos son parte de la interfaz y no se renumeran. En la red se ven como `Error(Contract, #n)`.

| # | Error | Cuándo |
|---|---|---|
| 1 | `NoPass` | La cuenta no tiene pase |
| 2 | `AlreadyHasPass` | Ya tiene pase: es uno por cuenta |
| 3 | `SoldOut` | Se llegó al cupo |
| 4 | `AlreadyCheckedIn` | Ya entró |
| 5 | `NotCheckedIn` | Quiere canjear sin haber entrado |
| 6 | `AlreadyRedeemed` | Ese beneficio ya se canjeó con este pase |
| 7 | `NoSuchBenefit` | El evento no tiene ese beneficio |
| 8 | `NotAuthorized` | `by` no es la cuenta de puerta |
| 9 | `NotFree` | `register` en un evento pago |
| 10 | `NotPaid` | No hubo pago: `buy` en un evento gratis, o el activo no se pudo mover (sin saldo, sin línea de confianza) |
| 11 a 14 | `InvalidPrice`, `InvalidFee`, `InvalidCapacity`, `InvalidBenefits` | Configuración inválida al desplegar (el precio, negativo o por encima de `MAX_PRICE`) |
| 15 | `NotConfigured` | No debería verse: el constructor siempre configura. Si faltara la configuración, cada función responde con este código en vez de romperse sin código (hay una prueba que lo fuerza) |

Las firmas que faltan no son errores del contrato sino de la red: `Error(Auth, InvalidAction)`.

## Los eventos que publica

Para el panel, el informe y las métricas, leídos por RPC.

| Evento | Tema | Datos |
|---|---|---|
| `PassIssued` | `attendee` | `number`, `paid` (0 si fue gratis), `fee` |
| `CheckedIn` | `attendee` | `arrival`, el lugar en que entró |
| `Redeemed` | `attendee` | `benefit` |

Además, en cada compra el contrato del activo publica sus dos `transfer`: a quien organiza y a Rumbo.

## Cómo guarda

- **Instancia:** la configuración y el contador de pases emitidos. Viven y mueren con el contrato.
- **Persistente:** un `Pass` por cuenta (`number`, `checked_in`, `redeemed`) y la lista `Attendees`. Cada escritura extiende la vida de la entrada a 120 días cuando le quedan menos de 30.
- **Las lecturas no extienden nada:** `status`, `info` y `attendees` se simulan y no se mandan. Un pase que nadie toca vive 120 días desde su última escritura, y la instancia lo mismo desde la última venta, entrada o canje. **Si la inscripción abre más de 120 días antes del evento, o pasan meses sin movimiento, hay que llamar a `extend_ttl` antes del evento** con las cuentas de los pases (de a tandas, si son muchas): no pide firma y la renta la paga quien la manda, en la app la cuenta patrocinadora. Sin eso, el día de la puerta el pase estaría archivado y habría que restaurarlo antes de marcar la entrada.
- La lista de quienes entraron es una sola entrada, por eso el cupo tiene tope de 1000: mil cuentas entran holgadas en una entrada. La prueba de la casa llena lo mide con mil cuentas de persona (el peor caso) y la entrada número mil con el presupuesto de una transacción: escribe unos 44 KB, contra el tope de 64 KB por entrada de la red. Los beneficios tienen tope de 64 por evento.
- La comisión se redondea hacia abajo y quien organiza recibe el resto, así la suma siempre es el precio exacto. El precio tiene tope (`MAX_PRICE`) para que `price * fee_bps` nunca desborde: un error de cuenta sería un pánico sin código y nadie podría comprar.

## Cómo se prueba y se compila

Desde la raíz del repositorio, con Rust estable y el objetivo `wasm32v1-none`:

```bash
cargo test -p rumbo-pass   # 43 pruebas
cargo test --workspace     # las de los cinco contratos, 110 en total
stellar contract build     # target/wasm32v1-none/release/rumbo_pass.wasm, 11,2 KB
```

Las pruebas (`src/test.rs`) cubren cada función y cada error (también `NotConfigured`, borrando la configuración a mano, porque en la red el constructor siempre configura), el reparto exacto de la comisión con el activo de prueba del SDK (incluido el redondeo, la comisión cero, la comisión entera y el precio más alto), que si la segunda transferencia falla la primera se deshace (con un activo de prueba que se niega a pagarle la comisión a Rumbo: quien organiza no se queda con su parte y no hay pase), el cupo, el doble canje, la lista completa con mil cuentas y la entrada número mil con el presupuesto real, y quién tiene que firmar cada cosa: la compra solo la firma quien compra y cubre las dos transferencias; la entrada y el canje, solo la puerta (la persona no se marca a sí misma, ni con su firma). También que `extend_ttl` deja en 120 días la vida del pase, de la lista y de la instancia sin pedir firma, midiendo lo que le queda a cada entrada después de cien días sin movimiento.

## De GitHub a la red: cómo comprobar el WASM

La compilación local sirve para desarrollar, no para publicar. Dos compilaciones del mismo código pueden dar hashes distintos: la firmada por GitHub, en Linux, da `26a5cc00…7aab3b`, que es la desplegada, y una local del 26-dic-2026, en Windows con Rust 1.99.0 y `stellar-cli` 30.0.1, dio `c942ce0e…4fa65`. En cada push a `main` que activa [Contracts](../../.github/workflows/contracts.yml), después de las pruebas, GitHub compila con `stellar contract build --locked --meta source_repo=github:nema1502/rumbo`, guarda el artefacto `rumbo-pass` y firma una atestación de procedencia del **archivo `rumbo_pass.wasm`**, no del ZIP. Una PR revisa el formato y el lint, corre las pruebas y compila, pero no guarda ni firma nada. GitHub no tiene las llaves de Stellar ni despliega nada.

**Los contratos de muestra desplegados son esa compilación firmada.** `deploy/testnet.json` dice de qué corrida salió (`wasmRun`), de qué commit (`wasmCommit`) y su SHA-256 (`wasmHash`). Para comprobar ambos eventos sin confiar en el ZIP, desde `contracts/rumbo-pass` con `jq`, Stellar CLI 28 y `gh` actualizado y autenticado:

```bash
(
  set -eu
  repo=nema1502/rumbo
  datos=deploy/testnet.json
  commit=$(jq -er .wasmCommit "$datos")
  hash=$(jq -er .wasmHash "$datos")
  dir=$(mktemp -d)
  for evento in paid free; do
    id=$(jq -er ".events.$evento.contract" "$datos")
    archivo="$dir/$evento.wasm"
    stellar contract fetch --network testnet --id "$id" --out-file "$archivo"
    echo "$hash  $archivo" | sha256sum -c -
    gh attestation verify "$archivo" -R "$repo" --deny-self-hosted-runners \
      --signer-workflow "$repo/.github/workflows/contracts.yml" \
      --source-ref refs/heads/main --source-digest "$commit"
  done
)
```

Los dos hashes deben coincidir y las dos verificaciones deben pasar. Revisá el código de ese commit y la corrida `https://github.com/nema1502/rumbo/actions/runs/<wasmRun>`. La verificación usa los bytes de la red incluso si el artefacto de GitHub ya caducó. Para otra red, usá su nombre, el ID del contrato y los datos publicados de esa compilación.

## La corrida en la red de prueba

`scripts/demo_testnet.sh` hace todo de punta a punta y deja lo que respondió la red, tal cual, en [`demo/transcripcion.txt`](demo/transcripcion.txt). Los datos públicos del despliegue quedan en [`deploy/testnet.json`](deploy/testnet.json). Nunca imprime una llave secreta.

Elegí una corrida verde del commit revisado de `main`. Con `gh` autenticado, desde la raíz:

```bash
cd contracts/rumbo-pass
gh run list -R nema1502/rumbo -w contracts.yml -b main --event push --status success
bash scripts/demo_testnet.sh ID_NUMERICO_DE_LA_CORRIDA
```

El script descarga `rumbo-pass` de esa corrida y verifica la atestación antes de tocar Stellar. Si caducó, repetí la corrida en GitHub; no lo reemplaces por una compilación local. Si Stellar no devuelve el mismo hash, el script se detiene antes de desplegar los eventos. Antes de publicar el JSON y la transcripción, comprobá los dos contratos como se indica arriba. Si el CLI no está en el PATH, definí `STELLAR=/ruta/a/stellar.exe`.

Qué hace:

1. **Las cuentas.** `rb-organizer` organiza; `rb-treasury` es la cuenta de Rumbo; `rb-gate` es la puerta; `rb-sponsor` paga las comisiones de red; `rb-ana`, `rb-beto`, `rb-caro` y `rb-dani` son las personas. Si no existen, las crea y friendbot las fondea.
2. **El activo.** El USDC que Circle emite en la red de prueba. Cada cuenta que lo recibe abre su línea de confianza, y quienes compran cambian su XLM de friendbot por 10 USDC en la propia red, con un tope de lo que pagan.
3. **El evento pago.** El WASM sube una vez y cada evento se despliega desde su hash. Precio 10 USDC de prueba, comisión del 2,5 por ciento, cupo de 1000 (se cambia con `CUPO`), dos beneficios. Tres compras con el reparto a la vista (9,75 a quien organiza y 0,25 a Rumbo en cada una), la entrada por la puerta, el canje del almuerzo, y todo lo que la red rechaza: comprar dos veces (#2), marcar la propia entrada sin la puerta (#8), entrar dos veces (#4), canjear dos veces (#6), canjear sin haber entrado (#5) y canjear un beneficio que no existe (#7).
4. **El evento gratis.** Inscripción y entrada, y lo que la red rechaza: comprar en un evento gratis (#10) e inscribirse gratis en el pago (#9).
5. **El estado final**, los saldos, la lista de quienes entraron y `extend_ttl` sobre los tres pases, como se haría antes de un evento que abrió la inscripción con meses de anticipación.

Las compras, las inscripciones y las entradas las paga `rb-sponsor` (`--source rb-sponsor`), y la persona o la puerta solo firman su autorización, que el CLI agrega desde la identidad local (`--auto-sign`) porque su nombre aparece en los argumentos. Así ninguna cuenta de persona necesita XLM, que es como lo hace la app: el servidor arma la transacción y la paga, y la cuenta de la persona firma solo su entrada de autorización. Los canjes los manda la propia cuenta de puerta (`--source rb-gate`): en `redeem` la puerta no es un argumento sino parte de la configuración, y el CLI no la asocia solo con una identidad local. La app no tiene ese límite, porque firma la autorización de la puerta con su llave de forma explícita.

La corrida se puede repetir: las cuentas y el activo se reusan y cada vez se despliegan dos contratos nuevos. Por eso los saldos se miran antes y después.

### El despliegue de muestra, del 4 de noviembre de 2026

| Qué | Dónde |
|---|---|
| WASM (hash) | `26a5cc00ea10b2444c43d46481507bafa4536a90e32065169b8c6df8907aab3b` |
| Evento pago | [`CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S`](https://stellar.expert/explorer/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) |
| Evento gratis | [`CBF2R7H3VB7YC2F47PAUFVM6PS4A6KCQ3JHQJYV4UI5T3VQJJYOR7GYM`](https://stellar.expert/explorer/testnet/contract/CBF2R7H3VB7YC2F47PAUFVM6PS4A6KCQ3JHQJYV4UI5T3VQJJYOR7GYM) |
| USDC de Circle (emisor) | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
| USDC de Circle (contrato) | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

Es el mismo contrato de antes (la entrada la marca solo la puerta, el precio tiene tope y está `extend_ttl`) recompilado con `soroban-sdk` 28: las 43 pruebas pasan igual y el WASM pesa 11,2 KB en vez de 11,9 KB. En la corrida tres compraron, dos entraron por la puerta (Beto quiso marcar su propia entrada y la red lo rechazó con `Error(Contract, #8)`), Ana canjeó su almuerzo y el segundo intento falló con `Error(Contract, #6)`, y `extend_ttl` sobre los cuatro de la corrida devolvió 3 (Dani no tiene pase en el evento pago). Quien organiza subió 29,25 USDC de prueba y Rumbo 0,75 en la corrida; el contrato quedó con 0. Los contratos de las corridas anteriores (`CCO44LIY...` y `CCTZXEYB...`, del 2 de noviembre, con `soroban-sdk` 27) siguen en la red; la app ya no los usa.

## Para la app

- Las llaves secretas de `rb-gate`, `rb-sponsor`, `rb-organizer` y `rb-treasury` van en `app/.env.local` como `STELLAR_GATE_SECRET`, `STELLAR_SPONSOR_SECRET`, `STELLAR_ORGANIZER_SECRET` y `STELLAR_TREASURY_SECRET`. Se sacan con `stellar keys secret <nombre>` y nunca se suben. Lo público está en `deploy/testnet.json`.
- Cada evento nuevo se despliega desde el hash del WASM con su propia configuración; el contrato no se modifica después.
- El escáner manda `check_in(attendee, by = gate)` y `redeem(attendee, benefit)` firmados por la cuenta de puerta, con la comisión de red pagada por la cuenta patrocinadora. Si al sincronizar una cola llega un canje antes que la entrada de esa persona, la red responde `NotCheckedIn` (#5): se reintenta después de la entrada.
- Una cuenta nueva necesita existir en la red y tener la línea de confianza al USDC de prueba antes de comprar; en la corrida lo hace friendbot y `change-trust`, en la app lo hace el servidor al crear la cuenta.
- La red de prueba se reinicia cada tanto y borra contratos y cuentas. Cuando pase, se vuelve a correr `bash scripts/demo_testnet.sh ID_NUMERICO_DE_LA_CORRIDA` y se actualiza `deploy/testnet.json`. Al 26 de diciembre de 2026 los contratos de noviembre siguen ahí.
- Después de cada despliegue nuevo, una base de la app que ya tenía el evento de muestra sigue apuntando a los contratos anteriores hasta correr `pnpm seed -- --refresh` (una base nueva, como la de `pnpm e2e`, toma los nuevos sola).

## Lo que cuesta

Medido en la red de prueba el 26 de diciembre de 2026, sin contar el primero de cada contrato, que además renueva la vida del contrato: `register` 0,0371 XLM, `buy` 0,0380, `check_in` 0,0083 a 0,0084 y `redeem` 0,0022. El 30 de diciembre la red de prueba cobró más por lo mismo: 0,0705, 0,0716, 0,0152 y 0,0035. El detalle, en [docs/architecture.md](../../docs/architecture.md#8-measured-costs-and-times) (en inglés).

## Lo que falta

- Una sola cuenta de puerta por evento, y no se puede cambiar después de desplegar. Varios puestos con llaves distintas pedirían una lista de puertas en la configuración.
- Quien tiene la llave de la puerta puede marcar la entrada de alguien que no vino: el contrato impide repetir, no impide mentir ([docs/threat-model.md](../../docs/threat-model.md), en inglés).
- En un evento gratis cualquiera puede llamar a `register` con cuentas propias y ocupar lugares, pagando la comisión de cada una.
- Sin auditoría externa. Se compila con el SDK del protocolo 28 y la red de prueba ya corre el 30 ([#154](https://github.com/nema1502/rumbo/issues/154)).
- Sin reembolsos ni cancelación: la plata ya llegó a quien organiza en el momento de comprar.
- La lista de quienes entraron vive en una sola entrada, por eso el tope de mil. Un evento más grande pediría guardarla por partes.
