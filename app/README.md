# The app

One Next.js 15 project in TypeScript: the event page, the sign-up, the pass, the volunteers' scanner, the organizer's panel, the vote and the sponsor report. This page is the way in for anyone who does not read Spanish. The full manual, with every variable, script and decision, is in Spanish: [MANUAL.md](MANUAL.md).

```bash
pnpm install && pnpm demo     # your own copy on testnet, with accounts and contracts made for you
pnpm verify                   # the whole journey against testnet, about a minute and a half
pnpm race                     # two tables, the same person, the same instant
pnpm vote                     # the secret vote, with five attempts to cheat, two of them sent for real
pnpm presence                 # a sponsor pays per person who came, with six attempts to cheat
pnpm door                     # the same through the app, also with a sponsor whose key only they have
pnpm practice                 # the practice event of /auspiciar, where anyone can be the sponsor. Safe to repeat
pnpm demo:sponsor             # the guided sample event of pnpm demo, with fourteen sample people. Safe to repeat
pnpm replay                   # a replay, with invented people, of a real workshop that did not use Rumbo
pnpm day                      # a whole day of a sample hackathon: 150 invented people in three hours
pnpm crowd                    # twenty people sign up at the same moment, then one phone checks them all in
pnpm spares                   # before an event: test accounts already created, so nobody waits for theirs
pnpm typecheck && pnpm test   # no network needed. pnpm test:pg runs the same tests on Postgres
```

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No keys and no wallet: `pnpm demo` writes a `.env.local` with test accounts of your own.

## Rehearsal / Rumbo de ensayo

**Nico: use a separate Vercel project and a separate, empty Postgres database.** Never copy production settings, credentials, data or backups. Use invented participants only, no real email. The database permissions are the hard boundary; the app also checks the destination before connecting.

**Nico: usá otro proyecto de Vercel y otra base Postgres vacía.** Nunca copies la configuración, claves, datos ni copias de producción. Solo participantes inventados, sin correo real. Los permisos de la base son la barrera principal; la app también comprueba el destino antes de conectarse.

### Database / Base

1. Create independent rehearsal roles and passwords, including for migrations and backups. **No production access**, not even read, inherited grants, role switching or shared administrator credentials. Verify this in the provider's permissions before deployment. Give the app only the rights it needs on the rehearsal database. / Creá roles y claves propios, también para migrar y copiar. **Sin acceso a producción**, ni lectura, permisos heredados, cambio de rol o administrador compartido. Verificalo en los permisos del proveedor antes de desplegar. Dale a la app solo los permisos necesarios en la base de ensayo.
2. Pin the destination independently from the provider's rehearsal records, **not by parsing `DATABASE_URL`**. Use the full login, including any pooler project suffix. Set these variables together in the rehearsal project and in each isolated job, using that job's role and separately approved destination. / Fijá el destino según los datos del ensayo del proveedor, **sin deducirlo de `DATABASE_URL`**. Usá el usuario completo, incluido el proyecto si el pooler lo lleva. Configurá juntas estas variables en el proyecto y en cada tarea aislada, con su rol y destino aprobado por separado.

```text
RUMBO_ENSAYO=1
RUMBO_REPO=postgres
RUMBO_ENSAYO_DESTINO=role.project@pool.invalid:6543/rehearsal
DATABASE_URL=postgres://role.project:PASSWORD@pool.invalid:6543/rehearsal
```

Example only. Encode the password, specify the port, no URL parameters or fragments. Generate a fresh `RUMBO_DATA_KEY` (32 random bytes in base64) for the app. From `app/`, run `pnpm db:migrate` with the isolated job environment, not production secrets. Migration skips the local env file when either rehearsal variable is supplied. Incomplete settings or a mismatch stop the connection; `db:copia` checks too and `db:restaurar` is blocked in rehearsal. **If neither rehearsal variable is set, normal behavior applies**: never share settings with production.

Solo un ejemplo. Codificá la clave en la URL, indicá el puerto y no agregues parámetros ni fragmentos. Generá una `RUMBO_DATA_KEY` propia para la app (32 bytes al azar en base64). Desde `app/`, corré `pnpm db:migrate` con las variables de la tarea aislada, sin secretos de producción. Si llega alguna variable de ensayo, migrar no carga el archivo de entorno local. Una configuración parcial o un destino distinto impiden conectar; `db:copia` también verifica y `db:restaurar` queda bloqueado en ensayo. **Si faltan las dos variables de ensayo se conserva el comportamiento normal**: nunca compartas configuración con producción.

### Launch checklist / Antes de habilitarlo

- **Vercel:** connect `app/` to `main` for automatic deploys on merge. Set `NEXT_PUBLIC_BASE_URL` to the new HTTPS origin before building. Do not inherit shared secrets or give previews production access. / Conectá `app/` a `main` para desplegar automáticamente cada fusión. Fijá `NEXT_PUBLIC_BASE_URL` al nuevo origen HTTPS antes de compilar. No heredes secretos compartidos ni des acceso a producción a las vistas previas.
- **Testnet:** `STELLAR_NETWORK=testnet`. Use separate sponsor, gate, issuer, organizer and treasury accounts (`STELLAR_*_SECRET`), channels and contracts; verify `RUMBO_DEPLOY_JSON` points to the matching deployment. New `RUMBO_CREATE_KEY`, `RUMBO_MAILER=dev`, no Resend keys. / Cuentas propias de patrocinadora, puerta, emisión, organización y tesorería, canales y contratos aparte; verificá que `RUMBO_DEPLOY_JSON` apunte a ese despliegue. Clave de creación nueva y correo en modo de desarrollo, sin claves de Resend.
- **Pollar:** confirm domain registration and redirect requirements with Pollar before enabling login. Authorize only the rehearsal origin and required callbacks for this integration (the app uses `/entrar/listo` and `/`), use dedicated testnet keys and check the signing policy for rehearsal contracts. See [MANUAL.md](MANUAL.md) for `RUMBO_ACCOUNTS=pollar`, `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` and `POLLAR_SECRET_KEY`. / Confirmá con Pollar los requisitos de dominio y redirección antes de habilitar el ingreso. Autorizá solo el origen de ensayo y los retornos necesarios para esta integración (la app usa `/entrar/listo` y `/`), con claves propias de prueba. Revisá la política de firma para sus contratos.
- **Isolation / Aislamiento:** from `app/`, `node --test tests/ensayo.test.mjs` creates an invented event in each of two local databases and checks neither appears in the other. Never test against production. / Crea un evento ficticio en cada una de dos bases locales y comprueba que ninguno aparece en la otra. Nunca pruebes contra producción.

## Where to start reading

| To follow | Start here | Then |
|---|---|---|
| **A sign-up** | [`e/[slug]/inscripcion/page.tsx`](src/app/e/%5Bslug%5D/inscripcion/page.tsx), the form | [`evento/inscripcion.ts`](src/server/evento/inscripcion.ts) decides, [`accounts.ts`](src/server/accounts.ts) gets the person an account, one of those that [`cuentas-listas.ts`](src/server/cuentas-listas.ts) keeps ready, and [`stellar/rumbo-pass.ts`](src/server/stellar/rumbo-pass.ts) calls `register` or `buy` |
| **A scan at the door** | [`Escaner.tsx`](src/components/escaner/Escaner.tsx), the scanner | [`qr-verify.ts`](src/lib/qr-verify.ts) checks the signature and [`escaner-api.ts`](src/lib/escaner-api.ts) decides, both without a network. [`cola.ts`](src/lib/cola.ts) keeps the queue, and on the server [`escaner.ts`](src/server/escaner.ts) calls `check_in` and `redeem` |
| **A secret vote** | [`TarjetaVotacion.tsx`](src/components/voto/TarjetaVotacion.tsx) draws it on the pass, and [`useVoto.ts`](src/components/voto/useVoto.ts) decides | [`lib/voto`](src/lib/voto) builds the proof on the phone and reads the list from a Stellar node. [`server/voto`](src/server/voto) only relays the vote to the contract |
| **The guided sample event** | [`guia-muestra.ts`](src/lib/guia-muestra.ts), which steps there are and which one comes now | [`PassScene.tsx`](src/components/pass/PassScene.tsx) draws them on the pass as five lights and one button, [`SampleScan.tsx`](src/components/escaner/SampleScan.tsx) lets one person do both sides, and [`muestra.ts`](src/server/presencia/muestra.ts) answers nothing for any other event |
| **An event as an island** | [`world/types.ts`](src/world/types.ts), what an island is made of | [`world/plan.ts`](src/world/plan.ts) turns a plan into a draft and back, [`BuildStage.tsx`](src/components/world/build/BuildStage.tsx) is where you make it, and [`LiveIsland.tsx`](src/components/world/live/LiveIsland.tsx) is the wall on the day. [How it works](../docs/architecture.md#every-event-is-an-island) |
| **What the organizer sees** | [`PanelCliente.tsx`](src/components/panel/PanelCliente.tsx) | [`panel.ts`](src/server/panel.ts) has the numbers, and the comparison with the contracts |
| **What the sponsor sees** | [`informe/[token]/page.tsx`](src/app/informe/%5Btoken%5D/page.tsx) | [`components/report`](src/components/report) draws it, one light per person, and [`report-view.ts`](src/components/report/report-view.ts) decides which numbers go first. [`informe/auspicio.ts`](src/server/informe/auspicio.ts) reads them: numbers, never people |
| **A sponsor with their own key** | [`auspiciar/page.tsx`](src/app/auspiciar/page.tsx), the game, and [`auspiciar/[token]/page.tsx`](src/app/auspiciar/%5Btoken%5D/page.tsx), the link of a real event | [`lib/sponsor`](src/lib/sponsor) makes the key in the browser, builds again what it is asked to sign, and signs only that. [`presencia/celular`](src/server/presencia/celular) sends it and never has the key. [A test](tests/auspicio-firma.test.mjs) changes the request in every other way, and it does not sign |
| **A sponsor's pool** | [`pozo/[contract]/[id]/page.tsx`](src/app/pozo/%5Bcontract%5D/%5Bid%5D/page.tsx), a public page | [`pozo.ts`](src/server/pozo.ts) reads it from the network, and [`components/sponsor`](src/components/sponsor) draws it, each person standing on their coin. [`presencia/`](src/server/presencia) creates the gate, opens the pool, counts and gets paid; [`AuspicioPanel.tsx`](src/components/panel/AuspicioPanel.tsx) is its card in the panel. [How far it goes](../docs/presence.md#at-the-door-of-the-app) |

## The folders

| Folder | What is there |
|---|---|
| [`src/app`](src/app) | Pages and API routes |
| [`src/components`](src/components) | The interface: `escaner` is the scanner, `entry` the event and its sign-up, `pass` the pass and the arrival, `panel` the organizer's side, `voto` the vote, `world` the screens around the island. [`aura`](src/components/aura/README.md) is what every scene shares |
| [`src/world`](src/world) | The island of each event: its places, what a set of totals means, and how it is drawn. `engine` is the 3D one and `flat` the drawing |
| [`src/lib`](src/lib) | What runs in the browser and on the server: the QR format, the offline queue, the proof |
| [`src/server`](src/server) | What runs only on the server. [`repo.ts`](src/server/repo.ts) reads and writes the data, on SQLite or Postgres. [`stellar.ts`](src/server/stellar.ts) talks to the network. Each one lists what is in the folder with its name |
| [`src/i18n`](src/i18n) | Every text people see, in Spanish and English |
| [`scripts`](scripts) | The commands above, the sample event and the screenshots |
| [`tests`](tests) | More than 1,800 tests that need no network |

## A few words of Spanish

Function names and types are in English. File names and comments are in Spanish, because the team works in Spanish.

| In the code | Means | | In the code | Means |
|---|---|---|---|---|
| `escaner` | scanner | | `panel`, `informe` | dashboard, report |
| `evento`, `entrada` | event, ticket | | `puesto`, `mesa` | station, table |
| `inscripcion` | sign-up | | `puerta` | the door, or gate |
| `credencial`, `pase` | the attendee's pass | | `canje`, `beneficio` | redemption, benefit |
| `voto`, `votacion` | vote, ballot | | `auspicia` | sponsors |
| `cola` | queue | | `kit`, `plantilla` | event templates |
| `cuentas`, `turnos` | accounts, turns | | `llamadas`, `envio` | calls, sending |
| `filas`, `tipos` | rows, types | | `errores`, `correos` | errors, emails |

More in English: [the architecture](../docs/architecture.md), [the threat model](../docs/threat-model.md), [the guide for organizers](../docs/guia/organize.md) and [how to contribute](../CONTRIBUTING.md).

## After a testnet reset

The testnet is reset from time to time. The accounts, the contracts and the test USDC disappear, and the database stays: keep it. The accounts come back on their own. Whoever signs up again gets the same one, created again, and the ones that wait ready are replaced. The contracts need these steps:

1. From the root, with `gh` signed in, `bash contracts/rumbo-pass/scripts/demo_testnet.sh RUN_ID`. `RUN_ID` is the number of a green run of [Contracts](https://github.com/nema1502/rumbo/actions/workflows/contracts.yml) on `main`: the script takes the code from there and checks who signed it.
2. For the votes, `node contracts/rumbo-vote/scripts/demo-testnet.mjs RUN_ID`, after `pnpm install` in `circuits/vote`. For the sponsors, `node contracts/deploy/upload-presence.mjs`, and empty the `pool_contracts` table, which remembers a contract that is gone.
3. Deploy the app again, with the new `contracts/*/deploy/testnet.json`.
4. From `app/`, `pnpm seed -- --refresh --contratos-propios` gives the sample event new contracts, and `pnpm setup:dev` does it on each development machine.

An event published before the reset keeps its history in the database, but nobody else can sign up to it: its contracts are gone. Publish it again as a new one.
