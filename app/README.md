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

## Before a Stellar testnet reset / Antes de un reinicio

```bash
# From app/ / Desde app/
node scripts/evidencia.mjs --help
node scripts/evidencia.mjs --evento muestra --salida ~/rumbo-evidence/muestra
```

Replace `muestra` with the event slug. Pass each option exactly once. The export includes each contract once, even if no current ticket type uses it. After syncing, use an existing SQLite or Postgres database and a private folder outside Git. The command only reads the database and Stellar testnet. It creates `evidencia.json` without overwriting: panel totals, public contract details, attendees in arrival order, pass status (`null` without an account) and every stored issue, check-in and redemption hash with its Horizon ledger, time and result. Compare `totals` with the panel; shared contracts can include other events. No names, emails or pass codes, but public addresses and hashes can be linked. Keep the file private. If Horizon no longer has a transaction, the export fails instead of silently omitting it.

Reemplazá `muestra` por la dirección corta del evento. Pasá cada opción una sola vez. Cada contrato se incluye una sola vez, aunque ya no lo use ningún tipo de entrada. Después de sincronizar, usá una base existente de SQLite o Postgres y una carpeta privada fuera de Git. El comando solo lee la base y la red de prueba de Stellar. Crea `evidencia.json` sin sobrescribir: totales del panel, datos públicos por contrato, asistentes en orden de llegada, estado de cada credencial (`null` sin cuenta) y cada hash guardado de inscripción, entrada y canje con su ledger, hora y resultado de Horizon. Compará `totals` con el panel: un contrato compartido puede incluir otros eventos. No hay nombres, correos ni códigos de pase, pero las cuentas públicas y los hashes se pueden relacionar. Guardalo en privado. Si a Horizon le falta una transacción, la exportación falla en vez de omitirla.

### Save receipts / Guardar recibos

```bash
node scripts/evidencia-guardar.mjs --evento muestra --archivo ~/rumbo-evidence/muestra/evidencia.json
```

This separate step **writes to the database**. From `app/`, set the database environment explicitly (no automatic file loading; apply migration 040 first on Postgres). Use only your own trusted, complete export after final sync. The import checks event hashes, operation types and receipt fields, not file authenticity. After Stellar confirms a testnet reset, repeat the command adding `--reinicio-confirmado YYYY-MM-DDTHH:mm:ssZ` with the actual UTC reset time. All receipts must predate it. This permanently replaces certificate links and panel verification with saved records for that event. A timeout, missing transaction or expired history is **not** confirmation.

Este paso separado **escribe en la base**. Desde `app/`, configurá las variables de la base explícitamente (no carga archivos de configuración; en Postgres aplicá antes la migración 040). Usá solo tu propia copia completa y confiable tras la última sincronización. Se comprueban las huellas del evento, los tipos de operación y los datos de los recibos, no la autenticidad del archivo. Cuando Stellar confirme el reinicio de la red de prueba, repetí el comando agregando `--reinicio-confirmado YYYY-MM-DDTHH:mm:ssZ` con la hora UTC real del reinicio. Todos los recibos deben ser anteriores. Para ese evento, los datos guardados reemplazan de forma permanente los enlaces de los certificados y la verificación del panel. Una demora, una operación que no aparece o un historial vencido **no** confirman un reinicio.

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
