<div align="center">

# Rumbo

### Keep Luma for the invitation. Rumbo runs the day.

The door, the food and the sponsor report of a community event, from one QR code, on Stellar.<br>
Free to attend. Works when the venue Wi-Fi drops.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Built on Stellar](https://img.shields.io/badge/built%20on-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![Network: testnet](https://img.shields.io/badge/network-testnet-69788b?style=flat-square)](#evidence-on-testnet)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Try it now](#try-it-now)** | [Run it](#how-to-run) | [Verify it](#verify-it-yourself) | [Evidence](#evidence-on-testnet) | [New in Full Orbit](#built-during-full-orbit-dec-14-to-29-2026) | [What works and what does not](#what-works-and-what-does-not) | [Architecture](docs/architecture.md) | [Español](README.es.md)

<img src="docs/img/event-day-en.webp" alt="Four phone screens: the event page with free registration, the attendee's pass with its QR code, the scanner in green saying Checked in, and the scanner in yellow saying Already redeemed" width="100%">

</div>

## Try it now

**[rumbo-eventos.vercel.app](https://rumbo-eventos.vercel.app)**, on the Stellar testnet. No wallet and nothing to install. In five minutes you play both sides of a [sample event](https://rumbo-eventos.vercel.app/e/hackaton-comunidad?lang=en), open until 31 January:

1. **Register** with any name and an `@example.com` address. It takes about 15 seconds. Press **See my pass** and then **Copy the code**.
2. **Be the volunteer at the door.** In another tab, open the [scanner](https://rumbo-eventos.vercel.app/scan?lang=en) with the code `VLDM-CIXS-J7AV`, choose to type the code, paste it and press **Check**. Try it again: already in.
3. **Hand out the T-shirt.** Close the station and open the T-shirt stand with `5VRF-TQTO-CBIO`. Copy your code again, because it changes every 20 seconds. The second time it is refused, by a contract. (The lunch table is `Q5IU-XJPX-EI3D`, for the paid ticket.)
4. **Vote in secret**, now that you are in: go back to your pass. [This page](https://rumbo-eventos.vercel.app/votacion/c088025f-8254-4ae7-aecc-bee9894bb128?lang=en) counts the votes, and nothing on the network says who chose what.

These codes are public on purpose, only for this event. Prefer your own copy? [One command](#how-to-run).

## The problem

The invitation is solved: Luma does it well. The day itself still runs on a spreadsheet. A volunteer ticks names on a shared sheet until the Wi-Fi drops, lunch vouchers are paper, and nobody knows who ate twice. A week later the sponsor gets a number that someone remembers.

Rumbo is for **the people who run free community events of about 50 to 500 people with a sponsor**: meetups, hackathons, university clubs, women-in-tech days, Stellar chapters. For some of them the headcount is money. Stellar's ambassador program, for example, only counts an event with [at least twenty verified attendees](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting).

## What it does

- **Brings your guests from Luma**, from the CSV that Luma exports, or takes sign-ups on its own page. Signing up is free, and nobody needs a wallet or any money to attend.
- **Gives each person a pass** with a QR that changes every 20 seconds, so an old screenshot does not get in.
- **Runs the door and every table from the volunteers' own phones.** Green, already used, or not valid. It keeps working offline and syncs later.
- **Hands out each thing once:** lunch, coffee, a T-shirt, a prize.
- **Sells an optional paid ticket** in USDC. The organizer's share and the 2.5 percent fee are split in the same transaction.
- **Lets the people who came vote, in secret.** Only someone who went through the door can vote, once, and the vote carries no name and no pass. The proof is made on their own phone and a contract checks it. Good for the audience award of a hackathon.
- **Shows the organizer the day live**, and gives the sponsor a report with numbers and no names.

<p align="center">
  <img src="docs/img/organizer-panel-en.webp" alt="The organizer's panel: 12 passes, 10 checked in, the comparison with the contracts, and how much of each benefit was handed out" width="49%">
  <img src="docs/img/sponsor-report-en.webp" alt="The sponsor report: snacks redeemed, passes issued, people checked in and redemptions by benefit, without any names" width="49%">
</p>

<p align="center"><sub>Real screens of the app on testnet, with sample people.</sub></p>

**Why Stellar, and not only a database.** A database can refuse a second lunch too. What it cannot do is let the sponsor who paid for the lunches count them without trusting the organizer's server.

- The contract refuses the second pass, the second check-in and the second redemption, whoever sends them.
- It lets a room vote, and lets anyone recount without asking us. [Our own contract](contracts/rumbo-vote/README.md) reads who checked in, verifies a zero-knowledge proof (Groth16 over BLS12-381) and adds the vote. The vote on the chain does not say whose it is.
- A ticket is paid and split in one operation that either happens whole or not at all. Rumbo never holds the money.
- Attendees never need XLM: the server pays every network fee.

The chain proves *once*. It does not prove that someone was in the room, because [our server holds the door key today](docs/threat-model.md).

## How to run

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No wallet, no API keys, no Rust.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install && pnpm demo
```

**It takes two to three minutes the first time.** `pnpm demo` creates your own test accounts, funds them with friendbot, deploys two contracts for you on testnet, creates a sample event and starts the app. Then it prints the links to open, with the codes for the door and the tables. Run it again and it only does what is missing.

Then play both sides, about five minutes:

1. Open the event page and register with any name and email. No email is sent, so an `@example.com` address is fine. It takes 10 to 40 seconds, because it creates a real account and a real transaction on testnet.
2. Press **See my pass** and then **Copy the code**. Open the scanner in another tab with the Gate code, paste it and press **Check**. You are in. Try again: already in.
3. Turn on **Simulate offline** and check a pass again. The scanner still decides, and syncs when you turn it off.
4. Close the station, open the T-shirt stand with its code and check the pass (copy the code again, because it changes). Try again: already redeemed.
5. Open the organizer's panel and press **Verify the event record**: it compares the panel with the contracts.

If port 3000 is taken: `pnpm demo --port 3001`. The variables are explained in [`app/.env.example`](app/.env.example), and you do not have to set any. The [hosted copy](#try-it-now) runs this same code.

## Verify it yourself

```bash
pnpm verify     # in rumbo/app, with or without the demo running
```

It drives the whole journey against testnet in **about two and a half minutes**: 97 checks (100 if it has to start the app itself) and 11 transactions, each one printed with its link to stellar.expert. Two people register and two pay. The door and the lunch table scan them, repeats are refused, and at the end the panel, the report and the contracts have to say the same.

It exits with an error if anything fails. The output of our last run is in [`app/demo/e2e-testnet.txt`](app/demo/e2e-testnet.txt).

## Evidence on testnet

From that run, just after midnight on 27 December 2026 in Bolivia (04:06 UTC):

| Step | Contract call | Transaction |
|---|---|---|
| Free registration | `register` | [`d31e2799…`](https://stellar.expert/explorer/testnet/tx/d31e2799db29760c3e3c7fb0de58fbf3521abe7ea4fb71d08aea1b07effdcb58) |
| Free registration, signed by the attendee's own key | `register` | [`13b6e9f5…`](https://stellar.expert/explorer/testnet/tx/13b6e9f5bd2076e3d3f19cb8e12404c28851d3e357fb55eabff3ffdb57e24a06) |
| The buyer turns test XLM into 20 USDC on Stellar's own exchange | path payment | [`117c490c…`](https://stellar.expert/explorer/testnet/tx/117c490c7fa07f9a9342ea0d93f70cce2408c96a1aa13b25cabb280b62d4730f) |
| Paid ticket: 9.75 USDC to the organizer and 0.25 to Rumbo, at once | `buy` | [`58ed1aba…`](https://stellar.expert/explorer/testnet/tx/58ed1aba01462b39c0676edaf7da992be6cedee89582d419c8f432266cd4e217) |
| Check-in, signed by the door | `check_in` | [`d387230b…`](https://stellar.expert/explorer/testnet/tx/d387230b2559f284d1b9d1eee12ded6569ace7cc40a9aeb0cad9a192417e6bbf) |
| Lunch, signed by the door | `redeem` | [`dc51bad5…`](https://stellar.expert/explorer/testnet/tx/dc51bad5b802347c8918c3022c343d7f0bfcbdcdc91766f6d1545e64e794b3f9) |
| A secret vote: the transaction does not say who voted | `vote` | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |

**And the one that matters: two tables, the same person, the same instant.** We skipped our server's queue and sent two valid transactions at once. The contract accepted one and refused the other, in the same ledger:

| Call | Accepted | Refused |
|---|---|---|
| `check_in` | [`300303c4…`](https://stellar.expert/explorer/testnet/tx/300303c47b709a0526fdae05236e0b8592f305a571dfd4ec3bdfda6b71e8a93d) | [`4e2fe1c4…`](https://stellar.expert/explorer/testnet/tx/4e2fe1c48f839ef2e8cef2200f35769b3a2b5a461fd52ee02ec9ae73d6824ba0), `AlreadyCheckedIn` (#4) |
| `redeem` | [`bcd83a64…`](https://stellar.expert/explorer/testnet/tx/bcd83a64d2a1c2bf15d73cc8f96975300c47de81934b10474635a05769be6d93) | [`969a72a6…`](https://stellar.expert/explorer/testnet/tx/969a72a6653bacd5e08f874ae8748df243fae484620c03ea60ce22fe205438f7), `AlreadyRedeemed` (#6) |

| Contract | Address |
|---|---|
| `rumbo-pass`, free ticket of that run | [`CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC`](https://stellar.expert/explorer/testnet/contract/CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC) |
| `rumbo-pass`, paid ticket of that run | [`CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2`](https://stellar.expert/explorer/testnet/contract/CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2) |
| `rumbo-pass`, the two tables at once | [`CCATYFW652NMLZV7HQVG4DL33DKROYGJG2PX4UIWRF27DCQTFX7OTFQZ`](https://stellar.expert/explorer/testnet/contract/CCATYFW652NMLZV7HQVG4DL33DKROYGJG2PX4UIWRF27DCQTFX7OTFQZ) |
| `rumbo-pass`, the sample deployment with the Stellar CLI only | [`CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S`](https://stellar.expert/explorer/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) |
| `rumbo-vote`, the sample vote, left open | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://stellar.expert/explorer/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| USDC, the one Circle issues on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

**The code on the network is the code in this repository, and you do not have to believe us.** GitHub compiled it from `main`, in [this public run](https://github.com/nema1502/rumbo/actions/runs/52035919111), and signed the result. We deployed those exact bytes. To check it:

```bash
stellar contract fetch --network testnet --id CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S --out-file rumbo_pass.wasm
gh attestation verify rumbo_pass.wasm -R nema1502/rumbo
```

**Count the lunches without us.** With only the [Stellar CLI](https://developers.stellar.org/docs/tools/cli), ask the paid contract of that run who came in and what each one redeemed. It reads the network, not our server, and signs nothing. The long address is the door account of that event, because the CLI asks for one:

```bash
rumbo() { stellar contract invoke --quiet --network testnet --source-account GDFTVD5JHNTK2M27I4UHYJWERIPQ43XKLSKKIQJJEPQLHHQN4TUHINZ5 --id CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2 --send no -- "$@"; }
rumbo info
for who in $(rumbo attendees | tr -d '[]"' | tr , ' '); do rumbo status --who $who; done
```

Each line is one person who came in. `redeemed` lists what they took: in this contract, 0 is Lunch and 1 is T-shirt. The sponsor report says what each number is for its own event, under **How to check it**.

## Built during Full Orbit (Dec 14 to 29, 2026)

Rumbo existed before this hackathon. This is what is new, in Bolivia time (UTC-4). To check it: [every change since the last commit of 13 December](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| What | Date | Where |
|---|---|---|
| GitHub compiles the contract and signs where the build came from | Dec 18 | [#120](https://github.com/nema1502/rumbo/pull/120) |
| Edit a published event, and revoke a pass without erasing its history | Dec 18 | [#121](https://github.com/nema1502/rumbo/pull/121) |
| One visual system, with measured contrast, for light, dark and print | Dec 18 | [#122](https://github.com/nema1502/rumbo/pull/122) |
| That system on the five main flows, with fixes for phones | Dec 18 | [#123](https://github.com/nema1502/rumbo/pull/123) |
| The pass reopens without signal, with its last known state | Dec 18 | [#124](https://github.com/nema1502/rumbo/pull/124) |
| A script that finds the contract data about to expire and renews it | Dec 18 | [#124](https://github.com/nema1502/rumbo/pull/124) |
| One website: the landing page, the events, one sign-in and the organizer's panel, all served by the same app | Dec 26 and 27 | [#173](https://github.com/nema1502/rumbo/pull/173) |
| CI in parallel: from six to ten minutes down to two | Dec 26 | [#158](https://github.com/nema1502/rumbo/pull/158) |
| One command to run it, one to verify it, and the architecture and threat model in English | Dec 26 | [#171](https://github.com/nema1502/rumbo/pull/171) |
| Tickets charge in Circle's testnet USDC, bought with XLM on the network, and the contract on testnet is the build GitHub signed | Dec 26 | [#174](https://github.com/nema1502/rumbo/pull/174) |
| A secret vote for the people who checked in: circuit, contract, screens, and one command that runs it on testnet | Dec 26 and 27 | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |

**What existed before 14 December:** the `rumbo-pass` contract, whose source has not changed since; sign-up, the pass with its rotating QR, the offline scanner, the panel, the sponsor report, the Luma import, booths, teams, the raffle list, the API and the MCP server, sign-in through Pollar, and the Solana edition. Seven improvements that Guido wrote between 3 and 6 December were merged on the 26th ([#161](https://github.com/nema1502/rumbo/pull/161)): they are from before too.

## What works and what does not

**Rumbo has not run a live event yet, and has no customers.** Everything is on testnet, with test money.

| Piece | State | Good to know |
|---|---|---|
| Free sign-up, pass, door, tables, repeats refused by the contract | **Works** | `pnpm verify` checks it |
| Panel, comparison with the chain, sponsor report, CSV, Luma and Bevy import, booths, teams, raffle list, API, MCP server | **Works** | The raffle list is frozen and hashed, but Rumbo does not draw the winner |
| Offline scanning, and the pass without signal | **Works, tested in Chromium** | Still to be tried on many real phones, at a real venue |
| Secret vote for the people who checked in | **Works on testnet** | `pnpm vote` runs it whole. With few voters a vote can be guessed. Votes go out one at a time through our server. The phone reads the list from the network, and looks for its vote there before saying it counts, but it has to trust the page we serve. Whoever runs the door decides who gets in. To invent votes, somebody would need the randomness that Rumbo threw away and also that of a GitHub machine. The [limits](contracts/rumbo-vote/README.md#what-it-does-not-guarantee) are written down |
| Paid ticket, split in one transaction | **Test money only** | It charges in the USDC that Circle issues on testnet. New accounts buy it with their test XLM, so there is no faucet to ask |
| Accounts for people who bring none | **Test only** | Our server creates them and keeps the key. It is not how mainnet will work ([#61](https://github.com/nema1502/rumbo/issues/61)) |
| Renewing contract data before it expires | **Test only** | A script, run by hand. Tested against a simulated network |
| Sign-in with Google or email, with an account that is yours | **Depends on [Pollar](https://pollar.xyz)** | Off by default. `pnpm verify` runs that path with a local key instead of the wallet |
| Free ticket without signing in, on a server that has sign-in | **Off by default** | Nothing proves the email is theirs: whoever types yours first holds the same pass you will find in your account. That is why `RUMBO_GUEST_SIGNUP` comes off |
| Email with the link to the pass | **Missing** | The link is shown on screen, or downloaded as CSV ([#60](https://github.com/nema1502/rumbo/issues/60)) |
| A door key held by the organizer, not by our server | **Missing** | Why it matters: [threat model](docs/threat-model.md) |
| More than one transaction at a time | **Missing** | The chain records about 13 per minute. The door does not wait for it ([#62](https://github.com/nema1502/rumbo/issues/62)) |
| Mainnet, an external audit, refunds, payment in local currency | **Missing** | The server refuses to run on any network but testnet |

## How it works on Stellar

```mermaid
flowchart LR
  A["Attendee's pass<br/>QR signed offline"] -- scan --> V["Volunteer's phone<br/>decides alone, keeps a queue"]
  V -- "when there is signal" --> S["Rumbo server<br/>pays every fee"]
  S -- "register, buy, check_in, redeem" --> C["rumbo-pass contract<br/>one per ticket type"]
  C -- "buy: two transfers" --> U["USDC (SAC)"]
  D["Sponsor, or anyone"] -- "reads info and attendees" --> C
```

- **One Soroban contract per ticket type**, with its price, capacity and fee fixed when it is created. It has no owner and no upgrade function.
- **Two signatures that matter.** The attendee authorizes `register` or `buy`. The door account authorizes `check_in` and `redeem`. The server pays for both.
- **Names and emails never touch the chain**, not even as a hash. The contract sees one account per person.
- **About 0.05 XLM per person** in network fees, for a sign-up, a check-in and two redemptions. Measured on testnet. The first person in each contract costs more, about 0.12 XLM for the sign-up alone, because it also renews the contract ([the figures](docs/architecture.md#8-measured-costs-and-times)).

The full picture, with each claim linked to its file, is in **[docs/architecture.md](docs/architecture.md)**. The contract is in [contracts/rumbo-pass](contracts/rumbo-pass/README.md).

## Also on Solana

Stellar is Rumbo's main network. There is also a Solana edition, on devnet, made in November with Solana's native programs and no program of its own. There, the network refuses the repeats, but our server checks the capacity and the "check in before redeeming" rule. It is a separate deployment, chosen with `RUMBO_CHAIN=solana`. The details are in [docs/solana.md](docs/solana.md) (in Spanish).

## Tests and CI

```bash
cd app
pnpm typecheck
pnpm test           # over 650 tests on SQLite, no network needed
pnpm test:pg        # the same tests on Postgres, with two engines
pnpm build

cd ..
cargo test --workspace     # the contract tests. Needs Rust
```

[CI](.github/workflows/ci.yml) runs the type check, the build and the tests on the three database engines for every pull request. [Contracts](.github/workflows/contracts.yml) tests and builds the contract when it changes. Neither uses secrets.

## Find your way around

| Folder | What is there |
|---|---|
| [`contracts/rumbo-pass`](contracts/rumbo-pass/README.md) | The contract, in Rust, and its tests |
| [`contracts/rumbo-vote`](contracts/rumbo-vote/README.md) | The voting contract, and [`circuits/vote`](circuits/vote/README.md), its circuit and the ceremony of its key |
| [`app`](app/README.md) | The app, in Next.js and TypeScript (its README is in Spanish) |
| [`site`](site) | The landing page. The app copies it and serves it at `/` |
| [`docs`](docs) | [Architecture](docs/architecture.md), [threat model](docs/threat-model.md) and [guide for organizers](docs/guia/organize.md) |

## Use it at your next event

If you run a meetup, a workshop or a hackathon and want to try Rumbo, [open an issue](https://github.com/nema1502/rumbo/issues/new) and tell us three things: what kind of event it is, roughly how many people, and what part of the day hurts the most. You can keep your Luma page.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [María Aguilera](https://www.linkedin.com/in/mar%C3%ADa-aguilera-82a494381/) works on marketing and product.

Questions and ideas: open an issue. To help with code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem in private, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE), with one exception: the voting proof is made by [snarkjs](https://github.com/iden3/snarkjs), which is GPL-3.0. It runs in its own Web Worker, and that worker bundle is distributed under GPL-3.0. Its source is in [`app/src/lib/voto`](app/src/lib/voto).
