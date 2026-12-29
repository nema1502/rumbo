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
pnpm fair                     # a whole fair: six booths charge twenty people sixty times, and every cent has to match
pnpm crowd                    # twenty people sign up at the same moment, then one phone checks them all in
pnpm spares                   # before an event: test accounts already created, so nobody waits for theirs
pnpm typecheck && pnpm test   # no network needed. pnpm test:pg runs the same tests on Postgres
```

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No keys and no wallet: `pnpm demo` writes a `.env.local` with test accounts of your own.

## Team metrics

Apply migrations 038 and 039 before setting `RUMBO_TEAM_ACCOUNTS`. With Pollar enabled, set `RUMBO_TEAM_ACCOUNTS` on the server to a comma-separated list of public Stellar account addresses. Sign in as an organizer with a listed account to open `/metricas` or `GET /api/metricas` (today's figures, Bolivia time). An empty list or a single invalid entry disables both routes and triggers a server warning. Remove an account from the server setting to revoke access. This grants no access to event panels or attendee lists.

`/metricas?dias=7` compares the last 7, 30 (default) or 90 days including today with the preceding period. The daily browser estimate cannot be added across days. A period that starts before the first recorded visit has no visit total. Download attendance for events ending in the period at `/api/metricas?formato=csv&dias=7`; drafts have no name.

`/metricas?dias=7` compara los últimos 7, 30 (por defecto) o 90 días, incluido hoy, con el período anterior. No se pueden sumar navegadores entre días. Si el período empieza antes de la primera visita registrada, falta el total de visitas. `/api/metricas?formato=csv&dias=7` descarga la asistencia de eventos terminados en esos días, sin nombres de borradores.

### Anonymous counts / Conteos anónimos

`POST /api/contar` accepts same-origin page types and registration completions, not URLs or credential codes. Daily totals use Bolivia time. They are estimates of browsers, not people: one person on two devices counts twice. Only the integrated copy of the landing participates, not the standalone site. The browser remembers the last date and per-tab flags for the scanner and live screen. DNT, GPC and detected automation opt out. The public endpoint can be spoofed; it limits each connection in memory (60/minute per instance) and accepts at most 250,000 requests per day across instances.

`POST /api/contar` acepta tipos de página e inscripciones terminadas del mismo sitio, no direcciones ni códigos. Las sumas diarias siguen la hora boliviana y son una señal: cuentan navegadores, no personas. Quien usa dos dispositivos cuenta dos veces. Solo participa la portada integrada, no el sitio separado. El navegador recuerda la última fecha y marca por pestaña el escáner y la pantalla en vivo. Se excluyen DNT, GPC y la automatización detectada. Se pueden inventar pedidos: el límite en memoria es de 60 por minuto por conexión e instancia, y el conjunto acepta hasta 250.000 por día.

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
| **A sale at a booth** | [`Caja.tsx`](src/components/cobros/Caja.tsx), the booth's till, and [`PayScene.tsx`](src/components/cobros/PayScene.tsx), what the buyer sees after reading the QR | [`caja.ts`](src/server/cobros/caja.ts) makes the bill with the server's prices. [`pagar.ts`](src/server/cobros/pagar.ts) makes sure it is paid once, and [`red.ts`](src/server/cobros/red.ts) sends the payment. [How it goes](../docs/architecture.md#a-booth-that-charges) |
| **The guided sample event** | [`guia-muestra.ts`](src/lib/guia-muestra.ts), which steps there are and which one comes now | [`PassScene.tsx`](src/components/pass/PassScene.tsx) draws them on the pass as five lights and one button, [`SampleScan.tsx`](src/components/escaner/SampleScan.tsx) lets one person do both sides, and [`muestra.ts`](src/server/presencia/muestra.ts) answers nothing for any other event |
| **An event as an island** | [`world/types.ts`](src/world/types.ts), what an island is made of | [`world/plan.ts`](src/world/plan.ts) turns a plan into a draft and back, [`BuildStage.tsx`](src/components/world/build/BuildStage.tsx) is where you make it, and [`LiveIsland.tsx`](src/components/world/live/LiveIsland.tsx) is the wall on the day. [How it works](../docs/architecture.md#every-event-is-an-island) |
| **What the organizer sees** | [`PanelCliente.tsx`](src/components/panel/PanelCliente.tsx) | [`panel.ts`](src/server/panel.ts) has the numbers, and the comparison with the contracts |
| **What the sponsor sees** | [`informe/[token]/page.tsx`](src/app/informe/%5Btoken%5D/page.tsx) | [`components/report`](src/components/report) draws it, one light per person, and [`report-view.ts`](src/components/report/report-view.ts) decides which numbers go first. [`informe/auspicio.ts`](src/server/informe/auspicio.ts) reads them: numbers, never people |
| **The badge of whoever came** | [`insignia/[contract]/[id]/page.tsx`](src/app/insignia/%5Bcontract%5D/%5Bid%5D/page.tsx), its public page | [`components/badge`](src/components/badge) draws the medal and lands it on the lit pass. [`server/insignia`](src/server/insignia) asks the contract for it, moves it to a wallet once, and answers the card that a wallet reads. [How it works](../docs/badge.md) |
| **A sponsor with their own key** | [`auspiciar/page.tsx`](src/app/auspiciar/page.tsx), the game, and [`auspiciar/[token]/page.tsx`](src/app/auspiciar/%5Btoken%5D/page.tsx), the link of a real event | [`lib/sponsor`](src/lib/sponsor) makes the key in the browser, builds again what it is asked to sign, and signs only that. [`presencia/celular`](src/server/presencia/celular) sends it and never has the key. [A test](tests/auspicio-firma.test.mjs) changes the request in every other way, and it does not sign |
| **A sponsor's pool** | [`pozo/[contract]/[id]/page.tsx`](src/app/pozo/%5Bcontract%5D/%5Bid%5D/page.tsx), a public page | [`pozo.ts`](src/server/pozo.ts) reads it from the network, and [`components/sponsor`](src/components/sponsor) draws it, each person standing on their coin. [`presencia/`](src/server/presencia) creates the gate, opens the pool, counts and gets paid; [`AuspicioPanel.tsx`](src/components/panel/AuspicioPanel.tsx) is its card in the panel. [How far it goes](../docs/presence.md#at-the-door-of-the-app) |

## Opt-in profiles

Apply migration 053 before enabling publication. From `/cuenta/perfil`, choose a display name,
a short introduction and a community. Select each badge and each event you organize separately.
Nothing is selected by default. Review the privacy notice before sharing: a public Stellar proof
can be correlated with other transactions. Disabling the page invalidates its link, not ledger history.

The editor sends JSON to `PUT /api/cuenta/perfil` (see `ProfileInput` in `src/lib/perfil.ts`).
`DELETE /api/cuenta/perfil` disables publication without needing to load the album.
Both require same-site origin, the session cookie and the editor's `x-rumbo-account` header
to catch stale tabs. PUT also sends `x-rumbo-profile` with the current profile path or the editor’s activation generation
(`new` until the first withdrawal, then a random value returned by DELETE in the same header), so a stale edit cannot undo withdrawal. Only the session determines ownership. The public page at `/perfil/[id]`
uses an unrelated identifier and checks eligibility again, excluding list-only events.

## The folders

| Folder | What is there |
|---|---|
| [`src/app`](src/app) | Pages and API routes |
| [`src/components`](src/components) | The interface: `escaner` is the scanner, `entry` the event and its sign-up, `pass` the pass and the arrival, `panel` the organizer's side, `voto` the vote, `cobros` what a booth charges, `world` the screens around the island. [`scene`](src/components/scene/README.md) is what every scene shares |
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

## Attendee data after an event

**Deletion is irreversible and off by default.** From `app/`, preview what would be erased with `node scripts/retencion.mjs --dry-run`. It works while deletion is off, sends no mail and does not create, migrate or update the database. Use SQLite or PostgreSQL with migrations 046 and 047. Apply 047 before upgrading even if 046 is already installed. Previously erased addresses cannot be reconstructed; exclude them from source lists before import. Preview refuses existing persistent PGlite clusters because opening them may write to disk.

Count from the event's end, or from `stationCodesExpireAt` if no end is set. Before any deletion, Rumbo gives the organizer time to download the spreadsheet: it waits at least 24 hours after confirmation that the notice was sent. No confirmed notice, no deletion.

| When | What Rumbo erases for that event |
|---|---|
| After 7 days | Dietary information |
| After 90 days | Name, email, contact details shared with booths, and the mark that ties a purchase at a booth to the pass that paid |
| On an earlier request | The attendee's data, even before the event ends, subject to the same notice period |

If the attendee agreed to community emails, the community keeps their name and email until they ask to leave. This does not extend the deadlines for dietary information or booth contacts. The certificate stays valid without a name unless the attendee separately chooses to keep the name visible. Deletion leaves panel and report totals, what each booth sold, other events, the public record and previously downloaded files unchanged. From then on the attendee cannot open their receipts, and that pass cannot buy.

**Attendee requests.** Anyone can ask the organizer at any time. A trusted operator must verify the requester's identity and choice before running the matching command locally from `app/`. The public pass ID identifies a record, not the person making the request.

```bash
node scripts/retencion.mjs --request SLUG PASS_ID    # request early deletion
node scripts/retencion.mjs --keep-name SLUG PASS_ID  # keep the certificate name
node scripts/retencion.mjs --hide-name SLUG PASS_ID  # hide the certificate name
```

A missing organizer, unconfirmed address or failed notice blocks that deletion. `--run` counts the affected event once in `errores` and exits with status 1. Check the organizer's verified address and delivery before retrying. Dry runs do not check delivery.

**Repeat guest lists.** A keyed marker scoped to one event prevents a repeated CSV from recreating an erased attendee. Treat it as pseudonymous, not anonymous: someone with the event key and a candidate address can check a match. Restore event keys and markers together before restarting. Keep it only for list suppression, never export it or use it for cross-event matching. Before enabling retention, confirm the lifetime of the event and its import capability. Removing the marker while imports are still possible can recreate a pass.

**Activation.** Only Nico sets `RUMBO_RETENTION=enabled`, after Resend confirms real notices (#60) and, where metrics are installed, historical totals are protected (#148). Once enabled, a persistent Node server runs the job hourly. On Vercel the automatic job never starts. On Vercel and other ephemeral hosts, an external scheduler must run `node scripts/retencion.mjs --run` hourly from `app/`.

## After a testnet reset

The testnet is reset from time to time. The accounts, the contracts and the test USDC disappear, and the database stays: keep it. The accounts come back on their own. Whoever signs up again gets the same one, created again, and the ones that wait ready are replaced. The contracts need these steps:

1. From the root, with `gh` signed in, `bash contracts/rumbo-pass/scripts/demo_testnet.sh RUN_ID`. `RUN_ID` is the number of a green run of [Contracts](https://github.com/nema1502/rumbo/actions/workflows/contracts.yml) on `main`: the script takes the code from there and checks who signed it.
2. For the votes, `node contracts/rumbo-vote/scripts/demo-testnet.mjs RUN_ID`, after `pnpm install` in `circuits/vote`. For the sponsors, `node contracts/deploy/upload-presence.mjs`, and empty the `pool_contracts` table, which remembers a contract that is gone.
3. Deploy the app again, with the new `contracts/*/deploy/testnet.json`.
4. From `app/`, `pnpm seed -- --refresh --contratos-propios` gives the sample event new contracts, and `pnpm setup:dev` does it on each development machine.

An event published before the reset keeps its history in the database, but nobody else can sign up to it: its contracts are gone. Publish it again as a new one.
