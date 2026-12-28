# rumbo-gate

The door of an event, on Stellar. A person counts as present only when **two phones signed**: the one of the person who attends and the one that read their QR. Both can sign without a connection, and anyone can send the signatures later, up to ten people per transaction.

It exists so that somebody who pays for an event does not have to believe the event's server. [`rumbo-pool`](../rumbo-pool/README.md) reads the counters of this contract and pays in USDC for each person.

Rust on Soroban, with `soroban-sdk` 30. It runs on testnet and has not been audited. [`pnpm presence`](../../docs/presence.md) runs all of it on testnet. **The Rumbo app uses it only in the events that chose a sponsor who pays per person**, who [authorizes the phones at the door from their own](../../docs/presence.md#at-the-door-of-the-app). In the others it checks people in with one signature, the server's.

## The words

- **Pass.** The ticket contract of the event, [`rumbo-pass`](../rumbo-pass/README.md): one ticket per account, one check-in per ticket. The gate is the only account allowed to check people in on it.
- **Station.** A place that counts people. Station 0 is the door, and the organizer runs it. **Anyone can open their own**, without permission: a sponsor opens one for their booth.
- **Scanner key.** The key of a phone that reads. The person who runs the station authorizes it, from an hour until another.
- **Reading.** One person, read once at one station. It carries three signatures.

## The three signatures

| Who signs | What it says | Bytes |
|---|---|---|
| The event key, on the server | This phone belongs to this account, with this pass | 178 |
| The attendee's phone, every 20 seconds | I am at this station now | 122 |
| The phone that reads | I read this account, this ticket and this phone, at this station, at this time | 194 |

Ed25519 over bytes of fixed length. All three start with a label, the network and the address of the gate, so a signature is worthless on another network, at another event or as another kind of message. The layout is in [`messages.rs`](src/messages.rs), its mirror for the browser in [`presencia-mensajes.ts`](../../app/src/lib/presencia-mensajes.ts), and [`vectors.json`](vectors.json) ties the two: both test suites read it.

The attendee signs for one station because signatures are public once they are sent. Without it, whoever stole a scanner of one station could count there everybody who had signed at the door. The price is a step for the attendee: at a booth, they pick it on their ticket before showing the QR. That screen is not built.

## Functions

| Function | Who signs the call | What it does | Errors |
|---|---|---|---|
| `__constructor(organizer, operator, issuer, closes_at, grace)` | the deployer | Fixes the configuration and opens station 0. `operator` is the event's server, `issuer` the event key. `closes_at` is at most 366 days away, and `grace` at most 7 days | 109 |
| `add_pass(pass)` | `operator` | Accepts a ticket contract. It cannot be removed | |
| `open_station(admin) -> u32` | `admin` | Opens a station. Returns its number | |
| `set_key(station, key, from, until)` | the station's admin | Authorizes a phone or changes its hours. To retire it, `until` = now | 108, 109 |
| `record(read) -> u32` | nobody: the three signatures are the permission | Counts one person. Returns the station's counter. At the door, it also checks them in | 1, 100 to 108, 110 to 112 |
| `record_many(reads) -> Vec<u32>` | nobody | The same for many. One code per reading, 0 if it counted | returned per reading |
| `admit(entries) -> Vec<u32>` | `operator` | Checks people in with one signature: a printed QR, a search by name. **Adds to no counter** | returned per person: 1, 4, 100 |
| `redeem(pass, attendee, benefit)` | `operator` | Redeems a benefit on the pass | 1, 5, 6, 7, 100 |
| `config`, `station(id)`, `key(station, key)`, `presence(station, attendee)` | nobody, they are reads | | 108 in `station` |

No function changes the configuration, lowers a counter or upgrades the code.

**A gate with this code is not proof by itself.** On Stellar a contract can fill its storage with anything and then replace its own code with this one, so the hash matches and the counters are invented. That is why a pool accepts only the gates that its own contract created, with [`create_gate`](../rumbo-pool/README.md#functions): those start empty.

## Errors

Codes 1 to 7 are the ones of `rumbo-pass`. They are never renumbered.

| # | Error | When |
|---|---|---|
| 1 | `NoPass` | The account has no ticket |
| 4, 5, 6, 7 | `AlreadyCheckedIn`, `NotCheckedIn`, `AlreadyRedeemed`, `NoSuchBenefit` | What the pass answered to `admit` or `redeem` |
| 100 | `PassRefused` | The pass failed in some other way |
| 101 | `AlreadySeen` | That account was already counted at that station. If you are resending after a lost answer, it means it worked |
| 102 | `UnknownKey` | Nobody authorized that phone at that station |
| 103, 104 | `KeyNotValidYet`, `KeyExpired` | Read before or after the hours of the key |
| 105 | `ClockAhead` | The reading says it happened more than 10 minutes from now |
| 106 | `WindowMismatch` | The two phones signed more than one 20 second window apart |
| 107 | `UnknownPass` | That ticket contract is not from this event |
| 108 | `NoStation` | That station does not exist |
| 109 | `InvalidTerm` | Dates that make no sense |
| 110 | `UnsupportedAccount` | The attendee is a contract account (`C...`). They can enter with `admit`, but not count |
| 111 | `LateRead` | The key expired longer than `grace` ago |
| 112 | `GateClosed` | After `closes_at` nothing counts, so the counters stay fixed |

**A false signature has no code.** The network stops the whole call with `Error(Crypto, InvalidInput)`, and the gate cannot catch it: only another contract that calls the gate with a `try_` function can. If a batch fails that way, send the readings one by one to find it.

## Threat model

| Who | What they can do alone | What they cannot do |
|---|---|---|
| Rumbo's server (`operator` and event key) | Let someone in with one signature | Add to any counter: it has no authorized scanner |
| The organizer | Count invented people at their own door | Count anyone at a station that somebody else opened |
| Who runs a station | Count fewer people than came | Take back a reading that was already counted |
| A stolen scanner | Read for that station until its key is retired, and then only with earlier hours until `grace` runs out | Reuse what people signed at another station, or count someone whose phone did not sign for this one |
| Anyone | Send readings that both phones signed | Change a byte of them, or count them twice |

The first row holds while the organizer keeps their own key. If the server keeps it for them, as with the test accounts of a local copy, the server can also authorize a scanner.

What this does not solve:

- At their own door, the organizer can invent people with a computer: they have the links of their guest list.
- At somebody else's station, the organizer can still bring people with several phones. The counter counts tickets, not identity documents.
- **A sponsor's scanner key in the hands of the organizer is worth as much as the organizer's own door.** With the links of the guest list they can sign for the attendees too. The sponsor has to retire that key, and until `grace` runs out it can still count people with an earlier hour.
- Rumbo's server can delay readings or not send them. It cannot invent them without an authorized key, and anyone who holds them can send them. It can also refuse to certify a phone, and then that person cannot be counted at all.
- Rumbo would serve the page that signs, and certifies which key belongs to whom. A malicious version could sign more than it should. The code is open; that lowers the risk, it does not remove it.
- The time of a reading is declared by the phone that reads. It is believed until the grace of its key runs out.
- Accounts and times are public. There are never names or emails, but whoever knows someone's account sees when they came in.
- Someone who does not open their ticket on their phone enters anyway and does not count. With an imported guest list that can be most people.
- A QR shown over a video call works for about 40 seconds.

## Storage and costs

Every write keeps its entry alive for 120 days. What nobody touches for longer is archived, not forgotten: the network restores it on the next use and the person still counts once. There is a test for that.

Ten readings with 900 people already inside, measured against the compiled contract by a test that fails if they stop fitting:

| Resource | Used | Limit of one transaction |
|---|---|---|
| Instructions | 63.0 million | 400 million |
| Memory | 21.1 MB | 41.9 MB |
| Bytes written | 43,924 | 132,096 |
| Bytes of events | 3,880 | 16,384 |

Fees charged on testnet on 27 December 2026:

| Call | XLM |
|---|---|
| Create the gate, from the pool contract | 0.1811 |
| `add_pass` | 0.0117 |
| `open_station` | 0.0320 |
| `set_key` | 0.0326 |
| `record_many`, three people | 0.0743 |

The code of a contract pays rent too, and that is the expensive part. Keeping it for 180 days cost [24.5 XLM for the gate](https://stellar.expert/explorer/testnet/tx/293cd7a21a1cf10e35a52f718f53c95625607ebcae5dd4c22ec88c79ecd44f95) and [22.8 for the pool](https://stellar.expert/explorer/testnet/tx/d1cd8c955e18f4a1895ce9cdfe084732a64b596e7fb21caa684fc799c197786a). It is paid once for every event that uses that code. The [upload script](../deploy/upload-presence.mjs) pays it in advance; if nobody did, whoever made the first call would.

## Test and build

From the root of the repository:

```bash
cargo test -p rumbo-gate      # 17 tests, no network, against the real rumbo-pass
stellar contract build --locked --package rumbo-gate --meta "source_repo=github:nema1502/rumbo"
```

On Linux, with Rust 1.99.0 and `stellar-cli` 30.0.1, the build gives 14,109 bytes and this SHA-256: `8540edcd8c6a297d001cca7daf0ef344ad015411fc48cf587c076b2dcf31d58c`. It is the file in [`contracts/wasm/`](../wasm), which the tests use, and the code on testnet. On Windows the same code gives a file of the same size with some functions in another order, so the one that counts is the one GitHub builds. [Contracts](../../.github/workflows/contracts.yml) builds it on every pull request that touches the contracts, and fails if a single byte differs. If you change the contract, that failed run keeps the new file: save it there and run the tests again. `rumbo-pass` is built with CLI 28.1.0, because the CLI writes its version inside the WASM.

To check what is on the network:

```bash
stellar contract fetch --network testnet --id CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP --out-file gate.wasm
sha256sum gate.wasm contracts/wasm/rumbo_gate.wasm
gh attestation verify gate.wasm -R nema1502/rumbo     # GitHub built it from this repository
```

The run on testnet, with its links, is in the [README of the pool](../rumbo-pool/README.md#the-run-on-testnet).
