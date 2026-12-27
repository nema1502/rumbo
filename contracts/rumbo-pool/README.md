# rumbo-pool

A sponsor deposits USDC for an event, and the contract pays the organizer **for each person who was counted**. What is left goes back to the sponsor.

Nobody sends this contract a list of people. It reads the counter of a station in the event's [`rumbo-gate`](../rumbo-gate/README.md), where a person counts only if two phones signed: theirs and the one that read them. The sponsor can open that station and use their own phone, and then neither the event's server nor the organizer can add a visit without that phone.

Rust on Soroban, with `soroban-sdk` 30. One contract holds every pool. It has no owner, no fee and no upgrade function. It runs on testnet and has not been audited. **In the Rumbo app there is only a page to look at a pool**, `/pozo/<contract>/<number>`, and none to open one. No event has been paid this way: that sponsors want it is a hypothesis. To see it work, five attempts to cheat included, run [`pnpm presence`](../../docs/presence.md).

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
| `__constructor(asset, gate_wasm, operator)` | the deployer | Fixes the asset, the gate code it accepts and the server that has to run that gate | |
| `open(sponsor, gate, station, per_person, max_people, advance) -> u32` | `sponsor` | Takes `per_person * max_people` and pays the advance. Returns the number of the pool | 202, 203, 207, 208 |
| `settle(id) -> i128` | nobody | Pays what is owed for the people counted so far | 201, 204, 207 |
| `close(id) -> i128` | nobody, after the gate closes | Sends the rest back to the sponsor and pays what was pending. Returns what went back | 201, 205, 206 |
| `cancel(id) -> i128` | the organizer | The same, at any time: it is the organizer who stops earning | 201, 206 |
| `config`, `pool(id)` | nobody, they are reads | | 201 in `pool` |

The organizer and the closing date are not arguments. They come from the gate, so nobody can redirect the payment or choose a date that favors them.

## Errors

They are never renumbered.

| # | Error | When |
|---|---|---|
| 201 | `NoPool` | That pool does not exist |
| 202 | `InvalidTerms` | Amounts that make no sense, or a gate that already closed |
| 203 | `UnknownGate` | The gate has other code, other server, or that server never recognized it by adding a pass |
| 204 | `NothingToRelease` | Everyone counted is already paid |
| 205 | `TooEarly` | `close` before the gate closes |
| 206 | `AlreadyClosed` | It was closed or cancelled before |
| 207 | `TransferFailed` | The organizer cannot receive the asset, for example without a trustline |
| 208 | `NotYourStation` | The station is not the door nor one opened by this sponsor |

If the sponsor does not have the money, `open` fails with the error of the asset contract.

## Threat model

| Who | What they can do | What they cannot do |
|---|---|---|
| Rumbo's server | Delay readings | Make the pool pay, change it or touch the money |
| The organizer | Invent people, **if the pool looks at their door** | Invent them, if the pool looks at the sponsor's station. Choose where the money goes |
| The sponsor | Count fewer people than came | Take the money out before the date, or take back a visit already counted |
| Anyone | Call `settle`, and `close` after the date | Receive a cent: the money goes only to that organizer and that sponsor |

Neither side can block the other. If the organizer cannot receive, the refund goes out and their part waits. If the sponsor cannot receive, the organizer is paid and the refund waits. Both have a test.

What this does not solve:

- **A pool on the organizer's door believes the organizer.** The safer option is a station opened by the sponsor.
- With the sponsor's key, the organizer can still bring people with several phones to the booth. The counter counts tickets, not identity documents.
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
| The pool contract | [`CDFJT4TIKLW3QTMJOQFZGM2BVUWUMEBVH4HLVYCWVDEHFJZ4KQSVZJNC`](https://stellar.expert/explorer/testnet/contract/CDFJT4TIKLW3QTMJOQFZGM2BVUWUMEBVH4HLVYCWVDEHFJZ4KQSVZJNC) |
| The gate of the sample event | [`CAYZ2LICGEDJFBPFQ4EN6TD4HLVUGRJ7O662ANNFA6NU2KOAPPBA3P3U`](https://stellar.expert/explorer/testnet/contract/CAYZ2LICGEDJFBPFQ4EN6TD4HLVUGRJ7O662ANNFA6NU2KOAPPBA3P3U) |
| Its ticket contract | [`CBTDEFGAP6YTDDFRIB2N6NMQVVGL6YHXR7K2MWUWJQFB2QHJR2AWDD22`](https://stellar.expert/explorer/testnet/contract/CBTDEFGAP6YTDDFRIB2N6NMQVVGL6YHXR7K2MWUWJQFB2QHJR2AWDD22) |
| USDC, Circle's on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

| Step | Transaction | Fee in XLM |
|---|---|---|
| The sponsor opens a station | [`4c8a57c5`](https://stellar.expert/explorer/testnet/tx/4c8a57c5a7b142ad21b23128fc633c69da848b4f5502c49764a9826d1921c465) | 0.0320 |
| The sponsor authorizes a phone | [`bf245f53`](https://stellar.expert/explorer/testnet/tx/bf245f53853fb130ef850d9e67856247b3c8308065169a1a7d742c9b7efe1039) | 0.0326 |
| The sponsor deposits 50 USDC and the organizer gets 10 | [`7abc552f`](https://stellar.expert/explorer/testnet/tx/7abc552fa1c8ed10d5998f8d673e8dbbfa8c0fd1f522a8ecab219bab1c3516d5) | 0.1605 |
| Three people counted, in one transaction | [`a0e3f2f4`](https://stellar.expert/explorer/testnet/tx/a0e3f2f45c02814c731a84e5e080f1022a57879369d0abd4f0d1b0d5f144fec8) | 0.0741 |
| The pool pays 5 more | [`e119e2a7`](https://stellar.expert/explorer/testnet/tx/e119e2a747ff0ff2e4488e64d0a6b7cffccbfbbcd14821ec25881e2dd23b884f) | 0.0009 |
| The organizer ends it early and 35 go back | [`2bf8002b`](https://stellar.expert/explorer/testnet/tx/2bf8002b0be9f405ad1e8fb22978fd6f1adef702ba71360776bf4d10605b6dc4) | 0.0009 |

The public data is in [`presence.testnet.json`](../deploy/presence.testnet.json). To read the pool yourself:

```bash
stellar contract invoke --network testnet --send no \
  --id CDFJT4TIKLW3QTMJOQFZGM2BVUWUMEBVH4HLVYCWVDEHFJZ4KQSVZJNC \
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
cargo test -p rumbo-pool      # 13 tests, no network, against the real gate and pass
stellar contract build --locked --package rumbo-pool --meta "source_repo=github:nema1502/rumbo"
```

With Rust 1.99.0 and `stellar-cli` 30.0.1 the build gives 11,352 bytes and this SHA-256: `40d0dfd2c44bde78c00f1ac5a2f27e1e79cdb972e052a74295c0e9c1f000d6c9`. It is the code on testnet, and [Contracts](../../.github/workflows/contracts.yml) builds it again on every pull request and compares every byte with [`contracts/wasm/`](../wasm).

One test goes through 24 combinations of advance and visits and checks, each time, that what went in is what came out.
