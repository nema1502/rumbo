# rumbo-vote

A secret vote for the people who were in the room. Rust on Soroban, with `soroban-sdk` 28 and Groth16 proofs over BLS12-381. [En castellano](README.es.md).

A hackathon wants its audience to choose a winner. With a web form, people who never came can vote, anyone can vote twice, and you have to trust whoever counts. With a plain vote on a public chain, everybody can see what you chose.

[Rumbo](../../README.md) runs community events. Volunteers scan each person at the door, and that check-in is written in a contract, [`rumbo-pass`](../rumbo-pass/README.md). `rumbo-vote` reads it. If you checked in, you can vote, once, and the vote does not say it is yours.

There are other secret votes on Stellar. [Booth](https://github.com/stetang98/booth) freezes its voter list before the vote opens, and [ShadowKit](https://github.com/Batuhan4/shadowKit) hides the count until the vote closes. Each one closes a leak that this one still has ([which ones](#what-it-does-not-guarantee)). With few voters, the final count gives votes away in all three. What this one adds is the door: nobody writes the voter list. The right to vote comes from having checked in, and a contract checks it.

It runs on testnet. Nobody outside the team has audited it.

## Run it

You need [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation). No wallet, no keys, no Rust.

```bash
git clone https://github.com/nema1502/rumbo
cd rumbo/app
pnpm install
pnpm vote
```

It takes about a minute and a half on testnet. It creates new accounts, an event and a vote. Four people register and three check in. Those three join the list and vote, the vote closes, and the result is read from the contract. Each transaction is printed with its link to stellar.expert.

It also makes five attempts to cheat, and the contract has to refuse each one for its own reason. **Two are sent for real**, from an account that is neither the voter's nor the server's: a vote with the option changed on the way, and a second vote from the same person. They stay on the network as failed transactions, each with its link, and the command reads the reason from there ([two of them](../../docs/evidence.md)). The other three are only asked, and each one says so: joining without having checked in, voting from a made-up list, and voting after the close. Those are refused in simulation, before they are sent, so they have no link. If anything goes differently, it exits with an error.

## How it works

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../../docs/img/secret-vote-en-still.webp">
  <img src="../../docs/img/secret-vote-en.webp" width="100%" alt="Sixteen people who came in through the door stand in a circle, and each one leaves a seal on the floor. A vote proves that it is from one of the sixteen, and it does not say which one. The same person votes again, the same number comes out, and it is refused. At the end, anyone can count the votes, and none says whose it is.">
</picture>

[What each drawing is in the code, and what it leaves out](../../docs/animations/README.md#how-a-vote-can-be-secret-and-its-result-checked).

1. Each vote is its own contract. It knows which passes open the door, how many options there are, and how many people must join before anyone can vote.
2. **To join, you sign.** Your phone makes two secret numbers and sends only their hash, the commitment. The contract asks the pass contract if your account checked in, and adds the commitment to a Merkle tree.
3. **To vote, nobody signs.** Your phone reads the whole list from a Stellar node, not from Rumbo, and builds a proof: "I know the secrets behind one of these commitments". It does not say which one.
4. The proof also carries a number, the nullifier hash, that is always the same for you in this vote. The contract keeps it, so a second vote is refused.
5. Any account can send the vote. In the app, Rumbo's account sends it and pays the fee. Then your phone looks for the vote on the chain, and only when it is there says that it counts.

The proof itself is explained in [`circuits/vote`](../../circuits/vote/README.md).

## What it guarantees

The rules about who votes and how many times need an honest door and an honest proving key. Both are in the limits below.

- **Only accounts that checked in can join.** The check-in is written by the door, and nobody can write their own. Joining needs the signature of that account.
- **One vote per account**, even with two kinds of ticket for the same event.
- **The vote on the chain does not say whose it is.** It has the option and a proof that fits anyone who was on the list when it was made. Rumbo and the organizer cannot read more than that in it.
- **Whoever carries the vote cannot change it.** With another option, the proof is no longer valid.
- **No votes before `min_enrolled` people have joined.** A proof made with the shorter list from before that point is refused too.
- **Anyone can recount.** The count, the votes and the commitments are on the chain.

## What it does not guarantee

Privacy:

- **Who joined is public**, with the account and the time. What they chose is not.
- **With few people, the count talks.** If everyone chooses the same option, you know what each one voted. The contract asks for at least two people. The app asks for at least ten and suggests twenty: [how many it takes](../../docs/paper/README.md#the-two-calculations).
- **Rumbo could open a vote only for you.** Until you join, the address of the contract comes from our server. A server that lies could give you another vote, with the same question and a list filled with its own accounts, and then it would know what you chose. On the chain that vote looks as real as the others, so the phone cannot tell. Your pass shows the identifier of the vote: compare it with another person's phone, not only with our page. The real fix is in the contracts: the event would have to say which votes are its own.
- **Voting right after joining gives you away, even in a big crowd.** Each vote says which version of the list it was made with. If person 37 joins and votes at once, that vote carries the list of 37, which did not exist before they joined. So the app waits until five more people join, or two to four minutes (at random) if nobody does. That makes the guess harder, not impossible: if nobody joined after you, your vote still carries the list that ends with you. Our server also decides when each person joins, so it could space them out to make this happen. You can skip the wait, after a warning. The real fix is another version of the contract that closes the list first and opens the vote after.
- **The minimum counts accounts, not strangers.** Whoever runs the door can fill the list with accounts of their own, recognize those votes, and know that the rest came from very few people.
- **The connection talks too.** Our server and the company that hosts it see the option, the time and the internet address of each vote. When you joined, they saw your pass, maybe from the same address. Rumbo does not store the address, but you have to believe that, or send the vote another way. The Stellar node that your phone asks, run by the Stellar Development Foundation, sees your address and which vote you are looking for.
- **The phone still believes the page.** It no longer believes our server about the list: it reads the list, its root and the minimum from the contract, through that Stellar node, and makes the proof only with that. If Rumbo says something else, it does not vote and tells you. But the page that does all this comes from Rumbo, and a changed page could read your secrets or skip the checks. The names of the options come from Rumbo too: if they change after you see them, the phone does not vote, but it cannot tell if they were wrong from the start. The phone also has to believe what the node answers.
- **What the page checks, so that our server alone cannot get around it.** The phone keeps the address of the contract when you join and accepts no other later. It asks for the vote by that address, and not by a number that our server could make different for each person. It uses the two files that build the proof only if they are the published ones, because a changed key could write your place on the list inside your vote. And it says that you joined, or that the vote closed, only when the chain says so. Each of these tricks is a test, in [`voto-tramposo.test.mjs`](../../app/tests/voto-tramposo.test.mjs) or [`voto-navegador.test.mjs`](../../app/tests/voto-navegador.test.mjs).
- **Your secrets open your vote.** Whoever gets them can find your vote on the chain, even years later. The app erases them as soon as it sees the vote on the chain. If the vote closed without yours, it erases them the next time you open your pass.

Who votes:

- **The door is trusted.** Whoever holds the door key (in the app, [our server](../../docs/threat-model.md)) can check in invented accounts and make them vote. It shows in the public list of check-ins, but the contract does not stop it.
- **It counts accounts, not people.** If the door scans two passes of the same person, on two accounts, that person votes twice.
- **Sometimes the account is not in the person's hands.** In the app, people who did not sign in with Google or email get a test account that Rumbo keeps, and our server signs for them. Anyone with the link to that pass can join in their place. The organizer has those links, and so does Rumbo. The person only sees that their pass already joined from another device. This does not happen to people who signed in with Google or email: they have to approve, and our server does not have that key. [Pollar](https://pollar.xyz), which keeps it, does. Our server prepares what they approve, and the phone checks it before signing: it has to be this vote, that account and their own commitment, and nothing else.
- **It does not stop people from selling their vote.** Anyone can show or lend their secrets.
- **The secrets live only on the phone.** If they are erased before voting, that person cannot vote, and cannot join again.

The count:

- **The proving key has two contributions: ours, and one from a machine that GitHub created and destroyed.** Whoever had the randomness of both could invent votes, or change one while carrying it, but not read whose they are. We cannot prove that we forgot ours, and you have to believe GitHub about the other. See [CEREMONY.md](../../circuits/vote/CEREMONY.md), which also says how you can add yours.
- **Whoever carries the vote can drop it**, and sees the option first. In the app our server carries it. The phone does not take its word: if the vote is not on the chain, it says so, keeps the secrets and offers to send the same vote again. That shows the problem, but does not solve it: if our server never sends the vote, the app has no other way to send it. If you reload the page and try again with another option, our server has had both votes and can send either one. Only one counts, and the phone tells you that it may be the first.
- **Rumbo can also keep you from joining.** If it says that the vote closed, or that your pass already joined from another phone, the phone has no way to check it before you are on the list.
- **The count can be read on the chain while people vote**, even though Rumbo's page shows it only at the end.
- **The `admin` account can close at any time**, so it can choose the moment while looking at the count.
- **The question and the names of the options are not on the chain**, only how many options there are.

## What it costs

Measured on testnet on 27 December 2026. A transaction can use up to 400 million instructions.

| Operation | Instructions | Fee |
|---|---|---|
| Join | 14.5 million | 0.0245 XLM |
| Vote | 48.9 million | 0.0222 XLM |
| The first person to join | 14.6 million | 0.36 XLM |
| Deploy a vote | | 0.31 XLM |
| Upload the code, only once | | 1.98 XLM |

On 30 December testnet charged 0.0458 XLM to join and 0.0413 to vote.

The first person costs more because that call pays 120 days of storage for the contract and for the first page of commitments. A new page opens every 32 people, and is paid then. Voters need no XLM: in the app, Rumbo's account pays.

The list, the votes and the count get 120 days of storage when they are first written. Later writes renew them only when fewer than 30 days are left. Until the first person joins, the contract itself has only the minimum of the network, seven days on testnet.

**The contract does not renew its own code**, which every vote shares. Whoever deploys it has to: the script below paid for 120 days. To keep the code or a result longer, use `stellar contract extend`, which needs nobody's permission. A nullifier that was archived cannot be used again: the network archives it, it does not forget it.

## Check it yourself

| What | How |
|---|---|
| The whole flow, on testnet | `pnpm vote`, in `app/` |
| The contract | `cargo test -p rumbo-vote`, from the root: 22 tests. Needs Rust |
| The proving key | `pnpm install && pnpm verify`, in `circuits/vote` ([what it checks](../../circuits/vote/CEREMONY.md#check-it)) |

The tests use a real build of `rumbo-pass` (`testdata/rumbo_pass.wasm`, our own build of the same source) and real proofs, made with the published key (`src/fixtures.rs`). The sample vote below and `pnpm vote` use the build that GitHub signed, which has another hash.

There is also a run with only the Stellar CLI and no app. [`demo/transcripcion.txt`](demo/transcripcion.txt) has everything the network answered, and [`deploy/testnet.json`](deploy/testnet.json) has its public data:

| What | Where |
|---|---|
| Sample vote, left open | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://stellar.expert/explorer/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| Pass contract of that event | [`CD4NKQPK2KB4PTFVEI6VW62VOZ2SWR3W55VUTIFV5B6FVXASZVICONX5`](https://stellar.expert/explorer/testnet/contract/CD4NKQPK2KB4PTFVEI6VW62VOZ2SWR3W55VUTIFV5B6FVXASZVICONX5) |
| A person joins | [`91bffb9e…`](https://stellar.expert/explorer/testnet/tx/91bffb9eb7a574fc55f6662886c7c09dc80d9ccbe9c7d6db6790014c678de0a3) |
| A vote. The transaction does not say who voted | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| SHA-256 of the WASM (31,269 bytes) | `1b7722385a0d18a15d72eaa736cc08390d6589c2496733c7ddc7a48233e97a1c` |

**That WASM is the one GitHub compiled and signed**, from `main`, in [this public run](https://github.com/nema1502/rumbo/actions/runs/52057292319). To check it without trusting us, read the bytes that are on the network and ask GitHub who built them:

```bash
stellar contract fetch --network testnet --id CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB --out-file onchain.wasm
gh attestation verify onchain.wasm -R nema1502/rumbo --deny-self-hosted-runners \
  --signer-workflow nema1502/rumbo/.github/workflows/contracts.yml --source-ref refs/heads/main
```

Your own build can give another hash, because the system and the toolchain change it.

To repeat that run, with the signed build of a green run on `main`:

```bash
(cd circuits/vote && pnpm install)
gh run list -R nema1502/rumbo -w contracts.yml -b main --event push --status success
node contracts/rumbo-vote/scripts/demo-testnet.mjs RUN_ID
```

## Functions

| Function | Who signs | What it does |
|---|---|---|
| `__constructor(admin, passes, options, min_enrolled)` | the deployer | Sets the configuration, once. `passes`: 1 to 10 pass contracts. `options`: 2 to 32. `min_enrolled`: 2 to 1,024 |
| `enroll(pass, attendee, commitment) -> u32` | the person | Joins the list. Returns the position (the first is 0) |
| `vote(root, nullifier_hash, choice, proof)` | nobody | Counts a vote. `choice` goes from 0 to `options - 1` |
| `close()` | `admin` | Nobody else joins or votes. It cannot be reopened |
| `info() -> Info` | nobody, it is a read | `admin`, `passes`, `options`, `min_enrolled`, `enrolled`, `votes`, `closed`, `tally`, `poll_id`, `root` |
| `enrollment(attendee) -> Option<u32>` | nobody, it is a read | The position of an account on the list |
| `leaves(from, count) -> Vec<U256>` | nobody, it is a read | The commitments, in order. Ask for 256 at a time at most |

There is no upgrade function.

The events are `Enrolled` (`index`, `commitment`, `root`), `Voted` (`choice`, `nullifier_hash`) and `PollClosed` (`enrolled`, `tally`).

## Errors

| # | Error | When |
|---|---|---|
| 1 | `NotCheckedIn` | The account did not check in with that pass |
| 2 | `AlreadyEnrolled` | It already joined, with this pass or another one |
| 3 | `TreeFull` | There are already 1,024 people |
| 4 | `NotCanonical` | A commitment or a nullifier hash outside the field, or a commitment that is zero. Without this, the same proof would count again under another number |
| 5 | `UnknownRoot` | The root is not from this vote, or 32 or more people joined since the proof was made. Make the proof again |
| 6 | `AlreadyVoted` | That person already voted |
| 7 | `UnknownOption` | That option does not exist |
| 8 | `InvalidProof` | The proof is not valid for this data |
| 9 | `Closed` | The vote is closed |
| 10 | `TooFew` | Fewer people than the minimum have joined, or had joined when the proof was made |
| 11 | `UnknownPass` | That pass contract is not from this event |
| 12 | `BadConfig` | Invalid configuration when deploying |

If the bytes of the proof are not even points of the curve, the call fails without a number from this table: with a `Crypto` error from the network, or with `WasmVm` if the second coordinate of `a` is too big. Nothing is counted.

## Use it without Rumbo

Any contract can be the door if it answers this call. Only `checked_in` is read:

```rust
fn status(env: Env, who: Address) -> PassStatus;
pub struct PassStatus { pub has_pass: bool, pub number: u32, pub checked_in: bool, pub redeemed: Vec<u32> }
```

```bash
stellar contract deploy --wasm-hash HASH --source ACCOUNT --network testnet -- \
  --admin ACCOUNT --passes '["C..."]' --options 3 --min_enrolled 10
```

`HASH` is the `wasmHash` in [`deploy/testnet.json`](deploy/testnet.json). On the voter's side you need `snarkjs`, the files in `app/public/voto/`, and the scripts in `circuits/vote/scripts/`:

```js
// 1. Join. The secrets stay on the phone and are never sent.
const commitment = hash2(nullifier, trapdoor); // two random numbers, smaller than R

// 2. Vote. Ask for the whole list: asking for "my path" would say who you are.
// "lados" are the sides of the path and "hermanos" its siblings: the circuit names them so.
const { root, lados, hermanos } = merklePath(leaves, leaves.indexOf(commitment));
const nullifierHash = hash2(nullifier, pollId); // pollId comes from info()
const { proof } = await snarkjs.groth16.fullProve(
  { root, nullifierHash, pollId, choice, nullifier, trapdoor, lados, hermanos },
  "voto.wasm",
  "voto.zkey",
);
const { a, b, c } = encodeProof(proof); // the bytes the contract expects, in hexadecimal
```

Send the `vote` transaction from an account that is not the voter's. Otherwise the transaction itself says who voted. Read `leaves` and `info` from the network, not from somebody's server, and erase the secrets once the vote is on the chain. The whole thing is in [`scripts/demo-testnet.mjs`](scripts/demo-testnet.mjs).
