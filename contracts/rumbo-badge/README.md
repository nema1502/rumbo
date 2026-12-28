# rumbo-badge

The badge of having been at an event, like a POAP: one for each person that the door let in. **You cannot get one without coming**, because this contract asks the event's own, [`rumbo-pass`](../rumbo-pass/README.md), if the door read you.

Attendance badges are usually given with a link or a code, and a link can be passed around. At Meridian 2025, [a QR popped up for a few seconds](https://stellar.org/blog/ecosystem/art-smart-contracts-nfts-at-meridian-2025) at the end of each session, and people waited for it with their phones out. Here there is nothing to wait for and nothing to share: you were read at the door, so it is yours.

Rust on Soroban, with `soroban-sdk` 30. It follows [SEP-50](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0050.md), a draft at version 0.2.0, so a wallet can show it: [Freighter, now called Varial](https://docs.varialwallet.com/whats-new), adds one with the address of the contract and the number. It runs on testnet and has not been audited. To see it work, attempts to cheat included, run [`pnpm badge`](../../docs/badge.md).

Each event has its own contract, so the collection in a wallet carries the name of the event. Nobody owns it, nobody administers it, and it cannot be upgraded.

## Functions

| Function | Who signs the call | What it does | Errors |
|---|---|---|---|
| `__constructor(pass, name, base)` | the deployer | Fixes the event's contract, the name of the collection and where the cards are | 307 |
| `claim(attendee) -> u32` | nobody | Gives the badge to an account that checked in. Returns its number, which is the number of the pass | 301, 302 |
| `transfer(from, to, token_id)` | `from` | Takes it to a wallet. Only from the account that came, so only once | 303, 304, 305 |
| `burn(from, token_id)` | `from` | Deletes it. The event still says that they came, and the badge is not given again | 303, 304 |
| `extend_ttl(token_ids) -> u32` | nobody | Pays to keep them stored | |
| `badge(token_id)`, `pass()` | nobody, they are reads | Who came, who has it and since when. The event's contract | 303 |
| `owner_of`, `balance`, `name`, `symbol`, `token_uri` | nobody, they are reads | What a wallet asks | 303 |
| `approve`, `approve_for_all`, `transfer_from` | | They always refuse | 306 |

`token_uri` is `<base><this contract>/<number>`, a JSON with the name of the event, the day and a picture. It never carries the name of the person.

## Errors

They are never renumbered.

| # | Error | When |
|---|---|---|
| 301 | `NotCheckedIn` | The door did not read that account |
| 302 | `AlreadyGiven` | That pass already got its badge, even if it was deleted |
| 303 | `NoBadge` | That badge does not exist, or its owner deleted it |
| 304 | `NotYours` | Another account has it |
| 305 | `AlreadyMoved` | It moves once, and it already did |
| 306 | `NotForSale` | Nobody else can be allowed to move it |
| 307 | `BaseTooLong` | The address of the cards does not fit |

## Why it is like this

- **Nobody signs a claim.** The door already decided. Anyone can send the transaction, and it only works for whoever came. The Rumbo server sends it and pays for it, and it cannot give one to a friend.
- **The number is the number of the pass.** With a counter, two people claiming at the same moment would want the same number, and one of the two transactions would fail. Here a full room claims at once, and no transaction waits for another.
- **It moves once.** Rumbo gives an account to people who do not have one, so the badge is born there. If you have a wallet, you take it home. After that it stays: a badge that can be sold says who paid, not who came.
- **It can be deleted.** What you did is yours to show or not to show.
- **It is given when you open your lit pass, not at the door.** The line never waits for it.

## Threat model

| Who | What they can do | What they cannot do |
|---|---|---|
| Rumbo's server | Not send a claim. Anyone else can send it | Give a badge to someone who was not read, or take one away |
| The organizer | Let in someone who did not come, because they run the door | Give one without that check-in, which anyone can see |
| Whoever came | Take it, once, to any wallet, a friend's too | Get two, or sell it a second time |
| Whoever receives it | Show it or delete it | Pass it on |
| Anyone | Publish another contract with this same code and an invented door | Make it pass for one of ours: `/insignia/<contract>/<number>` shows only the ones that this Rumbo created |

The badge says that an account was read at that door. It does not say who was holding the phone.

## Test and build

```bash
cargo test -p rumbo-badge
stellar contract build --locked --package rumbo-badge --meta "source_repo=github:nema1502/rumbo"
```

The tests use the real code of `rumbo-pass`. The file in [`contracts/wasm/`](../wasm) is the one that GitHub builds, on Linux, with Rust 1.99.0 and `stellar-cli` 30.0.1 ([why](../rumbo-gate/README.md#test-and-build)).
