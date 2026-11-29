<div align="center">

# Rumbo

### Community events on Solana. Free sign-up or paid tickets, and the whole event run from one QR code.

[![CI](https://github.com/nema1502/rumbo/actions/workflows/ci.yml/badge.svg)](https://github.com/nema1502/rumbo/actions/workflows/ci.yml)
[![Built on Solana](https://img.shields.io/badge/built%20on-Solana-14f195?style=flat-square)](https://solana.com)
[![Network: devnet](https://img.shields.io/badge/network-devnet-ffc629?style=flat-square)](#evidence-on-devnet)
[![License: MIT](https://img.shields.io/badge/license-MIT-14b8a6?style=flat-square)](LICENSE)

**[Live demo](https://rumbo-solana.vercel.app)** | [Español](README.es.md) | [What it solves](#what-it-solves) | [Built in the hackathon](#built-in-the-hackathon-and-what-existed-before) | [How it works on Solana](#how-it-works-on-solana) | [Evidence on devnet](#evidence-on-devnet) | [Run it](#run-it) | [Tests and CI](#tests-and-ci) | [Team](#who)

</div>

---

A community event today is six tools and a spreadsheet. Registration lives in one tool, badges in another, lunch vouchers are paper or a column someone ticks by hand, merch is sold over chat messages, and the sponsor report is written from memory.

**Rumbo puts the whole event in one place.** Sign-up is free, and anything paid (ticket, merch, workshop) is optional. Each attendee gets a credential with a QR code. Volunteers scan it to check people in and to hand out what each person is entitled to: lunch, a t-shirt, a prize. Every entry and every redemption happens once, and the sponsor sees exactly what was delivered.

Rumbo runs on Solana. We built its Solana layer for the Dev3pack global hackathon. **There is no custom program.** Rumbo calls Solana's native programs (System, Memo and SPL Token) from TypeScript, and the network itself refuses the second sign-up, the second entry and the second redemption.

## What it solves

- **One tool for the whole event:** sign-up, credential, check-in, redemptions, prizes, teams and the sponsor report.
- **Paid tickets without a payment processor:** the buyer pays the organizer and the platform fee goes to the treasury in a single transaction. If anything fails, nothing is charged.
- **A "once" that nobody can edit:** each entry and each redemption is an account on the ledger. A database row can be changed by anyone with access to it. An account cannot be created twice.
- **Nothing to install for the attendee:** no wallet and no balance. The server pays the fees and the rent.
- **No personal data on the ledger:** names and emails stay in the database. The chain sees one account per person.

## Built in the hackathon, and what existed before

**Before the hackathon.** The events app: the public event page, sign-up, the credential with a rotating QR, the scanner that works offline, the organizer dashboard, sponsor booths, teams, prizes, the LinkedIn badge, the Luma list import, the API and the MCP server. It ran on another network (the Stellar test network) and was used at a real event of 136 people on 21 November 2026. That contract stays in [contracts/rumbo-pass](contracts/rumbo-pass/README.md), and without `RUMBO_CHAIN` the app still runs on that network. On Solana it is not used.

**During the hackathon.** Everything that makes it run on Solana:

- The whole Solana layer, in `app/src/server/solana/`: type registries, credentials, entries, redemptions, the paid purchase with its fee split, status and attendee listing.
- Its wiring into the app, selected with `RUMBO_CHAIN=solana`, with explorer links for addresses and signatures.
- Its tests, which run without a network, and the CI that runs them on every push and pull request.
- The devnet walkthrough script, `app/scripts/solana-recorrido.mjs`.
- This documentation.

## How it works on Solana

Every record is an account derived from the server key with `createAccountWithSeed`. The System Program cannot create the same account twice, and that is the guarantee.

| Step | What is created | What the network enforces | Memo |
|---|---|---|---|
| New credential type | The type registry, a derived account. Its config (price, capacity, 64 redemption slots, fee, organizer, treasury) goes in the memo of the transaction that creates it | The registry address is the type | The config |
| Free sign-up | One derived account per credential. The credential number lives in its lamports | A second sign-up for the same person fails: the account already exists | `rumbo\|pass` |
| Paid ticket | The same credential account, plus two token transfers in the same transaction: the price to the organizer and the fee to the treasury (test USDC, a 6-decimal SPL mint) | Atomic: if the payment or the account fails, nothing is charged | `rumbo\|buy` |
| Check-in | One derived account per entry. Entries are counted in the registry's lamports | A second entry fails: the account already exists | `rumbo\|in` |
| Redemption | One derived account per credential and benefit | A second redemption of the same benefit fails: the account already exists | `rumbo\|rd` |

Every transaction carries a readable memo and touches the type registry, so the whole history of a type is listed in the explorer, on the registry address.

```
attendee phone              server                          Solana devnet
---------------        ---------------------        --------------------------------------
 QR credential  ---->  checks capacity, order  --->  createAccountWithSeed + memo
 volunteer scan        pays fees and rent            System Program: "already in use"
                       signs as the server           = the second attempt is refused
                                                     SPL Token: organizer + treasury, one tx
```

Two honest limits. The server checks the capacity and the rule "check in before redeeming" before it sends the transaction. The network enforces the "once", not those two rules. And there is no custom program yet: it is the next step, and it would move those two rules on-chain. The details are in [docs/solana.md](docs/solana.md).

## Evidence on devnet

The server address signs every registry, credential, entry and redemption:

[`44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr`](https://explorer.solana.com/address/44mrvvZBdYQtRoeHtEXh3AaZFenvvU2X9GnRsjW6ShWr?cluster=devnet)

Transactions from the walkthrough (free sign-up, paid ticket, check-in, redemption and the refused repeats):

| Step | On the explorer |
|---|---|
| Registry of a free credential type (capacity 5, 64 redemption slots) | [`6dP4YEWRupYrKdfk5pjNYqXZTfmhqCJUhznwV8hLZPK6`](https://explorer.solana.com/address/6dP4YEWRupYrKdfk5pjNYqXZTfmhqCJUhznwV8hLZPK6?cluster=devnet) |
| Free sign-up, credential number 1 | [`5KV8RnZYqF...`](https://explorer.solana.com/tx/5KV8RnZYqFYCY9D8D5Ns9kVENErdYm7dyCVXH3mVdFRH14HedvYy3beWZxxWXyVE4vy7c24RWyoPRwCEANz7ptDE?cluster=devnet) |
| Check-in at the door | [`2oFBRE3Nem...`](https://explorer.solana.com/tx/2oFBRE3NemAMyPT4P1fTLrjpuuDChZjKvhhJzTRUxhWPAT8nZMmNGvyz31b4kYbZdXxqTVAHoeRemUxZ3YiqwBWy?cluster=devnet) |
| Redemption of benefit 0 | [`3qbiFiBjr3...`](https://explorer.solana.com/tx/3qbiFiBjr3zhJbyhznxynYZm4bkQyYeirfn4Rtah1cMiPfFGnX8a8FxAUkFDjVd9i74HYTMyywtqt1CLxRkqdgRb?cluster=devnet) |
| Registry of a paid type (10 test USDC, 2.5 percent fee) | [`AmfLwd3XeUvfeAP2WJugUMM4Yx8QQGVh19KGhNJoCQ45`](https://explorer.solana.com/address/AmfLwd3XeUvfeAP2WJugUMM4Yx8QQGVh19KGhNJoCQ45?cluster=devnet) |
| Paid ticket: 9.75 to the organizer and 0.25 to the treasury, in one transaction | [`V2ta76ECis...`](https://explorer.solana.com/tx/V2ta76ECisQwd69dDP32k5ajMGUkV2QoJvuBiM7mRm4PQfoAkJueJFgtcjujjSdSyVfebkyVujnb8hj5zJdYt9S?cluster=devnet) |
| Test USDC mint | [`9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe`](https://explorer.solana.com/address/9qkVKvzU3r8Byxe8g87X2DX4np8en82gvHXfGpzJdUbe?cluster=devnet) |

In the same run, the second sign-up, the second entry, the second redemption and a redemption before check-in were all refused. The full transcript is in [app/demo/solana-devnet.txt](app/demo/solana-devnet.txt).

## Run it

The app lives in `app/`. You need Node 24 and pnpm.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
cp .env.example .env.local
```

Set these variables in `app/.env.local`:

| Variable | What it does |
|---|---|
| `RUMBO_CHAIN=solana` | The server uses the Solana layer |
| `NEXT_PUBLIC_RUMBO_CHAIN=solana` | The pages show Solana addresses and explorer links |
| `SOLANA_RPC_URL` | The RPC endpoint (a devnet URL) |
| `SOLANA_SECRET_KEY` | The server key. It signs and pays. Never commit it |

```bash
pnpm dev                            # the app on http://localhost:3000
node scripts/solana-recorrido.mjs   # the walkthrough on devnet, prints each signature
```

The server account needs devnet SOL for fees and rent. The test USDC is a 6-decimal SPL mint on devnet.

## Tests and CI

```bash
cd app
pnpm typecheck
pnpm test        # node --test, with an in-memory stand-in for the chain: no network
pnpm test:pg     # the same tests on Postgres: pglite and the production driver
pnpm build
```

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs these steps, after `pnpm install --frozen-lockfile`, with Node 24 on every push to `main` and on every pull request. It uses no secrets, runs on the `pull_request` event, and cancels older runs of the same branch.

## Who

Rumbo is made in Santa Cruz de la Sierra, Bolivia, by its two founders: [Nicolás Emir Mejía Agreda](https://github.com/nema1502), product and smart contracts, and [Guido Salazar](https://github.com/GuidoSV7), full-stack development. [María Aguilera](https://www.linkedin.com/in/mar%C3%ADa-aguilera-82a494381/) works on marketing and product.

Questions and ideas: open an issue.

## License

[MIT](LICENSE).
