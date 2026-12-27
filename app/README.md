# The app

One Next.js 15 project in TypeScript: the event page, the sign-up, the pass, the volunteers' scanner, the organizer's panel, the vote and the sponsor report. This page is the way in for anyone who does not read Spanish. The full manual, with every variable, script and decision, is in Spanish: [MANUAL.md](MANUAL.md).

```bash
pnpm install && pnpm demo     # your own copy on testnet, with accounts and contracts made for you
pnpm verify                   # the whole journey against testnet, about two and a half minutes
pnpm race                     # two tables, the same person, the same instant
pnpm vote                     # the secret vote, with five attempts to cheat
pnpm presence                 # a sponsor pays per person who came, with six attempts to cheat
pnpm door                     # the same through the app: from publishing the event to the payment
pnpm demo:sponsor             # the guided sample event of pnpm demo, with fourteen sample people. Safe to repeat
pnpm replay                   # a replay, with invented people, of a real workshop that did not use Rumbo
pnpm day                      # a whole day of a sample hackathon: 150 invented people in three hours
pnpm crowd                    # twenty people sign up at the same moment, then one phone checks them all in
pnpm spares                   # before an event: test accounts already created, so nobody waits for theirs
pnpm typecheck && pnpm test   # no network needed. pnpm test:pg runs the same tests on Postgres
```

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No keys and no wallet: `pnpm demo` writes a `.env.local` with test accounts of your own.

## Where to start reading

| To follow | Start here | Then |
|---|---|---|
| **A sign-up** | [`e/[slug]/inscripcion/page.tsx`](src/app/e/%5Bslug%5D/inscripcion/page.tsx), the form | [`evento/inscripcion.ts`](src/server/evento/inscripcion.ts) decides, [`accounts.ts`](src/server/accounts.ts) gets the person an account, one of those that [`cuentas-listas.ts`](src/server/cuentas-listas.ts) keeps ready, and [`stellar.ts`](src/server/stellar.ts) calls `register` or `buy` |
| **A scan at the door** | [`Escaner.tsx`](src/components/escaner/Escaner.tsx), the scanner | [`qr-verify.ts`](src/lib/qr-verify.ts) checks the signature and [`escaner-api.ts`](src/lib/escaner-api.ts) decides, both without a network. [`cola.ts`](src/lib/cola.ts) keeps the queue, and on the server [`escaner.ts`](src/server/escaner.ts) calls `check_in` and `redeem` |
| **A secret vote** | [`TarjetaVotacion.tsx`](src/components/voto/TarjetaVotacion.tsx) draws it on the pass, and [`useVoto.ts`](src/components/voto/useVoto.ts) decides | [`lib/voto`](src/lib/voto) builds the proof on the phone and reads the list from a Stellar node. [`server/voto`](src/server/voto) only relays the vote to the contract |
| **The guided sample event** | [`guia-muestra.ts`](src/lib/guia-muestra.ts), which steps there are and which one comes now | [`PassScene.tsx`](src/components/pass/PassScene.tsx) draws them on the pass as five lights and one button, [`SampleScan.tsx`](src/components/escaner/SampleScan.tsx) lets one person do both sides, and [`muestra.ts`](src/server/presencia/muestra.ts) answers nothing for any other event |
| **An event as an island** | [`world/types.ts`](src/world/types.ts), what an island is made of | [`world/plan.ts`](src/world/plan.ts) turns a plan into a draft and back, [`BuildStage.tsx`](src/components/world/build/BuildStage.tsx) is where you make it, and [`LiveIsland.tsx`](src/components/world/live/LiveIsland.tsx) is the wall on the day. [How it works](../docs/architecture.md#every-event-is-an-island) |
| **What the organizer sees** | [`PanelCliente.tsx`](src/components/panel/PanelCliente.tsx) | [`panel.ts`](src/server/panel.ts) has the numbers, and the comparison with the contracts |
| **What the sponsor sees** | [`informe/[token]/page.tsx`](src/app/informe/%5Btoken%5D/page.tsx) | [`components/report`](src/components/report) draws it, one light per person, and [`report-view.ts`](src/components/report/report-view.ts) decides which numbers go first. [`informe/auspicio.ts`](src/server/informe/auspicio.ts) reads them: numbers, never people |
| **A sponsor's pool** | [`pozo/[contract]/[id]/page.tsx`](src/app/pozo/%5Bcontract%5D/%5Bid%5D/page.tsx), a public page | [`pozo.ts`](src/server/pozo.ts) reads it from the network, and [`components/sponsor`](src/components/sponsor) draws it, each person standing on their coin. [`presencia/`](src/server/presencia) creates the gate, opens the pool, counts and gets paid; [`AuspicioPanel.tsx`](src/components/panel/AuspicioPanel.tsx) is its card in the panel. [How far it goes](../docs/presence.md#at-the-door-of-the-app) |

## The folders

| Folder | What is there |
|---|---|
| [`src/app`](src/app) | Pages and API routes |
| [`src/components`](src/components) | The interface: `escaner` is the scanner, `entry` the event and its sign-up, `pass` the pass and the arrival, `panel` the organizer's side, `voto` the vote, `world` the screens around the island. [`aura`](src/components/aura/README.md) is what every scene shares |
| [`src/world`](src/world) | The island of each event: its places, what a set of totals means, and how it is drawn. `engine` is the 3D one and `flat` the drawing |
| [`src/lib`](src/lib) | What runs in the browser and on the server: the QR format, the offline queue, the proof |
| [`src/server`](src/server) | What runs only on the server. `repo.ts` reads and writes the data, on SQLite or Postgres |
| [`src/i18n`](src/i18n) | Every text people see, in Spanish and English |
| [`scripts`](scripts) | The commands above, the sample event and the screenshots |
| [`tests`](tests) | More than 900 tests that need no network |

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

More in English: [the architecture](../docs/architecture.md), [the threat model](../docs/threat-model.md), [the guide for organizers](../docs/guia/organize.md) and [how to contribute](../CONTRIBUTING.md).

## After a Stellar testnet reset / Después de un reinicio de la red de prueba

The database survives, but testnet loses the accounts, contracts and test USDC. Keep the database. When someone signs up again with the same email, Rumbo recreates their missing test account with the same key.

La base queda, pero la red pierde las cuentas, los contratos y el USDC de prueba. Conservá la base. Cuando alguien se vuelve a inscribir con el mismo correo, Rumbo vuelve a crear su cuenta de prueba con la misma llave si ya no existe.

1. With `gh` authenticated, run `bash contracts/rumbo-pass/scripts/demo_testnet.sh RUN_ID` from the repository root. Replace `RUN_ID` with the numeric ID of a successful **Contracts** run on `main` with an attested artifact. / Con `gh` autenticado, ejecutá `bash contracts/rumbo-pass/scripts/demo_testnet.sh RUN_ID` desde la raíz del repo. Reemplazá `RUN_ID` por el ID numérico de una ejecución exitosa de **Contracts** en `main` con el artefacto certificado.
2. Deploy the app with the new `contracts/rumbo-pass/deploy/testnet.json`. / Desplegá la app con el nuevo `contracts/rumbo-pass/deploy/testnet.json`.
3. From `app/`, run `pnpm seed -- --refresh --contratos-propios` to give the sample event new contracts. / Desde `app/`, ejecutá `pnpm seed -- --refresh --contratos-propios` para darle contratos nuevos al evento de muestra.
4. On each development machine, run `pnpm setup:dev` from `app/`. / En cada máquina de desarrollo, ejecutá `pnpm setup:dev` desde `app/`.
