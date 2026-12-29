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

**Entregarlo.** Una rama por issue y un pull request contra `main`, que diga qué cambia y cómo lo probaste. Entra cuando el CI está en verde y lo aprueba uno de los dos fundadores. Los textos que ve la gente, en castellano y en inglés en el mismo cambio. Sin llaves, `.env`, archivos CSV, nombres ni correos reales, tampoco en las capturas.

El detalle está en [app/MANUAL.md](app/MANUAL.md#cómo-aportar). Las fallas de seguridad van por [SECURITY.md](SECURITY.md), no por un issue.
