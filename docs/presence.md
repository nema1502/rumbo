# Presence signed by two phones, and a pool that pays for it

A sponsor deposits USDC for an event. A contract releases it **for each person whose presence two phones signed**: the phone of the person who came and the one that read their QR. What is left goes back to the sponsor.

It runs on the Stellar testnet with the USDC that Circle issues there. One command shows all of it, the attempts to cheat included:

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm presence
```

It needs Node 24. It does not need a `.env` file, a database, Rust or any key, and it takes about two and a half minutes.

## The problem

Someone who sponsors a community event usually pays before it, and afterwards gets photos and a spreadsheet written by the same people who received the money. If fewer people came, nothing comes back. If more came, the organizer cannot prove it. That is how we see it from organizing events: **we have not tested it with sponsors, and no event has been paid this way.** This is a hypothesis with a working test behind it.

## The idea

1. The sponsor deposits, for example, 5 USDC per person for up to 10 people. The organizer can get a part in advance.
2. The sponsor opens their own station in the event's contract and authorizes the phone that will read there. Nobody has to give them permission.
3. When a person is read, their phone and the sponsor's phone both sign. Neither needs a connection.
4. Later, anyone sends the signatures. The contract checks them and counts the person once.
5. The pool reads that counter and pays the organizer. When the event closes, anyone can send the rest back to the sponsor.

## Who signs what

```mermaid
sequenceDiagram
    participant S as Rumbo's server
    participant A as Attendee's phone
    participant R as Sponsor's phone
    participant G as rumbo-gate
    participant P as rumbo-pool
    R->>G: open a station, authorize this phone
    R->>P: deposit USDC (signed by the sponsor's account)
    S->>A: certificate: this phone belongs to this account, with this ticket
    Note over A,R: At the event, without a connection
    A->>R: QR: I am here now (a new signature every 20 seconds)
    R->>R: signs: I read this phone, at this station, at this time
    Note over R,G: When there is a signal
    R->>G: the three signatures, sent by anyone
    G->>G: checks them and counts the person once
    P->>G: how many people?
    P-->>P: pays the organizer, and later returns the rest
```

| Signature | Made by | What stops working without it |
|---|---|---|
| The certificate | The event key, on the server | An unknown phone cannot speak for an account |
| "I am here" | The attendee's phone | The sponsor cannot count someone who did not show their QR |
| "I read them" | A phone the sponsor authorized | Neither the organizer nor the server can add a visit |

The contracts are [`rumbo-gate`](../contracts/rumbo-gate/README.md), which counts people, and [`rumbo-pool`](../contracts/rumbo-pool/README.md), which holds the money. Their pages have every function, every error and what each party can do alone.

## What the command does

It creates nine accounts with friendbot, buys 50 USDC from Circle's testnet issuer by swapping XLM on the network, and creates an event with its gate, its tickets and its pool. If nobody is selling that USDC at the moment, it says so and issues a test one, so the run never gets stuck. The phones are keys inside the script.

Then it goes through the event. The readings are signed with the network cut off. Every transaction is printed with its link, and the balances are read from the network before and after.

**The five attempts to cheat are really sent.** They are on the network as failed transactions. The command reads the reason that the network recorded for each one, and it ends with an error if the reason is not the expected one.

| Attempt | Why it fails |
|---|---|
| Rumbo's server certifies a phone of its own as Dani's and reads it itself | `UnknownKey` (102): the sponsor never authorized that phone |
| The organizer invents a person, with an account, a ticket and a phone, and reads them for the sponsor's station | `UnknownKey` (102): the same |
| The same reading is sent twice | `AlreadySeen` (101) |
| Ana's signature is used to count Dani | `Error(Crypto, InvalidInput)`: the signature is false |
| A phone that the sponsor retired reads Dani and says it was before | `LateRead` (111): its time to send old readings ran out |

An honest reading of Dani passes the simulation right before, so the refusals come from what was changed and not from Dani.

**It also shows two things that the contract allows.** The server lets Dani in with one signature: Dani enters and does not count. And the organizer counts the invented person at their own door. That works, and it is why a pool should look at a station the sponsor opened.

With `--fast` it does not wait for the event to close: the organizer ends it early, and it takes a minute and a half. With `--test-usdc` it uses its own test USDC.

## A run

27 December 2026, from a clean clone, in 134 seconds. Every link opens the transaction, the failed ones too.

| Step | What the network answered | Transaction |
|---|---|---|
| The sponsor swaps XLM for 50 USDC | 50 USDC received | [`32388346`](https://stellar.expert/explorer/testnet/tx/3238834673d4dc61d5c32587605de3e69340b704bdd92960b7d3d65d74295883) |
| The sponsor opens a station of their own | allowed, without asking anyone | [`b1acca7b`](https://stellar.expert/explorer/testnet/tx/b1acca7bc63e983a1d2cff53d943aa94926965b99f0f19cd21e3d5759b0c165f) |
| The sponsor deposits 50 USDC | 10 paid to the organizer in advance | [`4a4f2188`](https://stellar.expert/explorer/testnet/tx/4a4f218806fea76bf0e935be384116e4366c1d5b83dfb1d181c45ff757b66134) |
| Three people counted, in one transaction | 0, 0, 0: all counted | [`a13bb392`](https://stellar.expert/explorer/testnet/tx/a13bb392700abfb787f6dc10edaefdb9241e6b6597b6caf6092b31e9caacad3a) |
| The pool pays for them | 5 USDC to the organizer | [`1c3ec960`](https://stellar.expert/explorer/testnet/tx/1c3ec9608f41aa5873f22dd621bf10d24ee27d6d58770619f1a41d724cc5ad92) |
| The server invents a visit | refused, `UnknownKey` (102) | [`2b6b6ce2`](https://stellar.expert/explorer/testnet/tx/2b6b6ce290cb82e074b627c5bb0ab4e705ab3f5874b7d79dd74ad08775bb0121) |
| The organizer invents a person | refused, `UnknownKey` (102) | [`83da63c4`](https://stellar.expert/explorer/testnet/tx/83da63c4b5c71986f72fd28ddc0c53d4374117fe550cc612b0d0a6bb92b7b98c) |
| The same person twice | refused, `AlreadySeen` (101) | [`9bb436d0`](https://stellar.expert/explorer/testnet/tx/9bb436d0b8425dc60e206d599eda76bd07c4a494476b80e7fdddcd9b37eacd9b) |
| Someone else's signature | refused, `Error(Crypto, InvalidInput)` | [`69b9c319`](https://stellar.expert/explorer/testnet/tx/69b9c3191c1eadf783bef05785ccdb855264e2cf7bf25c7f07becd5e2abe7644) |
| A retired phone lies about the time | refused, `LateRead` (111) | [`b1a84e96`](https://stellar.expert/explorer/testnet/tx/b1a84e96b7b58935d226d5a2a45dd342daa7f1b88b6c6c2b6206fffe38f6a7b4) |
| The server lets Dani in with one signature | allowed, and not counted | [`c59bd1bb`](https://stellar.expert/explorer/testnet/tx/c59bd1bbb02e237712a69c3b8b1ce479f6c2768c777ecb2b5fd10325c16fdc87) |
| The organizer counts an invented person at their own door | allowed: it is their door | [`4ffb944e`](https://stellar.expert/explorer/testnet/tx/4ffb944e7972bbc256fc3037812c30cf15d169bc937d39d2da0b198f5e9918a5) |
| Anyone closes the pool after the event | 35 USDC back to the sponsor | [`2e67ad46`](https://stellar.expert/explorer/testnet/tx/2e67ad4617713033d9e480f29ed0ad473c54970af38f568854513e00778cce25) |

| USDC | Sponsor | Pool | Organizer |
|---|---|---|---|
| Before | 50 | 0 | 0 |
| After the deposit | 0 | 40 | 10 |
| After three people | 0 | 35 | 15 |
| After five attempts to cheat, and two more people inside | 0 | 35 | 15 |
| After closing | 35 | 0 | 15 |

| Contract | Address |
|---|---|
| The pool | [`CAMWOBA3LQE7VJZSSODAK4LEAS3BZN2Z5KDMDAZ7YKDMWX7P4CTDXMMD`](https://stellar.expert/explorer/testnet/contract/CAMWOBA3LQE7VJZSSODAK4LEAS3BZN2Z5KDMDAZ7YKDMWX7P4CTDXMMD) |
| The gate of the event | [`CBFKFF32BEWFVXXIMK6KYMXRRFLFQ6EQLOYKK3APGEOYBWXM5BBUQPQA`](https://stellar.expert/explorer/testnet/contract/CBFKFF32BEWFVXXIMK6KYMXRRFLFQ6EQLOYKK3APGEOYBWXM5BBUQPQA) |
| Its tickets | [`CDUDLSPGI7PFR77VIFS6K7FIVMLI44K6SM4JE5A27H6INOESUUD6INPK`](https://stellar.expert/explorer/testnet/contract/CDUDLSPGI7PFR77VIFS6K7FIVMLI44K6SM4JE5A27H6INOESUUD6INPK) |
| USDC, the one Circle issues on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

In a copy of the app, `/pozo/CAMWOBA3LQE7VJZSSODAK4LEAS3BZN2Z5KDMDAZ7YKDMWX7P4CTDXMMD/1` shows the same pool, read from the network, in English and in Spanish. The Solana edition does not have it.

## The limits

1. At their own door, the organizer can invent people with a computer: they have the links of their guest list. A pool on the door believes them.
2. At the sponsor's station, the organizer can still bring people with several phones. The counter counts tickets, not identity documents.
3. The sponsor can count fewer people: by not reading someone, or by not sending the reading. What was already sent cannot be undone.
4. Rumbo's server can delay readings or not send them. It cannot invent them without an authorized key. Anyone who has them can send them.
5. Rumbo would serve the page that signs, and it certifies which key belongs to whom. A malicious version could sign more than it should. The code is open: that lowers the risk, it does not remove it.
6. The time of a reading is declared by the phone that reads. It is believed until the grace of its key runs out.
7. An event that moves to another date keeps the date of its gate. After it, people enter with one signature and do not count. The pool has to be cancelled and another one opened.
8. Everything about a pool is public: how much each brand put in, and at what time each account was read. There are never names or emails, but whoever knows whose account it is can see when they came.
9. Someone who does not open their ticket on their phone enters anyway and does not count. With an imported guest list that can be most people.
10. A QR shown over a video call works for about 40 seconds.
11. The rest does not go back by itself: someone has to ask the contract to close, and it can be anyone.
12. No audit, and testnet only.

## What is missing for the app to use it at the door

**Today the app checks people in with one signature, the server's.** The contracts and this command work; the door of the app does not use them yet. What is left:

- The attendee's phone creates its own key and shows a QR with its certificate, also without a connection.
- The scanner creates its key, signs each reading and keeps it until there is a signal.
- The organizer, or the sponsor, authorizes the scanners from a screen. With their own account, the wallet has to be able to sign that call, which we have not tested.
- When an event is published, its gate is created and added to the tickets.
- The server sends the readings in batches of ten. If one signature is false, it sends that batch again one by one.
- Screens to open a pool, to collect and to close it. Today there is only the page to look at one.
- A test of the new QR with real phones: low brightness, reflections and broken glass.

The bytes that each phone signs are already the same in the contract and in TypeScript. They are in [`presencia-mensajes.ts`](../app/src/lib/presencia-mensajes.ts), and both sides are tested against [the same file](../contracts/rumbo-gate/vectors.json).
