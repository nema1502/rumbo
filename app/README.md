# The app

One Next.js 15 project in TypeScript: the event page, the sign-up, the pass, the volunteers' scanner, the organizer's panel, the vote and the sponsor report. This page is the way in for anyone who does not read Spanish. The full manual, with every variable, script and decision, is in Spanish: [MANUAL.md](MANUAL.md).

```bash
pnpm install && pnpm demo     # your own copy on testnet, with accounts and contracts made for you
pnpm verify                   # the whole journey against testnet, about two and a half minutes
pnpm race                     # two tables, the same person, the same instant
pnpm vote                     # the secret vote, with five attempts to cheat
pnpm presence                 # a sponsor pays per person who came, with six attempts to cheat
pnpm door                     # the same through the app: from publishing the event to the payment
pnpm demo:sponsor             # the guided sample event of pnpm demo, with twelve sample people. Safe to repeat
pnpm replay                   # a replay, with invented people, of a real workshop that did not use Rumbo
pnpm fair                     # a whole fair: six booths charge twenty people sixty times, and every cent has to match
pnpm crowd                    # twenty people sign up at the same moment, then one phone checks them all in
pnpm typecheck && pnpm test   # no network needed. pnpm test:pg runs the same tests on Postgres
```

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No keys and no wallet: `pnpm demo` writes a `.env.local` with test accounts of your own.

## Where to start reading

| To follow | Start here | Then |
|---|---|---|
| **A sign-up** | [`e/[slug]/inscripcion/page.tsx`](src/app/e/%5Bslug%5D/inscripcion/page.tsx), the form | [`evento/inscripcion.ts`](src/server/evento/inscripcion.ts) decides, [`accounts.ts`](src/server/accounts.ts) gets the person an account, and [`stellar.ts`](src/server/stellar.ts) calls `register` or `buy` |
| **A scan at the door** | [`Escaner.tsx`](src/components/escaner/Escaner.tsx), the scanner | [`qr-verify.ts`](src/lib/qr-verify.ts) checks the signature and [`escaner-api.ts`](src/lib/escaner-api.ts) decides, both without a network. [`cola.ts`](src/lib/cola.ts) keeps the queue, and on the server [`escaner.ts`](src/server/escaner.ts) calls `check_in` and `redeem` |
| **A secret vote** | [`TarjetaVotacion.tsx`](src/components/voto/TarjetaVotacion.tsx), on the pass | [`lib/voto`](src/lib/voto) builds the proof on the phone and reads the list from a Stellar node. [`server/voto`](src/server/voto) only relays the vote to the contract |
| **A sale at a booth** | [`Caja.tsx`](src/components/cobros/Caja.tsx), the booth's till, and [`Pagar.tsx`](src/components/cobros/Pagar.tsx), what the buyer sees after reading the QR | [`caja.ts`](src/server/cobros/caja.ts) makes the bill with the server's prices. [`pagar.ts`](src/server/cobros/pagar.ts) makes sure it is paid once, and [`red.ts`](src/server/cobros/red.ts) sends the payment. [How it goes](../docs/architecture.md#a-booth-that-charges) |
| **The guided sample event** | [`guia-muestra.ts`](src/lib/guia-muestra.ts), which steps there are and which one comes now | [`GuiaMuestra.tsx`](src/components/evento/GuiaMuestra.tsx) draws them on the pass, [`LeerAbierta.tsx`](src/components/escaner/LeerAbierta.tsx) lets one person do both sides, and [`muestra.ts`](src/server/presencia/muestra.ts) answers nothing for any other event |
| **What the organizer sees** | [`PanelCliente.tsx`](src/components/panel/PanelCliente.tsx) | [`panel.ts`](src/server/panel.ts) has the numbers, and the comparison with the contracts |
| **What the sponsor sees** | [`informe/[token]/page.tsx`](src/app/informe/%5Btoken%5D/page.tsx) | [`InformeAuspicio.tsx`](src/components/panel/InformeAuspicio.tsx): numbers, never people |
| **A sponsor's pool** | [`pozo/[contract]/[id]/page.tsx`](src/app/pozo/%5Bcontract%5D/%5Bid%5D/page.tsx), a public page | [`pozo.ts`](src/server/pozo.ts) reads it from the network. [`presencia/`](src/server/presencia) creates the gate, opens the pool, counts and gets paid; [`AuspicioPanel.tsx`](src/components/panel/AuspicioPanel.tsx) is its card in the panel. [How far it goes](../docs/presence.md#at-the-door-of-the-app) |

## The folders

| Folder | What is there |
|---|---|
| [`src/app`](src/app) | Pages and API routes |
| [`src/components`](src/components) | The interface: `escaner` is the scanner, `evento` the event and the pass, `panel` the organizer's side, `voto` the vote, `cobros` what a booth charges |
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
| `cobro`, `caja` | charge, till | | `cuenta`, `comprobante` | bill, receipt |

More in English: [the architecture](../docs/architecture.md), [the threat model](../docs/threat-model.md), [the guide for organizers](../docs/guia/organize.md) and [how to contribute](../CONTRIBUTING.md).
