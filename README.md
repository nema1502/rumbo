<div align="center">

<img src="docs/img/banner.png" alt="Rumbo: run a whole event from one QR code. Three phone screens: the credential with its QR, the scanner showing Checked in, and the scanner showing Already redeemed." width="100%">

# Rumbo

### Community events on Solana. Free sign-up or paid tickets, and the whole event run from one QR code.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Built on Solana](https://img.shields.io/badge/built%20on-Solana-14f195?style=flat-square)](https://solana.com)
[![Network: devnet](https://img.shields.io/badge/network-devnet-ffc629?style=flat-square)](#evidence-on-devnet)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Live demo](https://rumbo-solana.vercel.app)** | [Demo video](https://youtu.be/5msUKPw5pb4) | [Español](README.es.md) | [Try it](#try-it-yourself) | [Who it is for](#made-for-solana-community-events) | [What it solves](#what-it-solves) | [Built in the hackathon](#built-in-the-hackathon-and-what-existed-before) | [How it works on Solana](#how-it-works-on-solana) | [Evidence on devnet](#evidence-on-devnet) | [Run it](#run-it) | [Tests and CI](#tests-and-ci) | [Use it](#use-it-at-your-next-event) | [Team](#who)

</div>

---

A community event today is six tools and a spreadsheet. Registration lives in one tool, badges in another, lunch vouchers are paper or a column someone ticks by hand, merch is sold over chat messages, and the sponsor report is written from memory.

**Rumbo puts the whole event in one place.** Sign-up is free, and anything paid (ticket, merch, workshop) is optional. Each attendee gets a credential with a QR code. Volunteers scan it to check people in and to hand out what each person is entitled to: lunch, a t-shirt, a prize. Every entry and every redemption happens once, and the sponsor sees exactly what was delivered.

Rumbo runs on Solana. We built its Solana layer for the Dev3pack global hackathon. **There is no custom program.** Rumbo calls Solana's native programs (System, Memo and SPL Token) from TypeScript, and even if the server slips or two volunteers scan at the same moment, the network itself refuses the second sign-up, the second entry and the second redemption.

<p align="center">
  <img src="docs/img/credential-and-scanner.png" alt="Three phone screens: the credential with its QR, the scanner at the gate showing Checked in, and the scanner showing Already redeemed on the second attempt" width="100%">
</p>
<p align="center">
  <img src="docs/img/organizer-panel.png" alt="The organizer panel with the live numbers of the demo event" width="49%">
  <img src="docs/img/explorer-history.png" alt="The Solana explorer listing the transactions of one credential type, each with its memo" width="49%">
</p>

## Try it yourself

Try the event day in about three minutes: you play the attendee and the volunteer. The demo event is live on devnet, Solana's practice network, and its door is open to anyone:

1. Open the [demo event](https://rumbo-solana.vercel.app/e/rumbo-demo-day) and sign up as a participant. It is free and asks for a name and an email. The demo sends no email, so an `@example.com` address is fine.
2. You get your credential with its QR, which changes every 20 seconds.
3. On a second device open [the scanner](https://rumbo-solana.vercel.app/scan) and enter the gate code `ZZ3PAXPREA3Y`. Scan your QR and you are checked in. Scan it again and the second entry is refused. With one device, tap "Copy the code" on the credential and use "Type the code" in the scanner.
4. Open the scanner again with the coffee table code `VR3WD5OBFTAK` and scan: redeemed the first time, refused the second.
5. Each of those steps is a transaction with its memo in the [history of that credential type](https://explorer.solana.com/address/HMuiXMVPsSoF2BtBrZTQLajcCpYKxRjoJP5xTSRpjyC4?cluster=devnet).

## Made for Solana community events

Rumbo is for the people who run the events where a community actually meets: meetups, hacker houses, workshops, university clubs and hackathons, the kind of events that Superteam chapters and local Solana communities organize all over the world.

- **One organizer, a few volunteers, a hundred people.** That is the event Rumbo is built for. It takes minutes to publish, and the door runs from any phone, even when the venue Wi-Fi drops.
- **Free to attend, like the events themselves.** Nobody needs to install a wallet or hold any money to get in. If a person signs in with Google or email, a Solana account is created for them behind the scenes and the credential is issued to it.
- **Everything that gets handed out is counted.** Lunch, t-shirts, swag and prizes are redeemed once per person, so a sponsor can see what was delivered and to how many people.
- **Paid tickets where cards do not work.** In many countries a community cannot charge by card. A ticket paid in USDC (a digital dollar) reaches the organizer in one transaction, with a 2.5 percent platform fee split in the same step. Today this runs on devnet, Solana's practice network, with test USDC, so no real money moves yet. Paid tickets do not go through the Google sign-in.
- **In the community's language.** The whole app is in English and Spanish from day one.
- **Already have your list somewhere else?** Import your attendee list from Luma and keep going.
- **Connect it to your own tools.** Rumbo has an API and an MCP server (a way for software assistants and agents to work with your event), free for your own events. If you do not code, you can ignore it.

## What it solves

- **One tool for the whole event:** sign-up, credential, check-in, redemptions, prizes, teams and the sponsor report.
- **Paid tickets without a payment processor:** the ticket price goes to the organizer and the platform fee to the treasury in a single transaction. If anything fails, nothing is charged. On devnet the buyer's account is a test account whose key the server holds, and the server mints the test USDC it needs, so the demo can buy with a zero balance.
- **Why a chain and not a unique constraint:** a database can refuse a second redemption too. What it cannot give is proof to someone outside it. A sponsor who paid for 100 lunches can count the redemptions on the explorer, where each one is a public transaction that nobody can erase, instead of trusting a spreadsheet from the organizer.
- **Nothing to install for the attendee:** no wallet and no balance. The server pays the fees and the rent.
- **No personal data on the ledger:** names and emails stay in the database. The chain sees one account per person.

## Built in the hackathon, and what existed before

**Before the hackathon.** The events app: the public event page, sign-up, the credential with a rotating QR, the scanner that works offline, the organizer dashboard, sponsor booths, teams, prizes, the LinkedIn badge, the Luma list import, the API and the MCP server. It ran on another network (the Stellar test network) and issued the 136 credentials of a real event on 21 November 2026. That contract stays in [contracts/rumbo-pass](contracts/rumbo-pass/README.md), and without `RUMBO_CHAIN` the app still runs on that network. On Solana it is not used.

**During the hackathon.** Everything that makes it run on Solana:

- The whole Solana layer, in `app/src/server/solana/`: type registries, credentials, entries, redemptions, the paid purchase with its fee split, status and attendee listing.
- Its wiring into the app, selected with `RUMBO_CHAIN=solana`, with explorer links for addresses and signatures.
- Its tests, which run without a network, and the CI that runs them on every push and pull request.
- Sign-in with Pollar on Solana, with Google or email: the free credential is issued to the Solana wallet that Pollar creates for the person, and the server checks with Pollar whose wallet it is.
- The devnet walkthrough script, `app/scripts/solana-recorrido.mjs`.
- This documentation.

## How it works on Solana

Every record is a 1-byte account derived from the server key, set up with `allocateWithSeed`, which needs the server's signature. The System Program refuses to allocate the same account twice, and that is the guarantee. Counts (credentials issued, entries) are the balance of two SPL mints per ticket type that only the server can mint, never lamports, which anyone can send to any account.

| Step | What is created | What the network enforces | Memo |
|---|---|---|---|
| New credential type | The type registry, a derived account. Its config (price, capacity, 64 redemption slots, fee, organizer, treasury) goes in the memo of the transaction that creates it | The registry address is the type | The config |
| Free sign-up | One derived account per credential. The credential number lives in its lamports | A second sign-up for the same person fails: the account already exists | `rumbo\|pass` |
| Paid ticket | The same credential account, plus the token transfers in the same transaction: the organizer's share and the treasury fee, or a single transfer when there is no fee or no separate organizer (test USDC, a 6-decimal SPL mint) | Atomic: if the payment or the account fails, nothing is charged | `rumbo\|buy` |
| Check-in | One derived account per entry. Entries are counted in a separate counter, an SPL mint that only the server can mint, created right after the registry | A second entry fails: the account already exists | `rumbo\|in` |
| Redemption | One derived account per credential and benefit | A second redemption of the same benefit fails: the account already exists | `rumbo\|rd` |

Every transaction that records something carries a readable memo and touches the type registry, so the whole history of a type is listed in the explorer, on the registry address. Right after the registry, a second transaction creates its two counters, with the memo `rumbo|count`. The only transaction without a memo is the setup before a purchase, which opens the token accounts that are missing and does not touch the registry.

**What it costs.** Measured on devnet: a free sign-up is one transaction with 5 instructions, an entry has 6 and a redemption has 4. Each one costs the server about 0.00066 SOL, which is the rent of a 1-byte account (655,320 lamports) plus the 5,000-lamport fee. An event of 100 people who sign up, check in and redeem twice comes to about 0.26 SOL. That rent stays locked: without a program there is no way to close those accounts.

```
attendee phone              server                          Solana devnet
---------------        ---------------------        --------------------------------------
 QR credential  ---->  checks capacity, order  --->  allocateWithSeed + memo
 volunteer scan        pays fees and rent            System Program: "already in use"
                       signs as the server           = the second attempt is refused
                                                     SPL Token: organizer + treasury, one tx
```

Two honest limits. The server checks the capacity and the rule "check in before redeeming" before it sends the transaction. The network enforces the "once", not those two rules. And there is no custom program yet: it is the next step ([#85](https://github.com/nema1502/rumbo/issues/85)), and it would move those two rules on-chain. After that comes the attendance badge as a token that cannot be transferred, issued to the person's wallet at check-in ([#86](https://github.com/nema1502/rumbo/issues/86)). The details are in [docs/solana.md](docs/solana.md).

**What if the server misbehaves?** It holds the only key, so it could record an entry that never happened, the same way any organizer could lie in their own database. What it cannot do is change the record quietly afterwards. The address of every record is derived from the credential type, the step and the person's account, so anyone can recompute it and look it up, and the transaction that created it stays in the public history.

## Evidence on devnet

The server address signs every registry, credential, entry and redemption:

[`44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr`](https://explorer.solana.com/address/44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr?cluster=devnet)

Transactions from the walkthrough (free sign-up, paid ticket, check-in, redemption and the refused repeats):

| Step | On the explorer |
|---|---|
| Registry of a free credential type (capacity 5, 64 redemption slots) | [`2LgVctouTTtkJtUD9xiXmjTNqdBoi5BM8FM18TF7oFaa`](https://explorer.solana.com/address/2LgVctouTTtkJtUD9xiXmjTNqdBoi5BM8FM18TF7oFaa?cluster=devnet) |
| Free sign-up, credential number 1 | [`4dDdYwtLrG...`](https://explorer.solana.com/tx/4dDdYwtLrGH4KV6FKEdkpHxodkDX8tiWu58SQuzAwmbzHfaKpoaiC3M4Ld4MdjyzdVxPE4RaoE7Pj3JzAfMtzxb6?cluster=devnet) |
| Check-in at the door | [`5oLMaw6b22...`](https://explorer.solana.com/tx/5oLMaw6b22911XCHXHDt47BByzK4746Szh1vZ7YLN84SuzTH9qTi25B166L22t9kpxdiPQvhk22ZCxczhwvN2D6a?cluster=devnet) |
| Redemption of benefit 0 | [`568WeojdsC...`](https://explorer.solana.com/tx/568WeojdsCKKeZZg2G1Q1g2qVZEuop3AAp2rFQksUNC2642e9p8iazQcFbzVccf3PnNxyx1hpPWhAf85XaPy5Av?cluster=devnet) |
| Registry of a paid type (10 test USDC, 2.5 percent fee) | [`CSzjA88gdWLqce7C4fZomKSK7AgBPrmXqmx26ARU7FhT`](https://explorer.solana.com/address/CSzjA88gdWLqce7C4fZomKSK7AgBPrmXqmx26ARU7FhT?cluster=devnet) |
| Paid ticket: 9.75 to the organizer and 0.25 to the treasury, in one transaction | [`64QxmqXbno...`](https://explorer.solana.com/tx/64QxmqXbno3BAnzZ5oYyEhXTGxtLvyxQf6p6fFZvbTSyhTt7iGmkiAR1gFqLpn13DEV8DWp7j4grTZ4jUQ1HGnEm?cluster=devnet) |
| Test USDC mint | [`9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe`](https://explorer.solana.com/address/9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe?cluster=devnet) |

In the same run, the second sign-up, the second entry, the second redemption and a redemption before check-in were all refused. The full transcript is in [app/demo/solana-devnet.txt](app/demo/solana-devnet.txt).

## Run it

The app lives in `app/`. You need Node 24 and pnpm.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
pnpm setup:dev   # creates your own .env.local with your own accounts; do not copy one from another machine
```

Set these variables in `app/.env.local` (do not overwrite it with `cp .env.example .env.local` if it exists):

| Variable | What it does |
|---|---|
| `RUMBO_CHAIN=solana` | The server uses the Solana layer |
| `NEXT_PUBLIC_RUMBO_CHAIN=solana` | The pages name Solana and show its addresses and explorer links; if unset, it is taken from `RUMBO_CHAIN` at build time (set it before the build) |
| `SOLANA_RPC_URL` | The RPC endpoint (a devnet URL) |
| `SOLANA_SECRET_KEY` | The server key: the JSON with its 64 bytes (the Solana CLI format). It signs and pays. Never commit it |

```bash
pnpm seed                           # the sample event, with its registries on Solana
pnpm dev                            # the app on http://localhost:3000
node scripts/solana-recorrido.mjs   # the walkthrough on devnet, prints each signature
```

The server account needs devnet SOL for fees and rent (https://faucet.solana.com); without it, `pnpm seed` cannot create the registries. The test USDC is a 6-decimal SPL mint on devnet.

## Tests and CI

```bash
cd app
pnpm typecheck
pnpm test        # node --test, with an in-memory stand-in for the chain: no network
pnpm test:pg     # the same tests on Postgres: pglite and the production driver
pnpm build
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs these steps, after `pnpm install --frozen-lockfile`, with Node 24 on every push to `main` and on every pull request. It uses no secrets, runs on the `pull_request` event, and cancels older runs of the same branch.

## Use it at your next event

If you run a meetup, a hacker house, a workshop or a hackathon and want to try Rumbo at your next one, [open an issue](https://github.com/nema1502/rumbo/issues/new) and tell us three things: what kind of event it is, roughly how many people, and what part of the day hurts the most (sign-up, the door, lunch, sponsors). We will write back and help you set it up.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [María Aguilera](https://www.linkedin.com/in/mar%C3%ADa-aguilera-82a494381/) works on marketing and product.

Questions and ideas: open an issue.

## License

[MIT](LICENSE).
