<div align="center">

# Rumbo

### Keep Luma for the invitation. Rumbo runs the day.

One scan at the door opens the lunch, the T-shirt and a secret vote, and leaves a count the sponsor can check. For community events, on Stellar.<br>
Free to attend. Built to keep working when the venue Wi-Fi drops.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clean clone on Linux, macOS and Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Built on Stellar](https://img.shields.io/badge/built%20on-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![Network: testnet](https://img.shields.io/badge/network-testnet-69788b?style=flat-square)](#evidence-on-testnet)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Try it now](#try-it-now)** | [Watch it in 90 seconds](https://rumbo-eventos.vercel.app/assets/mvp-en.mp4) | [Run it](#how-to-run) | [Verify it](#verify-it-yourself) | [Evidence](#evidence-on-testnet) | [New in Full Orbit](#built-during-full-orbit-dec-14-to-29-2026) | [What works and what does not](#what-works-and-what-does-not) | [Architecture](docs/architecture.md) | [Español](README.es.md)

<img src="docs/img/event-day-en.webp" alt="Four phone screens: the pass with its QR code, the door in green saying Checked in and Counts for the sponsor, the lunch table in yellow saying Already redeemed, and the sponsorship page with 24 of 40 people counted and 24 test USDC paid to the organizer" width="100%">

</div>

## Try it now

**[rumbo-eventos.vercel.app](https://rumbo-eventos.vercel.app)**, on the Stellar testnet. No wallet and nothing to install. In five to eight minutes you play both sides of a [sample event](https://rumbo-eventos.vercel.app/e/hackaton-comunidad?lang=en), open until 31 January:

1. **Register** with an invented name and an `@example.com` address: the door code is public here, so anyone can read the names in this event. It takes about 15 seconds. Press **See my pass** and then **Copy the code**.
2. **Be the volunteer at the door.** In another tab, open the [scanner](https://rumbo-eventos.vercel.app/scan?lang=en) with the code `VLDM-CIXS-J7AV`, choose to type the code, paste it and press **Check**. Try it again: already in.
3. **Hand out the T-shirt.** Close the station and open the T-shirt stand with `5VRF-TQTO-CBIO`. Copy your code again, because it changes every 20 seconds. The second time the scanner refuses it on the spot, and if another table sends it anyway, [the contract does](#evidence-on-testnet). (The lunch table is `Q5IU-XJPX-EI3D`, for the paid ticket.)
4. **Vote in secret**, now that you are in: go back to your pass, press **Sign me up**, wait two to four minutes or press **Vote now anyway**, and vote. [This page](https://rumbo-eventos.vercel.app/votacion/c088025f-8254-4ae7-aecc-bee9894bb128?lang=en) counts the votes. Yours carries no name and no pass, but with this few voters the order in which people join can still give one away ([why](contracts/rumbo-vote/README.md#what-it-does-not-guarantee)). Two of the people on the list are samples, so that you do not have to wait for others.
5. **Open what the sponsor gets.** [This report](https://rumbo-eventos.vercel.app/informe/IPmRW6dRkaGp74nTrFREmQ?lang=en) already counts your check-in and your T-shirt. It has numbers and no names, and **How to check it** takes you to the contracts it comes from. There is also [a sponsorship that paid per person](https://rumbo-eventos.vercel.app/pozo/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B/1?lang=en): 50 test USDC went in, 15 were paid, and 35 went back. That one is a sample run: a script played the three people and their phones.

These codes are public on purpose, only for this event. Prefer your own copy? [One command](#how-to-run).

## What is new, and what is not

**New on Stellar, as far as we could find, and built in this hackathon:**

- **The door is the voter list.** Our contract [`rumbo-vote`](contracts/rumbo-vote/README.md) asks [`rumbo-pass`](contracts/rumbo-pass/README.md) if you checked in, and refuses you if you did not. You join with your account and you vote without it, with a zero-knowledge proof made on your own phone.
- **The sponsor pays for the people who came, and can authorize the phone that counts them.** A contract holds the sponsor's USDC and releases it for each person whose presence two phones signed: theirs, and the one that read them. What is left goes back. [One command](docs/presence.md) shows it on testnet, with six attempts to cheat, all refused. The app does it at its own door too, for now with a test account as the sponsor.

**Not new:**

- **Scanning the door, the meals and the merch.** [pretix](https://pretix.eu/about/en/features/checkin) does all three, each ticket once per list, offline too. It also exports every scan and [gives exhibitors their own scanner](https://pretix.eu/about/en/lead). [Luma](https://help.luma.com/p/check-in) scans the door fast and [records who let each guest in](https://help.luma.com/p/audit-logs-and-activity-tracking). If that is all you need, use them.
- **Attendance on Stellar.** [Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) gives stamps for check-ins, booths, workshops and talks. It reports more than 2,000 scans at Meridian 2025, where people exchanged stamps for merchandise. We have not run a real event yet.
- **Paying the organizer for each person who came.** [ShowUp](https://github.com/Don-Vicks/showup) did it on NEAR testnet in November 2026. A sponsor deposits, each guest signs at the door, and what is left goes back. Its signed check-in already works in its web app, and [its receipt](https://showup-lake.vercel.app/e/4/receipt) says why each guest counted or not. Ours runs from a command and at the app's door, where for now the sponsor is a test account that we keep.
- **Holding a sponsor's money in a contract.** [Inowo](https://github.com/inowo-labs/inowo-Contract) does it on Stellar testnet, against a budget published before anyone pays. It shows what the money was spent on. Ours does not.
- **Secret votes for the people at an event.** [OneOfUs](https://weijiek.medium.com/private-voting-and-whistleblowing-in-ethereum-using-semaphore-449b376808e) tried it at a Devcon 5 workshop, and [Zupoll](https://github.com/efdevcon/DIPs/blob/master/DIPs/DIP-31.md) ran referendums at Zuzalu that regularly drew more than 30 percent of the residents. On Stellar, [Booth](https://github.com/stetang98/booth) freezes the voter list before voting opens, and [ShadowKit](https://github.com/Batuhan4/shadowKit) hides the count until it closes. Ours does neither yet.

**What Rumbo adds is the join.** The record on Stellar that lets you take the lunch and the T-shirt once is the same one that decides if you can vote, and anyone can count it. And in the contracts that pay per person, the sponsor can authorize the phone that confirms each visit. In ShowUp, the host registers that key.

**The details, in eight pages:** [the paper](docs/paper/rumbo.pdf) has what each phone signs, why the money always adds up, how many people a secret vote needs, and what none of it proves. [Two animations](docs/animations/README.md) show it in half a minute each.

## The problem

The invitation is solved: Luma does it well, and it scans the door too. At the community events we know, the rest of the day still runs on paper and a spreadsheet. Lunch vouchers are paper, T-shirts are a column that somebody ticks by hand, and nobody knows who ate twice. A week later the sponsor gets a number that someone remembers.

Rumbo is for **the people who run free community events of about 50 to 500 people with a sponsor**: meetups, hackathons, university clubs, women-in-tech days, Stellar chapters.

**For some programs, the headcount already matters for money.** Stellar's ambassador program counts an event toward a chapter's goals only with [at least twenty verified attendees](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting), and it [may take funding back](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/budget-setting-and-review) if the report is incomplete. MLH pays Hacktoberfest Hack Days back [for what they spent](https://hacktoberfest-handbook.mlh.com/reimbursements), up to a country rate times the people checked in at the venue, for at most fifty people. A [Microsoft offer for user groups](https://plainsightevents.com/microsoft) covers food at 15 dollars per person who came, up to 750 per meeting, and asks for the number and a photo.

**That is what we can show. The rest is a guess.** None of these programs uses Rumbo, and MLH only accepts check-ins from its own platform. We do not know if the others would accept our count, or if a sponsor would deposit money before the event to pay per person. No sponsor has tried it. That is the next thing to test.

## What it does

- **Brings your guests from Luma**, from the CSV that Luma exports, or takes sign-ups on its own page. Each guest gets a personal link, which today you download and send yourself. Whoever comes only with the QR that Luma sent them is found by name at the door. Signing up is free, and nobody needs a wallet or any money to attend.
- **Gives each person a pass** with a QR that changes every 20 seconds, so an old screenshot does not get in.
- **Runs the door and every table from the volunteers' own phones.** Green, already used, or not valid. It keeps working offline and syncs later.
- **Hands out each thing once:** lunch, coffee, a T-shirt, a prize.
- **Sells an optional paid ticket** in USDC. The organizer's share and the 2.5 percent fee are split in the same transaction.
- **Lets the people who came vote, in secret.** Only someone who went through the door can vote, once, and the vote carries no name and no pass. The proof is made on their own phone and a contract checks it. Good for the audience award of a hackathon.
- **Shows the organizer the day live**, and gives the sponsor a link to a report with numbers and no names.

<p align="center">
  <img src="docs/img/organizer-panel-en.webp" alt="The organizer's panel: 12 passes, 10 checked in, the comparison with the contracts, and how much of each benefit was handed out" width="49%">
  <img src="docs/img/sponsor-report-en.webp" alt="The sponsor report: snacks redeemed, passes issued, people checked in and redemptions by benefit, without any names" width="49%">
</p>

<p align="center"><sub>Real screens of the app on testnet, with sample people.</sub></p>

**Who pays.** Nobody yet. Free events will use it for free. The first thing we will test is whether the sponsor, or the program behind the event, pays for a count they can check.

**Why Stellar, and not only a database.** A database can refuse a second lunch too. What it cannot do is show the sponsor that nobody changed the count afterwards. Whoever holds the door key can still record something that did not happen, but nobody can quietly edit what was recorded. For a sponsor who wants more than that, [the second signature](docs/presence.md) is their own.

- The contract refuses the second pass, the second check-in and the second redemption, whoever sends them. [`pnpm race`](#verify-it-yourself) shows it with two tables at the same instant.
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
pnpm race       # two tables, the same person, the same instant: half a minute
pnpm vote       # the secret vote, with five attempts to cheat: a minute and a half
pnpm presence   # a sponsor pays per person who came, with six attempts to cheat: three minutes
pnpm door       # the same at the app's door, from publishing the event to the payment: two and a half minutes
pnpm crowd      # twenty people sign up at the same moment: under a minute
```

None of them needs a key. GitHub runs all of this on a [clean Linux, macOS and Windows machine](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), whenever the demo changes and once a day. `pnpm verify` drives the whole journey against testnet in **about two and a half minutes**: 97 checks (100 if it has to start the app itself) and 11 transactions, each one printed with its link to stellar.expert. Two people register and two pay. The door and the lunch table scan them, repeats are refused, and at the end the panel, the report and the contracts have to say the same.

**A sponsor pays for each person who came.** `pnpm presence` deposits 50 test USDC. For each of three people, their phone and the sponsor's both sign without a connection (in this command the phones are keys inside the script). The contract pays the organizer 15, and the other 35 go back to the sponsor. Six attempts to cheat are really sent, and refused: the server that invents a visit, the organizer who invents a person, the same reading twice, and three more. `pnpm door` does it through the app: three people get in, the two who showed their phone count, and the pool pays for them. There, the sponsor is a test account that our server keeps. To walk through that door yourself, run `pnpm demo:sponsor` with `pnpm demo` running. [How it works, a run with its links, and its limits](docs/presence.md).

They all exit with an error if anything fails. The output of our last `pnpm verify` is in [`app/demo/e2e-testnet.txt`](app/demo/e2e-testnet.txt).

## Evidence on testnet

All of it is from the early hours of 27 December 2026 in Bolivia. The first six are from that `pnpm verify` run (04:40 UTC), the vote is from the sample vote, and the pool is the one we published:

| Step | Contract call | Transaction |
|---|---|---|
| Free registration | `register` | [`d31e2799…`](https://stellar.expert/explorer/testnet/tx/d31e2799db29760c3e3c7fb0de58fbf3521abe7ea4fb71d08aea1b07effdcb58) |
| Free registration, signed by the attendee's own key | `register` | [`13b6e9f5…`](https://stellar.expert/explorer/testnet/tx/13b6e9f5bd2076e3d3f19cb8e12404c28851d3e357fb55eabff3ffdb57e24a06) |
| The buyer turns test XLM into 20 USDC on Stellar's own exchange | path payment | [`117c490c…`](https://stellar.expert/explorer/testnet/tx/117c490c7fa07f9a9342ea0d93f70cce2408c96a1aa13b25cabb280b62d4730f) |
| Paid ticket: 9.75 USDC to the organizer and 0.25 to Rumbo, at once | `buy` | [`58ed1aba…`](https://stellar.expert/explorer/testnet/tx/58ed1aba01462b39c0676edaf7da992be6cedee89582d419c8f432266cd4e217) |
| Check-in, signed by the door | `check_in` | [`d387230b…`](https://stellar.expert/explorer/testnet/tx/d387230b2559f284d1b9d1eee12ded6569ace7cc40a9aeb0cad9a192417e6bbf) |
| Lunch, signed by the door | `redeem` | [`dc51bad5…`](https://stellar.expert/explorer/testnet/tx/dc51bad5b802347c8918c3022c343d7f0bfcbdcdc91766f6d1545e64e794b3f9) |
| A secret vote: the transaction does not say who voted | `vote` | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| A sponsor's pool: three people counted in one transaction, each with the signatures of two phones | `record_many` | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| That pool ends, and the 35 USDC left go back to the sponsor | `cancel` | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

**And the one that matters: two tables, the same person, the same instant.** `pnpm race` goes around our server. Each table sends with its own account, the network simulates both transactions as valid, and they go out at once. The contract accepted one and refused the other, in the same ledger:

| Call | Accepted | Refused |
|---|---|---|
| `check_in` | [`8a1d5bdc…`](https://stellar.expert/explorer/testnet/tx/8a1d5bdcc52902e658f1d1b4c876d65b83040eb825a279a0980a599b12abb361) | [`bd7ace47…`](https://stellar.expert/explorer/testnet/tx/bd7ace47531a468b4994a546cce72fb3b30a31d6c977587f1ac6e6faeb14f078), `AlreadyCheckedIn` (#4) |
| `redeem` | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2), `AlreadyRedeemed` (#6) |

| Contract | Address |
|---|---|
| `rumbo-pass`, free ticket of that run | [`CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC`](https://stellar.expert/explorer/testnet/contract/CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC) |
| `rumbo-pass`, paid ticket of that run | [`CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2`](https://stellar.expert/explorer/testnet/contract/CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2) |
| `rumbo-pass`, the two tables at once | [`CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG`](https://stellar.expert/explorer/testnet/contract/CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG) |
| `rumbo-pass`, the sample deployment with the Stellar CLI only | [`CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S`](https://stellar.expert/explorer/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) |
| `rumbo-vote`, the sample vote, left open | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://stellar.expert/explorer/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| `rumbo-pool`, the one we published | [`CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B`](https://stellar.expert/explorer/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) |
| `rumbo-gate`, the door of its sample event | [`CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP`](https://stellar.expert/explorer/testnet/contract/CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP) |
| USDC, the one Circle issues on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

**The code on the network is the code in this repository, and you do not have to believe us.** GitHub compiled it from `main`, in [this public run](https://github.com/nema1502/rumbo/actions/runs/52035919111), and signed the result. We deployed those exact bytes. To check it:

```bash
stellar contract fetch --network testnet --id CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S --out-file rumbo_pass.wasm
gh attestation verify rumbo_pass.wasm -R nema1502/rumbo
```

It works the same for every Rumbo contract in the table above, the vote, the pool and the gate included: change the address.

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
| A link of their own for the sponsor to open the report, and one command that sends the same lunch from two tables at the same instant | Dec 27 | [#179](https://github.com/nema1502/rumbo/pull/179) |
| The panel's session no longer carries the organizer's key, and the key is stored encrypted | Dec 27 | [#180](https://github.com/nema1502/rumbo/pull/180) |
| Presence signed by two phones, and a pool that pays the organizer per person and returns the rest: two contracts, a public page and one command | Dec 27 | [#185](https://github.com/nema1502/rumbo/pull/185) |
| The same at the door of the app: the pool opened from the panel, the two phones signing without a connection, and the pass that says the visit counted | Dec 27 | [#184](https://github.com/nema1502/rumbo/issues/184) |
| Eight accounts that take turns, so that people who sign up for free at the same moment do not wait in one line: eight people in 10 seconds instead of 44 | Dec 27 | [#186](https://github.com/nema1502/rumbo/pull/186) |

**What existed before 14 December:** the `rumbo-pass` contract, whose source has not changed since; sign-up, the pass with its rotating QR, the offline scanner, the panel, the sponsor report, the Luma import, booths, teams, the raffle list, the API and the MCP server, sign-in through Pollar, and the Solana edition. Seven improvements that Guido wrote between 3 and 6 December were merged on the 26th ([#161](https://github.com/nema1502/rumbo/pull/161)): they are from before too.

## What works and what does not

**Rumbo has not run a live event yet, and has no customers.** Everything is on testnet, with test money.

| Piece | State | Good to know |
|---|---|---|
| Free sign-up, pass, door, tables, repeats refused by the contract | **Works** | `pnpm verify` checks it |
| Panel, comparison with the chain, sponsor report, CSV, Luma and Bevy import, booths, teams, raffle list, API, MCP server | **Works** | The raffle list is frozen and hashed, but Rumbo does not draw the winner |
| Offline scanning, and the pass without signal | **Works, tested in Chromium** | Still to be tried on many real phones, at a real venue |
| Secret vote for the people who checked in | **Works on testnet** | `pnpm vote` runs it whole. With few voters a vote can be guessed. Votes go out through our server. The phone reads the list from the network, and looks for its vote there before saying it counts, but it has to trust the page we serve. Whoever runs the door decides who gets in. To invent votes, somebody would need the randomness that Rumbo threw away and also that of a GitHub machine. The [limits](contracts/rumbo-vote/README.md#what-it-does-not-guarantee) are written down |
| Pool that pays per person who came | **Works on testnet, also at the app's door** | In the app, the sponsor is a test account that our server keeps: they cannot use their own wallet yet, so you still have to trust us and the organizer. `pnpm presence` shows the full guarantee. It is off unless the server turns it on. No sponsor has used it: that they want it is a hypothesis |
| Paid ticket, split in one transaction | **Test money only** | It charges in the USDC that Circle issues on testnet. New accounts buy it with their test XLM, so there is no faucet to ask |
| Accounts for people who bring none | **Test only** | Our server creates them and keeps the key. It is not how mainnet will work ([#61](https://github.com/nema1502/rumbo/issues/61)) |
| Renewing contract data before it expires | **Test only** | A script, run by hand. Tested against a simulated network |
| Sign-in with Google or email, with an account that is yours | **Depends on [Pollar](https://pollar.xyz)** | Off by default. `pnpm verify` runs that path with a local key instead of the wallet |
| Free ticket without signing in, on a server that has sign-in | **Off by default** | Nothing proves the email is theirs: whoever types yours first holds the same pass you will find in your account. That is why `RUMBO_GUEST_SIGNUP` comes off |
| More than one transaction at a time | **Works on testnet** | The server sends through eight accounts that take turns. On 27 December, eight people who signed up for free at the same moment were done in 10 seconds, and twenty in 20. With one account it was 44 and 105. After the first eight, people still wait their turn, about five seconds per group. Paid tickets still go one by one: eight at once took 49 seconds, because getting each account its test USDC goes through a single account. `pnpm crowd` measures it again ([#62](https://github.com/nema1502/rumbo/issues/62)) |
| Email with the link to the pass | **Missing** | The link is shown on screen, or downloaded as CSV ([#60](https://github.com/nema1502/rumbo/issues/60)) |
| A door key held by the organizer, not by our server | **Missing** | Why it matters: [threat model](docs/threat-model.md) |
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
- **One contract per vote**, which asks the ticket contract who came in. **And two for the sponsor**, the gate and the pool, only in the events that chose one.
- **Two signatures that matter.** The attendee authorizes `register` or `buy`. The door account authorizes `check_in` and `redeem`. The server pays for both.
- **Names and emails never touch the chain**, not even as a hash. The contract sees one account per person.
- **About 0.05 XLM per person** in network fees, for a sign-up, a check-in and two redemptions. Measured on testnet. The first person in each contract costs more, about 0.12 XLM for the sign-up alone, because it also renews the contract ([the figures](docs/architecture.md#8-measured-costs-and-times)).

The full picture, with each claim linked to its file, is in **[docs/architecture.md](docs/architecture.md)**. The four contracts are in [`contracts`](contracts), each one with its own page.

## Also on Solana

Stellar is Rumbo's main network. There is also a Solana edition, on devnet, made in November with Solana's native programs and no program of its own. There, the network refuses the repeats, but our server checks the capacity and the "check in before redeeming" rule. It is a separate deployment, chosen with `RUMBO_CHAIN=solana`. The details are in [docs/solana.md](docs/solana.md) (in Spanish).

## Tests and CI

```bash
cd app
pnpm typecheck
pnpm test           # over 900 tests on SQLite, no network needed
pnpm test:pg        # the same tests on Postgres, with two engines
pnpm build

cd ..
cargo test --workspace     # the contract tests. Needs Rust
```

[CI](.github/workflows/ci.yml) runs the type check, the build and the tests on the three database engines for every pull request. [Contracts](.github/workflows/contracts.yml) tests and builds the four contracts when they change. Neither uses secrets.

## Find your way around

| Folder | What is there |
|---|---|
| [`contracts/rumbo-pass`](contracts/rumbo-pass/README.md) | The contract, in Rust, and its tests |
| [`contracts/rumbo-vote`](contracts/rumbo-vote/README.md) | The voting contract, and [`circuits/vote`](circuits/vote/README.md), its circuit and the ceremony of its key |
| [`contracts/rumbo-gate`](contracts/rumbo-gate/README.md), [`contracts/rumbo-pool`](contracts/rumbo-pool/README.md) | Presence signed by two phones, and the pool that pays for it. [In one page](docs/presence.md) |
| [`app`](app/README.md) | The app, in Next.js and TypeScript, with a map of the code |
| [`site`](site) | The landing page. The app copies it and serves it at `/` |
| [`docs`](docs) | [Architecture](docs/architecture.md), [threat model](docs/threat-model.md) and [guide for organizers](docs/guia/organize.md) |

## Use it at your next event

If you run a meetup, a workshop or a hackathon and want to try Rumbo, [open an issue](https://github.com/nema1502/rumbo/issues/new) and tell us three things: what kind of event it is, roughly how many people, and what part of the day hurts the most. You can keep your Luma page.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [Moisés Reyes](https://github.com/muimui69) works on the backend.

Questions and ideas: open an issue. To help with code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem in private, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE), with one exception: the voting proof is made by [snarkjs](https://github.com/iden3/snarkjs), which is GPL-3.0. It runs in its own Web Worker, and that worker bundle is distributed under GPL-3.0. Its source is in [`app/src/lib/voto`](app/src/lib/voto).
