# The voting circuit

What a voter's phone proves without showing it: **I know the two secrets of someone on the list, and this is my number for this vote.** The [`rumbo-vote`](../../contracts/rumbo-vote/README.md) contract checks that proof on Stellar. [En castellano](README.es.md).

It solves one problem. Only people who checked in at an event may vote, and only once, but nobody should learn who chose what. A signature would say who. This proof only says "someone on the list". The number that goes with it lets the contract see if that person already voted, without knowing who.

If you know Semaphore, this is the same pattern: a commitment, a Merkle tree and a nullifier.

## Run it

To see a whole vote on testnet, run `pnpm install && pnpm vote` in [`app/`](../../app). To check the published key, with Node 24 and pnpm:

```bash
cd circuits/vote
pnpm install
pnpm verify
```

It compiles the circuit again, downloads the public phase 1, asks drand for the closing number, and compares all of it with the files the app and the contract use. circom and phase 1 are downloaded and checked against their hash. The script speaks Spanish: `bien` means the check passed and `MAL` means it failed.

## How it works

1. The commitment on the list is `Poseidon(nullifier, trapdoor)`. The two secrets never leave the phone.
2. The circuit goes up the Merkle tree from that commitment to the root. The path stays secret, because it says which leaf is yours.
3. `Poseidon(nullifier, pollId)` has to match the public number. It is the same each time you vote in this vote, and different in another one.
4. `choice` is public and tied to the proof, so nobody can change it on the way.
5. The contract checks the proof against the root it already holds.

It is written in Circom 2.2.3, with Groth16 over BLS12-381: 2,865 constraints and a tree of depth 10, for 1,024 people.

| Signal | Who sees it | What it is |
|---|---|---|
| `root` | everyone | The root of the tree of commitments |
| `nullifierHash` | everyone | `Poseidon(nullifier, pollId)` |
| `pollId` | everyone | The number of the vote, taken from the address of its contract |
| `choice` | everyone | The option |
| `nullifier`, `trapdoor` | nobody | The two secrets |
| `lados[10]`, `hermanos[10]` | nobody | The sides and the siblings of the path. `lados[i]` is 1 if the sibling goes on the left |

The four public signals go in that order, and the contract builds them in the same order.

**This Poseidon is the one in `soroban-poseidon` 28.0.0**, with its constants for BLS12-381. The one in `circomlibjs` uses other constants for this curve and gives another number. To compare: `Poseidon(1, 2) = 0x3fb8310b...e5fa`. The JavaScript version is in `scripts/tree.mjs`.

## What it guarantees, and what it does not

- **It guarantees** that whoever made the proof knows the secrets behind one commitment under that root, and that the number and the option belong to that proof.
- **The contract has to check what the circuit cannot:** that the root is one of its own, that `pollId` is its own number, and that `nullifierHash` is below the order of the field. Without the last one, the same proof would count again with that number plus the order. `rumbo-vote` checks the three.
- **It does not know who should be on the list.** The contract and the door decide that.
- **It does not hide the option**, only whose it is.
- **It depends on the key.** Whoever kept the randomness behind it could make false proofs. Our part of that randomness has two contributions, ours and one from a GitHub machine that was destroyed, and somebody would need both: see [CEREMONY.md](CEREMONY.md).
- **Nobody outside the team has audited it.**

What can still give a voter away (few people, voting too soon, the connection, a dishonest server) is in the [limits of the contract](../../contracts/rumbo-vote/README.md#what-it-does-not-guarantee).

## What it costs

- **For the phone:** `voto.zkey`, the key to make the proof, is 2.34 MB (1.7 MB compressed), and `voto.wasm`, which prepares the data, is 75 KB.
- **For the network:** checking one vote uses 48.9 million instructions of the 400 million a transaction can have, and costs 0.0222 XLM.

Both files are in `app/public/voto/`, with `verification_key.json`, the key to check a proof.

## Scripts

```bash
pnpm verify      # checks the published key from end to end
pnpm compile     # compiles the circuit and prints the hashes
pnpm constants   # takes the Poseidon constants again from the Rust crate. Needs Rust
pnpm fixtures    # makes again the real proofs that cargo test uses
```

**If the circuit changes, everything else changes.** It needs another ceremony, which writes a new key in the contract. After that, run `pnpm fixtures` and `cargo test`. Votes already deployed keep the old key.
