<div align="center">

# Rumbo

### Sponsors pay for the people who came. Build your event like a game.

A web app for free community events, on Stellar testnet: one scan at the door unlocks lunch, the T-shirt and a secret vote.<br>
Two phones sign for each person, one of them chosen by the sponsor, and the payment moves in test USDC.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clean clone on Linux, macOS and Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Built on Stellar](https://img.shields.io/badge/built%20on-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Play it in one minute](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en)** | **[Be the sponsor](https://rumbo-eventos.vercel.app/auspiciar?lang=en)** | [Watch it](https://rumbo-eventos.vercel.app/assets/mvp-en.mp4) | [How to run](#how-to-run) | [What is new](#built-during-full-orbit-dec-14-2026-to-jan-1-2027) | [Evidence](docs/evidence.md) | [For judges](docs/for-judges.md) | [Español](README.es.md)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/rumbo-en-still.webp">
  <img src="docs/img/rumbo-en.webp" alt="Three phones at the same moment. The attendee shows a QR code at night. The gate reads it and turns green: Checked in. The sun comes up, the attendee crosses a bridge to the island, and the count says: With you, we're 20. The gate reads the same pass again and turns yellow: Already in. A coin lands, and on the third phone the sponsor goes from 19 to 20 people counted, each one standing on a coin." width="100%">
</picture>

</div>

## Try it: no wallet, nothing to install

One device is enough, a computer or a phone, and you do not need its camera.

**1. [Play the sample event](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en).** You get a pass with an invented name, and it is night. Open the gate and read your own pass: yes. Read it again: no. The sun comes up, and the sponsor has just paid 1 test USDC for your visit. Under your number, **On Stellar** opens the transaction of your own check-in. Then vote in secret, open the report that the sponsor gets, and take a badge home.

<img src="docs/img/event-day-en.webp" alt="Six phone screens: the event as an island, and then the day of one person: the pass at night with its QR code, the gate in green saying Checked in, the gate in yellow saying Already in, the island in daylight with a coin that says The sponsor paid for you, and a sky of paper lanterns that says Stellar doesn't say which one is yours" width="100%">

**2. [Now be the sponsor](https://rumbo-eventos.vercel.app/auspiciar?lang=en).** Put in 5 test USDC, with a key that is made on your phone and never reaches our server. Each person you scan costs you one. Then the organizer tries to add somebody who never came, and Stellar answers that it does not know that phone.

<img src="docs/img/sponsor-game-en.webp" alt="Six phone screens of the game. A hand holds five coins under an empty jar: This time, you pay. The coins fly into the jar: Only your phone opens it. Somebody arrives with a QR code: Lía is here. The organizer pushes a wooden figure at the jar: This one never came. A red screen: No. Your phone never scanned them. Stellar answered 102: unknown phone. The end: You paid for 3 people, 3 USDC paid and 2 that came back" width="100%">

**3. [Watch a whole day in a minute](https://rumbo-eventos.vercel.app/vivo/whole-day?dia=1&lang=en).** 142 made-up people arrive, eat, vote and leave. It took three hours on 27 December, and [1,115 real transactions on testnet](docs/evidence.md). At the end, the app, the contracts and the balances said the same.

In the sample event any phone can open the gate, and our server keeps the sponsor's test account: it shows how the day works. Where you are the sponsor, the key is on your phone. If you invite a sponsor to your event, it is on theirs. Without a phone that this key authorized, neither the organizer nor our server can add a person. [What you still have to trust](docs/presence.md#at-the-door-of-the-app).

## Why

At our workshop of 22 August, **49 guests were confirmed and 35 were checked in**. If a sponsor pays per person, who do they believe? The list is written by the organizer, who is also the one who gets paid. **Here, two phones sign for each person.** [We replayed that Saturday on Rumbo](docs/replay.md), with invented names: the sponsor pays for 35, and the money of the other 14 goes back.

Paying per person who came is not our idea. MLH pays organizers back [up to a rate for each verified check-in](https://hacktoberfest-handbook.mlh.com/reimbursements), only on its own platform. [Microsoft](https://plainsightevents.com/microsoft) covers food at 15 dollars per person, and asks for the receipts, the number and a photo.

**Stellar has this problem too.** Its ambassador program allows [up to 25 dollars of food and drink per person](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/budget-setting-and-review), and counts an event only with [at least twenty verified attendees](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). Today a chapter proves it with photos, and with spreadsheets of people's emails.

Rumbo is for people who run free community events of 30 to 500 people with a sponsor: meetups, hackathons, university clubs, Stellar chapters. One of us has hosted [18 community events](docs/why.md#what-we-have-seen-ourselves) since October 2025. [Who else has this problem, and what is still a guess](docs/why.md).

## What is new, and what is not

Two things that we did not find on Stellar, both built in this hackathon:

- **The sponsor pays for the people who came, and chooses the phones that count them,** from their own phone, with a key that our server never sees. A person counts only when [two phones signed](docs/presence.md), theirs and the one that read them. Both can do it without a connection.
- **The door is the voter list.** Our contract [`rumbo-vote`](contracts/rumbo-vote/README.md) asks [`rumbo-pass`](contracts/rumbo-pass/README.md) if you checked in, and refuses you if you did not. The vote does not say whose it is. Nobody types the list, but whoever holds the door key could add someone, and today that is our server.

The parts are not new. pretix, Luma, Stellar Passport, Fewticket, ShowUp, Zupoll and others did some of them before, and [this is who did what](docs/alternatives.md). **What Rumbo adds is the join:** one scan at the door lets you take the lunch, lets you vote, counts you for the sponsor, and lets you take a badge home. And anyone can count it on Stellar.

## What it does

- **Build it by tapping.** Choose "Hackathon" and an island appears, with its gate, its food, its vote and its sponsor already in place.
- **Sign people up for free**, or bring your guest list from Luma or Bevy. Nobody needs a wallet.
- **Run the door and every table from the volunteers' phones**, with a QR that changes every 20 seconds. If the Wi-Fi drops, it keeps working and syncs later.
- **Hand out each thing once.** A contract refuses the second lunch, whoever sends it.
- **Let the sponsor pay per person who came.** You send them a link. They put the USDC in a contract, and what is left goes back. If you ask for an advance, that part [does not go back, even if nobody comes](contracts/rumbo-pool/README.md#an-example).
- **Let the people who came vote in secret**, with a proof made on their own phone.
- **Let each booth charge with its own QR**, in test dollars. Neither the booth nor the organizer is told who bought what.
- **Take your badge home, like a POAP.** There is no link to claim it: the contract asks the door if it read you, and [without that it gives none](docs/badge.md).
- **Watch the day on the wall, and play it again.** Each person who checks in crosses the bridge to the island.

<p align="center">
  <a href="https://rumbo-eventos.vercel.app/armar?lang=en&plantilla=hackaton"><img src="docs/img/build-en.webp" alt="Building a hackathon: an island in space with its gate, food, coffee, raffle, stage, vote, teams and sponsor in place, and two empty spots to add T-shirts and booths" width="49%"></a>
  <a href="https://rumbo-eventos.vercel.app/vivo/whole-day?lang=en"><img src="docs/img/live-wall-en.webp" alt="The wall near the end of the day: 142 people inside of 167, crowding the island. 132 lunches, 93 T-shirts, 87 coffees and 70 votes. The sponsor has paid 62.50 of its 75 test dollars, and the project that won the vote is on the screen" width="49%"></a>
</p>

<img src="docs/img/badge-en.webp" alt="Six phone screens. A pass lit up in black: a gold number in front of an eclipse, a woman with a cape and a wide palm hat, and an empty place for a medal. A gold medal falls and fills the screen. The medal is stuck on the corner of the pass. Tapped, it says You were there, Earned at the door. Then it is inside a wallet. The last one is its public page: They were at Sample hackathon, and a line that says Sample event: anyone can open its door" width="100%">

An event that crosses into the new year [ends like a film](https://rumbo-eventos.vercel.app/vivo/whole-day?ensayo=20&lang=en), on the wall and on every phone. This is a rehearsal with made-up people:

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/midnight-en-still.webp">
  <img src="docs/img/midnight-en.webp" alt="The wall of a sample party and one phone, at the same time, in a rehearsal with made-up people. People in black capes, seen from behind, look at a number that burns like a sun: five, four, three. Everything goes dark. A gold firework opens without a sound, and half a second later everybody jumps. The wall writes Happy 2027 in lights and says 15 of us made it. On the phone, the silhouette of a person with a wide hat and a cape stands in a door of light, and becomes a film poster: Zoe Cóndor in Sample party." width="100%">
</picture>

## Business model

**Whoever sells pays 2.5% of each sale made with Rumbo. No sale, no fee. Organizing an event and going to one are free.** Nobody has paid yet: it is a price to test.

On a 5 dollar necklace, the shop gets 4.875 and Rumbo 0.125, in the same transaction as the payment. There are no plans and no monthly fee, and Rumbo takes nothing from the sponsor's money. Today the contract of the paid ticket already splits it, with test money. The booths still charge at 0%.

**What comes next: the world of Rumbo.** Each event is an island with its booths. We want them to stay open after the event, as small shops that charge in USDC on Stellar, with a discount for whoever came in through the door. That part is not built yet.

[The rule, what we learned from other companies, the numbers, and what would change our mind](docs/business.md).

## How to run

You need [Node 24](https://nodejs.org/en/download/archive/v24) and [pnpm](https://pnpm.io/installation). No wallet, no keys, no Rust, and no variables to fill in.

```bash
git clone --depth 1 https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
pnpm demo
```

`pnpm demo` creates test accounts, contracts and a sample event of your own on testnet, writes its settings in `app/.env.local`, and prints the links to open. The app opens in a minute or two. The sponsor of that event is ready a little later, and the terminal says when. If port 3000 is taken: `pnpm demo --port 3001`. For a server of your own, the variables are in [`app/.env.example`](app/.env.example).

Then check what we say. Each command runs against Stellar testnet and exits with an error if anything is off:

| Command | What it shows | Takes |
|---|---|---|
| `pnpm verify` | The whole journey, and every repeat refused. At the end, the panel and the contracts have to say the same | 1 min 30 s |
| `pnpm race` | Two tables, the same person, the same instant: the contract accepts one | 30 s |
| `pnpm presence` | The sponsor pays per person, and each side keeps its own keys. Six attempts to cheat, sent for real and refused | 3 min |
| `pnpm vote` | The secret vote, with five attempts to cheat: two are sent for real and refused, and the other three are refused in simulation, before anything is sent | 1 min 40 s |

<details>
<summary><b>Six more: the door of the app, the badge, a crowd, a real workshop, a fair and a whole day</b></summary>

| Command | What it shows | Takes |
|---|---|---|
| `pnpm door` | The same, at the door of the app: also someone who came in with a printed pass and counts once the door reads her phone, and a sponsor whose key only their phone has. Fourteen attempts to cheat: three go out to the network and count nobody, and the rest are stopped before | 5 min |
| `pnpm badge` | A badge for the people the door let in, and for nobody else. Five attempts to cheat, sent for real and refused | 1 min |
| `pnpm crowd` | Twenty people sign up at the same moment, and one phone reads them all | 1 min |
| `pnpm replay` | A real workshop, again: 49 confirmed, 35 checked in, 35 USDC paid. Invented names | 4 min |
| `pnpm fair` | A whole fair: six booths charge twenty made-up people with their own QR, sixty times, and somebody tries to charge twice, to change the price and to find out who bought. Every cent has to match, in the panel and on the network | 2 min 30 s |
| `pnpm day --people 24 --minutes 6` | A whole hackathon with made-up people, to watch on the wall. With no options, 150 people in three hours | 8 min |

</details>

GitHub runs all ten on a [clean Linux, macOS and Windows machine](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), whenever the demo changes and once a day.

## Evidence on testnet

| What happened | Transaction |
|---|---|
| Two tables redeem the same lunch at the same instant: one accepted, | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) |
| and the other refused by the contract, in the same ledger | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2) |
| A secret vote, that does not say whose it is | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| Three people counted for the sponsor, each with the signatures of two phones | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| The door lets Caro in with a printed pass, and she does not count for the sponsor. Then it reads her phone, and the contract counts her | [`a3106587…`](https://stellar.expert/explorer/testnet/tx/a310658724dec69ae34321a0bc84ab4e97db95d6610f2bca417e8ca9de2437b1) |
| A sponsor puts in 5 USDC, with a key that our server never saw | [`643abb53…`](https://stellar.expert/explorer/testnet/tx/643abb53d52e5c5edce739f985b056e25095cc5f05f9c02eabd31e80dc02456e) |
| Our server says that somebody else came. The contract answers 102, a phone it does not know, and counts nobody. The explorer says Successful, because the contract did answer: the 102 is at the end of the call | [`62eeed48…`](https://stellar.expert/explorer/testnet/tx/62eeed484c0e2142898f180b556019c54e3bd77741805ae3219cf3356239b40d) |
| Ana was read at the door. A stranger sends her badge to the network, and it is hers | [`79a1303b…`](https://stellar.expert/explorer/testnet/tx/79a1303bb1ab9f8b2ee6aee3ed1aa463422dd7af024655b72375cfc178978083) |
| Beto has a ticket and stayed at home. He asks for his badge, and the contract refuses | [`4ff00cdd…`](https://stellar.expert/explorer/testnet/tx/4ff00cdd1321ace54434f4b5bad7a34482cf55e3405513501d4d806dbcafe279) |
| The sponsorship ends, and what is left goes back | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

The code on the network is the build that GitHub made from this repository, and signed: Stellar's own Lab marks all five contracts as a **Verified Build**. [The full evidence](docs/evidence.md) shows how to check it, and how to count the lunches with the Stellar CLI and without us.

| One of each, on testnet | In the Lab |
|---|---|
| `rumbo-pass` | [`CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR`](https://lab.stellar.org/r/testnet/contract/CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR) |
| `rumbo-gate` | [`CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6`](https://lab.stellar.org/r/testnet/contract/CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6) |
| `rumbo-pool` | [`CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B`](https://lab.stellar.org/r/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) |
| `rumbo-vote` | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://lab.stellar.org/r/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| `rumbo-badge` | [`CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M`](https://lab.stellar.org/r/testnet/contract/CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M) |

## How it works on Stellar

```mermaid
flowchart LR
  A["Attendee's phone<br/>its own key, a QR that changes"] -- scan --> V["Phone at the door<br/>decides alone, signs, keeps a queue"]
  V -- "when there is signal" --> S["Rumbo server<br/>pays every fee"]
  S -- "register, buy, check_in, redeem" --> P["rumbo-pass<br/>one per ticket type"]
  P -- "pays and splits" --> U["USDC (SAC)"]
  S -- "a proof, no name" --> W["rumbo-vote"]
  W -- "did they check in?" --> P
  B["rumbo-badge<br/>one per person who came"] -- "did they check in?" --> P
  S -- "readings with two signatures" --> G["rumbo-gate"]
  O["rumbo-pool<br/>the sponsor's USDC"] -- "how many came?" --> G
  O -- "pays per person" --> U
```

- **Five small contracts in Rust**, that cannot be upgraded. Each one has [its own page](contracts).
- **Names and emails never touch the chain**, not even as a hash.
- **Attendees never need XLM.** The server pays every fee, about 0.09 XLM per person on testnet, and 0.21 more if they take the badge. The badge in the evidence above cost 17.58, because it also paid to keep the code of the contract on the network for the next 120 days.
- **What the chain proves is "once", and who counted.** It does not prove by itself that someone was in the room: [who you still have to trust](docs/threat-model.md).

[The architecture](docs/architecture.md) links every claim to its file. [Counting at the door](docs/paper/rumbo.pdf) is the technical paper, in eight pages: what each phone signs, why the sponsor's money always adds up, and how many people a secret vote needs.

## Built during Full Orbit (Dec 14, 2026 to Jan 1, 2027)

Rumbo existed before this hackathon. This is what is new, and here is [every change since the last commit of 13 December](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| What | When | Where |
|---|---|---|
| **The sponsor pays from their own phone, with a key that our server never sees.** And a game where the sponsor is you | Dec 27 and 28 | [#260](https://github.com/nema1502/rumbo/pull/260) |
| **Each booth of a fair charges with its own QR, in test dollars.** People pay with one tap from their pass, and nobody sees who bought what | Dec 27 to 29 | [#330](https://github.com/nema1502/rumbo/pull/330) |
| **A badge, like a POAP, that comes from the door and not from a link.** And the lit pass in black, with other finishes and a person on it who goes with your name | Dec 28 | [#284](https://github.com/nema1502/rumbo/pull/284), [#302](https://github.com/nema1502/rumbo/pull/302) |
| Two contracts that count a person only if two phones signed, and pay the organizer for each one. And the door of the app, that uses them | Dec 27 | [#185](https://github.com/nema1502/rumbo/pull/185), [#190](https://github.com/nema1502/rumbo/pull/190) |
| A secret vote for the people who came in: circuit, contract and screens | Dec 26 and 27 | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |

[The other nineteen changes](docs/full-orbit.md), with their dates and pull requests.

**What existed before 14 December:** the `rumbo-pass` contract, whose code has not changed since, only its comments; sign-up, the pass with its rotating QR, the offline scanner, the panel, the sponsor report, the event templates, the import from Luma and Bevy, booths, teams, the raffle list, the live screen (the island on it is new), the certificates, the image to share on LinkedIn, the API and the MCP server, sign-in through Pollar, and the Solana edition. Guido wrote eight improvements on 3 December that were merged later, so they are from before too: seven of them [on the 26th](https://github.com/nema1502/rumbo/pull/161), and the table that hands out several things [on the 29th](https://github.com/nema1502/rumbo/pull/106), with fixes from the 27th and 28th.

## What works and what does not

**Rumbo has not run a live event yet, and has no customers.** It runs on testnet only, with test money and no external audit.

**Works:** everything in [What it does](#what-it-does), and also the API, the MCP server, booths, teams and the raffle list. But you have to know:

- **Keys.** Our server holds the door key. In the sample event, and in an event where you do not invite the sponsor, it also keeps the sponsor's test account. When you invite them, their key lives in one browser, without a copy, and we do not check who opened the link.
- **The count.** Only people who open their pass on their own phone count for the sponsor: with an imported guest list, that can be few. And the sponsor can pay for fewer people than came, by not authorizing a phone.
- **The vote.** With few voters it can be guessed, so the app asks for ten at least. Our server sends the votes and can close a vote early, and nobody outside the team has contributed to its proving key yet: [all its limits](contracts/rumbo-vote/README.md#what-it-does-not-guarantee).
- **Booths.** They charge test dollars only. Our server keeps their accounts, and the ones that people buy with: a booth cannot take its money out yet, and there are no refunds.
- **Without signal.** Two phones that cannot talk to each other can both say yes to the same person. When the signal is back, the contract refuses the second and the panel lists it. [How they could tell each other](https://github.com/nema1502/rumbo/issues/349).
- **Real phones.** Offline scanning was tested on [one Android phone](https://github.com/nema1502/rumbo/issues/165), and the sponsor's game ran from start to end on [a cheap one, with 2 GB of memory](https://github.com/nema1502/rumbo/issues/165#issuecomment-8221991544). On an iPhone, only in Apple's simulator, which has no camera. The rest was tried in Chrome, at the size of a phone.
- **Google sign-in** depends on [Pollar](https://pollar.xyz).

**Missing:** the email with the pass (it is built and switched off: today the pass goes out on WhatsApp, or as a link), a sponsor who signs with a wallet they already have, a door key that the organizer holds, refunds, payment in local currency, and mainnet.

[The full list](docs/status.md), piece by piece, and the [threat model](docs/threat-model.md).

## Find your way around

| Folder | What is there |
|---|---|
| [`contracts`](contracts) | The five contracts, in Rust, each one with its page |
| [`circuits/vote`](circuits/vote/README.md) | The circuit of the secret vote |
| [`app`](app/README.md) | The app, in Next.js and TypeScript, with a map of the code |
| [`site`](site) | The landing page |
| [`docs`](docs) | The rest, with a [guide for organizers](docs/guia/organize.md), [two animations](docs/animations) and the [Solana edition](docs/solana.md) (in Spanish), on devnet, made in November |

`pnpm test` runs over 2,500 tests without a network, `pnpm test:pg` the same ones on Postgres, and `cargo test --workspace` the 110 of the contracts. [CI](.github/workflows/ci.yml) runs the first two on every pull request, and [the last one](.github/workflows/contracts.yml) when a contract changes, without secrets.

## Use it at your next event

If you run a meetup, a workshop or a hackathon and want to try Rumbo, [open an issue](https://github.com/nema1502/rumbo/issues/new) and tell us what kind of event it is, how many people come, and what part of the day hurts the most. You can keep the invitation page that you already use.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [Moisés Reyes](https://github.com/muimui69) works on the backend.

To help with code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem in private, see [SECURITY.md](SECURITY.md).

[MIT](LICENSE), with one exception: the voting proof is made by [snarkjs](https://github.com/iden3/snarkjs), which is GPL-3.0. It runs in its own Web Worker, and that worker bundle is distributed under GPL-3.0. Its source is in [`app/src/lib/voto`](app/src/lib/voto).
