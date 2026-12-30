# rumbo-pass

The pass of a Rumbo event, on Stellar. Rust on Soroban, with `soroban-sdk` 28. [En castellano](README.es.md).

Each ticket type of an event deploys its own contract, with its configuration fixed forever: who organizes, the Rumbo account that receives the fee, the door account (the volunteers' scanner), the asset it charges in, the price (0 for a free event), the fee in basis points, the capacity, and how many benefits can be redeemed.

It runs on testnet and has not been audited.

## What the network guarantees

- **One pass per account, and never more than the capacity.** Free with `register`, paid with `buy`.
- **The split happens in the same operation.** `buy` charges the price and, in the same invocation, sends the organizer their part and Rumbo its fee. The contract never holds a balance. If either transfer fails, there is no pass and nobody paid.
- **One check-in per pass**, and only the door account can record it. People cannot check themselves in.
- **Each benefit is redeemed once per pass**, signed by the door, and only after checking in.
- **`attendees()` lists who was checked in**, in order of arrival.

**What it does not guarantee:** that the person was there. Whoever holds the door key can check in someone who never came. The contract prevents repeating, not lying. See the [threat model](../../docs/threat-model.md).

Only accounts, benefit numbers and usage marks live on the chain. Names and emails stay in the app's database.

## Functions

| Function | Who signs | What it does |
|---|---|---|
| `__constructor(organizer, treasury, gate, asset, price, fee_bps, capacity, benefits)` | the deployer | Sets the configuration, once. `price` in the smallest unit of the asset (seven decimals for USDC), from 0 to `MAX_PRICE` (`i128::MAX / 10000`, so the fee never overflows). `fee_bps` from 0 to 10000, `capacity` from 1 to 1000, `benefits` from 0 to 64. An invalid configuration fails the deployment |
| `register(attendee) -> u32` | the person | Issues a free pass, only when `price` is 0. Returns the pass number (the first is 1) |
| `buy(buyer) -> u32` | the buyer | Charges `price` and splits it: `price * fee_bps / 10000`, rounded down, to `treasury`, and the rest to `organizer`. Returns the pass number |
| `check_in(attendee, by) -> u32` | `by`, which has to be `gate` | Records the entry, once. Returns the order of arrival (the first is 1) |
| `redeem(attendee, benefit)` | `gate` | Redeems benefit `benefit` (from 0 to `benefits - 1`), once per pass, after the check-in |
| `extend_ttl(holders) -> u32` | nobody | Keeps the event alive: 120 days for the contract and its code, the attendance list and the pass of each account in `holders`. Changes nothing else. Returns how many passes it extended |
| `status(who) -> PassStatus` | nobody, it is a read | `has_pass`, `number`, `checked_in`, and `redeemed` (benefits, in the order they were redeemed) |
| `attendees() -> Vec<Address>` | nobody, it is a read | Who checked in, in order of arrival |
| `info() -> EventInfo` | nobody, it is a read | The whole configuration, and the counters `issued` and `checked_in` |

`check_in` takes `by` so that, if one day an event has several doors, the signature still belongs to one specific account. Today any other value fails with `NotAuthorized` before asking for a signature.

There is no owner function and no upgrade function.

## Errors

The codes are part of the interface and are never renumbered. On the network they look like `Error(Contract, #n)`.

| # | Error | When |
|---|---|---|
| 1 | `NoPass` | The account has no pass |
| 2 | `AlreadyHasPass` | It already has one: one per account |
| 3 | `SoldOut` | The capacity was reached |
| 4 | `AlreadyCheckedIn` | Already inside |
| 5 | `NotCheckedIn` | Redeeming without having checked in |
| 6 | `AlreadyRedeemed` | That benefit was already redeemed with this pass |
| 7 | `NoSuchBenefit` | The event does not have that benefit |
| 8 | `NotAuthorized` | `by` is not the door account |
| 9 | `NotFree` | `register` on a paid event |
| 10 | `NotPaid` | No payment: `buy` on a free event, or the asset could not move (no balance, no trustline) |
| 11 to 14 | `InvalidPrice`, `InvalidFee`, `InvalidCapacity`, `InvalidBenefits` | Invalid configuration when deploying |
| 15 | `NotConfigured` | Should never be seen, because the constructor always configures. A test forces it |

A missing signature is a network error, not a contract one: `Error(Auth, InvalidAction)`.

## Events

| Event | Topic | Data |
|---|---|---|
| `PassIssued` | `attendee` | `number`, `paid` (0 if it was free), `fee` |
| `CheckedIn` | `attendee` | `arrival`, the order of arrival |
| `Redeemed` | `attendee` | `benefit` |

On each purchase, the asset contract also publishes its transfers.

## Storage

- **Instance:** the configuration and the counter of issued passes.
- **Persistent:** one `Pass` per account (`number`, `checked_in`, `redeemed`) and the `Attendees` list. Each write extends the entry to 120 days when it has fewer than 30 left.
- **Reads extend nothing.** A pass nobody touches lives 120 days from its last write. **If sign-up opens more than 120 days before the event, call `extend_ttl` first**, in batches if there are many. Otherwise the pass would be archived on the day, and would have to be restored before the check-in. [`app/scripts/extender-ttl.mjs`](../../app/scripts/extender-ttl.mjs) finds and renews what is about to expire.
- **The attendance list is one entry**, which is why the capacity stops at 1000. A test fills it with a thousand accounts and runs check-in number 1000 inside the budget of one transaction. It writes about 44 KB, and the network allows 64 KB per entry.

## Costs

Measured on testnet on 26 December 2026. The first call of each contract costs more, because it also renews the life of the contract.

| Call | Fee charged, after the first one |
|---|---|
| `register` | 0.0371 XLM |
| `buy` | 0.0380 XLM |
| `check_in` | 0.0083 to 0.0084 XLM |
| `redeem` | 0.0022 XLM |

On 30 December testnet charged more for the same calls: 0.0705 XLM for `register`, 0.0716 for `buy`, 0.0152 for `check_in` and 0.0035 for `redeem`.

How it was measured, and the first-call numbers, are in [the architecture document](../../docs/architecture.md#8-measured-costs-and-times).

## Test and build

From the root of the repository, with stable Rust and the `wasm32v1-none` target:

```bash
cargo test -p rumbo-pass   # 43 tests, no network
cargo test --workspace     # those of the five contracts, 110 in all
stellar contract build     # target/wasm32v1-none/release/rumbo_pass.wasm, 11,230 bytes, 9 functions
```

The tests ([`src/test.rs`](src/test.rs)) cover every function and every error. Among them:

- **Money:** the exact split, the rounding, a fee of zero, a fee of 100 percent and the highest price. If the second transfer fails, the first one is undone.
- **Signatures:** a purchase is signed only by the buyer. A check-in and a redemption, only by the door. People cannot check themselves in, not even with their own signature.
- **Limits:** capacity, double redemption, a full house of a thousand, and the life of each entry after a hundred days without movement.

## From GitHub to the network: checking the WASM

Each push to `main` that touches the contract runs [Contracts](../../.github/workflows/contracts.yml). After the tests, GitHub compiles the WASM and signs where that build came from (a provenance attestation of `rumbo_pass.wasm`). A pull request goes through format, lint, tests and the same build, but nothing is kept or signed. GitHub has no Stellar keys and deploys nothing.

**The sample contracts on testnet are that signed build.** `deploy/testnet.json` writes down the run ([`52035919111`](https://github.com/nema1502/rumbo/actions/runs/52035919111)), the commit (`e590e21`) and the SHA-256 of the WASM: `26a5cc00ea10b2444c43d46481507bafa4536a90e32065169b8c6df8907aab3b`.

To check it without trusting us, read the bytes that are on the network and ask GitHub who built them:

```bash
stellar contract fetch --network testnet --id CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S --out-file onchain.wasm
sha256sum onchain.wasm
gh attestation verify onchain.wasm -R nema1502/rumbo --deny-self-hosted-runners \
  --signer-workflow nema1502/rumbo/.github/workflows/contracts.yml --source-ref refs/heads/main
```

Your own build can give another hash, because the system and the toolchain change it. On Windows, with Rust 1.99.0 and `stellar-cli` 30.0.1, the same source gives `c942ce0e…4fa65`. That is why the signed build is the one to compare with.

## The run on testnet

The quickest way to see the contract work is `pnpm verify`, from `app/`. It deploys two contracts of your own and drives them through the app ([how to run it](../../README.md#how-to-run)).

[`scripts/demo_testnet.sh`](scripts/demo_testnet.sh) does it without the app, only with the Stellar CLI. It takes the signed build of a green run on `main`, checks it before touching Stellar, and deploys a paid and a free event:

```bash
cd contracts/rumbo-pass
gh run list -R nema1502/rumbo -w contracts.yml -b main --event push --status success
bash scripts/demo_testnet.sh RUN_ID
```

Then it makes three purchases, two check-ins and a lunch, and tries everything the contract has to refuse: buying twice (#2), checking yourself in (#8), entering twice (#4), redeeming twice (#6), redeeming without entering (#5), a benefit that does not exist (#7), buying in a free event (#10) and registering for free in a paid one (#9). It never prints a secret key. If the CLI is not in the PATH, set `STELLAR=/path/to/stellar`.

The last full run is from 26 December 2026, with the signed build and the USDC that Circle issues on testnet. Its output is in [`demo/transcripcion.txt`](demo/transcripcion.txt), and its public data in [`deploy/testnet.json`](deploy/testnet.json):

| What | Where |
|---|---|
| Paid event | [`CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S`](https://stellar.expert/explorer/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) |
| Free event | [`CBF2R7H3VB7YC2F47PAUFVM6PS4A6KCQ3JHQJYV4UI5T3VQJJYOR7GYM`](https://stellar.expert/explorer/testnet/contract/CBF2R7H3VB7YC2F47PAUFVM6PS4A6KCQ3JHQJYV4UI5T3VQJJYOR7GYM) |
| USDC, Circle's on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

In that run the organizer received 29.25 USDC, Rumbo 0.75, and the contract ended with 0. The buyers got their USDC on the network itself, with the XLM that friendbot gave them.

## Using it from an app

- Each new ticket type is deployed from the WASM hash, with its own configuration.
- The scanner sends `check_in(attendee, by = gate)` and `redeem(attendee, benefit)`, signed by the door account and paid by a sponsor account. If a redemption arrives before that person's check-in, the contract answers `NotCheckedIn`: retry after it.
- A new account has to exist, and have the trustline of the asset, before it buys.
- The testnet is reset from time to time, and that deletes contracts and accounts.

## What is missing

- **One door account per contract, which cannot be changed.** Several stations with their own keys would need a list of doors.
- **Free events are open to anyone who calls the contract.** Someone can take seats with accounts of their own, paying the fee of each one.
- **No refunds or cancellation.** The organizer has the money from the moment of the purchase.
- **A thousand people per contract.** A bigger event would have to store the list in parts.
- **No external audit**, and the build still targets protocol 28 while testnet runs protocol 30 ([#154](https://github.com/nema1502/rumbo/issues/154)).
