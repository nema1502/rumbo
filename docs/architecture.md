# Rumbo on Stellar: the architecture

How Rumbo runs the day of an event, what the Stellar network enforces, and what it does not. Every claim links to the file that implements it. Everything here runs on the Stellar testnet with test USDC. Rumbo has not run a live event yet.

The security side has its own page: [threat-model.md](threat-model.md). The Solana edition has [its own document too](solana.md) (in Spanish).

1. [Overview](#1-overview)
2. [What runs today](#2-what-runs-today)
3. [The Stellar pieces, and why each one](#3-the-stellar-pieces-and-why-each-one)
4. [Accounts and keys: who signs what](#4-accounts-and-keys-who-signs-what)
5. [One event, from start to finish](#5-one-event-from-start-to-finish)
6. [What goes on the chain and what does not](#6-what-goes-on-the-chain-and-what-does-not)
7. [What happens when something fails](#7-what-happens-when-something-fails)
8. [Measured costs and times](#8-measured-costs-and-times)
9. [Limits](#9-limits)
10. [Where to look in the code](#10-where-to-look-in-the-code)

## 1. Overview

Rumbo is five contracts, a web app and a scanner.

- **The ticket contract**, [`rumbo-pass`](../contracts/rumbo-pass/README.md), holds the rules that must not depend on us: one pass per account, never more passes than the capacity, one check-in, each benefit redeemed once and only after checking in, and a payment that splits itself in the same call.
- **The voting contract**, [`rumbo-vote`](../contracts/rumbo-vote/README.md), lets the people who checked in vote once, in secret. It asks `rumbo-pass` who came in, and checks a zero-knowledge proof made on the voter's phone.
- **The gate and the pool**, [`rumbo-gate`](../contracts/rumbo-gate/README.md) and [`rumbo-pool`](../contracts/rumbo-pool/README.md), count a person only when two phones signed, and pay the organizer for each one out of a sponsor's deposit. `pnpm presence` runs them on testnet, and `pnpm door` does it through the app. An event uses them only if its organizer chose it before publishing, so they are not in the drawing: there, the door calls `rumbo-gate`, and the gate calls `rumbo-pass` ([how it goes at the door](presence.md#at-the-door-of-the-app)).
- **The badge**, [`rumbo-badge`](../contracts/rumbo-badge/README.md), gives one to an account only if `rumbo-pass` says that it checked in. It has no owner, and anyone can send the transaction ([how it goes](badge.md)). It is worth as much as the door, whose key our server holds today. It is not in the drawing either: it only reads `rumbo-pass`.
- **The app**, in [`app/`](../app), is one Next.js project with the event page, the attendee's pass, the scanner and the organizer's panel. Its server builds every transaction and pays every network fee, so nobody at the event needs XLM.
- **The scanner** is a page of that app that keeps deciding when the venue Wi-Fi drops, and syncs with the contract later.

```mermaid
flowchart LR
  A["Attendee's phone<br/>pass with a rotating QR"]
  V["Volunteer's phone<br/>scanner, local queue"]
  O["Organizer<br/>panel and report"]
  subgraph App["Rumbo server (Next.js)"]
    API["Routes and server actions<br/>keys: sponsor, channels, door"]
    DB[("Database<br/>names, emails,<br/>mirror of the chain")]
    API <--> DB
  end
  subgraph Stellar["Stellar testnet"]
    C["rumbo-pass<br/>one contract per ticket type"]
    W["rumbo-vote<br/>one contract per vote"]
    U["USDC (SAC)<br/>issued by Circle"]
    C -- "buy: two transfers" --> U
    W -- "did this account check in?" --> C
  end
  A -- "QR, no network needed" --> V
  A -- "sign up, join a vote,<br/>a vote with its proof" --> API
  A -. "reads the list of voters" .-> W
  V -- "queued scans" --> API
  O --> API
  API -- "register, buy,<br/>check_in, redeem" --> C
  API -- "enroll, vote" --> W
```

An event publishes **one contract per ticket type**, because the price is fixed when the contract is created. All of them come from the same WASM, already uploaded to the testnet ([`publicar.ts`](../app/src/server/kit/publicar.ts)).

`rumbo-pass` is the source of truth for passes, check-ins and redemptions. The database keeps a mirror of them, next to what only the database knows, such as names. The panel can compare the two at any time (section 5, step 7).

### Where each thing runs, and why

| What | Where it runs | Why there |
|---|---|---|
| The front page, the drawings, the fonts and the code of the app | On Vercel's edge, at the point closest to the visitor. From Bolivia that is São Paulo | They are files that do not change between one visitor and the next |
| Which language you get, the old domain, and the short address `/armar` | Also on the edge, in [`middleware.ts`](../app/src/middleware.ts) | The request already brings all it takes to answer. `/armar` only sends you to another page, and until 29 December it woke the server up to do it |
| Everything that reads or writes an event: its page, the pass, the panel, what the scanner syncs | One server region, Portland (`pdx1`, in [`vercel.json`](../app/vercel.json)) | It has to be next to the database. Opening an event takes several queries, and from São Paulo each one would cross the continent and come back |
| The database | Supabase, in Oregon (`us-west-2`): the same place as the server | A Supabase project keeps the region it was created in, so the server goes to where the data is. Moving the server alone would make every page slower |
| The decision at the door, the proof of a secret vote, the island in 3D, the picture and the video that people share, and shrinking a logo | On the phone | The door has to work with no signal, a vote and a photo have no reason to leave the phone, and the rest is drawing |
| The rules that must not depend on us | On the Stellar testnet | See section 3 |

First byte from Bolivia on 29 December 2026, connection included, three requests each: the front page took 0.4 to 0.6 s, `/armar` took 3.7 s with the server asleep and then 0.7 and 0.6 s, and `/en`, a redirect that the edge already answered, 0.4 s every time. `/armar` is answered the same way now, and its own time is still to be measured in production.

## 2. What runs today

| Piece | State | Where |
|---|---|---|
| Free sign-up, paid ticket with the split, check-in and redemption on `rumbo-pass` | Works on testnet, run end to end by `pnpm verify` | [`rumbo-pass.ts`](../app/src/server/stellar/rumbo-pass.ts), [transcript](../app/demo/e2e-testnet.txt) |
| Secret vote for the people who checked in | Works on testnet, run end to end by `pnpm vote` | [`rumbo-vote`](../contracts/rumbo-vote/README.md), [`server/voto`](../app/src/server/voto), [`lib/voto`](../app/src/lib/voto) |
| Presence signed by two phones, and the pool that pays per person | Works on testnet, run end to end by `pnpm presence`, and at the door of the app by `pnpm door`. In the app the sponsor signs with a key that stays on their phone ([`lib/sponsor`](../app/src/lib/sponsor)), and it is off unless `RUMBO_PRESENCE=1` | [presence.md](presence.md), [`server/presencia`](../app/src/server/presencia), [`pozo.ts`](../app/src/server/pozo.ts) |
| Scanner that decides offline and syncs later | Works, tested in Chromium with [a script](../app/scripts/prueba-escaner.mjs) that cuts the network halfway, and on [one real Android phone](https://github.com/nema1502/rumbo/issues/165). Not yet tried at a real venue | [`app/src/lib/cola.ts`](../app/src/lib/cola.ts), [`escaner.ts`](../app/src/server/escaner.ts) |
| Pass that opens offline with its last known state | Works, tested in Chromium and on [one real Android phone](https://github.com/nema1502/rumbo/issues/165). [Android results and pending iPhone checks](#opening-a-pass-from-another-app) | [`credencial-local.ts`](../app/src/lib/credencial-local.ts) |
| Panel, sponsor report, CSV exports, guest list import from Luma or Bevy | Works | [`panel.ts`](../app/src/server/panel.ts), [`importar.ts`](../app/src/server/kit/importar.ts) |
| A booth that charges in test dollars with its own QR | Works on testnet, a whole fair run end to end by `pnpm fair`. The server keeps both accounts, and there are no refunds ([how it goes](#a-booth-that-charges)) | [`server/cobros`](../app/src/server/cobros), [`lib/cobros`](../app/src/lib/cobros) |
| Booth visits, contact consent, live screen, teams | Works, off the chain | [`stands.ts`](../app/src/server/stands.ts), [`vivo.ts`](../app/src/server/vivo.ts) |
| An island per event: you make the event by touching it, and on the day it shows who comes in | Works, off the chain. [How](#every-event-is-an-island) | [`src/world`](../app/src/world), [`server/world`](../app/src/server/world) |
| Raffle: freezes the list of who checked in, with its SHA-256, and records the winner | Works. Rumbo does not draw: the draw happens elsewhere | [`vivo/lista-sorteo.ts`](../app/src/server/vivo/lista-sorteo.ts), [`sorteo.ts`](../app/src/server/sorteo.ts) |
| API and MCP server (a way for software assistants to work with an event) | Works | [`app/src/server/mcp/`](../app/src/server/mcp) |
| Google or email sign-in, with an account whose key our server never sees | Implemented. Depends on [Pollar](https://pollar.xyz). `pnpm verify` runs the same path with a local key in place of the wallet | [`cuenta-propia.ts`](../app/src/server/cuenta-propia.ts) |
| Email with the link to the pass | Off: it goes out through Resend once the server has a domain of its own and a key. A new address confirms itself first, and there are daily limits per address and per event. Until then, people copy their link from the pass or send it to their own WhatsApp, and the organizer sends each one on WhatsApp or downloads all of them as CSV ([#60](https://github.com/nema1502/rumbo/issues/60)) | [`mailer.ts`](../app/src/server/mailer.ts) |
| Mainnet, real money, refunds, payment in local currency | Missing. The server refuses to run on any other network | `assertTestnet` in [`env.ts`](../app/src/server/env.ts) |

### Every event is an island

An organizer does not fill in a form. They tap "Hackathon" and an island drops into place; each building is a part of the event, and touching it is how you change it. The same island goes on the wall on the day.

- **It is not a second copy of the event.** A building is there because the event has that credential, that redemption or that pool. `event_worlds` keeps only what a draft does not know: the look, how many booths, what is voted, how much the sponsor pays per person.
- **The wall gets totals, never names.** Every three seconds it asks for one set of numbers ([`WorldState`](../app/src/world/types.ts)): how many came in, how much each table handed out, how much the sponsor paid. The island splits the difference into facts and finds a figure to act out each one, so nobody is handed anything before they have crossed the bridge. There is a figure per person, up to three hundred, and most of them are no one in particular.
- **Whoever made their own character walks in as that character.** With the totals, the wall gets the characters of the last three hundred arrivals, in order: a short code for how each one looks ([`character.ts`](../app/src/components/scene/person/character.ts)), without a name or a pass number. A character is picked out of many thousands of combinations, so someone who knows it can recognize its owner. Going back to the drawing that comes from the name takes it off the wall, and so does choosing not to appear on the screen, where the event has booths. In the raffle, the figure that steps up is the winner’s own or, if the wall does not have it, one that is no one in particular. It is never somebody else’s character.
- **"Replay the day" is a list of times.** When each thing happened, without saying who. [`replay.ts`](../app/src/world/replay.ts) fits them in a minute, cuts the empty stretches and gives back the totals of any second, so live and replay are the same screen.
- **Drawn twice.** An SVG of a few kilobytes arrives with the page and is all you see without a graphics card. The 3D engine ([`world/engine`](../app/src/world/engine), on [three.js](https://threejs.org)) downloads apart, and only on the screens that use it: making, publishing and the wall. With the simple map it never downloads. Anyone can choose it, and it comes on by itself with the data saver, on a phone with little memory or, while making an event, where the engine could not keep up in the last week. The wall does not look at that last one: it tries the engine every time it opens ([`simple-map.ts`](../app/src/world/simple-map.ts)).
- **What it says is counted.** [A test](../app/tests/mundo-textos.test.mjs) draws each screen in both languages and fails if it goes over twenty words.

### Opening a pass from another app

[Guido’s Android check (#45)](https://github.com/nema1502/rumbo/issues/45): Redmi Note 12S, Android 13, Brave as default, starting on 4G. The full QR fit without scrolling in all three apps. After closing everything and switching to airplane mode, the QR kept refreshing when opened from the installed icon.

| Opened from | Stayed awake for two minutes | Home screen and offline result |
| --- | --- | --- |
| WhatsApp → Brave | Yes | Installed; both the icon and the direct link worked offline. |
| Gmail → in-app tab | Yes | Installed; the icon worked offline. Tapping the email link needed Google's redirect before it could reach the saved pass. |
| Instagram → in-app browser ([measured again on 30 December](https://github.com/nema1502/rumbo/issues/45#issuecomment-8221991088), HTC Wildfire E ultra, Android 11 Go) | Yes | No install option there; open in the phone's own browser first. The pass says it was saved, and with Instagram still open it opens offline, also from the link in the chat. With Instagram fully closed, tapping the link offline does nothing: Instagram never gets to open its browser. |

**Still to check:** On iPhone, first install from Safari and open the icon online to check whether it can find the saved pass. Then check QR fit, installation, two minutes awake and reopening from the icon offline for each app. Record the model and app, never the pass link or QR.

## 3. The Stellar pieces, and why each one

| Piece | What Rumbo does with it | Why it matters here |
|---|---|---|
| **Soroban contracts** (Rust, `soroban-sdk` 28, and 30 for the gate, the pool and the badge) | Holds each pass and applies the rules of the event | A database can refuse a second lunch too. What it cannot do is let the sponsor who paid for the lunches count them without asking us |
| **The Stellar Asset Contract and SEP-41 tokens** | `buy` moves USDC with two `transfer` calls: the price minus the fee to the organizer, the fee to Rumbo | One atomic call. The contract never holds a balance, so there is nothing to withdraw, reconcile or steal from it |
| **Groth16 over BLS12-381, and Poseidon** (host functions) | `rumbo-vote` checks each proof, and hashes the list of voters | The network itself checks a vote, in about 49 of the 400 million instructions that a transaction can use. The vote does not say whose it is |
| **Contracts that call contracts** | `rumbo-vote` and `rumbo-badge` ask `rumbo-pass` if an account checked in. `rumbo-pool` reads the counter of `rumbo-gate` | Nobody carries a list from one to the other, so there is no list to change on the way |
| **Ed25519 inside a contract** (`ed25519_verify`) | `rumbo-gate` checks what each phone signed | The phones can sign without a connection, and anyone can send the signatures later |
| **SEP-50, the draft for non-fungible tokens** | `rumbo-badge` answers what a wallet asks: who has it, the name of the collection and where its card is. It moves once, and it refuses every permission to move it | The badge shows up in a wallet that is not ours, and a badge that does not go from hand to hand still says who came |
| **A contract that creates contracts** | `rumbo-pool` creates the gates that it accepts | A gate born there starts empty. The code of a contract is not proof by itself: it can be replaced after filling its storage with invented numbers |
| **Contract authorization** (`require_auth`) | The attendee authorizes only `register` or `buy`. The door account authorizes only `check_in` and `redeem`. The server is the source of the transaction and pays | Nobody at the event needs XLM, and paying the fee gives the server no power to sign for the attendee |
| **SEP-53 signed messages** | A person who brings their own account proves it by signing a single-use challenge | Sign-up without a password, and without trusting an address typed in a browser |
| **Trustlines** | An account accepts USDC before it can receive or pay with it | It is how classic Stellar assets work. The app adds it as part of the purchase |
| **Path payments** | The test USDC for a ticket, or for a first purchase at a booth, is bought with XLM in one operation, with the exact amount that arrives and a cap on what it costs | Nobody here issues the USDC, and there is no faucet to ask. On testnet the price comes from Stellar's own exchange |
| **Classic payments, several operations in one transaction** | A sale at a booth is one `payment` from the buyer to the booth. On a first purchase, the same transaction opens the buyer's account, accepts the USDC, buys it and pays | It all goes in or nothing does. It costs 100 stroops, and it needs no contract of ours: the asset already knows how to move |
| **Persistent storage with a time to live** | Passes and the attendance list live 120 days from their last write | An event that opens sign-up months ahead has to renew them. `extend_ttl` does it, without any signature |
| **RPC simulation** | Reads (`status`, `attendees`, `info`) are free, and a call the contract would refuse is caught before it is sent | The scanner learns "already redeemed" without paying for a failed transaction |

`rumbo-pass` also publishes the events `PassIssued`, `CheckedIn` and `Redeemed`, so that anyone can index an event. The app itself does not need them: it reads the three view functions.

## 4. Accounts and keys: who signs what

| Account | Who holds the key today | What it can do | What it cannot do |
|---|---|---|---|
| **Attendee, own account** | The person's wallet provider (Pollar), never our server | Authorize `register` and `buy` for itself | Mark its own entry, or redeem for itself |
| **Attendee, test account** | Our server, encrypted in Postgres and in clear in the local SQLite. Testnet only | The same, signed by the server for the person | The same |
| **Door** (`gate`) | Our server. One door key for all the events of that server | `check_in` and `redeem`, on every contract created with it | Issue a pass to someone else's account, move money, undo anything |
| **Sponsor** | Our server | Create contracts and accounts, buy the test USDC, and pay for that | Nothing in `rumbo-pass`, unless the same key is also the door. In a vote, it is the account that closes it |
| **Whoever sponsors an event**, per person | The sponsor. It is made in their browser, and our server never sees it | Deposit in `rumbo-pool`, and authorize the phones that count for them in `rumbo-gate` | Take the deposit back before the event closes, or undo a person who was counted |
| **Channels** (eight) | Our server. Their keys are derived from the sponsor's, so there is nothing else to store | Be the source of the calls to the contracts, and pay their fees | Anything else: no contract knows them |
| **Booth**, only if it charges | Our server, encrypted in Postgres and in clear in the local SQLite. Testnet only. It is created with its first product or its first bill | Receive what it sells | Take the money out: there is no withdrawal yet |
| **A pass that buys at a booth** | Our server. It is not stored: it comes from a secret of the event, encrypted like the rest, and the number of the pass. Testnet only | Pay the bills that the phone with that pass signed | Anything else. It is not the attendee's account, no contract knows it, and it holds nothing from other events |
| **Organizer** (receives the sales) | In this testnet setup, a key in the server's environment | Receive the ticket price minus the fee | Change the contract |
| **Treasury** (Rumbo's fee) | In this testnet setup, a key in the server's environment | Receive the fee | Change the contract |

Details that matter. The code starts at [`stellar.ts`](../app/src/server/stellar.ts), which says what is in each file of [`stellar/`](../app/src/server/stellar):

- **`rumbo-pass` has no owner function.** The constructor fixes the organizer, treasury, door, asset, price, fee and capacity, and nothing in [`lib.rs`](../contracts/rumbo-pass/src/lib.rs) changes them or upgrades the code. That protects whoever already has a pass. It also means that a leaked door key cannot be replaced on a published event.
- **A channel only carries the call.** An account can be the source of [one transaction per ledger](https://developers.stellar.org/docs/build/guides/transactions/channel-accounts), so calls go out through several accounts that take turns ([`canales.ts`](../app/src/server/canales.ts)). When the account that has to authorize a call is also its source, the signature on the transaction is enough. With a channel as the source it is not, so the door, and whoever runs a vote, sign their own authorization, like a person does.
- **Test accounts are created before anybody needs them.** The server keeps up to forty already on the network ([`cuentas-listas.ts`](../app/src/server/cuentas-listas.ts)), so whoever signs up waits only for the contract. Taking one and storing it for that person is a single database transaction, and two servers never take the same: each one skips the row that the other is taking. When fewer than fifteen are left, the server creates the missing ones after it answers, all in one transaction. The sponsor puts in the XLM, and a channel sends it.
- **What a person signs is narrow.** With their own account, the server simulates the call and hands over one authorization entry: this contract, this function, this account, a nonce, and an expiry about five minutes ahead. The server accepts back only that same entry, signed by that account (`checkSignedAuthEntry`).
- **Someone who arrives from an imported list, at the door or in a team gets a test account**, also when Google sign-in is on, because they did not bring one. On mainnet that has to change ([#61](https://github.com/nema1502/rumbo/issues/61)).

There is a second set of keys that never touches the chain: the ones that sign the QR codes. Each event has an Ed25519 pair. The private half stays on the server; the scanner gets only the public half, so a lost volunteer phone cannot forge a pass ([`qr.ts`](../app/src/server/qr.ts)).

## 5. One event, from start to finish

Ana organizes a meetup for 80 people. Entry is free, and whoever wants the T-shirt pays 10 USDC. A sponsor pays for the coffee.

**1. Publish.** Ana picks a template and edits it. Publishing creates one `rumbo-pass` contract per ticket type with `createCustomContract`: price 0 for the free one, 10 USDC for the other, 2.5 percent fee, capacity 80 each, and room for 64 benefits so that she can add one later. As soon as the public ticket types have their contract, the page opens ([`publicar.ts`](../app/src/server/kit/publicar.ts)). If she already collects sign-ups on Luma, she imports the approved guests as a CSV and skips step 2.

**2. Sign up.** Bruno writes his name and email. The server gives him one of the test accounts that it keeps ready, calls `register` and pays the fee. Carla wants the T-shirt: `buy` moves 9.75 USDC to the organizer and 0.25 to Rumbo in the same transaction. If either transfer fails, neither happens and there is no pass.

```mermaid
sequenceDiagram
  participant C as Carla's device
  participant S as Rumbo server
  participant N as Stellar testnet
  C->>S: Sign up, with her own account
  S->>C: Single-use challenge
  C->>S: Challenge signed (SEP-53)
  S->>N: Simulate buy(Carla)
  N-->>S: What Carla has to authorize
  S->>C: That one authorization, unsigned
  C->>S: Signed
  S->>N: buy(Carla), fee paid by the server
  N-->>S: Pass number 1. 9.75 to the organizer, 0.25 to Rumbo
  S->>C: Her pass
```

**3. The pass.** It shows a QR that changes every 20 seconds. The phone builds each one by itself, with a key that only opens that pass and a certificate signed by the event, so it needs no signal. The scanner accepts the current window, the one before and the one after: an old screenshot does not get in ([`qr-codec.ts`](../app/src/lib/qr-codec.ts)). A printed pass carries a fixed QR, and the scanner says so.

**4. The door.** Diego volunteers. He types the code of the Gate station while he has signal, and his phone downloads the event's public key and the list of passes. From then on it decides alone: green, already in, or not valid. Each entry goes to a queue on the phone and, when there is signal, to the server. The server checks the QR signature again, writes the entry in the database and calls `check_in`, signed by the door account ([`escaner.ts`](../app/src/server/escaner.ts)). If a phone is dead, Diego finds the person by name and marks the entry by hand, and the panel shows that it was by hand.

**5. The coffee.** The coffee table has its own code, which can only redeem coffee. Before showing green it asks the server, if there is signal, whether another phone already served that person. Then `redeem` records it in the contract. Whoever has not checked in is refused by the contract, not only by the screen.

**6. The raffle.** `attendees()` returns the accounts that checked in, in order of arrival. For the draw, Rumbo freezes the list of passes that checked in and shows its SHA-256 on the event's screen before anyone draws. The winner has to be on that list.

**7. The check.** Ana presses "verify" in the panel. The server reads `info`, `attendees` and the `status` of each pass from the contracts and compares them with the database. What the chain has and the database lacks is added; what only the database has is listed as pending or as a difference (`refreshFromChain` in [`panel.ts`](../app/src/server/panel.ts)).

**8. The report.** The sponsor gets numbers, never names: how many came in and how many coffees were served. The report in the panel shows only the numbers, and the organizer can send it with a link that needs no key and can be turned off. The PDF version, made from the console with `pnpm informe`, also lists the contracts and a sample of the transactions, so the sponsor can check them ([`informe.ts`](../app/src/server/informe.ts)).

### A booth that charges

At an art fair the money is in what each booth sells. In Bolivia people already pay by reading the seller's QR, so here it is the same gesture, with test dollars. No contract of ours takes part: a sale is one payment of Circle's test USDC, from the buyer's account to the booth's, in one transaction that the server pays for.

```mermaid
sequenceDiagram
  participant B as Booth's phone
  participant S as Rumbo server
  participant P as Buyer's phone
  participant N as Stellar testnet
  B->>S: What was tapped, and the total on its screen
  S->>B: A bill, with the server's prices. It lasts five minutes
  B-->>P: QR, read with the phone's own camera
  P->>S: Which of my passes is good here? (signed)
  S->>P: Who charges, what for, how much
  P->>S: One tap: this bill, this amount (signed)
  S->>S: Sign the payment. Take the bill, writing down its hash
  S->>N: Send that payment
  N-->>S: In a ledger
  S-->>B: Paid
  S-->>P: Paid, with the receipt
```

- **Who pays.** The buyer's phone signs the bill and its amount with the key of their pass, the one that also makes the rotating QR ([`firma.ts`](../app/src/lib/cobros/firma.ts)). The QR shown at the door does not authorize a payment, so reading somebody's pass is not enough to charge them. The payment itself is signed by our server, also for someone who signed up with an account of their own, because it cannot sign for that one. The screen says whose pass is paying, and if the browser has two for that event, it asks.
- **From which account.** Each pass has one of its own to buy with, and it opens with the first purchase ([`cuentas.ts`](../app/src/server/cobros/cuentas.ts)). It is not the person's, which is the same in every event: anyone can be signed up somewhere else just by knowing their email, and that other pass would spend what they have here. And it is not the one on the pass, because the organizer knows whose that is, and would see on the public network who bought.
- **Once, whatever happens.** The payment is built and signed first. Then a single conditional `UPDATE` takes the bill and stores the hash of that payment, and only then is it sent ([`pagar.ts`](../app/src/server/cobros/pagar.ts)). Two taps, two tabs or two people at once: one takes the bill, and the others never send anything. If the server dies halfway, whoever looks next asks the network how that hash ended. While nobody knows, nobody builds another payment, and neither phone says that it failed.
- **When a payment is dead.** A transaction is good for a minute. The bill is released only if the network recorded it as failed, or if it does not know it, ledgers have closed after its deadline, and the node still remembers that time. If the node does not go back that far, the server asks Horizon, and believes that it does not know the payment only if Horizon is already past that time ([`red.ts`](../app/src/server/cobros/red.ts)).
- **The price comes from the server.** The booth's phone says what was tapped and what it adds up to. If another phone changed a price in between, the bill is not made.
- **Who sees what.** The booth sees what it sold, when, and for how much. The organizer sees each booth and the total. The sponsor's report has only the total. None of them sees who bought, and the database does not say it either: next to each sale there is a mark that only the pass that paid can make again, to open its receipt. When that person's data is erased the mark goes too, and the sale stays ([`comprador.ts`](../app/src/server/cobros/comprador.ts)). The transfer is public, like every payment here: from one account to another, without names.

`pnpm fair` runs a whole fair: six booths, twenty invented people and sixty sales, with attempts to charge twice in the middle. At the end it compares what was sold, what the panel says and the balance of each booth on the network, and then looks up every sale one by one. If a cent is missing, it fails ([`fair.mjs`](../app/scripts/fair.mjs)).

## 6. What goes on the chain and what does not

| On Stellar, public | In the database, private | Only on the phone |
|---|---|---|
| The account of each attendee | Name, email, diet, team, contact consent | The queue of scans not yet sent |
| Who joined a vote, and each vote with its option, but not whose it is | The question of the vote and the names of its options | The secrets of each voter, until their vote is seen on the chain |
| Pass number, checked in or not, order of arrival | Which person each account belongs to | The snapshot of the station, with the names it needs |
| Which benefit numbers were redeemed | What each benefit is called | A copy of the pass, encrypted, to reopen it offline |
| Price, fee, capacity, organizer, treasury, door | Station codes, panel keys, QR keys | The picture and the video of your day, until you share them. They never carry your QR |
| Every payment and its split | Booth visits, raffle lists, action log | The key of whoever sponsors an event, and the ones that each phone signs with |
| Every sale at a booth: from which account, to which one, and how much | What each booth sells and what was in each sale, with a mark instead of who paid | The bill the booth is building. The way back to a bill, while someone signs up |

No name, email or hash of them is ever sent to the network. An account is still a pseudonym: anyone who learns which account is yours can see which events it went to. Each test account belongs to one person across all the events of a server, and so does a wallet account. The one that buys at the booths is another, only for that event.

## 7. What happens when something fails

| What fails | What happens | Where |
|---|---|---|
| The venue has no signal | The scanner verifies the QR and decides with its own list and its own queue. The queue survives closing the page | [`cola.ts`](../app/src/lib/cola.ts), [`sw.js`](../app/public/sw.js) |
| Two tables without signal serve the same person | Both show green, because neither can know. On sync the contract refuses the second (`AlreadyRedeemed`) and the panel lists it under "Duplicates, review". It is detected, not prevented ([a way to prevent it](https://github.com/nema1502/rumbo/issues/349)) | `syncRedeem` in [`escaner.ts`](../app/src/server/escaner.ts) |
| The transaction is sent and the answer never arrives | The hash is stored before sending. The next attempt asks the network how that hash ended before sending another, so a cut never turns into a false duplicate | `previousAttempt` in [`escaner.ts`](../app/src/server/escaner.ts) |
| The RPC node is busy (`TRY_AGAIN_LATER`) | The same signed transaction is sent again, with growing waits of up to 23 seconds in all. After that it stays pending | `sendAndWait` in [`envio.ts`](../app/src/server/stellar/envio.ts) |
| A redemption arrives before that person's entry | The contract answers `NotCheckedIn`. It is kept and retried after the entry | `syncRedeem` |
| One check-in of a batch does not go in | The others do. That one stays in the phone's queue and is tried again | `processScanItems` |
| The payment cannot be made | `NotPaid`, the whole call is undone, and there is no pass | `pay` in [`lib.rs`](../contracts/rumbo-pass/src/lib.rs) |
| Two server instances want to send at once | Each sending account has its own turn: a row in the database with a lease, renewed while the work goes on. An instance that finds one taken tries another. If an instance dies, the lease expires: after 75 seconds for a channel, longer than its transaction can still go in, and after 30 for the sponsor | [`canales.ts`](../app/src/server/canales.ts), [`compartido.ts`](../app/src/server/compartido.ts) |
| The connection to the node is cut, and nobody knows whether a call to a contract went in | The same signed transaction is sent again, which cannot repeat it, and the server keeps asking for its hash. Its account sends nothing else until there is an answer or the transaction expires, a minute after it was built. The other accounts go on | `sendAndWait` |
| The contract changed between the simulation and the ledger, because others got in first | Each call declares more than the simulation used: 25% more instructions and 2 KB more to write. If it still fails without a reason from the contract, it is simulated and sent once more | `leaveRoom` and `invoke` in [`llamadas.ts`](../app/src/server/stellar/llamadas.ts) |
| No test account is ready, or the testnet was reset and they are gone | Friendbot creates the account, and that person waits for one more ledger. A sign-up never stops because of this. The accounts that the network no longer knows are dropped and replaced | [`cuentas-listas.ts`](../app/src/server/cuentas-listas.ts) |
| A channel does not exist yet, or runs out of XLM | Friendbot funds it in the background. Meanwhile the others are used, or the sponsor if there is none. Whoever is waiting for the sponsor moves to a channel as soon as one is ready | [`canales.ts`](../app/src/server/canales.ts) |
| A booth's sale is cut anywhere: a double tap, no signal, or a server that dies between signing, sending and writing it down | The bill was taken with the hash of its only payment before sending it. The next look asks the network about that hash, sends the same transaction again if it never arrived, and releases the bill only when that payment can no longer go in. The buyer's phone repeats the same request until it knows | `payCharge` and `settle` in [`pagar.ts`](../app/src/server/cobros/pagar.ts) |
| The network refuses a sale, for example because the price of the USDC moved | It is built again, up to three times. After that both phones say that nothing was charged | `payCharge` |
| Publishing stops halfway | Each contract is saved as it is created, and the next attempt continues from there | `publishStep` in [`publicar.ts`](../app/src/server/kit/publicar.ts) |
| The database falls behind the chain | "Verify" in the panel brings back the check-ins and redemptions it is missing. Names cannot be rebuilt from the chain | `refreshFromChain` |
| A pass or attendance badge is about to be archived | [`extender-ttl.mjs`](../app/scripts/extender-ttl.mjs) lists what expires within 30 days and renews it with `--execute`. It does not run on its own, it has only been tested against a simulated RPC, and the script does not restore archived entries or renew badge balances | `extend_ttl` in the contract |

## 8. Measured costs and times

Measured on testnet on 26 December 2026 (the explorer shows 27 December, in UTC) with [one contract](https://stellar.expert/explorer/testnet/contract/CCATYFW652NMLZV7HQVG4DL33DKROYGJG2PX4UIWRF27DCQTFX7OTFQZ), created only for this: 21 people registered, 20 checked in and redeemed one benefit, one transaction after another. These are the fees the network charged, and the server paid all of them.

| Step | The first one in each contract | Each one after that |
|---|---|---|
| Create the contract of a ticket type | 0.0057 XLM | |
| `register` | 0.1201 XLM | 0.0371 XLM |
| `buy` | 0.1210 XLM | 0.0380 XLM |
| `check_in` | 0.0251 XLM | 0.0083 to 0.0084 XLM |
| `redeem` | 0.0022 XLM | 0.0022 XLM |

(`buy` comes from the two purchases of a separate walkthrough.)

Since 27 December each call declares some room to spare, and part of that is charged. With 34 people that day, `register` cost 0.0372 XLM, `check_in` about 0.0085 and `redeem` 0.0023.

**Measured again on 30 December**, in [the run of the ten commands on Linux](https://github.com/nema1502/rumbo/actions/runs/52729355022). The same calls cost more than four days earlier, and we do not know why yet. These are medians of what each one paid:

| Call | Fee charged | How many |
|---|---|---|
| `register` | 0.0705 XLM | 109 |
| `buy` | 0.0716 XLM | 3 |
| `check_in` | 0.0152 XLM | 29 |
| `redeem` | 0.0035 XLM | 3 |
| `claim`, the badge | 0.2144 and 0.2165 XLM | 2 |
| `enroll`, to join a vote | 0.0458 XLM | 3 |
| `vote` | 0.0413 XLM | 3 |

- **Per person:** someone who signs up, checks in and redeems two benefits costs about **0.09 XLM** in fees, and about 0.31 with the badge. For 100 people that is about 9 XLM, or 31. On 26 December it was 0.050.
- **Why signing up is the expensive step:** it writes a new pass and pays its storage for 120 days in advance. The first one also renews the contract and its code.
- **Check-in grows slowly**, by about 0.000002 XLM for each person already inside, because the list is stored as one entry.
- **Accounts are apart.** On testnet, the sponsor puts 2 XLM in each test account that waits ready, and in someone's own account when it does not exist yet. They stay in that account. Friendbot funds the other test accounts. The account that a pass buys with at the booths starts with 100 XLM from the server, once. Whoever spends more than that, about 150 test dollars, gets the rest from friendbot.
- **Time:** between 4 and 5.5 seconds per transaction, from building it to seeing it confirmed. The door does not wait for it: the verdict comes from the phone.

Mainnet costs have not been measured, and network settings can differ.

**One sign-up, from the request to the pass.** Until 27 December the server created the account of each person while they waited, which takes a ledger, and then the contract wrote them down, which takes another. Now the account is already there. Measured that day on testnet, from our computer, five sign-ups of each kind, one after another:

| Sign-up | Creating the account | With an account ready |
|---|---|---|
| Free | 9.9 s on average, from 7.2 to 11.5 | 3.5 s, from 1.8 to 6.5 |
| Paid, 10 USDC | 13.7 s, from 12.4 to 16.6 | 11.2 s, from 9.0 to 12.8 |
| The guided sample event of `pnpm demo`, from pressing the button until the pass has arrived | 8.8 s, from 7.2 to 10.4 | 5.1 s, from 3.0 to 5.7 |

A free sign-up now waits for a single ledger, so its time depends on how much was left until the next one closed. The last row also counts drawing the pass. A paid one still waits for two ledgers: the test USDC first, and then the purchase. We have not measured this on the hosted copy yet.

**Many people at the same moment.** Measured on testnet on 27 December 2026 with `pnpm crowd`, one run of each. Everybody starts at once, on a new contract, the ticket is free, and the time includes getting each person their account. Friendbot created them, except in the last row, where forty were ready:

| People | Sending accounts | First one done | Last one done | Ledgers |
|---|---|---|---|---|
| 8 | 1, as it was before | 9.8 s | 44.3 s | 8 |
| 8 | 8 | 9.0 s | 10.0 s | [1](https://stellar.expert/explorer/testnet/contract/CAA26NPQWMJQO6IR7TDDUJTAG3VU5PK64FFQ3HRKAK4BDKBD4I4AOOS7) |
| 20 | 1, as it was before | 9.6 s | 105.1 s | 20 |
| 20 | 8 | 9.7 s | 20.2 s | [3](https://stellar.expert/explorer/testnet/contract/CA6DN2Y5YBT3HAQJE5DLARKHP2U6IYOJ2Y5RDSPJHWZL5LQBZIJPTGSK) |
| 20 | 8, with accounts ready | 3.5 s | 14.3 s | [3](https://stellar.expert/explorer/testnet/contract/CAUU4QR3P75PVKEYQ7MV5PLJKFGJHZM735JXPL3BHVZCC4J5DS5NOUGV) |

A minute before that last row, the same command without accounts ready took [9.4 and 20.0 s](https://stellar.expert/explorer/testnet/contract/CDR2LSZNRSOPV4CJ7YNDQ75LORDQIYQZQ75VKURG3U4BK3P7LO3HSLNM). What is left of the wait is the line for the eight sending accounts.

**Paid tickets still go one by one.** The purchase itself goes out through a channel, but before it each account needs its test USDC, and that goes through the sponsor. Eight purchases at the same moment, with the eight channels ready, finished between 14.7 and 49.2 s, and with accounts ready too, between 9.2 and 44.1 s.

**On a server that has just started**, when its channels do not exist yet, eight free sign-ups at once finished between 9.3 and 19.5 s.

**On the hosted copy**, on 27 December and before it kept any account ready, six free sign-ups at once finished between 13.0 and 13.8 s, each one through a different sending account.

The same day, [34 people](https://stellar.expert/explorer/testnet/contract/CBBVROLXGEUPHB7ET7PLJ2TLOJZFTAVTOMSNW4LHKCK24YZDL6NT6FM7) whose accounts already existed took 24.4 s to register, 25.5 s to check in, 24.3 s to redeem and 24.3 s to join a vote, all sent at once: five ledgers for each step, and none failed. In two more runs with 35 people, three of the 32 who joined a vote together failed the first time, because the list of the vote had moved on to a new page. The second attempt went in, on its own.

**One phone at the door.** The person does not wait for this: the phone says "in" at once, without asking anyone. This is how long the phone takes to get its queue onto the chain, and it matters because nobody can join the event's vote until their check-in is there. The same `pnpm crowd` measures it, on 27 December: one phone has already read everybody, and sends its queue to the same routes that the scanner uses.

| People | Sending accounts | Whole queue on the chain | People per minute | Ledgers |
|---|---|---|---|---|
| 20 | 1, as it was before | 99.7 s | 12 | [20](https://stellar.expert/explorer/testnet/contract/CBCTJGNZPSYX2AIZXUQOSTM6QZKPOR36BXOTKUM3VQ575JQNALEKOLI6) |
| 20 | 8 | 19.5 s | 62 | [4](https://stellar.expert/explorer/testnet/contract/CCLHLIVWFSOIYHWIPVWVPVNCIGIO3O3A3LL27HIVUEIZPOCCKON7LCSZ) |
| 50 | 8 | 33.2 s | 90 | [7](https://stellar.expert/explorer/testnet/contract/CDZQNO4PMYGODSMRN5FYPRAJI74DJA6VETNMDMSGWPUEEBUOIGIWYB2E) |

A phone sends one request, waits for the answer and sends the next. The first one carries two check-ins, and the answer says how many the server can send at once, which is how many of its accounts are ready. From there it is eight every five seconds. That is why the longer queue goes faster per person: the slow start weighs less. This ran on our computer, with its own database: we have not measured the door on the hosted copy.

**Two tables at the same instant.** To see the rule work without our server in the way, we skipped its queue and sent two valid transactions for the same person at once, paid by different accounts. Both pairs landed in the same ledger, and the contract accepted one of each:

| Call | Accepted | Refused by the contract |
|---|---|---|
| `check_in` | [`300303c4…`](https://stellar.expert/explorer/testnet/tx/300303c47b709a0526fdae05236e0b8592f305a571dfd4ec3bdfda6b71e8a93d) | [`4e2fe1c4…`](https://stellar.expert/explorer/testnet/tx/4e2fe1c48f839ef2e8cef2200f35769b3a2b5a461fd52ee02ec9ae73d6824ba0), `AlreadyCheckedIn` (#4) |
| `redeem` | [`bcd83a64…`](https://stellar.expert/explorer/testnet/tx/bcd83a64d2a1c2bf15d73cc8f96975300c47de81934b10474635a05769be6d93) | [`969a72a6…`](https://stellar.expert/explorer/testnet/tx/969a72a6653bacd5e08f874ae8748df243fae484620c03ea60ce22fe205438f7), `AlreadyRedeemed` (#6) |

**A sale at a booth.** Measured on testnet on 29 December 2026 with `pnpm fair`: 62 sales, up to ten at the same time. A sale costs **0.00001 XLM** in fees (100 stroops), and the server pays it. It is 0.00002 when the same transaction also buys test USDC, and 0.00004 on the first purchase of a pass, which opens its account too. Like the calls to the contracts, it offers up to 0.1 XLM for each operation, so that it still gets in when testnet is full: that is the most it can cost, and not what it costs. From the tap until both phones say that it is paid, half of the sales took 4.3 s or less, and the slowest 12.9 s ([a first purchase](https://stellar.expert/explorer/testnet/tx/73e9140c31e2be3be8493bd0c7c6f5dd92867e9c642b573e5a4f1e8c39ca4579), [a later one](https://stellar.expert/explorer/testnet/tx/eff995714b62d7ba94698cf149546574a0e6dcad74fa65d960f48c04f4212f31), and [the account of the booth that sold the most](https://stellar.expert/explorer/testnet/account/GCCVLJGASHTPNMQYKMCI3CNGGUB6XKUEZW2WBY3AHKVSJ2JV5JEP5FKS)). With two phones in a browser and one sale after another, that same day and on a busy laptop, the first purchase took 8.3 s and the next one 6.7 s. The time to read the QR is not in these numbers.

## 9. Limits

- **The chain proves "once", not "was there".** The door key lives on our server, so whoever runs the server could record an entry that never happened. [threat-model.md](threat-model.md) says what that allows and what would shrink it.
- **Anyone can take seats in a free event** by calling `register` on its contract with accounts of their own. It costs them the fee of each seat. After "verify", the panel shows how many passes each contract issued, so the gap is visible, but the seats are gone.
- **The event limit is enforced by Rumbo, not by the chain.** For an event of 80, free and paid public tickets share 80 places. Each contract still enforces its own limit independently; direct calls outside Rumbo bypass the shared limit. Invited roles (including speakers and staff) do not consume public places. Active and checked-in passes count even after revocation. Unsent imports and unsigned requests do not hold places. Before submission Rumbo reserves the place atomically on the pass row (migration 035). A definitive rejection releases it at once, and so does a transaction that expired without going in, when the node is up to date and can tell. The transaction hash is saved on the pass right before it is sent, so an interrupted sign-up can be settled later. No hash means nothing went out, and a retry sends it at once. With a hash, the retry asks the chain: it activates the pass if it is there, and sends again under the same reservation once the node has seen a ledger close after that transaction expired. Until then the reservation survives restarts and pins the ticket type, account and contract, so nobody is charged for two tickets. If the person never comes back, the place is not lost: before turning somebody away from a full event, Rumbo asks the chain about every interrupted sign-up, activates the ones that went in and frees the rest. The panel does the same when it compares with the chain.
- **One door account per contract**, and it cannot be changed after publishing.
- **1,000 people per ticket type**, because the attendance list is a single storage entry. A test fills it and measures the last check-in at about 44 KB, against a limit of 64 KB.
- **Eight transactions at a time, for everything.** One phone at the door gets there by itself: 90 check-ins per minute with 50 people, measured above. The steady pace is eight every five seconds, so 200 people behind one phone would be on the chain in a little over two minutes, and 300 in a little over three: that is a calculation, not a measurement. A second phone makes the line of people shorter, but not this queue, because all the phones, the sign-ups and the votes share the same eight accounts. `STELLAR_CHANNELS` goes up to 16, which we have not measured. Creating contracts and getting the test USDC for a paid ticket still go one at a time, through the sponsor.
- **Forty people in the same second.** That is how many test accounts wait ready. In a bigger burst, friendbot creates the rest: those people wait for one more ledger, and friendbot limits how many it takes at once. `pnpm spares --to 200` before the event, or `STELLAR_SPARE_ACCOUNTS`, raises it.
- **With a single account, about 12 check-ins per minute.** That is `STELLAR_CHANNELS=1`, or a server whose channels do not exist yet: the phone sends two per request, and the server writes one after the other. For 200 people that is about 17 minutes, also calculated. The scanner cuts a request after 120 seconds, so it does not send more than two until the server says that it can take them. If one is cut, it goes back to two, and stays there until a whole request goes in.
- **A booth cannot take its money out, or give it back.** Its account lives on our server, with test dollars. A sale is final once it is paid, and before that the booth can cancel the bill. For real money the account has to belong to the artist, and turning it into bolivianos is the work of a licensed service: Rumbo is not one.
- **300 booths per event**, and twelve products on each table.
- **A booth needs a signal to charge.** Its table and its bill stay on the phone, but the QR comes from the server. If the signal drops right after someone pays, the buyer's receipt arrives and the booth finds out when it is back.
- **The buyer pays from the browser that has their pass.** The camera opens the phone's usual browser. If the pass was only opened in another one, or in the app installed on an iPhone, which keeps its own storage, the page says that the pass is missing and how to bring it.
- **No refunds and no cancellation on the chain.** The organizer already has the money when the pass is issued. Revoking a pass from the panel stops it at the door, but does not touch the contract.
- **The organizer cannot choose the receiving account from the interface yet.** Sales go to the organizer account of the deployment.
- **Not audited, and testnet only.** The testnet runs protocol 30, and the contract is still built with the SDK for protocol 28 ([#154](https://github.com/nema1502/rumbo/issues/154)).

## 10. Where to look in the code

| To understand | Read |
|---|---|
| The rules of an event | [`contracts/rumbo-pass/src/lib.rs`](../contracts/rumbo-pass/src/lib.rs), and its 43 tests in [`test.rs`](../contracts/rumbo-pass/src/test.rs) |
| How a transaction is built, paid, sent and confirmed | [`app/src/server/stellar.ts`](../app/src/server/stellar.ts) is the way in. [`llamadas.ts`](../app/src/server/stellar/llamadas.ts) builds and signs a call, [`turnos.ts`](../app/src/server/stellar/turnos.ts) picks the account that pays, and [`envio.ts`](../app/src/server/stellar/envio.ts) sends it and waits. [`canales.ts`](../app/src/server/canales.ts) has the accounts that take turns, and [`cuentas-listas.ts`](../app/src/server/cuentas-listas.ts) the ones that wait ready |
| The secret vote | [`rumbo-vote`](../contracts/rumbo-vote/README.md), its circuit in [`circuits/vote`](../circuits/vote/README.md), and [`app/src/lib/voto`](../app/src/lib/voto), which makes the proof on the phone |
| The gate and the pool | [presence.md](presence.md), then [the gate](../contracts/rumbo-gate/src/lib.rs) and [the pool](../contracts/rumbo-pool/src/lib.rs) |
| The badge | [badge.md](badge.md), then [the contract](../contracts/rumbo-badge/src/lib.rs) and [`app/src/server/insignia`](../app/src/server/insignia) |
| A sign-up, with a test account or your own | [`app/src/server/evento/inscripcion.ts`](../app/src/server/evento/inscripcion.ts) |
| A sale at a booth, from the tap to the ledger | [`caja.ts`](../app/src/server/cobros/caja.ts) for the booth, [`pagar.ts`](../app/src/server/cobros/pagar.ts) for the buyer, and [`red.ts`](../app/src/server/cobros/red.ts) for the network |
| What the scanner decides, and how it syncs | [`app/src/lib/escaner-api.ts`](../app/src/lib/escaner-api.ts), [`app/src/server/escaner.ts`](../app/src/server/escaner.ts) |
| Why a contract refuses what it refuses | The tests next to each one: 110 in all, run with `cargo test --workspace` |
| The whole journey as a script | [`app/scripts/e2e-testnet.mjs`](../app/scripts/e2e-testnet.mjs), run by `pnpm verify` |

File names and comments are in Spanish, and function names in English: [what the words mean](../app/README.md#a-few-words-of-spanish).
