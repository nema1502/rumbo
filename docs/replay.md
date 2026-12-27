# A real Saturday, replayed

Rumbo has not run a real event yet. So we took a real event that one of us organized before Rumbo existed, and we repeated it on Rumbo, minute by minute, with invented names.

## What happened that Saturday

It was a free workshop about artificial intelligence in Santa Cruz de la Sierra, Bolivia, on 22 August 2026, from 10:00 to 13:00. One of Rumbo's founders organized it with two other people. The entries were recorded in Luma. It is one of the community events on [this public profile](https://luma.com/user/usr-SGB2SamT5N12kpW).

| | People |
|---|---|
| Asked for a seat | 62 |
| Confirmed | 49 |
| Not approved, and declined | 12 and 1 |
| Confirmed, with an entry recorded | 35 |
| Confirmed, without one | 14 |

27 of the 35 entries were recorded within ten minutes, from 11:52 to 12:01, two hours after the start.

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
27 December 2026, from zero, with each minute of that day in one second: 253 seconds in total. [This page](https://rumbo-eventos.vercel.app/pozo/CC3IAEPJAB4ZP7GQZXVAREFGPITEJOBRVV7KCEOA3HRXAVHHS2D62WVC/1?lang=en) reads its pool from the network.

| What | How many | On the network |
|---|---|---|
| Passes | 49 | [`CDQPXKN6CXSQGXYEK6WRMYQ54HOJ7LD6BMYYRHSZC65AHAHU4NBXCIXJ`](https://stellar.expert/explorer/testnet/contract/CDQPXKN6CXSQGXYEK6WRMYQ54HOJ7LD6BMYYRHSZC65AHAHU4NBXCIXJ) |
| People in. The link is the first entry | 35 | [`fe57793a`](https://stellar.expert/explorer/testnet/tx/fe57793a7bc3779dcb83e51dce2d2b542e6be76400f25a7546dbd846629d812b) |
| Counted by two phones | 35 | [`CANGX62HRKEN7RKEBZLOC7DSV7J35U72BRURPH4M5W3EYV7O2W76642T`](https://stellar.expert/explorer/testnet/contract/CANGX62HRKEN7RKEBZLOC7DSV7J35U72BRURPH4M5W3EYV7O2W76642T) |
| Deposited in the pool, 1 USDC per person | 49 USDC | [`CC3IAEPJAB4ZP7GQZXVAREFGPITEJOBRVV7KCEOA3HRXAVHHS2D62WVC`](https://stellar.expert/explorer/testnet/contract/CC3IAEPJAB4ZP7GQZXVAREFGPITEJOBRVV7KCEOA3HRXAVHHS2D62WVC) |
| Paid to the organizer, in 7 payments. The link is the biggest one, for 10 people | 35 USDC | [`ec19454f`](https://stellar.expert/explorer/testnet/tx/ec19454f3836f34cd84c8b10dec53ef6b88c75924d87022974df45fe78730fd6) |
| Back to the sponsor | 14 USDC | [`5f4b8e1a`](https://stellar.expert/explorer/testnet/tx/5f4b8e1a44e4afc8b1f5c7a3450ea0113187bc90e04025c06eddcbdd47542dc8) |
<!-- /live-run -->

The command compares three sources, and it ends with an error if one number is different: what the app shows, what the contracts say, and the balances of the accounts.

## Why it matters

With the list of confirmed guests, someone who pays per person would have paid for 49. With the door, they pay for the 35 whose entry was recorded, and the other 14 USDC go back.

This does not show that sponsors want to pay this way: [we have not tested that yet](presence.md#the-problem). In the app, the sponsor is a test account that our server keeps, and [these are the limits](presence.md#at-the-door-of-the-app).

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
| `--slug my-replay` | The address of the event. If that replay was cut halfway, it continues, and nobody enters twice |
| `--lang es` | The text of the event in Spanish |
| `--base https://...` | A published app. The terminal needs the database and the keys of that app |

At the end, the organizer closes the pool before its date, so that the 14 USDC go back at once. Without that, [anyone can close it](../contracts/rumbo-pool/README.md#functions) when the door of the event closes.
