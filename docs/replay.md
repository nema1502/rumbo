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
27 December 2026, on [the published app](https://rumbo-eventos.vercel.app/e/workshop-replay?lang=en), at the real pace: 96 minutes from the first entry to the last one, and 104 with the preparations. These are the pages it left: [the pool](https://rumbo-eventos.vercel.app/pozo/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3/1?lang=en), read from the network, and [the report](https://rumbo-eventos.vercel.app/informe/pYadz0kjGebYgRSBYLTSpw?lang=en) that a sponsor would get. The 35 people they count are invented.

| What | How many | On the network |
|---|---|---|
| Passes, for invented guests | 49 | [`CD6YVUFNIBYEE6ES6IORCVYBXSJG4XDL74Z5Y2PE5QA6OUPQ42556HZN`](https://stellar.expert/explorer/testnet/contract/CD6YVUFNIBYEE6ES6IORCVYBXSJG4XDL74Z5Y2PE5QA6OUPQ42556HZN) |
| Entries repeated. The link is the first one | 35 | [`555ed3f8`](https://stellar.expert/explorer/testnet/tx/555ed3f88af4f20e3496406c4e6a39b79e4958370e603ce77f55850f83b7737b) |
| Counted by two phones | 35 | [`CBPU7TXVGZDUGJJIOFCPTGHOI6IUGWUK4QMR6BZUT53YD4SUKMH4B4IK`](https://stellar.expert/explorer/testnet/contract/CBPU7TXVGZDUGJJIOFCPTGHOI6IUGWUK4QMR6BZUT53YD4SUKMH4B4IK) |
| Deposited in the pool, 1 USDC per person | 49 USDC | [`CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3`](https://stellar.expert/explorer/testnet/contract/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3) |
| Paid to the organizer as people came in, in 31 payments. The link is one of them, for 2 people | 35 USDC | [`9dc3aad5`](https://stellar.expert/explorer/testnet/tx/9dc3aad51c0e4d4caffd91dc9deb48922af9e1a643c8b5743a12e354867e1e3f) |
| Back to the sponsor | 14 USDC | [`e0188f1e`](https://stellar.expert/explorer/testnet/tx/e0188f1e86e69f06cd42ffc544750437097d259f4d74b1ff16c5135f2362eac6) |

The busiest minute had 8 entries, and by its end the pool had paid for 27 of the 29 people inside.
<!-- /live-run -->

The command compares three sources, and it ends with an error if one number is different: what the app shows, what the contracts say, and the balances of the accounts.

## Why it matters

With the list of confirmed guests, someone who pays per person would have paid for 49. With this door, they pay for the 35 whose entry was recorded, and the other 14 USDC go back.

That day's list also says 35. But the organizer writes that list, and in a deal like this one the organizer would also receive the money. Here, the contract asks for the signatures of two phones for each person. In this replay one script holds all the keys, so it shows that the counting and the payments work. It does not prove that anybody came.

This does not show that sponsors want to pay this way: [we have not tested that yet](presence.md#the-problem). In the app, a sponsor puts the money in from their own phone and authorizes the one at the door. In this replay it is a test account that our server keeps, and [these are the limits](presence.md#at-the-door-of-the-app).

## Run it yourself

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm replay
```

It needs Node 24, and no keys. It takes about four minutes, and each minute of that day lasts one second. If `pnpm demo` is running, it uses that app, and the event stays there to look at. If not, it starts an app of its own.

| Option | What it does |
|---|---|
| `--live` | The real pace: 96 minutes from the first entry to the last one |
| `--speed 30` | Another pace: 30 minutes of that day in one of ours |
| `--slug my-replay` | The address of the event. With `pnpm demo` running or with `--base`, a replay that was cut halfway continues, and nobody enters twice. Without them, a cut run starts again from zero |
| `--lang es` | The text of the event in Spanish |
| `--base https://...` | A published app. The terminal needs the database and the keys of that app |

At the end, the organizer closes the pool before its date, so that the 14 USDC go back at once. Without that, [anyone can close it](../contracts/rumbo-pool/README.md#functions) when the door of the event closes.

## A whole day, with a crowd

That workshop was small. To see a full day, `pnpm day` runs a sample hackathon: 150 people register, 125 come, and most of them arrive in the first half hour. They have coffee, lunch and a T-shirt, visit three stands, and vote for the audience award. Another 17 run the event: mentors, judges, volunteers, organizers and sponsors. A sponsor pays 0.5 test USDC for each of the 125, not for the ones who run it, and gets the rest back.

**The people, the teams, the sponsor and what they vote for are invented. The script decides it, always the same for the same address.** What is real is what the app does with it: the script calls the same functions, on the Stellar testnet, and every hour is the one when it happened. A day of three hours takes three hours.

```bash
pnpm setup:dev                      # once, for test accounts of your own
pnpm day                            # 150 people in three hours
pnpm day --people 24 --minutes 6    # a short one, to try it
```

Its wall is at `/vivo/whole-day` while it runs. When it ends, `/vivo/whole-day?dia=1` repeats the day in one minute. Anyone can open both, because it is a sample event.

- **Nobody chooses who wins the raffle, and neither does the script.** First the list of the people who came is locked, with its fingerprint. Then comes the number: the first round that [drand](https://docs.drand.love), a public source of random numbers, publishes ten seconds later. That number modulo the length of the list, counting from zero, is the winner's place on it. The number is public. The list has the codes of the passes, and only the organizer can download it: a visitor cannot check the winner alone.
- **Some people try to take their lunch or their T-shirt twice.** The contract refuses, and the report counts it.
- **If it is cut, the same command continues** from the last thing that happened. Nobody registers, enters, eats, votes or is paid for twice. If the testnet stops answering for a while, the readings wait, as in the real scanner.
- At the end it compares the app, the contracts and the balances, like the replay, and it ends with an error if one number is different.
