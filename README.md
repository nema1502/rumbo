<div align="center">

# Rumbo

### Build your event like a game. Rumbo runs the day.

One scan at the door opens the lunch, the T-shirt and a secret vote, and the sponsor pays for each person who came.<br>
For community events, on Stellar. Free to attend. It keeps working when the venue Wi-Fi drops.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clean clone on Linux, macOS and Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Built on Stellar](https://img.shields.io/badge/built%20on-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Try it in two minutes](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en)** | [Watch it](https://rumbo-eventos.vercel.app/assets/mvp-en.mp4) | [How to run](#how-to-run) | [Evidence](docs/evidence.md) | [For judges](docs/for-judges.md) | [Español](README.es.md)

<img src="docs/img/event-day-en.webp" alt="Four phone screens: the event page with free registration, the attendee's pass with its QR code, the scanner in green saying Checked in, and the scanner in yellow saying Already redeemed" width="100%">

</div>

## Try it in two minutes

**[Open the sample event](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en).** No wallet and nothing to install. The page takes you through both sides:

1. **Sign up** with an invented name. The door code of this event is public, so anyone can read the names.
2. **Be the volunteer.** Open the door in another tab and read your own pass. You get in once: the second time, it says that you are already in.
3. **See what the sponsor just paid.** Your visit released 1 test USDC to the organizer, out of a contract that anyone can read.
4. **Take your T-shirt**, once. **Vote** in secret. **Open the report** that the sponsor gets, with numbers and no names.

To make it easy, in this event any phone that opens the door can count people, and the sponsor is a test account that our server keeps. So it shows how it works, not the full guarantee. That one is [`pnpm presence`](docs/presence.md), where each side keeps its own keys.

## The problem

Inviting people is easy: there are good tools for that. The rest of the day still runs on paper and a spreadsheet, and a week later the sponsor gets a number that someone remembers.

**We know it from the inside.** One of us has hosted, alone or with others, [18 community events](https://luma.com/user/usr-SGB2SamT5N12kpW) in Santa Cruz, La Paz and El Alto since October 2025. At the workshop of 22 August, 49 guests were confirmed and 35 were checked in. [We replayed that Saturday on Rumbo](docs/replay.md), with its real minutes and invented names: a sponsor who pays per person pays for 35, and the money of the other 14 goes back.

**Others have said it in public.** None of them uses Rumbo:

- "The single most important thing is to keep an accurate count for lunch, and as part of check in we struggled with that." [Andy Warren](https://www.sqlservercentral.com/blogs/notes-on-went-well-what-we-could-have-done-better-from-sqlsaturday-8), organizer of SQLSaturday in Orlando, 2008.
- "The official number was short." [Sebastián Acuña](https://builder.aws.com/content/3GxyEFDs4y78GsXjcCiNTLtXnrd/todo-el-evento-en-un-solo-lugar-como-construi-la-plataforma-del-aws-student-community-day-colombia-2026), AWS Student Community Day Colombia, 2026. The volunteers could not be at the door all the time (our translation). He built [his own open source platform](https://github.com/heysebitas/aws-community-day-kit) for that event.

Rumbo is for **people who run free community events of about 30 to 500 people with a sponsor**: meetups, hackathons, university clubs, Stellar chapters.

**For some programs, the headcount already matters for money.** Stellar's ambassador program counts an event only with [at least twenty verified attendees](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). MLH pays Hacktoberfest Hack Days back [up to a rate for each person checked in](https://hacktoberfest-handbook.mlh.com/reimbursements), on its own platform. A [Microsoft offer for user groups](https://plainsightevents.com/microsoft) covers food at 15 dollars per person who came, and asks for the number and a photo. None of them uses Rumbo. **That a sponsor would pay per person with this is still a guess**, and it is the next thing we want to test.

## What it does

- **Builds your event like a game, not a form.** Tap "Hackathon" and an island appears, with its door, its food, its vote and its sponsor already in place. Change what you want by tapping, and publish.
- **Signs people up for free** on its own page, or brings the guest list you already have, from Luma or Bevy. Nobody needs a wallet.
- **Runs the door and every table from the volunteers' own phones**, with a QR that changes every 20 seconds. Offline too: it syncs later.
- **Hands out each thing once:** lunch, coffee, a T-shirt. A contract refuses the second one, whoever sends it.
- **Lets the people who came vote in secret**, once, with a proof made on their own phone.
- **Makes the sponsor pay per person who came.** Their USDC waits in a contract, and what is left goes back.
- **Shows the day as it happens.** On the wall, each person who checks in crosses the bridge to the island. When it is over, the whole day plays again in a minute.
- **Gives the sponsor a report** with numbers and no names, that anyone can count again on Stellar.

<p align="center">
  <img src="docs/img/organizer-panel-en.webp" alt="The organizer's panel: 12 passes, 10 checked in, the comparison with the contracts, and how much of each benefit was handed out" width="49%">
  <img src="docs/img/sponsor-report-en.webp" alt="The sponsor report: snacks redeemed, passes issued, people checked in and redemptions by benefit, without any names" width="49%">
</p>

## What is new, and what is not

**New on Stellar, as far as we could find, and built in this hackathon:**

- **The door is the voter list.** Nobody writes it. Our contract [`rumbo-vote`](contracts/rumbo-vote/README.md) asks [`rumbo-pass`](contracts/rumbo-pass/README.md) if you checked in, and refuses you if you did not. The vote does not say whose it is.
- **The sponsor pays for the people who came, and can authorize the phone that counts them.** A person counts only when [two phones signed](docs/presence.md), theirs and the one that read them. Both can do it without a connection.

**Not new.** If one of these is all you need, use it:

- [pretix](https://pretix.eu/about/en/features/checkin) scans the door, the meals and the merch, each ticket once per list, offline too. [Luma](https://help.luma.com/p/check-in) scans the door fast.
- [Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) gives stamps for check-ins, booths and workshops. It reports more than 2,000 scans at Meridian 2025. We have not run a real event yet.
- [Fewticket](https://communityfund.stellar.org/submissions/recV2lnVEljSRjLjo) sells tickets, has its own door scanner, and was funded by the Stellar Community Fund to charge in USDC on Stellar. If you sell tickets at volume, it is far ahead of us.
- [ShowUp](https://github.com/Don-Vicks/showup) paid a host per guest out of a sponsor's deposit in November 2026, on NEAR testnet, and its receipt says why each guest counted or not. There, the host registers the key of the door.
- [Inowo](https://github.com/inowo-labs/inowo-Contract) holds sponsorships in a contract on Stellar testnet, and shows what the money was spent on. Ours does not.
- [OneOfUs](https://weijiek.medium.com/private-voting-and-whistleblowing-in-ethereum-using-semaphore-449b376808e) and [Zupoll](https://github.com/efdevcon/DIPs/blob/master/DIPs/DIP-31.md) held secret votes for the people at an event. On Stellar, [Booth](https://github.com/stetang98/booth) freezes the voter list before voting opens, and [ShadowKit](https://github.com/Batuhan4/shadowKit) hides the count until it closes. Ours does neither yet.

**What Rumbo adds is the join.** The record that lets you take the lunch once is the same one that decides if you can vote and if the sponsor pays, and anyone can count it.

## How to run

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No wallet, no keys, no Rust.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install && pnpm demo
```

It takes a minute or two. It creates test accounts, contracts and a sample event of your own on testnet, and prints the links to open. If port 3000 is taken: `pnpm demo --port 3001`.

Then check what we say. Each command runs against Stellar testnet, prints its transactions, and exits with an error if anything is off:

| Command | What it shows | Takes |
|---|---|---|
| `pnpm verify` | The whole journey: sign-up, paid ticket, door, lunch, and every repeat refused. At the end, the panel and the contracts have to say the same | 2 min 30 s |
| `pnpm door` | The sponsor pays per person at the door of the app. Eight attempts to cheat | 2 min 30 s |
| `pnpm replay` | A real workshop, again: 49 confirmed, 35 checked in, and 35 USDC paid. Invented names | 5 min |
| `pnpm presence` | The same, with nobody to trust: each side keeps its own keys. Six attempts to cheat, sent for real and refused by the contract | 3 min |
| `pnpm vote` | The secret vote, with five attempts to cheat | 1 min 30 s |
| `pnpm race` | Two tables, the same person, the same instant: the contract accepts one | 30 s |
| `pnpm crowd` | Twenty people sign up at the same moment, and one phone reads them all at the door | 1 min |

GitHub runs all of them on a [clean Linux, macOS and Windows machine](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), whenever the demo changes and once a day.

## Evidence on testnet

| What happened | Transaction |
|---|---|
| A paid ticket: 9.75 USDC to the organizer and 0.25 to Rumbo, at once | [`58ed1aba…`](https://stellar.expert/explorer/testnet/tx/58ed1aba01462b39c0676edaf7da992be6cedee89582d419c8f432266cd4e217) |
| Two tables redeem the same lunch at the same instant: one accepted, | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) |
| and the other refused by the contract, in the same ledger | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2) |
| A secret vote, that does not say whose it is | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| A sponsor's pool: three people counted, each with the signatures of two phones | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| That pool ends, and what is left goes back to the sponsor | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

The code on the network is the build that GitHub made from this repository, and signed. [**The full evidence**](docs/evidence.md) has every contract and transaction, how to check that signature, and how to count the lunches with the Stellar CLI and without us.

## Built during Full Orbit (Dec 14 to 29, 2026)

Rumbo existed before this hackathon. This is what is new, and here is [every change since the last commit of 13 December](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| What | When | Where |
|---|---|---|
| Your event is an island: build it by tapping, watch it live, and play the day again | Dec 27 and 28 | [[ISLA]] |
| The secret vote: circuit, contract and screens | Dec 26 and 27 | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |
| Presence signed by two phones and the pool that pays for it: two contracts, and the door of the app | Dec 27 | [#185](https://github.com/nema1502/rumbo/pull/185), [#190](https://github.com/nema1502/rumbo/pull/190) |
| One website, one sign-in, and a sample event that you can play in two minutes | Dec 26 and 27 | [#173](https://github.com/nema1502/rumbo/pull/173), [#200](https://github.com/nema1502/rumbo/pull/200) |
| A link for the sponsor to open the report, and a panel session that no longer carries the key | Dec 27 | [#179](https://github.com/nema1502/rumbo/pull/179), [#180](https://github.com/nema1502/rumbo/pull/180) |
| Circle's testnet USDC, bought on Stellar's own exchange, and contracts that GitHub builds and signs | Dec 18 and 26 | [#120](https://github.com/nema1502/rumbo/pull/120), [#174](https://github.com/nema1502/rumbo/pull/174) |
| A real workshop of 22 August, replayed minute by minute | Dec 27 | [#197](https://github.com/nema1502/rumbo/pull/197), [#199](https://github.com/nema1502/rumbo/pull/199) |
| Eight accounts that take turns, so that a crowd does not wait in one line, at sign-up or at the door | Dec 27 | [#186](https://github.com/nema1502/rumbo/pull/186), [#189](https://github.com/nema1502/rumbo/pull/189) |
| Rumbo installs on the phone, like an app | Dec 27 | [#195](https://github.com/nema1502/rumbo/pull/195) |
| Edit a published event, revoke a pass, and open the pass without signal | Dec 18 | [#121](https://github.com/nema1502/rumbo/pull/121), [#124](https://github.com/nema1502/rumbo/pull/124) |
| One visual system, for phones, dark mode and print | Dec 18 | [#122](https://github.com/nema1502/rumbo/pull/122), [#123](https://github.com/nema1502/rumbo/pull/123) |
| One command to run it, six to check it, and GitHub doing both on three systems | Dec 26 and 27 | [#158](https://github.com/nema1502/rumbo/pull/158), [#171](https://github.com/nema1502/rumbo/pull/171), [#183](https://github.com/nema1502/rumbo/pull/183) |

**What existed before 14 December:** the `rumbo-pass` contract, whose source has not changed since; sign-up, the pass with its rotating QR, the offline scanner, the panel, the sponsor report, the Luma import, booths, teams, the raffle list, the API and the MCP server, sign-in through Pollar, and the Solana edition. Seven improvements that Guido wrote between 3 and 6 December were merged on the 26th ([#161](https://github.com/nema1502/rumbo/pull/161)): they are from before too.

## What works and what does not

**Rumbo has not run a live event yet, and has no customers.** It runs on testnet only, with test money and no external audit.

- **Works:** everything in the list above, and also the API, the MCP server, booths, teams and the raffle list.
- **Works, but you have to know:** our server holds the door key and, in the app, the sponsor's test account. With few voters, a secret vote can be guessed. Offline scanning was tested in Chrome, not yet on many real phones at a real venue. Sign-in with Google depends on [Pollar](https://pollar.xyz).
- **Missing:** the email with the pass, a sponsor who signs with their own wallet, a door key that the organizer holds, refunds, payment in local currency, and mainnet.

[**The full list**](docs/status.md), piece by piece, and the [threat model](docs/threat-model.md).

## How it works on Stellar

```mermaid
flowchart LR
  A["Attendee's phone<br/>its own key, a QR that changes"] -- scan --> V["Phone at the door<br/>decides alone, signs, keeps a queue"]
  V -- "when there is signal" --> S["Rumbo server<br/>pays every fee"]
  S -- "register, buy, check_in, redeem" --> P["rumbo-pass<br/>one per ticket type"]
  P -- "pays and splits" --> U["USDC (SAC)"]
  S -- "a proof, no name" --> W["rumbo-vote"]
  W -- "did they check in?" --> P
  S -- "readings with two signatures" --> G["rumbo-gate"]
  O["rumbo-pool<br/>the sponsor's USDC"] -- "how many came?" --> G
  O -- "pays per person" --> U
```

- **Four small contracts in Rust**, that cannot be upgraded. Each one has [its own page](contracts).
- **Names and emails never touch the chain**, not even as a hash. The contracts see one account per person.
- **Attendees never need XLM.** The server pays every fee, about 0.05 XLM per person on testnet.
- **What the chain proves is "once", and who counted.** It does not prove by itself that someone was in the room: [who you still have to trust](docs/threat-model.md).

[**The architecture**](docs/architecture.md) links every claim to its file.

## Also on Solana

There is a Solana edition, on devnet, made in November with Solana's native programs and no program of its own. It is a separate deployment, chosen with `RUMBO_CHAIN=solana`, and it does not have the vote or the sponsor's pool. [Details](docs/solana.md), in Spanish.

## Find your way around

| Folder | What is there |
|---|---|
| [`contracts`](contracts) | The four contracts and their tests, and [`circuits/vote`](circuits/vote/README.md), the circuit of the vote |
| [`app`](app/README.md) | The app, in Next.js and TypeScript, with a map of the code |
| [`site`](site) | The landing page, that the app serves at `/` |
| [`docs`](docs) | [Architecture](docs/architecture.md), [threat model](docs/threat-model.md), [presence](docs/presence.md), [evidence](docs/evidence.md) and the [guide for organizers](docs/guia/organize.md) |

`pnpm test` runs over 900 tests without a network, `pnpm test:pg` the same ones on Postgres, and `cargo test --workspace` the ones of the contracts. [CI](.github/workflows/ci.yml) runs them on every pull request, without secrets.

## Use it at your next event

If you run a meetup, a workshop or a hackathon and want to try Rumbo, [open an issue](https://github.com/nema1502/rumbo/issues/new) and tell us what kind of event it is, roughly how many people, and what part of the day hurts the most. You can keep the invitation page that you already use.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [Moisés Reyes](https://github.com/muimui69) works on the backend.

To help with code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem in private, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE), with one exception: the voting proof is made by [snarkjs](https://github.com/iden3/snarkjs), which is GPL-3.0. It runs in its own Web Worker, and that worker bundle is distributed under GPL-3.0. Its source is in [`app/src/lib/voto`](app/src/lib/voto).
