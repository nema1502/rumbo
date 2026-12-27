# Presence signed by two phones, and a pool that pays for it

A sponsor deposits USDC for an event. A contract releases it **for each person whose presence two phones signed**: the phone of the person who came and the one that read their QR. What is left goes back to the sponsor.

It runs on the Stellar testnet with the USDC that Circle issues there. One command shows all of it, the attempts to cheat included:

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm presence
```

It needs Node 24. It does not need a `.env` file, a database, Rust or any key, and it takes about three minutes.

## The problem

Someone who sponsors a community event usually pays before it, and afterwards gets photos and a spreadsheet written by the same people who received the money. If fewer people came, nothing comes back. If more came, the organizer cannot prove it. That is how we see it from organizing events: **we have not tested it with sponsors, and no event has been paid this way.** This is a hypothesis with a working test behind it.

## What exists

[Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) gives stamps for coming to an event. [ShowUp](https://github.com/bilalabic/showup) returns an attendee's own bond when the organizer signs their check-in. [Trustless Work](https://www.trustlesswork.com) releases escrow by milestone. Here it is the sponsor's money, it moves per person, and it takes the attendee's phone and the one that reads.

## The idea

The **gate** is the event's door contract. A **station** is a place in it that counts people.

1. The sponsor deposits, for example, 5 USDC per person for up to 10 people. The organizer can get a part in advance.
2. The sponsor opens their own station in the gate and authorizes the phone that will read there. Nobody has to give them permission.
3. When a person is read, their phone signs that it is at that station and the sponsor's phone signs that it read them. Neither needs a connection.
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
    A->>R: QR: I am at this station now (a new signature every 20 seconds)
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
| "I am at this station" | The attendee's phone | The sponsor cannot count someone who did not show their QR for that station |
| "I read them" | A phone the sponsor authorized | Neither the organizer nor the server can add a visit |

The contracts are [`rumbo-gate`](../contracts/rumbo-gate/README.md), which counts people, and [`rumbo-pool`](../contracts/rumbo-pool/README.md), which holds the money. Their pages have every function, every error and what each party can do alone.

## What the command does

It creates nine accounts with friendbot, buys 50 USDC from Circle's testnet issuer by swapping XLM on the network, and creates the pool contract and an event with its gate and its tickets. The pool contract creates the gate, so nobody can give it one with invented numbers inside. If nobody is selling that USDC at the moment, it says so and issues a test one, so the run never gets stuck. The phones are keys inside the script.

Then it goes through the event. The readings are signed with the network cut off. Every step is printed with its link, except the registrations and three setup calls, and the balances are read from the network before and after.

**The six attempts to cheat are really sent.** They are on the network as failed transactions. The command reads the reason that the network recorded for each one, and it ends with an error if the reason is not the expected one.

The explorer only says "Failed" for those. To see the reasons there, the command sends the four that have a code again, in one call to `record_many`: that one goes through, counts nobody and answers `102, 102, 101, 111`. For a single failed one, and for about a week, the network still has its events: `stellar tx fetch events --hash <hash> --network testnet`.

| Attempt | Why it fails |
|---|---|
| Rumbo's server certifies a phone of its own as Dani's and reads it itself | `UnknownKey` (102): the sponsor never authorized that phone |
| The organizer invents a person, with an account, a ticket and a phone, and reads them for the sponsor's station | `UnknownKey` (102): the same |
| The same reading is sent twice | `AlreadySeen` (101) |
| Ana's signature is used to count Dani | `Error(Crypto, InvalidInput)`: the signature is false |
| Someone steals the sponsor's phone and uses a signature Dani gave at the door | `Error(Crypto, InvalidInput)`: Dani signed for the door, not for that station |
| A phone that the sponsor retired reads Dani and says it was before | `LateRead` (111): its time to send old readings ran out |

An honest reading of Dani passes the simulation right before, so the refusals come from what was changed and not from Dani.

**It also shows two things that the contract allows.** The server lets Dani in with one signature: Dani enters and does not count. And the organizer counts the invented person at their own door. That works, and it is why a pool should look at a station the sponsor opened.

With `--fast` it does not wait for the event to close: the organizer ends it early, and it takes under two minutes. With `--test-usdc` it uses its own test USDC.

## A run

27 December 2026, from a clean clone, in 170 seconds. Every link opens the transaction, the failed ones too.

| Step | What the network answered | Transaction |
|---|---|---|
| The sponsor swaps XLM for 50 USDC | 50 USDC received | [`6c5d5e6a`](https://stellar.expert/explorer/testnet/tx/6c5d5e6a7c632ccbbff6eb3f4c9e8ba2b65ff8f50f6c797992096b6b95993e67) |
| The pool contract creates the gate of the event | a gate that starts empty | [`1268861f`](https://stellar.expert/explorer/testnet/tx/1268861f298e21fb74b552eca00386c44159344352bfb129dd0d4607de98d506) |
| The sponsor opens a station of their own | allowed, without asking anyone | [`5f45633f`](https://stellar.expert/explorer/testnet/tx/5f45633fb28e2b893839c5c626f02011ff35f25e16e08577b0c431beabb4def5) |
| The sponsor deposits 50 USDC | 10 paid to the organizer in advance | [`a9a06f01`](https://stellar.expert/explorer/testnet/tx/a9a06f01d79898f8799271ccb13cbb3fd82f42e2d3e2e7b6922a8bddc14444ab) |
| Three people counted, in one transaction | three codes, all 0 (0 means counted) | [`b29515b0`](https://stellar.expert/explorer/testnet/tx/b29515b0b87c49861447f769883618023acb8c3dc62608f2298b0352fa2a7884) |
| The pool pays for them | 5 USDC to the organizer | [`a09a1e76`](https://stellar.expert/explorer/testnet/tx/a09a1e7628a8c5e7a08a0658882ab7ce2cea35b0e0ebe7c64684c913b96461a0) |
| The server invents a visit | refused, `UnknownKey` (102) | [`4e3da88f`](https://stellar.expert/explorer/testnet/tx/4e3da88f8267bdac8da8895fa269d10c6a12b512c19692a9ee816a3a4ea2fead) |
| The organizer invents a person | refused, `UnknownKey` (102) | [`205360cd`](https://stellar.expert/explorer/testnet/tx/205360cd9e3e2397b131fbd1312a56f204eca3ea3497fe5b2fa6d697564dd5a8) |
| The same person twice | refused, `AlreadySeen` (101) | [`7aaedf59`](https://stellar.expert/explorer/testnet/tx/7aaedf59c58a322774eaf17188ab44e918eea7167a55255e25c58c0c4a780aa4) |
| Someone else's signature | refused, `Error(Crypto, InvalidInput)` | [`fe53c428`](https://stellar.expert/explorer/testnet/tx/fe53c428b04a3f2e03d5104809cc61de5447fc841b8c2f7240949ad5995d26d5) |
| A stolen phone reuses a door signature | refused, `Error(Crypto, InvalidInput)` | [`fb7a5243`](https://stellar.expert/explorer/testnet/tx/fb7a52435ca528f38231b11c68d261b53a2594d1571191a3fc6aa38491f2485c) |
| A retired phone lies about the time | refused, `LateRead` (111) | [`9df02cb5`](https://stellar.expert/explorer/testnet/tx/9df02cb5944ab9376f0bdb2d2ac2b38efdaaca193a3ddda034b6576a438cf4ca) |
| **The four that have a code, again in one call** | **102, 102, 101, 111: nobody counted. The explorer shows the codes** | [`2a5d01ea`](https://stellar.expert/explorer/testnet/tx/2a5d01eade3424a1c2efb1b3982d45ecd0803349eced49c517846e3030185824) |
| The server lets Dani in with one signature | allowed, and not counted | [`1e77e240`](https://stellar.expert/explorer/testnet/tx/1e77e2409cc92bf8f86afcda9fe70ea8f02a46721af70eace98f2e76ec282f73) |
| The organizer counts an invented person at their own door | allowed: it is their door | [`702f9eb4`](https://stellar.expert/explorer/testnet/tx/702f9eb4ab52793fc94d9ea35e8335ee5c5460eaeaaf92a92417b69349c97826) |
| Anyone closes the pool after the event | 35 USDC back to the sponsor | [`e63061e7`](https://stellar.expert/explorer/testnet/tx/e63061e742319d8c1a9c1ee585d28155cc68a530d0990775f8ee2ee70b4654eb) |

| USDC | Sponsor | Pool | Organizer |
|---|---|---|---|
| Before | 50 | 0 | 0 |
| After the deposit | 0 | 40 | 10 |
| After three people | 0 | 35 | 15 |
| After six attempts to cheat, and two more people inside | 0 | 35 | 15 |
| After closing | 35 | 0 | 15 |

| Contract | Address |
|---|---|
| The pool | [`CD7SRAD54HPQ4H5JQPUYFAFD33PHK7GJ7M5U242OCZXE5I6DFEX5TWGR`](https://stellar.expert/explorer/testnet/contract/CD7SRAD54HPQ4H5JQPUYFAFD33PHK7GJ7M5U242OCZXE5I6DFEX5TWGR) |
| The gate of the event | [`CBHRYJQBEHSJYSM35AVY7ULXVQNOUYV77D2WUZMBT47OCGWKIQDW3NG2`](https://stellar.expert/explorer/testnet/contract/CBHRYJQBEHSJYSM35AVY7ULXVQNOUYV77D2WUZMBT47OCGWKIQDW3NG2) |
| Its tickets | [`CCOMJZSLYQ67YSR2WFRHZBCRY6V5RQ2G3D6FOHZFSNX5F4PVDTS633ZD`](https://stellar.expert/explorer/testnet/contract/CCOMJZSLYQ67YSR2WFRHZBCRY6V5RQ2G3D6FOHZFSNX5F4PVDTS633ZD) |
| USDC, the one Circle issues on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

In a copy of the app, `/pozo/CD7SRAD54HPQ4H5JQPUYFAFD33PHK7GJ7M5U242OCZXE5I6DFEX5TWGR/1` shows the same pool, read from the network, in English and in Spanish. It warns that this pool is not in the contract we published: every run creates its own, and equal code does not prove that a contract started empty. [Why](../contracts/rumbo-pool/README.md#why-the-pool-creates-the-gates). The Solana edition does not have it.

## The limits

1. At their own door, the organizer can invent people with a computer: they have the links of their guest list. A pool on the door believes them.
2. At the sponsor's station, the organizer can still bring people with several phones. The counter counts tickets, not identity documents.
3. The sponsor can count fewer people: by not reading someone, or by not sending the reading. What was already sent cannot be undone.
4. Rumbo's server can delay readings or not send them. It cannot invent them without an authorized key. Anyone who has them can send them. It can also refuse to certify a phone, and then that person cannot be counted at all.
5. Rumbo would serve the page that signs, and it certifies which key belongs to whom. A malicious version could sign more than it should. The code is open: that lowers the risk, it does not remove it.
6. The time of a reading is declared by the phone that reads. It is believed until the grace of its key runs out, a week at most.
7. An event that moves to another date keeps the date of its gate. After it, people enter with one signature and do not count. The pool has to be cancelled and another one opened.
8. Everything about a pool is public: how much each brand put in, and at what time each account was read. There are never names or emails, but whoever knows whose account it is can see when they came.
9. Someone who does not open their ticket on their phone enters anyway and does not count. With an imported guest list that can be most people.
10. A QR shown over a video call works for about 40 seconds.
11. The rest does not go back by itself: someone has to ask the contract to close, and it can be anyone.
12. Until the gate closes, only the organizer can end a pool. The event chooses that date, up to 366 days away: the sponsor has to look at it before depositing.
13. If the organizer gets hold of a phone the sponsor authorized, they can invent people at that station too, with the links of the guest list. The sponsor has to retire that phone.
14. Equal code does not prove an honest pool contract. The one to use is [the one we published](../contracts/rumbo-pool/README.md#the-run-on-testnet), or one you saw being created.
15. No audit, and testnet only.

## What is missing for the app to use it at the door

**Today the app checks people in with one signature, the server's.** The contracts and this command work; the door of the app does not use them yet. What is left, tracked in [#184](https://github.com/nema1502/rumbo/issues/184):

- The attendee's phone creates its own key and shows a QR with its certificate, also without a connection. At a booth, the person picks the booth on their ticket first, because the signature says at which station they are.
- The scanner creates its key, signs each reading and keeps it until there is a signal.
- The organizer, or the sponsor, authorizes the scanners from a screen. With their own account, the wallet has to be able to sign that call, which we have not tested.
- When an event is published, the pool contract creates its gate, and it is added to the tickets.
- The server sends the readings in batches of ten. If one signature is false, it sends that batch again one by one.
- Screens to open a pool, to collect and to close it. Today there is only the page to look at one.
- A test of the new QR with real phones: low brightness, reflections and broken glass.

The bytes that each phone signs are already the same in the contract and in TypeScript. They are in [`presencia-mensajes.ts`](../app/src/lib/presencia-mensajes.ts), and both sides are tested against [the same file](../contracts/rumbo-gate/vectors.json).
