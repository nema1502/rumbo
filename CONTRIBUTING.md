# Contributing to Rumbo

[En castellano, abajo](#cómo-aportar)

Thanks for looking. For anything bigger than a small fix, open an issue first so we can agree on it before you write code. Issues and pull requests are welcome in English or Spanish.

## Set it up

You need Node 24 and the pnpm version pinned in `app/package.json`. Rust is only needed for the contract.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
pnpm setup:dev   # creates your own test accounts on Stellar testnet and writes .env.local
pnpm seed        # the sample event
pnpm dev         # http://localhost:3000
```

`setup:dev` and `seed` use the Stellar test network and its friendbot, so they need a connection. If one of them fails halfway, run it again: they only do what is missing. Never copy a `.env.local` from another machine.

## Test it

From `app/`, before every pull request:

```bash
pnpm typecheck
pnpm test        # no network needed
pnpm test:pg     # the same tests on Postgres, if you touched the database
pnpm build
```

If you touched the contract, from the root of the repository:

```bash
cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace
```

`bash scripts/check.sh` runs all of it in one go. It needs both toolchains and no keys. On Windows, run it from Git Bash. CI runs the same checks on pull requests to `main`; the contract ones only when the contract changes.

## What has to stay true

None of this shows in a single file. Next to each rule is what guards it.

- **At the door the phone decides by itself, and the contract has the last word.** `decideVerdict` (`app/src/lib/escaner-api.ts`) works with the signature and the list it already has. `contracts/rumbo-pass/src/lib.rs` allows one entry per account and each benefit once. If two phones without a signal both say yes, one stays and the other becomes a duplicate (`app/tests/escaner-tarde.test.mjs`).
- **The scanner never hangs on the network.** Everything it asks the server has a time limit. A table with a signal asks before it hands something over, for two and a half seconds at most. Without an answer it goes on, and the reading waits in the queue (`app/src/lib/cola.ts`, `app/tests/escaner-canje-pendiente.test.mjs`).
- **A new migration adds and does not take away,** so the version that is live keeps working. It has the same file name in `app/src/server/migrations` and `app/src/server/migrations-pg`, where every new table turns on row level security. Production is migrated apart from the deploy, so the code has to work without it too. An open pull request may already hold the next number (`app/tests/base-postgres.test.mjs`, `app/tests/mundo-sin-migrar.test.mjs`).
- **The browser gets one language.** In client components, texts come from `useT()`. An imported dictionary travels whole (`app/tests/i18n-cliente.test.mjs`).
- **Twenty words in sight per screen.** Names, dates and numbers marked `data-dato` do not count (`app/tests/lib/dibujar.mjs`, `app/tests/mundo-textos.test.mjs`). Chain, network, wallet, token, contract, address, signature and hash are rejected (`app/tests/textos.test.mjs`).
- **`/privacidad` says what the code does.** If you store or show something new about a person, change it too. Names and emails never go on the chain (`app/tests/privacidad.test.mjs`). If you add a table that points to a person, decide in the same pull request what `borrarPase` does with it (`app/src/server/retencion/borrar.ts`).
- **The camera only works under `/scan`.** Link there with `<a>`, never with `Link` (`app/tests/cabeceras.test.mjs`).
- **In tests, emails are from `example.com`.** `entornoDePrueba()` gives each file an empty database and no keys (`app/tests/lib/entorno.mjs`).
- **In a contract, `///` comments travel in the WASM.** Changing one changes its hash, and CI compares the bytes (`.github/workflows/contracts.yml`).

**If your pull request builds on another,** wait until that one lands and run `git fetch origin && git merge origin/main`. Do not rebase: `main` already has those commits. GitHub can show a conflict that git does not find. After you push, it needs a new approval.

## Open a pull request

- One branch per issue, and one pull request against `main`. It is merged when CI is green and one of the two founders approves it.
- Say what changes and how you tested it.
- Every text people see goes in Spanish and English in the same pull request, in plain words: the tests reject technical terms on screen.
- No keys, `.env` files, CSV files, real names or real emails. In tests, use `example.com`. The same goes for screenshots: no station codes, panel links or credential links.
- Do not commit changes to `app/demo/*.txt` or `contracts/rumbo-pass/deploy/testnet.json` that a local run left behind.

More detail: [contracts/rumbo-pass/README.md](contracts/rumbo-pass/README.md) and [app/README.md](app/README.md), with a map of the code. The full manual of the app is in Spanish: [app/MANUAL.md](app/MANUAL.md). The map of the documentation is in [docs/README.md](docs/README.md).

Found a security problem? Do not open an issue: see [SECURITY.md](SECURITY.md). Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md). What you contribute is published under the [MIT license](LICENSE).

---

# Cómo aportar

Para algo más grande que un arreglo chico, abrí primero un issue y lo acordamos antes de escribir código. Vale en castellano o en inglés.

**Levantar la app.** Node 24 y el pnpm que fija `app/package.json`; Rust, solo para el contrato. Desde `app/`: `pnpm install`, `pnpm setup:dev`, `pnpm seed` y `pnpm dev`. Los dos del medio usan la red de prueba de Stellar; si uno se corta, correlo de nuevo. Nunca copies un `.env.local` de otra máquina.

**Probar el cambio.** Antes de cada pull request, `pnpm typecheck`, `pnpm test` y `pnpm build`; si tocaste la base, también `pnpm test:pg`. Todo junto, con el contrato incluido: `bash scripts/check.sh` desde la raíz (en Windows, con Git Bash).

**Lo que tiene que seguir siendo cierto.** No se ve mirando un solo archivo. Al lado de cada cosa va lo que la cuida.

- **En la puerta el celular decide solo, y el contrato tiene la última palabra.** `decideVerdict` (`app/src/lib/escaner-api.ts`) trabaja con la firma y la lista que ya tiene. `contracts/rumbo-pass/src/lib.rs` deja una entrada por cuenta y cada canje una vez. Si dos celulares sin señal dicen que sí, queda uno y el otro pasa a doble (`app/tests/escaner-tarde.test.mjs`).
- **El escáner nunca se queda esperando a la red.** Todo lo que le pregunta al servidor tiene un tiempo límite. Una mesa con señal pregunta antes de entregar, dos segundos y medio como mucho. Sin respuesta sigue, y la lectura espera en la cola (`app/src/lib/cola.ts`, `app/tests/escaner-canje-pendiente.test.mjs`).
- **Una migración nueva suma y no saca,** así lo que está publicado sigue andando. Va con el mismo nombre en `app/src/server/migrations` y en `app/src/server/migrations-pg`, donde cada tabla nueva prende el acceso por fila. Producción se migra aparte del despliegue: el código también tiene que andar sin ella. El próximo número puede estar tomado en un pedido abierto (`app/tests/base-postgres.test.mjs`, `app/tests/mundo-sin-migrar.test.mjs`).
- **El navegador recibe un solo idioma.** En un componente de cliente los textos salen de `useT()`. Un diccionario importado viaja entero (`app/tests/i18n-cliente.test.mjs`).
- **Veinte palabras a la vista por pantalla.** Los nombres, las fechas y los números con `data-dato` no cuentan (`app/tests/lib/dibujar.mjs`, `app/tests/mundo-textos.test.mjs`). Cadena, red, billetera, token, contrato, dirección y hash se rechazan (`app/tests/textos.test.mjs`).
- **`/privacidad` dice lo que hace el código.** Si guardás o mostrás algo nuevo de una persona, cambiala también. A la cadena no van nombres ni correos (`app/tests/privacidad.test.mjs`). Si sumás una tabla que apunta a una persona, decidí en el mismo pedido qué hace `borrarPase` con ella (`app/src/server/retencion/borrar.ts`).
- **La cámara anda solo en `/scan`.** Se enlaza con `<a>`, nunca con `Link` (`app/tests/cabeceras.test.mjs`).
- **En las pruebas, los correos son de `example.com`.** `entornoDePrueba()` le da a cada archivo una base vacía y ninguna llave (`app/tests/lib/entorno.mjs`).
- **En un contrato, los comentarios `///` viajan en el WASM.** Cambiar uno cambia su hash, y el CI compara los bytes (`.github/workflows/contracts.yml`).

**Si tu pedido se apoya en otro,** esperá a que ese entre y corré `git fetch origin && git merge origin/main`. Sin rebase: `main` ya tiene esos commits. GitHub puede mostrar un choque que git no encuentra. Al subir, hace falta otra aprobación.

**Entregarlo.** Una rama por issue y un pull request contra `main`, que diga qué cambia y cómo lo probaste. Entra cuando el CI está en verde y lo aprueba uno de los dos fundadores. Los textos que ve la gente, en castellano y en inglés en el mismo cambio. Sin llaves, `.env`, archivos CSV, nombres ni correos reales, tampoco en las capturas.

El detalle está en [app/MANUAL.md](app/MANUAL.md#cómo-aportar). Las fallas de seguridad van por [SECURITY.md](SECURITY.md), no por un issue.
