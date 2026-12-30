# rumbo-vote

[In English](README.md)

Una votación donde solo votan quienes **entraron** al evento, una vez cada uno, y ningún voto dice de quién es. Para el premio del público de una hackatón o para lo que decide una comunidad. Rust sobre Soroban (`soroban-sdk` 28), con pruebas de conocimiento cero Groth16 sobre BLS12-381.

Hay otras votaciones secretas en Stellar. [Booth](https://github.com/stetang98/booth) congela su padrón antes de abrir la votación, y [ShadowKit](https://github.com/Batuhan4/shadowKit) esconde el conteo hasta que cierra. Cada una tapa una fuga que esta todavía tiene ([cuáles](#qué-no-garantiza)). Con pocos votantes, el conteo final delata votos en las tres. Lo que esta suma es la puerta: nadie escribe el padrón. El derecho a votar sale de haber entrado, y lo comprueba un contrato.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/img/secret-vote-es-still.webp">
  <img src="../../docs/img/secret-vote-es.webp" width="100%" alt="Dieciséis personas que entraron por la puerta están paradas en círculo, y cada una deja un sello en el piso. Un voto prueba que es de alguna de las dieciséis, y no dice de cuál. La misma persona vota otra vez, sale el mismo número, y no pasa. Al final cualquiera puede contar los votos, y ninguno dice de quién es.">
</picture>

[Qué es cada dibujo en el código, y qué deja afuera](../../docs/animations/README.md#how-a-vote-can-be-secret-and-its-result-checked), en inglés.

Cada votación despliega su propio contrato. Votar son dos pasos:

1. **Anotarse, con firma.** El teléfono inventa dos números secretos y manda solo su hash, el compromiso. El contrato le pregunta al [pase del evento](../rumbo-pass/README.es.md) si esa cuenta entró, y lo guarda.
2. **Votar, sin firma.** El teléfono lee la lista entera de compromisos en un nodo de Stellar, no en Rumbo, y arma una prueba de que conoce los secretos de alguno, sin decir de cuál. La puede mandar cualquiera. En la app la manda Rumbo, y el teléfono dice que el voto cuenta recién cuando lo ve en la cadena.

## Qué garantiza la red

Lo de quién vota y cuántas veces necesita una puerta honesta y una llave de las pruebas honesta. Las dos están en los límites, más abajo.

- **Solo se anotan cuentas que entraron.** La entrada la marca la puerta, no la persona, y la anotación la firma la cuenta.
- **Un voto por cuenta**, aunque tenga dos tipos de credencial. Cada persona tiene un número distinto en cada votación, y ese número se gasta al votar.
- **El voto que queda en la cadena no dice de quién es.** Lleva la opción y una prueba que sirve igual para cualquiera de los que estaban en la lista con la que se armó. Rumbo y quien organiza no pueden leer ahí nada más que eso.
- **Quien lleva el voto no lo puede cambiar**: con otra opción, la prueba deja de valer.
- **Se vota recién cuando hay `min_enrolled` personas anotadas**, y tampoco vale una prueba hecha con la lista de cuando había menos.
- **Cualquiera recuenta.** El conteo y los compromisos están en la cadena: no hay que pedirle nada a Rumbo.

## Qué no garantiza

- **Quién se anotó es público**, con su cuenta y la hora. Lo que no se sabe es qué votó.
- **Con poca gente, el conteo habla.** Si votan todos lo mismo, se sabe qué votó cada uno. El contrato pide dos personas como mínimo; la app no deja abrir una con menos de diez y sugiere veinte ([cuánta gente hace falta](../../docs/paper/README.md#the-two-calculations)).
- **Rumbo podría abrir una votación solo para vos.** Hasta que te anotás, la dirección del contrato la dice nuestro servidor. Un servidor que mienta podría darte otra, con la misma pregunta y una lista llena de cuentas suyas, y ahí sabría qué elegiste. En la cadena esa votación se ve tan verdadera como las demás, así que el teléfono no la distingue. Tu credencial muestra el identificador de la votación: comparalo con el del teléfono de otra persona, no solo con nuestra página. De fondo se arregla en los contratos: el evento tendría que decir cuáles son sus votaciones.
- **Votar apurado delata, aunque haya mucha gente.** Cada voto lleva la raíz con la que se armó, y la raíz dice con cuántos anotados. Si la persona 37 se anota y vota enseguida, su voto sale con la raíz de 37, que existe recién desde que ella se anotó. Por eso la app abre el voto cuando se anotaron cinco personas más, o a los dos a cuatro minutos (al azar) si no viene nadie. Eso hace más difícil adivinar, no imposible: si nadie se anotó después, el voto sigue llevando la lista que termina en esa persona. Además, cuándo se anota cada una lo decide nuestro servidor, que podría espaciarlas para que pase eso. Quien quiera puede votar sin esperar, avisado. De fondo se arregla en otra versión del contrato: cerrar la lista primero y votar después, todos con la misma raíz.
- **El mínimo cuenta anotados, no desconocidos.** Quien maneja la puerta puede llenar la lista con cuentas propias. Como conoce los números de esas cuentas, descarta sus votos y los que quedan son de muy poca gente.
- **La conexión también habla.** Nuestro servidor, y la empresa que lo aloja, ven la opción, la hora y la dirección de internet de cada voto. Al anotarse vieron la credencial, quizás desde la misma dirección. Rumbo no guarda la dirección, pero hay que creérselo, o mandar el voto por otro lado. El nodo de Stellar al que le pregunta el teléfono, que es de la Stellar Development Foundation, ve la dirección y qué voto está buscando.
- **El teléfono todavía le cree a la página.** La lista ya no se la cree a nuestro servidor: lee la lista, su raíz y el mínimo en el contrato, por ese nodo de Stellar, y arma la prueba solo con eso. Si Rumbo dice otra cosa, no vota y avisa. Pero la página que hace todo esto la sirve Rumbo, y una página cambiada podría leer los secretos o saltearse las comprobaciones. También salen de Rumbo los nombres de las opciones: si cambian después de mostrarlos, el teléfono no vota, pero si estaban mal desde el principio no lo puede saber. Y lo que contesta el nodo también hay que creérselo.
- **Qué comprueba la página, para que nuestro servidor solo no se lo pueda saltear.** El teléfono guarda la dirección del contrato al anotarse y después no acepta otra. Pide la votación por esa dirección, y no por un número que nuestro servidor podría hacer distinto para cada persona. Usa los dos archivos que arman la prueba solo si son los publicados, porque una llave cambiada podría escribir adentro del voto el lugar de esa persona en la lista. Y dice que quedó anotada, o que la votación cerró, recién cuando lo dice la cadena. Cada una de esas trampas tiene su prueba, en [`voto-tramposo.test.mjs`](../../app/tests/voto-tramposo.test.mjs) o en [`voto-navegador.test.mjs`](../../app/tests/voto-navegador.test.mjs).
- **Los secretos abren el voto.** Quien los consiga puede encontrar ese voto en la cadena, aunque pasen años. La app los borra apenas ve el voto en la cadena. Si la votación cerró sin ese voto, los borra la próxima vez que se abre la credencial.
- **No impide vender el voto.** Quien quiera puede mostrar sus secretos o prestarlos.
- **Los secretos están solo en el teléfono.** Si se borran antes de votar, esa persona no vota: no se puede anotar de nuevo.
- **Cuenta cuentas, no personas.** Si la puerta escanea dos credenciales de la misma persona, en dos cuentas, esa persona vota dos veces.
- **Vota quien tiene la cuenta, y a veces no es la persona.** En la app, quien no entró con Google o con su correo tiene una cuenta de prueba que guarda Rumbo, y la firma el servidor: quien tenga el enlace de esa credencial se puede anotar en su lugar. Quien organiza los tiene, porque los reparte, y Rumbo también. La persona solo ve que su credencial ya se anotó desde otro lado. Con quien entró con Google o con su correo no pasa: tiene que dar el permiso, y nuestro servidor no tiene esa llave. La tiene [Pollar](https://pollar.xyz), que la guarda. Ese permiso lo prepara nuestro servidor, y el teléfono lo comprueba antes de firmar: tiene que ser para esta votación, con esa cuenta y con su propio compromiso, y para nada más.
- **La puerta es de confianza.** Quien tiene la llave de la puerta (en la app, [nuestro servidor](../../docs/threat-model.md)) puede marcar la entrada de cuentas inventadas y hacerlas votar. Se nota en la lista pública de quienes entraron, pero el contrato no lo frena.
- **La llave de las pruebas tiene dos aportes: el nuestro y el de una máquina que GitHub creó y destruyó.** Quien tuviera el azar de los dos podría inventar votos, o cambiar uno mientras lo lleva, pero no saber de quién es cada uno. Que olvidamos el nuestro no lo podemos demostrar, y que esa máquina se destruyó hay que creérselo a GitHub. Está contado en [CEREMONIA.md](../../circuits/vote/CEREMONIA.md), que también dice cómo sumar un aporte.
- **Quien lleva el voto lo puede tirar**, y antes ve la opción. En la app lo lleva nuestro servidor. El teléfono no le cree la respuesta: si el voto no está en la cadena lo dice, guarda los secretos y ofrece mandar el mismo de nuevo. Eso muestra el problema, no lo resuelve: si nuestro servidor no lo manda nunca, la app no tiene otro camino. Si la persona recarga la página y prueba con otra opción, nuestro servidor tuvo los dos votos y puede mandar cualquiera. Cuenta uno solo, y el teléfono avisa que puede ser el primero.
- **Rumbo también puede no dejar que alguien se anote.** Si dice que la votación cerró, o que esa credencial ya se anotó desde otro teléfono, no hay cómo comprobarlo antes de estar en la lista.
- **La cuenta `admin` puede cerrar cuando quiera**, y entonces puede elegir el momento mirando el conteo.
- **La pregunta y el texto de las opciones no están en la cadena**, solo cuántas opciones hay.
- El conteo se puede leer en la cadena mientras se vota, aunque la página de Rumbo lo muestre recién al cerrar. Nadie de afuera auditó este contrato.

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
| 4 | `NotCanonical` | Un compromiso o un número de votante fuera del campo, o un compromiso en cero. Sin esto, la misma prueba contaría otra vez con otro número |
| 5 | `UnknownRoot` | La raíz no es de esta votación, o se anotaron 32 personas o más desde que se armó la prueba: hay que rehacerla |
| 6 | `AlreadyVoted` | Esa persona ya votó |
| 7 | `UnknownOption` | No existe esa opción |
| 8 | `InvalidProof` | La prueba no vale para esos datos |
| 9 | `Closed` | La votación cerró |
| 10 | `TooFew` | Hay menos anotados que el mínimo, o los había cuando se armó la prueba |
| 11 | `UnknownPass` | Ese pase no es de este evento |
| 12 | `BadConfig` | Configuración inválida al desplegar |

Si los bytes de la prueba ni siquiera son puntos de la curva, la llamada falla sin un número de esta tabla: con un error de `Crypto` de la red, o con `WasmVm` si la segunda coordenada de `a` es demasiado grande. No se cuenta nada.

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

El 30 de diciembre la red de prueba cobró 0,0458 XLM por anotarse y 0,0413 por votar.

La primera anotación cuesta más porque paga 120 días de guardado del contrato y de la primera página de compromisos. Cada 32 personas se abre otra página, que también se paga entonces. La persona no necesita XLM: en la app lo paga la cuenta patrocinadora.

La lista, los votos y el conteo tienen 120 días de guardado desde que se escriben por primera vez. Lo que se escribe después los renueva solo si quedan menos de 30. Hasta que se anota la primera persona, el contrato tiene el mínimo de la red, siete días en la de prueba.

**El contrato no renueva su propio código**, que es de todas las votaciones. Lo tiene que hacer quien lo sube: el guion de abajo pagó 120 días. Para guardar el código o un resultado por más tiempo está `stellar contract extend`, que no pide permiso de nadie. Un número de votante archivado no se puede volver a usar: la red lo restaura, no lo olvida.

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

La transacción de `vote` la tiene que mandar una cuenta que no sea la de quien vota. `leaves` e `info` se leen de la red, no del servidor de otro, y los secretos se borran cuando el voto ya está en la cadena. Está entero en [`scripts/demo-testnet.mjs`](scripts/demo-testnet.mjs).

## Cómo se prueba

```bash
cargo test -p rumbo-vote                             # 22 pruebas
stellar contract build --package rumbo-vote          # rumbo_vote.wasm, 31,2 KB
node contracts/rumbo-vote/scripts/demo-testnet.mjs ID_DE_CORRIDA   # la corrida en la red de prueba
```

Sin Rust y sin llaves está `pnpm vote`, en `app/`: hace el recorrido entero en la red de prueba, y cinco trampas que el contrato tiene que rechazar, cada una por su motivo. **Dos se mandan de verdad**, desde una cuenta que no es de quien vota ni del servidor: cambiar la opción en el camino y votar dos veces. Quedan en la red como transacciones fallidas, y el motivo se lee de ahí ([dos de ellas](../../docs/evidence.md), en inglés). Las otras tres solo se preguntan, y cada una lo dice: anotarse sin haber entrado, votar con una lista inventada y votar con la votación cerrada. Se rechazan en la simulación, antes de mandarse, y no dejan transacción.

Las pruebas usan un `rumbo-pass` verdadero (`testdata/rumbo_pass.wasm`, compilado por nosotros desde el mismo código; la votación de ejemplo y `pnpm vote` usan el que firmó GitHub, que tiene otro hash) y pruebas de conocimiento cero verdaderas, hechas con la llave publicada (`src/fixtures.rs`, que se rehace con `pnpm fixtures` en `circuits/vote`).

La corrida quedó en [`demo/transcripcion.txt`](demo/transcripcion.txt) con lo que respondió la red:

| Qué | Dónde |
|---|---|
| WASM (sha256) | `1b7722385a0d18a15d72eaa736cc08390d6589c2496733c7ddc7a48233e97a1c` |
| Votación de ejemplo | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://stellar.expert/explorer/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| Pase del evento | [`CD4NKQPK2KB4PTFVEI6VW62VOZ2SWR3W55VUTIFV5B6FVXASZVICONX5`](https://stellar.expert/explorer/testnet/contract/CD4NKQPK2KB4PTFVEI6VW62VOZ2SWR3W55VUTIFV5B6FVXASZVICONX5) |

Ese WASM es el que compiló y firmó GitHub desde `main`, en [esta corrida pública](https://github.com/nema1502/rumbo/actions/runs/52057292319). Para comprobarlo sin creernos, se baja de la red y se le pregunta a GitHub quién lo hizo:

```bash
stellar contract fetch --network testnet --id CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB --out-file onchain.wasm
gh attestation verify onchain.wasm -R nema1502/rumbo --deny-self-hosted-runners \
  --signer-workflow nema1502/rumbo/.github/workflows/contracts.yml --source-ref refs/heads/main
```

Una compilación propia puede dar otro hash, porque lo cambian el sistema y las herramientas.
