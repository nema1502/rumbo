# rumbo-badge

The badge of having been at an event, like a POAP: one for each person that the door let in. **It gives one only to an account that the door wrote down**: before each badge it asks the event's own contract, [`rumbo-pass`](../rumbo-pass/README.md).

Attendance badges are usually given with a link or a code, and a link can be passed around. At Meridian 2025, [a QR popped up for a few seconds](https://stellar.org/blog/ecosystem/art-smart-contracts-nfts-at-meridian-2025) at the end of each session, and people waited for it with their phones out. Here there is no link and no code: you were read at the door, so it is yours.

Rust on Soroban, with `soroban-sdk` 30. It has the functions of [SEP-50](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0050.md), a draft at version 0.2.0, so a wallet can show it: [Freighter, now called Varial](https://docs.varialwallet.com/whats-new), adds one with the address of the contract and the number. In two things it is not like the draft: it refuses every permission to move a badge, and it publishes no `metadata` event when the card changes. It runs on testnet and has not been audited. To see it work, attempts to cheat included, run [`pnpm badge`](../../docs/badge.md).

There is one for each ticket contract, which is one per ticket type, and it carries the name of the event. Nobody owns it, nobody has a special permission on it, and it cannot be upgraded.

## Functions

| Function | Who signs the call | What it does | Errors |
|---|---|---|---|
| `__constructor(pass, name, base)` | the deployer | Fixes the event's contract, the name of the collection and where the cards are | 307 |
| `claim(attendee) -> u32` | nobody | Gives the badge to an account that checked in. Returns its number, which is the number of the pass | 301, 302 |
| `transfer(from, to, token_id)` | `from` | Takes it to a wallet. Only from the account that came, so only once | 303, 304, 305 |
| `burn(from, token_id)` | `from` | Deletes it. The event still says that they came, and the badge is not given again | 303, 304 |
| `extend_ttl(token_ids) -> u32` | nobody | Pays to keep the contract and those badges stored, not the balance of each account. Returns how many it found, the deleted ones too | |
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
| 305 | `AlreadyMoved` | It moves to another account once, and it already did |
| 306 | `NotForSale` | Nobody else can be allowed to move it |
| 307 | `BaseTooLong` | The address of the cards does not fit |

## Why it is like this

- **Nobody signs a claim.** The door already decided. Anyone can send the transaction, and it only works for an account with a check-in. The Rumbo server sends it and pays for it.
- **The number is the number of the pass.** With a counter, two people claiming at the same moment would want the same number, and one of the two transactions would fail. Here a full room claims at once, and no transaction waits for another.
- **It moves once.** Rumbo gives an account to people who do not have one, so the badge is born there. If you have a wallet, you take it home. After that this contract does not move it again: a badge that goes from hand to hand says who paid, not who came. It cannot stop somebody from selling the wallet that has it.
- **Whoever has it can delete it.** The app has a button for it, while the badge is still in the account that came in. Deleting it does not delete the check-in, which stays in the event's contract.
- **It is given when you open your lit pass, not at the door.** The line never waits for it.

## Threat model

| Who | What they can do | What they cannot do |
|---|---|---|
| Rumbo's server | **It holds the key of the door today, so it could write a check-in that never happened, and that account would have a badge.** And it keeps the keys of the accounts it gives to people who have none, so it could move or delete theirs | Give one without a check-in, which stays in public. Touch the badge of an account whose key it does not have |
| The organizer | Let in someone who did not come, because they run the door | Give one without that check-in |
| Whoever came | Take it, once, to any wallet, a friend's too | Get two with the same pass |
| Whoever receives it | Show it or delete it | Move it with this contract |
| Anyone | Publish another contract with this same code, with an invented door or with a real one | Make it pass for one of ours: `/insignia/<contract>/<number>` shows only the ones that this Rumbo created |

The badge is worth as much as the door. It says that an account was read there, and not who was holding the phone. What would make the door need less trust is in [the threat model](../../docs/threat-model.md).

## Test and build

```bash
cargo test -p rumbo-badge
stellar contract build --locked --package rumbo-badge --meta "source_repo=github:nema1502/rumbo"
```

The tests use the real code of `rumbo-pass`. The file in [`contracts/wasm/`](../wasm) is the one that GitHub builds, on Linux, with Rust 1.99.0 and `stellar-cli` 30.0.1 ([why](../rumbo-gate/README.md#test-and-build)).
