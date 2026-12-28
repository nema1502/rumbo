# rumbo-pool

A sponsor deposits USDC for an event, and the contract pays the organizer **for each person who was counted**. What is left goes back to the sponsor.

Nobody sends this contract a list of people. It reads the counter of a station in the event's [`rumbo-gate`](../rumbo-gate/README.md), where a person counts only if two phones signed: theirs and the one that read them. The sponsor can open that station and use their own phone, and then neither the event's server nor the organizer can add a visit without that phone.

Rust on Soroban, with `soroban-sdk` 30. One contract holds every pool. It has no owner, no fee and no upgrade function. It runs on testnet and has not been audited. **In the Rumbo app a sponsor opens one from their phone**, with a key that never leaves it, if the event chose it before publishing ([who holds each key](../../docs/presence.md#at-the-door-of-the-app)), and `/pozo/<contract>/<number>` shows any pool. No event has been paid this way: that sponsors want it is a hypothesis. To see it work, six attempts to cheat included, run [`pnpm presence`](../../docs/presence.md).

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
| The pool contract | [`CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B`](https://stellar.expert/explorer/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) |
| The gate of the sample event | [`CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP`](https://stellar.expert/explorer/testnet/contract/CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP) |
| Its ticket contract | [`CACGUFKVGA4HRUP7TKP5EJMZL7YINXIE5PZII7AE2NDP4WZKZWTRZFBG`](https://stellar.expert/explorer/testnet/contract/CACGUFKVGA4HRUP7TKP5EJMZL7YINXIE5PZII7AE2NDP4WZKZWTRZFBG) |
| USDC, Circle's on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

| Step | Transaction | Fee in XLM |
|---|---|---|
| The pool contract creates the gate | [`144fd09a`](https://stellar.expert/explorer/testnet/tx/144fd09a2e485c93a978d971b44ea116cf7ced46ec3e8a01088c7991e174cba0) | 0.1811 |
| The sponsor opens a station | [`8bb377f4`](https://stellar.expert/explorer/testnet/tx/8bb377f48c6c4375a0e29f785e0fd4f4da3a2062c45a3627e024c1c825b9505b) | 0.0320 |
| The sponsor authorizes a phone | [`10d8d499`](https://stellar.expert/explorer/testnet/tx/10d8d499cf0427a66ae3cac3c074e2b39fa2363319d01cc6cbd27fd43a388bba) | 0.0326 |
| The sponsor deposits 50 USDC and the organizer gets 10 | [`dbc079fa`](https://stellar.expert/explorer/testnet/tx/dbc079faa1fb972b4768bc56f2dde8b925ca1aa078ec595f31a93f721ed943c5) | 0.1039 |
| Three people counted, in one transaction | [`d0e02d1e`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) | 0.0743 |
| The pool pays 5 more | [`51981e54`](https://stellar.expert/explorer/testnet/tx/51981e540bee3bbc0979c785674612bb1db611ebb635ca15f81d5427093a6ad3) | 0.0010 |
| The organizer ends it early and 35 go back | [`de0c4033`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) | 0.0010 |

The public data is in [`presence.testnet.json`](../deploy/presence.testnet.json). [This page](https://rumbo-eventos.vercel.app/pozo/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B/1?lang=en) reads the pool from the network. To read it yourself:

```bash
stellar contract invoke --network testnet --send no \
  --id CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B \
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

With Rust 1.99.0 and `stellar-cli` 30.0.1 the build gives 12,016 bytes and this SHA-256: `258df9bea403213fe28bb233589a9cc483a4be9d3f6157318c97c76760f8111d`. It is the code on testnet, and [Contracts](../../.github/workflows/contracts.yml) builds it again on every pull request that touches the contracts, and compares every byte with [`contracts/wasm/`](../wasm).

One test goes through 24 combinations of advance and visits and checks, each time, that what went in is what came out.
