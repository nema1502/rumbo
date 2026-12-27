# The key ceremony

The secret vote uses Groth16 proofs, and Groth16 needs a key that is made once, in two phases. Each phase uses random numbers that everyone must then forget. Whoever kept all the numbers of either phase could make false proofs, which here means inventing votes. This page says how our key was made, what you have to believe, how to check the rest, and how to add your own randomness. [En castellano](CEREMONIA.md).

**Since 27 December 2026, the key has two contributions of its own: ours, and one from a machine that GitHub created for that and destroyed.** Nobody outside the team has contributed yet. That is enough for a test network. It is not enough for a vote with money or power at stake.

## Check it

With [Node 24](https://nodejs.org) and [pnpm](https://pnpm.io/installation), from the root of the repository:

```bash
cd circuits/vote
pnpm install
pnpm verify
```

It does not take our word for it. It compiles the circuit again, downloads the public phase 1, builds the first key from those two, checks every step inside the published key, and asks drand for the closing number. It also compares the key in the source of the contract. The script speaks Spanish: `bien` means the check passed and `MAL` means it failed. If anything fails, it exits with an error.

It does not read a deployed contract. `pnpm vote`, in `app/`, covers that side: it makes its proofs with the published key, and a contract with a different key would refuse those votes.

## What you have to believe

- **Phase 1:** that the randomness of at least one of its eight contributions was forgotten. It is public and we took no part in it. The README of `snarkjs` gives the file and its hash, and does not name who contributed.
- **Phase 2: that at least one of its two numbers was forgotten.** One is ours: the script took it from the system's generator, kept it in memory and wrote it nowhere. We cannot prove that. The other was made by a GitHub machine: you have to believe that GitHub destroyed it and that nobody looked at its memory.
- **The drand closings do not replace another person.** They are public numbers. They stop us from choosing the final key to our liking. They do not cover for a contribution that somebody kept.

**To invent votes through phase 2, somebody would need both numbers: the one Rumbo threw away and the one from that GitHub machine.** One of them is not enough. If they also carry the votes, as our server does, they could change one before it reaches the chain. They could not learn whose vote is whose: that only needs a well-formed key, which `pnpm verify` checks. And the invented votes would be hard to notice: the contract does not compare the number of votes with the number of people who joined, so you would only see it if there were more votes than people.

Every contribution helps. Phase 2 is safe if **at least one** of those who contributed to it, person or machine, really forgot.

## Anyone can contribute

Your computer mixes a random number of its own into the published key. You do not need to trust the ones before you, and nobody needs to trust all of you.

```bash
cd circuits/vote
pnpm install
node scripts/ceremony.mjs contribute "your name"
```

The name stays public inside the key, so use the one you want people to see. The random number lives only in the memory of that process: it is not shown and not saved. The command leaves two files in `build/`:

- `voto_contributed.zkey`, the key with your contribution inside.
- `contribution.json`, with its fingerprint (`hash`). **Keep that fingerprint.** It is how you will find yourself in the final key.

To send it, [open an issue](https://github.com/nema1502/rumbo/issues/new) and attach both files in a zip. Then we do this:

1. `ceremony.mjs announce` checks that the file comes from this circuit, that no published step is missing and that it adds something. It then writes your fingerprint and a future drand round in [`ceremony-announcement.json`](ceremony-announcement.json). That goes in a commit before the round exists.
2. `ceremony.mjs finish` waits for the round, closes the key with it, and writes the new files for the app and the contract. Their hashes also go in [`archivos.ts`](../../app/src/lib/voto/archivos.ts), by hand: the phone uses no other file, and a test fails until they match.
3. You run `pnpm verify` and compare the fingerprint in the announcement with yours.

Contributions go one after another. If two people start from the same key, the second one has to do it again on top of the new key. Votes that are already deployed keep the key they were born with.

## The contribution from a GitHub machine

[`ceremony.yml`](../../.github/workflows/ceremony.yml) runs that same `contribute` command on a machine that GitHub creates for the job and destroys when it ends. The run is public. It keeps the key and its fingerprint, and never the random number. A second job, which runs none of our code, signs the key, so anyone can check which run, which commit and which workflow it came from. GitHub keeps the file for a limited time, and you need to be signed in to download it.

**The published key has one of these contributions, from [run 52052207114](https://github.com/nema1502/rumbo/actions/runs/52052207114).** To check it, download `voting-key-contribution` from that page, unzip it, and with [`gh`](https://cli.github.com):

```bash
gh attestation verify voto_contributed.zkey -R nema1502/rumbo --deny-self-hosted-runners \
  --signer-workflow nema1502/rumbo/.github/workflows/ceremony.yml --source-ref refs/heads/main \
  --source-digest afd9f60871ea00aef502091e8a610e7a43b3ec7c
sha256sum voto_contributed.zkey
# 2bcb82d6dc5bce122dc0c35cba81486ecf591841b5c7aa6bc481c6d2a4ac0c0c
```

The first command exits with an error if the file was not signed by that workflow, on commit [`afd9f60`](https://github.com/nema1502/rumbo/commit/afd9f60871ea00aef502091e8a610e7a43b3ec7c). The hash is `contributedZkeySha256` in [`ceremony-announcement.json`](ceremony-announcement.json). The fingerprint is in `contribution.json`, and `pnpm verify` finds that same one inside the published key.

The job changes nothing in the repository. The new key goes in later, through the same steps as any other contribution, and the number of the run stays inside it as the name.

**What it adds:** randomness that was never on a computer of ours. To invent votes through phase 2, somebody would need our number and also the one from that machine.

**What it does not add:** another person. We start the job, because it needs write access to the repository. You have to believe that GitHub destroyed the machine and that nobody looked at its memory. The code that ran is ours, which you can read in the signed commit, and that of `snarkjs`, in the version that the commit fixes.

## What was done on 27 December 2026 (UTC)

| Step | Time | What |
|---|---|---|
| Circuit | | `voto.r1cs`, sha256 `62943fcef242ce1880212f93f5f23cfda56b878cd6fe7bd021b8f0371748ad3a` |
| Phase 1 | | [`pot28_bls12381_0008_prepared_12.ptau`](https://circom.info/pot28_bls12381_0008_prepared_12.ptau), the public one listed in the snarkjs README. blake2b `195a798f0f3ba1554a8602d95a0d3b463b908e825a0209f210624ab6a0f629efcd7921477a9f9fb1ba487bcdc47292db64d773cf62b5883afbc94c3eb31667b7` |
| First key | | sha256 `11a260d4506f57618a1cf2eb757265ba248e18bc030de20ab2403552946a9eb1`. It always comes out the same from the circuit and phase 1 |
| Our contribution | 00:36:24 | Fingerprint `7b69375f96a3edbbffc325018b92807e853998d8d8994e9a87c839b4af467eaf3eb5dec4418371fbf181e62073a1a8b6e75d9a85490dd43e4756af4f85c3dc53` |
| First announcement | 00:36:45 | The hash of the contributed key and drand round 35176321, which did not exist yet, written on Stellar's testnet |
| First closing | 00:45:27 | The round came out: `0b8e7f58e160d5a0c0899e2cf6b2792191746cb128ab1a6b17bb9e1511f7c7fa`. It was applied with 2^10 iterations. Fingerprint `1a91190f983aa8166b1f7d3384f11da173b43bffdf24fc9e1339cdb6d8849a0ed30615ea2894692363360f54c0b41cde3d0d424801e9ff2b1e28f84d69aa3163` |
| GitHub's contribution | 03:43:47 | On top of the first closing, in [run 52052207114](https://github.com/nema1502/rumbo/actions/runs/52052207114). Fingerprint `1ccfa8a16820b0eb41b5995a706c4955c843da549ac96aba4c20f96ddb2aeb3084e807a58877cce90adb655076b736cdbd76bc0811e5081696b9b5009da4b78d`. The file has sha256 `2bcb82d6dc5bce122dc0c35cba81486ecf591841b5c7aa6bc481c6d2a4ac0c0c` |
| Second announcement | 03:44:47 | The hash of that file and drand round 35180048, which did not exist yet. Written on Stellar's testnet at 03:45:05 |
| Second closing | 03:51:48 | The round came out: `65afaa2539a6254475803667c9ac0e6838be2eebaa42be9b07029b5c09147ea1`. It was applied with 2^10 iterations. Fingerprint `b7df5fbeb93a561442443b0083079e008463ce2ec9f83f2989415c6f68bb93f7677d4168602d06a08d6f07cd9954c7eeee0100dfe1574eabc8c8acc67e658dd8` |

The first closing gave the key that was used until then, with our contribution alone. It is still inside the new one, as one of its four steps. A vote deployed with the first key keeps it.

The three published files, in `app/public/voto/`:

| File | sha256 |
|---|---|
| `voto.zkey` | `cee04d313b73221c565a0ab68f49b79b0058e30a1e337e4babf0d6e4a4e4a621` |
| `voto.wasm` | `9d95263bbeb6c944800a48f42a6464e9ac70fea67292e547047662525115b0f2` |
| `verification_key.json` (with LF line endings) | `ec166783910c86d9fefd578f1eb2bb064934781f2aab45ae50374ee1c62dbc9f` |

## Check it by hand

From `circuits/vote`, with snarkjs and without our verification script:

```bash
pnpm compile
pnpm exec snarkjs zkey verify build/voto.r1cs build/pot12_bls12381.ptau ../../app/public/voto/voto.zkey
curl https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/35176321
curl https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/35180048
```

It has to end in `ZKey Ok!`, show the four fingerprints above (two contributions and two closings), and give for each closing a `Beacon generator` equal to the `randomness` that drand answers. `pnpm verify` leaves phase 1 in `build/pot12_bls12381.ptau`. If you did not run it, download the file from the table and save it with that name.

**Both rounds were announced before they came out.** Each time, the sha256 of the announcement was written on Stellar's testnet, as `rumbo-vote-ceremony`, in base64.

The second one was written at 03:45:05, more than six minutes before its round, in transaction [`35cc9331…`](https://stellar.expert/explorer/testnet/tx/35cc93318175229b33f4e6ca1985b099e0aa674750206430e83af6f5963962f1). From `circuits/vote`:

```bash
git show 3d9b229:./ceremony-announcement.json | sha256sum
# 1fa0544c421d9e715fd9be23c3cc645d13cfa89d0444f769ff09c42e3c72805a
echo H6BUTEIdnnFf2b4jw8xkXRPPqJ0ERPdp/wnELjxygFo= | base64 -d | od -An -tx1
# the same number, read from the transaction
```

The first one was written at 00:36:45, almost nine minutes before its round, in transaction [`f836bcf4…`](https://stellar.expert/explorer/testnet/tx/f836bcf45e06c9fce512a25ac05d962fc7f54733a4a1cfc1c64213f7bfe37ed7), and it is compared the same way. The file had another format then, for a single contribution:

```bash
git show 318c829:./ceremony-announcement.json | sha256sum
# 0332b2e5864f2a8062b132df6f79591557adf9cc11b5969eef05cee7a33875e0
echo AzKy5YZPKoBisTLfb3lZFVet+cwRtZae7wXO56M4deA= | base64 -d | od -An -tx1
```

Testnet is reset from time to time, and that day the transactions are lost. What stays is the time of the commits, which is worth less because whoever writes it sets it.
