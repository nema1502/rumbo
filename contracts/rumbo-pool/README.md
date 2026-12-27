# rumbo-pool

A sponsor deposits USDC for an event, and the contract pays the organizer **for each person who was counted**. What is left goes back to the sponsor.

Nobody sends this contract a list of people. It reads the counter of a station in the event's [`rumbo-gate`](../rumbo-gate/README.md), where a person counts only if two phones signed: theirs and the one that read them. The sponsor can open that station and use their own phone, and then neither the event's server nor the organizer can add a visit without that phone.

Rust on Soroban, with `soroban-sdk` 30. One contract holds every pool. It has no owner, no fee and no upgrade function. It runs on testnet and has not been audited. **In the Rumbo app there is only a page to look at a pool**, `/pozo/<contract>/<number>`, and none to open one. No event has been paid this way: that sponsors want it is a hypothesis. To see it work, six attempts to cheat included, run [`pnpm presence`](../../docs/presence.md).

## An example

5 USDC per person, up to 10 people, with 10 USDC in advance. Three people come.

| Step | Sponsor | Pool | Organizer |
|---|---|---|---|
| The sponsor opens the pool: 50 go in, 10 go out in advance | -50 | 40 | 10 |
| Three people counted: 15 earned, 10 already paid | -50 | 35 | 15 |
| It closes, and the rest goes back | -15 | 0 | 15 |

The advance is a minimum on account, not an extra. If nobody comes, or if the organizer cancels, it does not go back.

## Functions

| Function | Who signs the call | What it does | Errors |
|---|---|---|---|
| `__constructor(asset, gate_wasm, operator)` | the deployer | Fixes the asset, the code of the gates it creates and the server that runs them | |
| `create_gate(salt, organizer, issuer, closes_at, grace) -> Address` | `operator` | Creates the gate of an event. Pools accept only these | 109, from the gate |
| `open(sponsor, gate, station, per_person, max_people, advance) -> u32` | `sponsor` | Takes `per_person * max_people` and pays the advance. Returns the number of the pool | 202, 203, 207, 208 |
| `settle(id) -> i128` | nobody | Pays what is owed for the people counted so far | 201, 204, 207 |
| `close(id) -> i128` | nobody, after the gate closes | Sends the rest back to the sponsor and pays what was pending. Returns what went back | 201, 205, 206 |
| `cancel(id) -> i128` | the organizer | The same, at any time: it is the organizer who stops earning | 201, 206 |
| `config`, `pool(id)` | nobody, they are reads | | 201 in `pool` |

The organizer and the closing date are not arguments of `open`. They come from the gate, which cannot change, so nobody can redirect the payment or move the date after the deposit. **Look at that date before depositing:** the event chose it, it can be up to 366 days away, and until then only the organizer can end the pool. To read it: `stellar contract invoke --network testnet --send no --id <gate> --source-account <any account> -- config`.

### Why the pool creates the gates

Checking the code of a gate is not enough. On Stellar a contract can fill its storage with invented counters and scanner keys, and then replace its own code with the good one: the hash matches. A gate deployed by the pool starts empty, because nothing ran there before. A test plants a station inside a gate with the right code and the pool refuses it.

**The same doubt applies to the pool contract itself, and a hash does not settle it.** Someone could publish one with the same code and a planted pool that takes the money of the others. Use the address in this page, or one whose first transaction you have seen: in the explorer it has to be the creation of the contract with this code.

## Errors

They are never renumbered.

| # | Error | When |
|---|---|---|
| 201 | `NoPool` | That pool does not exist |
| 202 | `InvalidTerms` | Amounts that make no sense, or a gate that already closed |
| 203 | `UnknownGate` | This contract did not create that gate |
| 204 | `NothingToRelease` | Everyone counted is already paid |
| 205 | `TooEarly` | `close` before the gate closes |
| 206 | `AlreadyClosed` | It was closed or cancelled before |
| 207 | `TransferFailed` | The organizer cannot receive the asset, for example without a trustline |
| 208 | `NotYourStation` | The station is not the door nor one opened by this sponsor |

If the sponsor does not have the money, `open` fails with the error of the asset contract.

## Threat model

| Who | What they can do | What they cannot do |
|---|---|---|
| Rumbo's server | Delay readings, or refuse to certify a phone | Make the pool pay, change it or touch the money |
| The organizer | Invent people, **if the pool looks at their door** | Invent them, if the pool looks at the sponsor's station and its phones are the sponsor's. Choose where the money goes |
| The sponsor | Count fewer people than came | Take the money out before the date, or take back a visit already counted |
| Who publishes another pool contract | Plant whatever they want in it before using this code | Touch the pools of this one |
| Anyone | Call `settle`, and `close` after the date | Receive a cent: the money goes only to that organizer and that sponsor |

Neither side can block the other. If the organizer cannot receive, the refund goes out and their part waits. If the sponsor cannot receive, the organizer is paid and the refund waits. Both have a test.

What this does not solve:

- **A pool on the organizer's door believes the organizer.** The safer option is a station opened by the sponsor.
- **The deposit is locked until the gate closes.** If the event is called off and the organizer does not cancel, the sponsor waits for the date.
- With the sponsor reading, the organizer can still bring people with several phones to the booth. The counter counts tickets, not identity documents.
- The sponsor can count fewer people: not reading someone, or not sending the reading. What was already sent cannot be taken back.
- The pool pays for the whole counter of the station, including people counted before it was opened. Two pools on the same station both pay.
- The money does not come back by itself: someone has to call `close`, and it can be anyone.
- An event that moves to another date keeps the date of its gate. After it, people enter and do not count. The organizer has to cancel the pool, and the sponsor opens another.
- Everything about a pool is public: how much each brand put in, and at what time each account was read.
- The issuer of the asset keeps the powers it has over it, such as freezing an account.
- The limits of the [gate](../rumbo-gate/README.md#threat-model) apply here too.

## The run on testnet

27 December 2026, with the USDC that Circle issues on testnet, bought on the network with XLM from friendbot. The sponsor used their own station.

| What | Where |
|---|---|
| The pool contract | [`CCXJUNYWESNDM55NCOXIN7MSPKHHRYYNZXTOL2QHTZ56ASUHEMZ3I64I`](https://stellar.expert/explorer/testnet/contract/CCXJUNYWESNDM55NCOXIN7MSPKHHRYYNZXTOL2QHTZ56ASUHEMZ3I64I) |
| The gate of the sample event | [`CAOMZGUE3ZCK7QVOP2L6N6H4PIXEBBR4VOJDDVYAE6HD234N43WW6OT4`](https://stellar.expert/explorer/testnet/contract/CAOMZGUE3ZCK7QVOP2L6N6H4PIXEBBR4VOJDDVYAE6HD234N43WW6OT4) |
| Its ticket contract | [`CDGMU54F6QC4HVX7FWILOUER4OLSV6CZFYLRBT5BI4V23KFQI5UEDV5O`](https://stellar.expert/explorer/testnet/contract/CDGMU54F6QC4HVX7FWILOUER4OLSV6CZFYLRBT5BI4V23KFQI5UEDV5O) |
| USDC, Circle's on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

| Step | Transaction | Fee in XLM |
|---|---|---|
| The pool contract creates the gate | [`9bb5af09`](https://stellar.expert/explorer/testnet/tx/9bb5af09728b411200c59ab0be8740517bf4079c1f6d158d6495a7451d9d77ce) | 0.1811 |
| The sponsor opens a station | [`c3cae38f`](https://stellar.expert/explorer/testnet/tx/c3cae38f60a3d4957556de489b1e3a85af1d53068701c4f4e0cf6e499c04235f) | 0.0320 |
| The sponsor authorizes a phone | [`b9506b72`](https://stellar.expert/explorer/testnet/tx/b9506b7264501bba6561082bf4c12c7ba26f6b810cc930ae0d6d18b584e091f2) | 0.0326 |
| The sponsor deposits 50 USDC and the organizer gets 10 | [`b4ef6b1f`](https://stellar.expert/explorer/testnet/tx/b4ef6b1fdeb675bf098b7e3f0c3aa36e0d56533b027b2318afe85f86a3e0bab5) | 0.1039 |
| Three people counted, in one transaction | [`4a0fb3ac`](https://stellar.expert/explorer/testnet/tx/4a0fb3acd143cd32f6a00dabd5e4705b458afba2f9605d7e2aba9805d3636726) | 0.0743 |
| The pool pays 5 more | [`7208c348`](https://stellar.expert/explorer/testnet/tx/7208c348b1cea2a306ae5ba2583060cbefdb0f65fc9d3542c4750dfa56a6c452) | 0.0010 |
| The organizer ends it early and 35 go back | [`8f3fd106`](https://stellar.expert/explorer/testnet/tx/8f3fd10635c1caf485031c2f83a7b2414821bca6d944e91a7b6911fac2354314) | 0.0010 |

The public data is in [`presence.testnet.json`](../deploy/presence.testnet.json). [This page](https://rumbo-eventos.vercel.app/pozo/CCXJUNYWESNDM55NCOXIN7MSPKHHRYYNZXTOL2QHTZ56ASUHEMZ3I64I/1?lang=en) reads the pool from the network. To read it yourself:

```bash
stellar contract invoke --network testnet --send no \
  --id CCXJUNYWESNDM55NCOXIN7MSPKHHRYYNZXTOL2QHTZ56ASUHEMZ3I64I \
  --source-account GDSD43JMYT3OSQH7HFZMU7LHBYAYKT2XTRQ4D4VAYR6M4SC5CF3BFNSD -- pool --id 1
```

To repeat the run with accounts of your own, with Node 24 and without Rust or keys:

```bash
(cd app && pnpm install)
node contracts/deploy/upload-presence.mjs
```

It takes about a minute and a half and checks every balance at the end. If nobody is swapping XLM for Circle's USDC at that moment, it says so and issues a test USDC. The keys of its accounts stay in `~/.rumbo`, outside the repository.

## Test and build

```bash
cargo test -p rumbo-pool      # 15 tests, no network, against the real gate and pass
stellar contract build --locked --package rumbo-pool --meta "source_repo=github:nema1502/rumbo"
```

With Rust 1.99.0 and `stellar-cli` 30.0.1 the build gives 12,016 bytes and this SHA-256: `258df9bea403213fe28bb233589a9cc483a4be9d3f6157318c97c76760f8111d`. It is the code on testnet, and [Contracts](../../.github/workflows/contracts.yml) builds it again on every pull request and compares every byte with [`contracts/wasm/`](../wasm).

One test goes through 24 combinations of advance and visits and checks, each time, that what went in is what came out.
