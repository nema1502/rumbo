# rumbo-vote

Una votación donde solo votan quienes **entraron** al evento, una vez cada uno, sin que nadie pueda saber qué votó cada persona. Para el premio del público de una hackatón o para lo que decide una comunidad. Rust sobre Soroban (`soroban-sdk` 28), con pruebas de conocimiento cero Groth16 sobre BLS12-381.

Cada votación despliega su propio contrato. Votar son dos pasos:

1. **Anotarse, con firma.** El teléfono inventa dos números secretos y manda solo su hash, el compromiso. El contrato le pregunta al [pase del evento](../rumbo-pass/README.md) si esa cuenta entró, y lo guarda.
2. **Votar, sin firma.** El teléfono baja la lista entera de compromisos y arma una prueba de que conoce los secretos de alguno, sin decir de cuál. La puede mandar cualquiera.

## Qué garantiza la red

- **Vota solo quien entró.** La entrada la marca la puerta, no la persona.
- **Una vez cada uno**, aunque tenga dos tipos de credencial. Cada persona tiene un número distinto en cada votación, y ese número se gasta al votar.
- **Nadie ve quién votó qué**, tampoco Rumbo ni quien organiza: en la cadena queda la opción y una prueba que sirve igual para cualquiera de los anotados.
- **Quien lleva el voto no lo puede cambiar**: con otra opción, la prueba deja de valer.
- **Se vota recién cuando hay `min_enrolled` personas anotadas**, y tampoco vale una prueba hecha con la lista de cuando había menos.
- **Cualquiera recuenta.** El conteo y los compromisos están en la cadena: no hay que pedirle nada a Rumbo.

## Qué no garantiza

- **Quién se anotó es público**, con su cuenta y la hora. Lo que no se sabe es qué votó.
- **Con poca gente, el conteo habla.** Si votan todos lo mismo, se sabe qué votó cada uno. El contrato pide dos personas como mínimo; para un evento conviene pedir diez o más.
- **La hora y la conexión también hablan.** Si alguien se anota y vota al minuto, cuando nadie más lo hace, se puede adivinar. Y quien lleva el voto a la red ve desde qué dirección de internet llegó: que no la guarde hay que creérselo, o mandar el voto por otro lado.
- **No impide vender el voto.** Quien quiera puede mostrar sus secretos o prestarlos.
- **Los secretos están solo en el teléfono.** Si se borran antes de votar, esa persona no vota: no se puede anotar de nuevo.
- **La puerta es de confianza.** Quien tiene la llave de la puerta puede marcar la entrada de cuentas inventadas y hacerlas votar. Se nota en la lista pública de quienes entraron, pero el contrato no lo frena.
- **La llave de las pruebas tuvo un solo aporte, el nuestro.** Quien hubiera guardado ese azar podría inventar votos, aunque no leer los de nadie. Está contado en [CEREMONIA.md](../../circuits/vote/CEREMONIA.md).
- **La pregunta y el texto de las opciones no están en la cadena**, solo cuántas opciones hay.
- El conteo se ve mientras se vota. Nadie de afuera auditó este contrato.

## Las funciones

| Función | Quién firma | Qué hace |
|---|---|---|
| `__constructor(admin, passes, options, min_enrolled)` | quien despliega | Fija la configuración. `passes`, de 1 a 10 contratos de pase; `options`, de 2 a 32; `min_enrolled`, de 2 a 1.024 |
| `enroll(pass, attendee, commitment) -> u32` | la persona | Anota su compromiso. Devuelve en qué lugar quedó (el primero es 0) |
| `vote(root, nullifier_hash, choice, proof)` | nadie | Cuenta un voto. `choice` va de 0 a `options - 1` |
| `close()` | `admin` | Cierra: nadie más se anota ni vota. No se reabre |
| `info() -> Info` | lectura | `admin`, `passes`, `options`, `min_enrolled`, `enrolled`, `votes`, `closed`, `tally`, `poll_id`, `root` |
| `enrollment(attendee) -> Option<u32>` | lectura | En qué lugar se anotó una cuenta |
| `leaves(from, count) -> Vec<U256>` | lectura | Los compromisos en orden. Conviene pedirlos de a 256 como mucho |

## Los errores

| # | Error | Cuándo |
|---|---|---|
| 1 | `NotCheckedIn` | La cuenta no entró con ese pase |
| 2 | `AlreadyEnrolled` | Ya se anotó, con este pase o con otro |
| 3 | `TreeFull` | Ya hay 1.024 personas |
| 4 | `NotCanonical` | Un número fuera del campo, o un compromiso en cero |
| 5 | `UnknownRoot` | La raíz no es de esta votación, o se anotaron 32 personas o más desde que se armó la prueba: hay que rehacerla |
| 6 | `AlreadyVoted` | Esa persona ya votó |
| 7 | `UnknownOption` | No existe esa opción |
| 8 | `InvalidProof` | La prueba no vale para esos datos |
| 9 | `Closed` | La votación cerró |
| 10 | `TooFew` | Hay menos anotados que el mínimo, o los había cuando se armó la prueba |
| 11 | `UnknownPass` | Ese pase no es de este evento |
| 12 | `BadConfig` | Configuración inválida al desplegar |

Si los bytes de la prueba ni siquiera son puntos de la curva, la que rechaza es la red, con un error de `Crypto` y no con el 8.

Los eventos son `Enrolled` (`index`, `commitment`, `root`), `Voted` (`choice`, `nullifier_hash`) y `PollClosed` (`enrolled`, `tally`).

## Cuánto cuesta

Medido en la red de prueba el 27 de diciembre de 2026. El tope por transacción es de 400 millones de instrucciones.

| Operación | Instrucciones | Comisión |
|---|---|---|
| Anotarse | 14,5 millones | 0,0245 XLM |
| Votar | 48,9 millones | 0,0222 XLM |
| La primera anotación | 14,6 millones | 0,36 XLM |
| Desplegar una votación | | 0,31 XLM |
| Subir el código, una sola vez | | 1,98 XLM |

La primera anotación cuesta más porque paga 120 días de guardado del contrato y de la primera página de compromisos. Cada 32 personas se abre otra página, que también se paga entonces. La persona no necesita XLM: en la app lo paga la cuenta patrocinadora.

Todo lo que se escribe queda vivo 120 días. Para guardar un resultado por más tiempo hay que extenderlo antes (`stellar contract extend`, que no pide permiso de nadie). Un número de votante archivado no se puede volver a usar: la red lo restaura, no lo olvida.

## Cómo se usa desde otro proyecto

**No hace falta usar Rumbo.** Sirve como puerta cualquier contrato que responda esto; lo único que se mira es `checked_in`:

```rust
fn status(env: Env, who: Address) -> PassStatus;
pub struct PassStatus { pub has_pass: bool, pub number: u32, pub checked_in: bool, pub redeemed: Vec<u32> }
```

```bash
stellar contract deploy --wasm-hash HASH --source CUENTA --network testnet -- \
  --admin CUENTA --passes '["C..."]' --options 3 --min_enrolled 10
```

`HASH` es el `wasmHash` de [`deploy/testnet.json`](deploy/testnet.json). Del lado de quien vota, con `snarkjs`, los archivos de `app/public/voto/` y los guiones de `circuits/vote/scripts/`:

```js
// 1. Anotarse. Los secretos se guardan en el teléfono y no se mandan nunca.
const commitment = hash2(nullifier, trapdoor); // dos números al azar, menores que R

// 2. Votar. Se pide la lista entera: pedir "mi camino" diría quién es.
const { root, lados, hermanos } = merklePath(leaves, leaves.indexOf(commitment));
const nullifierHash = hash2(nullifier, pollId); // pollId sale de info()
const { proof } = await snarkjs.groth16.fullProve(
  { root, nullifierHash, pollId, choice, nullifier, trapdoor, lados, hermanos },
  "voto.wasm",
  "voto.zkey",
);
const { a, b, c } = encodeProof(proof); // los bytes que espera el contrato, en hexadecimal
```

La transacción de `vote` la tiene que mandar una cuenta que no sea la de quien vota. Está entero en [`scripts/demo-testnet.mjs`](scripts/demo-testnet.mjs).

## Cómo se prueba

```bash
cargo test -p rumbo-vote                             # 22 pruebas
stellar contract build --package rumbo-vote          # rumbo_vote.wasm, 31,2 KB
node contracts/rumbo-vote/scripts/demo-testnet.mjs   # la corrida en la red de prueba
```

Las pruebas usan el `rumbo-pass` verdadero (`testdata/rumbo_pass.wasm`, el mismo que está en la red) y pruebas de conocimiento cero verdaderas, hechas con la llave publicada (`src/fixtures.rs`, que se rehace con `pnpm fixtures` en `circuits/vote`).

La corrida quedó en [`demo/transcripcion.txt`](demo/transcripcion.txt) con lo que respondió la red:

| Qué | Dónde |
|---|---|
| WASM (sha256) | `8f801949fdfc9c50fce3f93d5fd7ec779459db5a6e8eaa3b8a4c9cf99862f8d2` |
| Votación de ejemplo | [`CCK25LP3UCRFJ7ZHX7JFSVVQKYA7JKUEHYNJ5BE2NMTDEDR4YZUJIYMO`](https://stellar.expert/explorer/testnet/contract/CCK25LP3UCRFJ7ZHX7JFSVVQKYA7JKUEHYNJ5BE2NMTDEDR4YZUJIYMO) |
| Pase del evento | [`CDHMJVCYLXWVRM3AMWLD54UAHT6EKB3UHW2RZNXT5WIQTQXVW6GG6ZF5`](https://stellar.expert/explorer/testnet/contract/CDHMJVCYLXWVRM3AMWLD54UAHT6EKB3UHW2RZNXT5WIQTQXVW6GG6ZF5) |

Ese WASM se compiló en una máquina propia (Rust 1.99.0, Stellar CLI 30.0.1) y todavía no tiene la atestación de GitHub que sí tiene el flujo de `rumbo-pass`.
