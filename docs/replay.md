# A replay of a real Saturday, with invented names

**This is not an event that Rumbo ran. Rumbo has not run a real event yet.** We took the counts and the minutes of a real workshop that one of us organized before Rumbo existed, and a script repeats them on Rumbo with invented people.

## What happened that Saturday

It was a free workshop about artificial intelligence in Santa Cruz de la Sierra, Bolivia, on 22 August 2026, from 10:00 to 13:00. One of Rumbo's founders organized it with two other people. The entries were recorded in Luma. It is one of the community events on [this public profile](https://luma.com/user/usr-SGB2SamT5N12kpW).

| | People |
|---|---|
| Asked for a seat | 62 |
| Confirmed | 49 |
| Never approved | 12 |
| Not accepted | 1 |
| Confirmed, with an entry recorded | 35 |
| Confirmed, without one | 14 |

27 of the 35 entries were recorded within ten minutes, from 11:52 to 12:01, about two hours after the start.

**That is the minute when the entry was recorded, not when the person arrived.** The list does not say if there was a queue, or why the entries are so close together. It also does not say if the other 14 did not come or if nobody recorded them.

## What is repeated, and what is invented

| Repeated from that day | Invented |
|---|---|
| 49 confirmed seats and 35 entries | The people: Guest 01 to Guest 49, with `example.com` emails |
| The minute of each entry, and the quiet time between them | The phones. They are keys inside a script, running the code of the real ones |
| | **The sponsor.** Nobody paid per person for that workshop. The pool shows what would have happened |

The contracts, the signatures, the transactions and the balances are real, on the Stellar testnet, with test money. The dates on the network are the ones of the replay, not of that Saturday. The 49 passes are registered at the same moment, which is not how it happened. The 13 people without a confirmed seat are not part of it.

The counts and minutes are in [one small file](../app/scripts/data/workshop-2026-08-22.json), without data about any person. We counted them from the organizer's guest list, which we do not publish.

## The run

<!-- live-run -->
27 December 2026, from zero, with each minute of that day in one second: 260 seconds in total. [This page](https://rumbo-eventos.vercel.app/pozo/CAVCKRMJW23IMESLMFCANLQVYQ7MM6OOJHKTDPTN5YM5OUPGN23F5FCE/1?lang=en) reads its pool from the network. It shows any pool, so it does not say that this one is a replay: the 35 people it counts are invented.

| What | How many | On the network |
|---|---|---|
| Passes, for invented guests | 49 | [`CCVTADKVFW3MD6VU7JKPH6KXDXALVQ5QXNIGLMWCKELA7WQMIIDDENQA`](https://stellar.expert/explorer/testnet/contract/CCVTADKVFW3MD6VU7JKPH6KXDXALVQ5QXNIGLMWCKELA7WQMIIDDENQA) |
| Entries repeated. The link is the first one | 35 | [`b454f434`](https://stellar.expert/explorer/testnet/tx/b454f434b71796fc83ed54806cc71d9953dd8e4ce74759ef9e10ebf2bb8523d1) |
| Counted by two phones | 35 | [`CASRXMMR4ACSK5R26LJD6QJKSXMD3G4E6LX334KXZ2K76E2ANEOJU3XG`](https://stellar.expert/explorer/testnet/contract/CASRXMMR4ACSK5R26LJD6QJKSXMD3G4E6LX334KXZ2K76E2ANEOJU3XG) |
| Deposited in the pool, 1 USDC per person | 49 USDC | [`CAVCKRMJW23IMESLMFCANLQVYQ7MM6OOJHKTDPTN5YM5OUPGN23F5FCE`](https://stellar.expert/explorer/testnet/contract/CAVCKRMJW23IMESLMFCANLQVYQ7MM6OOJHKTDPTN5YM5OUPGN23F5FCE) |
| Paid to the organizer, in 6 payments. The link is the biggest one, for 26 people | 35 USDC | [`bae3f0e9`](https://stellar.expert/explorer/testnet/tx/bae3f0e92f8b73272d93288bd4b9788732c5795880f51fff286374dc419062c6) |
| Back to the sponsor | 14 USDC | [`f88246ab`](https://stellar.expert/explorer/testnet/tx/f88246ab765377b65cb5e99d5464f638d3b65dcc15089c85ac23760dc08079c1) |
<!-- /live-run -->

The command compares three sources, and it ends with an error if one number is different: what the app shows, what the contracts say, and the balances of the accounts.

## Why it matters

With the list of confirmed guests, someone who pays per person would have paid for 49. With this door, they pay for the 35 whose entry was recorded, and the other 14 USDC go back.

That day's list also says 35. But the organizer writes that list, and in a deal like this one the organizer would also receive the money. Here, the contract asks for the signatures of two phones for each person. In this replay one script holds all the keys, so it shows that the counting and the payments work. It does not prove that anybody came.

This does not show that sponsors want to pay this way: [we have not tested that yet](presence.md#the-problem). In the app, the organizer still chooses the phone at the door, the sponsor is a test account that our server keeps, and [these are the limits](presence.md#at-the-door-of-the-app).

## Run it yourself

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm replay
```

It needs Node 24, and no keys. It takes about five minutes, and each minute of that day lasts one second. If `pnpm demo` is running, it uses that app, and the event stays there to look at. If not, it starts an app of its own.

| Option | What it does |
|---|---|
| `--live` | The real pace: 96 minutes from the first entry to the last one |
| `--speed 30` | Another pace: 30 minutes of that day in one of ours |
| `--slug my-replay` | The address of the event. With `pnpm demo` running or with `--base`, a replay that was cut halfway continues, and nobody enters twice. Without them, a cut run starts again from zero |
| `--lang es` | The text of the event in Spanish |
| `--base https://...` | A published app. The terminal needs the database and the keys of that app |

At the end, the organizer closes the pool before its date, so that the 14 USDC go back at once. Without that, [anyone can close it](../contracts/rumbo-pool/README.md#functions) when the door of the event closes.
