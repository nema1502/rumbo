# Check Rumbo in ten minutes

For the judges of Stellar Hacks: Full Orbit, or for anyone who wants to see it instead of reading about it. No wallet. Everything runs on testnet, with test money.

| Minutes | Do this | What you see |
|---|---|---|
| 1 | [Play the sample event](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en) | You get a pass, run the gate, the sponsor pays 1 test USDC for your visit, you vote in secret, and you open the sponsor's report |
| 1 | [Now be the sponsor](https://rumbo-eventos.vercel.app/auspiciar?lang=en) | You put in 5 test USDC with a key made on your phone, and pay for each person you scan. Then the organizer tries to add someone who never came: Stellar answers 102, a phone it does not know. What is left comes back to you, and each step links to its transaction |
| 1 | [Watch a whole day](https://rumbo-eventos.vercel.app/vivo/whole-day?dia=1&lang=en) | 142 made-up people arrive, eat, vote and make the sponsor pay, in a minute. Behind it there are [1,115 real transactions on testnet](evidence.md) |
| 1 | [Build your own](https://rumbo-eventos.vercel.app/armar?lang=en) | Tap "Hackathon": an island appears with its gate, food, vote and sponsor already in place. It asks for an account only when you publish |
| 1 | [Open the pool in Stellar's Lab](https://lab.stellar.org/r/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) | **Verified Build**: the code on the network is the one GitHub compiled from this repository. The [other three contracts](evidence.md) too |
| 3 | `git clone https://github.com/nema1502/rumbo && cd rumbo/app && pnpm install && pnpm demo` | All of it on your computer, with contracts of your own on testnet. No keys to ask for |
| 1 | `pnpm race`, in another terminal | Two tables send the same lunch at the same instant. The contract accepts one and refuses the other, in the same ledger |
| 1 | [What works and what does not](status.md) | The honest list, piece by piece |

## By criterion

**Working product.** Eight commands run on testnet and fail if a number is off. `pnpm verify` is the whole journey. `pnpm presence` [really sends its six attempts to cheat](presence.md#a-run), and `pnpm vote` [two of its five](evidence.md): they are on the network as failed transactions, each with its reason. `pnpm door` makes fourteen more through the app, and three of them reach the network. GitHub runs all eight once a day on a clean Linux, macOS and Windows machine: [the runs on `main`](https://github.com/nema1502/rumbo/actions/workflows/clean-clone.yml?query=branch%3Amain).

**Innovation.** Two things that we did not find on Stellar: [the gate is the voter list](../contracts/rumbo-vote/README.md), and [a sponsor pays for each person that two phones signed for](presence.md), with a key made on the sponsor's phone: without a phone that this key authorized, neither the organizer nor we can add anyone ([what you still have to trust](presence.md#at-the-door-of-the-app)). And [who did parts of it before](alternatives.md).

**Market fit.** It is for people who run free community events of 30 to 500 people with a sponsor. One of us runs them. We [replayed one of our own workshops](replay.md): 49 confirmed, 35 came, and the sponsor would have paid for 35. [Two programs already pay per person who came](why.md#who-already-pays-per-person-who-came), one on its own closed platform and the other on trust. **Nobody outside the team has used Rumbo yet**, and that a sponsor would pay this way is a guess that we want to test. [Who has this problem, with sources](why.md), and [how Rumbo would pay for itself](why.md#how-it-would-pay-for-itself).

**Code quality.** Good places to start: [`rumbo-vote`](../contracts/rumbo-vote/src/lib.rs) and [`rumbo-gate`](../contracts/rumbo-gate/src/lib.rs), the [voting circuit](../circuits/vote/voto.circom), the [architecture](architecture.md), where every claim links to its file, the [technical paper](paper/rumbo.pdf), and the [threat model](threat-model.md), which says who you still have to trust. Comments and file names in the app are in Spanish, like the team, and [here is what the words mean](../app/README.md#a-few-words-of-spanish). Function names, the contracts and most documents are in English.

**What is new and what is not.** The window opened on December 14. [This is every change since the day before](https://github.com/nema1502/rumbo/compare/ac94e1d...main), and the README has [a table with dates and pull requests](../README.md#built-during-full-orbit-dec-14-to-29-2026), and what existed before.
