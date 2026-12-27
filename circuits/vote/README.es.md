# El circuito del voto

[In English](README.md)

Lo que el teléfono de quien vota prueba, sin mostrarlo: **conozco los dos secretos de alguien de la lista de anotados, y este es mi número para esta votación.** El contrato [rumbo-vote](../../contracts/rumbo-vote/README.es.md) comprueba la prueba en la red.

Circom 2.2.3, Groth16 sobre BLS12-381, 2.865 restricciones, árbol de profundidad 10 (1.024 personas).

## Las entradas

| Señal | Quién la ve | Qué es |
|---|---|---|
| `root` | todos | La raíz del árbol de compromisos |
| `nullifierHash` | todos | `Poseidon(nullifier, pollId)`: sale igual cada vez que esa persona vota en esta votación, y distinto en otra |
| `pollId` | todos | El número de la votación, sacado de la dirección del contrato |
| `choice` | todos | La opción. No entra en ninguna cuenta: está para que nadie la cambie en el camino |
| `nullifier`, `trapdoor` | nadie | Los dos secretos. El compromiso anotado es `Poseidon(nullifier, trapdoor)` |
| `lados[10]`, `hermanos[10]` | nadie | El camino de la hoja a la raíz. `lados[i]` es 1 si la hermana va a la izquierda. También es secreto: dice cuál es la hoja |

Las cuatro públicas van en ese orden, y así las arma el contrato.

**El Poseidon es el de `soroban-poseidon` 28.0.0**, con sus constantes de BLS12-381. El de `circomlibjs` para esa curva usa otras y da otro número. Para comparar: `Poseidon(1, 2) = 0x3fb8310b...e5fa`. En JavaScript está en `scripts/tree.mjs`.

## Qué garantiza y qué no

- **Garantiza** que quien armó la prueba conoce los secretos de un compromiso de ese árbol, y que el número y la opción son de esa prueba. No dice de cuál, pero la opción se ve.
- **El contrato tiene que mirar lo que el circuito no puede:** que la raíz sea una de las suyas, que `pollId` sea su propio número y que `nullifierHash` sea menor que el orden del campo. Sin lo último, la misma prueba contaría otra vez con ese número más el orden. `rumbo-vote` mira las tres cosas.
- **Depende de la llave.** Quien hubiera guardado su azar podría hacer pruebas falsas. En nuestra fase hay dos aportes, el nuestro y el de una máquina de GitHub que se destruyó, y harían falta los dos: está en [CEREMONIA.md](CEREMONIA.md).
- **Nadie de afuera lo auditó.** Lo que igual puede delatar a quien vota está en los [límites del contrato](../../contracts/rumbo-vote/README.es.md#qué-no-garantiza).

## Los archivos que usa el navegador

`app/public/voto/`: `voto.wasm` (75 KB) arma los datos, `voto.zkey` (2,34 MB, 1,7 MB comprimido) es la llave para hacer la prueba y `verification_key.json`, la llave para comprobarla. De dónde salió la llave y qué hay que confiar está en [CEREMONIA.md](CEREMONIA.md).

## Los guiones

Con Node 24, pnpm y, para las constantes, Rust. circom y la fase 1 se bajan solos y se comprueba su hash.

```bash
cd circuits/vote
pnpm install
pnpm verify      # comprueba la llave publicada de punta a punta
pnpm compile     # compila el circuito y dice los hashes
pnpm constants   # vuelve a sacar las constantes de Poseidon de la caja de Rust
pnpm fixtures    # rehace las pruebas verdaderas que usa cargo test
```

**Si cambia el circuito, cambia todo lo demás:** hace falta otra ceremonia (`scripts/ceremony.mjs`), que reescribe la llave del contrato, y las votaciones ya desplegadas siguen con la llave vieja. Después, `pnpm fixtures` y `cargo test`.
