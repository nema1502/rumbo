<div align="center">

# Rumbo

### Sponsors pay only for the people who came. Build your event like a game.

One scan at the door unlocks lunch, the T-shirt and a secret vote.<br>
Two phones sign for each person, one of them chosen by the sponsor, and the payment moves in test USDC on Stellar.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Clean clone on Linux, macOS and Windows](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml)
[![Built on Stellar](https://img.shields.io/badge/built%20on-Stellar-ffc629?style=flat-square)](https://stellar.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Play it in one minute](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en)** | **[Be the sponsor](https://rumbo-eventos.vercel.app/auspiciar?lang=en)** | [Watch it](https://rumbo-eventos.vercel.app/assets/mvp-en.mp4) | [How to run](#how-to-run) | [Evidence](docs/evidence.md) | [For judges](docs/for-judges.md) | [Español](README.es.md)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/rumbo-en-still.webp">
  <img src="docs/img/rumbo-en.webp" alt="Three phones at the same moment. The attendee shows a QR code at night. The gate reads it and turns green: Checked in. The sun comes up, the attendee crosses a bridge to the island, and the count says: With you, we're 20. The gate reads the same pass again and turns yellow: Already in. A coin lands, and on the third phone the sponsor goes from 19 to 20 people counted, each one standing on a coin." width="100%">
</picture>

</div>

## Play it in one minute

**[Open the sample event](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en).** No wallet, nothing to install, and all the money is test money.

1. **Get your pass.** It comes with an invented name. It is night: you are not inside yet.
2. **Open the gate.** Now you are the volunteer. Read your own pass and it says yes. Read it again and it says no. The T-shirt works the same way.
3. **Go back to your pass.** The sun comes up, you cross the bridge, and the sponsor has just paid 1 test USDC for your visit.
4. **Vote in secret**, and open the report that the sponsor gets: numbers, and no names.
5. **Take your badge home.** Your pass lights up and a medal lands on it. It is already on Stellar, and there is no link to claim it: it came from the gate.

<img src="docs/img/event-day-en.webp" alt="Six phone screens: the event as an island, and then the day of one person: the pass at night with its QR code, the gate in green saying Checked in, the gate in yellow saying Already in, the island in daylight with a coin that says The sponsor paid for you, and a sky of paper lanterns that says Stellar doesn't say which one is yours" width="100%">

<img src="docs/img/badge-en.webp" alt="Six phone screens. A pass lit up in black: a gold number in front of an eclipse, a woman with a cape and a wide palm hat, and an empty place for a medal. A gold medal falls and fills the screen. The medal is stuck on the corner of the pass. Tapped, it says You were there, Earned at the door. Then it is inside a wallet. The last one is its public page: They were at Sample hackathon, No badge without walking through the door" width="100%">

**[Now be the sponsor](https://rumbo-eventos.vercel.app/auspiciar?lang=en).** Put in 5 test USDC from your phone, with a key that is made there and never reaches our server. Each person you scan costs you one. Then the organizer tries to add somebody who never came, and Stellar answers that it does not know that phone.

<img src="docs/img/sponsor-game-en.webp" alt="Six phone screens of the game. A hand holds five coins under an empty jar: This time, you pay. The coins fly into the jar: Only your phone opens it. Somebody arrives with a QR code: Lía is here. The organizer pushes a wooden figure at the jar: This one never came. A red screen: No. Your phone never scanned them. Stellar answered 102: unknown phone. The end: You paid for 3 people, 3 USDC paid and 2 that came back" width="100%">

**[Watch a whole day in a minute](https://rumbo-eventos.vercel.app/vivo/whole-day?dia=1&lang=en).** 142 made-up people arrive, eat, vote and leave. It took three hours on 27 December, and [1,115 real transactions on testnet](docs/evidence.md). At the end, the app, the contracts and the balances said the same.

**[See midnight on the wall](https://rumbo-eventos.vercel.app/vivo/whole-day?ensayo=20&lang=en).** Tap once for the sound. An event that crosses into 2027 ends like a film: the camera goes in through the gate and stops one step behind the people who came. At twelve the light comes first, and the thunder half a second later. This is a twenty-second rehearsal, and it touches nothing.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/img/midnight-en-still.webp">
  <img src="docs/img/midnight-en.webp" alt="The wall of a sample party and one phone, at the same time, in a rehearsal with made-up people. People in black capes, seen from behind, look at a number that burns like a sun: five, four, three. Everything goes dark. A gold firework opens without a sound, and half a second later everybody jumps. The wall writes Happy 2027 in lights and says 15 of us made it. On the phone, the silhouette of a person with a wide hat and a cape stands in a door of light, and becomes a film poster: Zoe Cóndor in Sample party." width="100%">
</picture>

In the sample event any phone can open the gate, and our server keeps the sponsor's test account: it shows how the day works. Where you are the sponsor, or you invite one to your event, the key is on their phone. Without a phone that this key authorized, neither the organizer nor our server can add a person. [What you still have to trust](docs/presence.md#at-the-door-of-the-app).

## Why

Inviting people is easy. The rest of the day still runs on paper and a spreadsheet, and a week later the sponsor gets a number that someone remembers.

One of us has hosted [18 community events](https://luma.com/user/usr-SGB2SamT5N12kpW) since October 2025 (that page counts 22, with some that did not take place). At the workshop of 22 August, **49 guests were confirmed and 35 were checked in**. [We replayed that Saturday on Rumbo](docs/replay.md), with invented names: a sponsor who pays per person pays for 35, and the money of the other 14 goes back.

That day's guest list also says 35. But the organizer writes that list, and in a deal like this one the organizer is also who gets paid. **Here, two phones sign for each person.**

Paying per person who came is not our idea. MLH pays the organizers of its Hacktoberfest events back what they spent, [up to a rate for each verified check-in](https://hacktoberfest-handbook.mlh.com/reimbursements), only on its own platform. A [Microsoft offer for user groups](https://plainsightevents.com/microsoft) covers food at 15 dollars per person, and asks for the receipts, the number and a photo. Nobody else can check that number: it comes from whoever gets the money.

**Stellar has this problem too.** Its ambassador program allows [up to 25 dollars of food and drink per person](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/budget-setting-and-review), and counts an event only with [at least twenty verified attendees](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). What a chapter uploads today is photos, and spreadsheets with the emails of the people who came. At Meridian 2025, its own conference, attendance badges gave the foundation [data it never had before](https://stellar.org/blog/ecosystem/art-smart-contracts-nfts-at-meridian-2025): how many people claimed at each session was "a good proxy" for which ones were most popular. No chapter uses Rumbo yet.

Rumbo is for people who run free community events of 30 to 500 people with a sponsor: meetups, hackathons, university clubs, Stellar chapters. [Who else has this problem, and what is still a guess](docs/why.md).

## What it does

- **Build it by tapping.** Choose "Hackathon" and an island appears, with its gate, its food, its vote and its sponsor already in place.
- **Sign people up for free**, or bring your guest list from Luma or Bevy. Nobody needs a wallet.
- **Run the door and every table from the volunteers' phones**, with a QR that changes every 20 seconds. If the Wi-Fi drops, it keeps working and syncs later.
- **Hand out each thing once.** A contract refuses the second lunch, whoever sends it.
- **Let each booth charge with its own QR**, in test dollars. People pay with one tap from their pass, and neither the booth nor the organizer is told who bought what.
- **Let the people who came vote in secret**, with a proof made on their own phone.
- **Let the sponsor pay per person who came.** You send them a link. From their own phone they put the USDC in a contract, and choose which phones can count. What is left goes back.
- **Take your badge home, like a POAP.** There is no link to claim it: the contract asks the door if it read you, and [without that it gives none](docs/badge.md).
- **Watch the day, and play it again.** On the wall, each person who checks in crosses the bridge to the island. Later, the whole day plays again in a minute.

<p align="center">
  <a href="https://rumbo-eventos.vercel.app/armar?lang=en&plantilla=hackaton"><img src="docs/img/build-en.webp" alt="Building a hackathon: an island in space with its gate, food, coffee, raffle, stage, vote, teams and sponsor in place, and two empty spots to add T-shirts and booths" width="49%"></a>
  <a href="https://rumbo-eventos.vercel.app/vivo/whole-day?lang=en"><img src="docs/img/live-wall-en.webp" alt="The wall near the end of the day: 142 people inside of 167, crowding the island. 132 lunches, 93 T-shirts, 87 coffees and 70 votes. The sponsor has paid 62.50 of its 75 test dollars, and the project that won the vote is on the screen" width="49%"></a>
</p>

## What is new, and what is not

Two things that we did not find on Stellar, both built in this hackathon:

- **The door is the voter list.** Nobody types it, but whoever holds the door key could add someone, and today that is our server. Our contract [`rumbo-vote`](contracts/rumbo-vote/README.md) asks [`rumbo-pass`](contracts/rumbo-pass/README.md) if you checked in, and refuses you if you did not. The vote does not say whose it is.
- **The sponsor pays for the people who came, and authorizes the phones that count them,** from their own phone, with a key that our server never sees. A person counts only when [two phones signed](docs/presence.md), theirs and the one that read them. Both can do it without a connection.

The parts are not new. pretix, Luma, Stellar Passport, Fewticket, ShowUp, Zupoll and others did some of them before, and [this is who did what](docs/alternatives.md). **What Rumbo adds is the join:** one scan at the door lets you take the lunch, lets you vote, counts you for the sponsor, and lets you take a badge home. And anyone can count it on Stellar.

## How to run

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No wallet, no keys, no Rust.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install && pnpm demo
```

It takes a minute or two. It creates test accounts, contracts and a sample event of your own on testnet, and prints the links to open. If port 3000 is taken: `pnpm demo --port 3001`.

Then check what we say. Each command runs against Stellar testnet and exits with an error if anything is off. The first six link to their transactions. The last four send too many, and compare the totals with the network:

| Command | What it shows | Takes |
|---|---|---|
| `pnpm verify` | The whole journey, and every repeat refused. At the end, the panel and the contracts have to say the same | 1 min 30 s |
| `pnpm race` | Two tables, the same person, the same instant: the contract accepts one | 30 s |
| `pnpm vote` | The secret vote, with five attempts to cheat: two are sent for real and refused, and the other three are only asked | 1 min 40 s |
| `pnpm presence` | The sponsor pays per person, and each side keeps its own keys. Six attempts to cheat, sent for real and refused | 3 min |
| `pnpm door` | The same, at the door of the app: also someone who came in with a printed pass and counts once the door reads her phone, and a sponsor whose key only their phone has. Fourteen attempts to cheat: three go out to the network and count nobody, and the rest are stopped before | 5 min |
| `pnpm badge` | A badge for the people the door let in, and for nobody else. Five attempts to cheat, sent for real and refused | 1 min |
| `pnpm crowd` | Twenty people sign up at the same moment, and one phone reads them all | 1 min |
| `pnpm replay` | A real workshop, again: 49 confirmed, 35 checked in, 35 USDC paid. Invented names | 4 min |
| `pnpm fair` | A whole fair: six booths charge twenty made-up people with their own QR, sixty times, and somebody tries to charge twice, to change the price and to find out who bought. Every cent has to match, in the panel and on the network | 2 min 30 s |
| `pnpm day --people 24 --minutes 6` | A whole hackathon with made-up people, to watch on the wall. With no options, 150 people in three hours | 8 min |

GitHub runs all of them on a [clean Linux, macOS and Windows machine](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml), whenever the demo changes and once a day.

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

The code on the network is the build that GitHub made from this repository, and signed: Stellar's own Lab marks all five contracts as a **Verified Build**. The orange **Unverified Source Code** next to it [appears on every contract that names its repository](https://github.com/stellar/laboratory/blob/main/src/app/%28sidebar%29/smart-contracts/contract-explorer/components/ContractInfo.tsx#L403). [The full evidence](docs/evidence.md) shows how to check it, and how to count the lunches with the Stellar CLI and without us.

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
- **Attendees never need XLM.** The server pays every fee, about 0.09 XLM per person on testnet, and 0.21 more if they take the badge.
- **What the chain proves is "once", and who counted.** It does not prove by itself that someone was in the room: [who you still have to trust](docs/threat-model.md).

[The architecture](docs/architecture.md) links every claim to its file. [Counting at the door](docs/paper/rumbo.pdf) is the technical paper, in eight pages: what each phone signs, why the sponsor's money always adds up, and how many people a secret vote needs. And [two animations](docs/animations) explain the same in half a minute each.

## Built during Full Orbit (Dec 14, 2026 to Jan 1, 2027)

Rumbo existed before this hackathon. This is what is new, and here is [every change since the last commit of 13 December](https://github.com/nema1502/rumbo/compare/ac94e1d...main).

| What | When | Where |
|---|---|---|
| **The sponsor pays from their own phone, with a key that our server never sees.** And a game where the sponsor is you | Dec 27 and 28 | [#260](https://github.com/nema1502/rumbo/pull/260) |
| **Each booth of a fair charges with its own QR, in test dollars.** People pay with one tap from their pass, and nobody sees who bought what | Dec 27 to 29 | [#330](https://github.com/nema1502/rumbo/pull/330) |
| **A badge, like a POAP, that comes from the door and not from a link.** And the lit pass in black, with other finishes and a person on it who goes with your name | Dec 28 | [#284](https://github.com/nema1502/rumbo/pull/284), [#302](https://github.com/nema1502/rumbo/pull/302) |
| Two contracts that count a person only if two phones signed, and pay the organizer for each one. And the door of the app, that uses them | Dec 27 | [#185](https://github.com/nema1502/rumbo/pull/185), [#190](https://github.com/nema1502/rumbo/pull/190) |
| A secret vote for the people who came in: circuit, contract and screens | Dec 26 and 27 | [#175](https://github.com/nema1502/rumbo/pull/175), [#176](https://github.com/nema1502/rumbo/pull/176), [#177](https://github.com/nema1502/rumbo/pull/177) |

<details>
<summary><b>The other eighteen changes, with their dates and pull requests</b></summary>

| What | When | Where |
|---|---|---|
| Your event is an island: build it by tapping, watch it live, and play the day again | Dec 27 | [#213](https://github.com/nema1502/rumbo/pull/213) |
| Every screen as a scene: the pass at night, the sunrise when you walk in, the gate, the vote and the report. A front page that you travel instead of reading, and a new logo | Dec 27 | [#213](https://github.com/nema1502/rumbo/pull/213), [#242](https://github.com/nema1502/rumbo/pull/242), [#207](https://github.com/nema1502/rumbo/pull/207) |
| You dress your own character, in a coat, a cape or a street jacket, and publish a profile with the badges you choose to show | Dec 28 and 29 | [#294](https://github.com/nema1502/rumbo/pull/294), [#295](https://github.com/nema1502/rumbo/pull/295), [#300](https://github.com/nema1502/rumbo/pull/300), [#335](https://github.com/nema1502/rumbo/pull/335) |
| An event that crosses into the new year ends like a film: the camera goes in through the gate, the wall sounds, and on every phone a door opens on a poster with your name | Dec 29 and 30 | [#333](https://github.com/nema1502/rumbo/pull/333), [#344](https://github.com/nema1502/rumbo/pull/344), [#343](https://github.com/nema1502/rumbo/pull/343), [#342](https://github.com/nema1502/rumbo/pull/342) |
| Prizes given by hand, one table that hands out several things, and a door that keeps reading when its session ends. The table was started on December 3 | Dec 27 to 29 | [#106](https://github.com/nema1502/rumbo/pull/106), [#315](https://github.com/nema1502/rumbo/pull/315), [#327](https://github.com/nema1502/rumbo/pull/327), [#328](https://github.com/nema1502/rumbo/pull/328) |
| All of it on a cheap phone: you build an event without downloading the 3D engine, and the pass opens on an Android 5 | Dec 29 | [#318](https://github.com/nema1502/rumbo/pull/318), [#319](https://github.com/nema1502/rumbo/pull/319), [#320](https://github.com/nema1502/rumbo/pull/320), [#329](https://github.com/nema1502/rumbo/pull/329) |
| Badges that are renewed before Stellar archives them, and a button to delete yours | Dec 29 | [#322](https://github.com/nema1502/rumbo/pull/322), [#332](https://github.com/nema1502/rumbo/pull/332) |
| Our own numbers, day by day and without the samples. And two things built and switched off: the email with the pass, and the deletion of personal data after the event | Dec 28 and 29 | [#268](https://github.com/nema1502/rumbo/pull/268), [#270](https://github.com/nema1502/rumbo/pull/270), [#274](https://github.com/nema1502/rumbo/pull/274), [#327](https://github.com/nema1502/rumbo/pull/327) |
| One website, one sign-in, and a sample event that you can play | Dec 26 and 27 | [#173](https://github.com/nema1502/rumbo/pull/173), [#200](https://github.com/nema1502/rumbo/pull/200) |
| A real workshop of 22 August, replayed minute by minute, and a whole day of a sample hackathon: 142 made-up people and 1,115 transactions | Dec 27 | [#197](https://github.com/nema1502/rumbo/pull/197), [#199](https://github.com/nema1502/rumbo/pull/199), [#213](https://github.com/nema1502/rumbo/pull/213) |
| The technical paper and its animations | Dec 27 | [#208](https://github.com/nema1502/rumbo/pull/208) |
| Circle's testnet USDC, bought on Stellar's own exchange, and contracts that GitHub builds and signs | Dec 18 to 27 | [#120](https://github.com/nema1502/rumbo/pull/120), [#174](https://github.com/nema1502/rumbo/pull/174), [#204](https://github.com/nema1502/rumbo/pull/204) |
| A free pass in about 4 seconds instead of 10, a crowd that does not wait in one line, and passes that still get through when testnet is full | Dec 27 | [#186](https://github.com/nema1502/rumbo/pull/186), [#189](https://github.com/nema1502/rumbo/pull/189), [#216](https://github.com/nema1502/rumbo/pull/216), [#259](https://github.com/nema1502/rumbo/pull/259) |
| The pass opens without signal, goes to your own WhatsApp, and links to your certificate. And Rumbo installs on the phone | Dec 18 and 27 | [#124](https://github.com/nema1502/rumbo/pull/124), [#195](https://github.com/nema1502/rumbo/pull/195), [#241](https://github.com/nema1502/rumbo/pull/241), [#257](https://github.com/nema1502/rumbo/pull/257) |
| A link for the sponsor to open the report, and a panel session that no longer carries the key | Dec 27 | [#179](https://github.com/nema1502/rumbo/pull/179), [#180](https://github.com/nema1502/rumbo/pull/180) |
| Edit a published event, revoke a pass, one capacity for the whole event, and sign-up only for the people on your list | Dec 18 to 27 | [#121](https://github.com/nema1502/rumbo/pull/121), [#202](https://github.com/nema1502/rumbo/pull/202), [#205](https://github.com/nema1502/rumbo/pull/205), [#251](https://github.com/nema1502/rumbo/pull/251) |
| Safer by default: an email is confirmed once and has daily limits, a page shows who sees what of you, only the scanner can ask for the camera, and publishing checks who holds the door key | Dec 27 | [#214](https://github.com/nema1502/rumbo/pull/214), [#218](https://github.com/nema1502/rumbo/pull/218), [#219](https://github.com/nema1502/rumbo/pull/219), [#221](https://github.com/nema1502/rumbo/pull/221), [#223](https://github.com/nema1502/rumbo/pull/223), [#230](https://github.com/nema1502/rumbo/pull/230) |
| One command to run it, others to check it, and GitHub doing both on three systems | Dec 26 and 27 | [#158](https://github.com/nema1502/rumbo/pull/158), [#171](https://github.com/nema1502/rumbo/pull/171), [#183](https://github.com/nema1502/rumbo/pull/183) |

</details>

**What existed before 14 December:** the `rumbo-pass` contract, whose code has not changed since, only its comments; sign-up, the pass with its rotating QR, the offline scanner, the panel, the sponsor report, the Luma import, booths, teams, the raffle list, the API and the MCP server, sign-in through Pollar, and the Solana edition. Seven improvements that Guido wrote on 3 December were merged on the 26th ([#161](https://github.com/nema1502/rumbo/pull/161)): they are from before too. So is most of an eighth one, the table that hands out several things ([#106](https://github.com/nema1502/rumbo/pull/106)): Guido wrote it that same day, fixed it on the 27th and 28th, and it was merged on the 29th.

## What works and what does not

**Rumbo has not run a live event yet, and has no customers.** It runs on testnet only, with test money and no external audit.

- **Works:** everything in the list above, and also the API, the MCP server, booths, teams and the raffle list.
- **Works, but you have to know:**
  - Our server holds the door key. In the sample event, and in an event where you do not invite the sponsor, it also keeps the sponsor's test account.
  - When you invite the sponsor, their key lives in one browser, without a copy, and we do not check who opened the link.
  - Only people who open their pass on their own phone count for the sponsor: with an imported guest list, that can be few.
  - With few voters, a secret vote can be guessed, so the app asks for ten at least. Our server sends the votes and can close a vote early, and nobody outside the team has contributed to its proving key yet: [all its limits](contracts/rumbo-vote/README.md#what-it-does-not-guarantee).
  - The sponsor can pay for fewer people than came, by not authorizing a phone.
  - Offline scanning was tested in Chrome and on [one real Android phone](https://github.com/nema1502/rumbo/issues/165), not yet on a real iPhone, or on many phones at a real venue. In Safari, on Apple's iPhone 17 simulator, the sample event and the sponsor's game ran from start to end; a simulator has no camera.
  - A booth charges test dollars only. Our server keeps its account, and the ones that people buy with: a booth cannot take its money out yet, and there are no refunds.
  - The sponsor's game ran from start to end on [a cheap Android phone with 2 GB of memory](https://github.com/nema1502/rumbo/issues/165#issuecomment-8221991544). The page of a sponsor that you invite, the badge and the booth's till were tried in Chrome, at the size of a phone, not yet on a real one.
  - Sign-in with Google depends on [Pollar](https://pollar.xyz).
- **Missing:** the email with the pass (it is built and switched off: today the pass goes out on WhatsApp, or as a link), a sponsor who signs with a wallet they already have (today the page makes them a key), a door key that the organizer holds, refunds, payment in local currency, and mainnet.

[The full list](docs/status.md), piece by piece, and the [threat model](docs/threat-model.md).

## Find your way around

[`contracts`](contracts) has the five contracts, and [`circuits/vote`](circuits/vote/README.md) the circuit of the vote. [`app`](app/README.md) is the app, in Next.js and TypeScript, with a map of the code. [`site`](site) is the landing page. [`docs`](docs) has the rest, with a [guide for organizers](docs/guia/organize.md). There is also a [Solana edition](docs/solana.md), on devnet, made in November.

`pnpm test` runs over 2,500 tests without a network, `pnpm test:pg` the same ones on Postgres, and `cargo test --workspace` the 110 of the contracts. [CI](.github/workflows/ci.yml) runs the first two on every pull request, and [the last one](.github/workflows/contracts.yml) when a contract changes, without secrets.

## Use it at your next event

If you run a meetup, a workshop or a hackathon and want to try Rumbo, [open an issue](https://github.com/nema1502/rumbo/issues/new) and tell us what kind of event it is, how many people come, and what part of the day hurts the most. You can keep the invitation page that you already use.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [Moisés Reyes](https://github.com/muimui69) works on the backend.

To help with code, start with [CONTRIBUTING.md](CONTRIBUTING.md). To report a security problem in private, see [SECURITY.md](SECURITY.md).

[MIT](LICENSE), with one exception: the voting proof is made by [snarkjs](https://github.com/iden3/snarkjs), which is GPL-3.0. It runs in its own Web Worker, and that worker bundle is distributed under GPL-3.0. Its source is in [`app/src/lib/voto`](app/src/lib/voto).
