# A badge that asks the door

When you come to an event, you take a badge home, like a POAP. **There is no link to claim it and no code to share.** The contract asks the event's own contract if the door read you. If it did, the badge is yours. If it did not, nobody can give it to you, not even us.

One command shows it on the Stellar testnet, five attempts to cheat included:

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm badge
```

It needs Node 24, and no keys. It takes about a minute.

## Get yours

1. Open the [sample event](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en) and go through it: the gate, the T-shirt, the vote. It takes a minute or two.
2. At the end your pass lights up, and a medal lands on it. By then it is already on Stellar. You did not press anything.
3. Tap the medal. You can check it on Stellar, send its page to a friend, or take it to your own wallet.

To see it in [Freighter, now called Varial](https://docs.varialwallet.com/whats-new), with the wallet on testnet: take the badge to your address first. Then open **Collectibles**, choose **Add manually**, and paste the two things that the app gives you, the contract and the number.

## Why not a link

Attendance badges are loved. The Stellar Development Foundation gave them at Meridian 2025, one per talk, and calls them [one of the most loved parts of Meridian](https://stellar.org/blog/ecosystem/art-smart-contracts-nfts-at-meridian-2025). A QR popped up for a few seconds at the end of each session, and people waited with their phones out.

They were also useful. The foundation had never been able to track attendance, and the number of badges claimed at each session was, in its words, "a good proxy". It was a proxy because a QR on a screen, or a link in a chat, gives the badge to whoever has it. That is fine for a souvenir. It is not enough if you want the badge to say who came.

At an event with Rumbo the door already read you, and that is on Stellar. So the badge does not need a second ceremony: it reads the first one.

## What happens

| Step | Who | On Stellar |
|---|---|---|
| The door reads your pass | A volunteer's phone | `check_in` in [`rumbo-pass`](../contracts/rumbo-pass/README.md) |
| Your lit pass asks for the badge | Our server sends it and pays. Anybody could | `claim` in [`rumbo-badge`](../contracts/rumbo-badge/README.md), which asks `rumbo-pass` if you checked in |
| You take it to your wallet, if you have one | You. The account that came signs | `transfer`, once |

The badge has the number of your pass. The collection has the name of the event, except when the event only lets in people from a list: then it says Rumbo, because that name would stay in public.

The page of a badge says which event it was, the day, the hour and in what place you arrived. **It never says your name.** Who it is, you say when you show it.

## What the wallet reads

A wallet asks the contract who has the badge, what the collection is called and where its card is. The names of those functions are the ones of [SEP-50](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0050.md), so it does not need to know Rumbo. This is the same question that Freighter sends to its own server, about a badge from a run of `pnpm badge`:

```bash
curl -s "https://freighter-backend-v2.stellar.org/api/v1/collectibles?network=TESTNET" -H "content-type: application/json" -d '{"owner":"GA73NJUDS2B5LZ3Z2A5QHX5JCYDRL34VIWIBDFZOVUHQLH7CRHKPOJLJ","contracts":[{"id":"CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M","token_ids":["3"]}]}'
```

It answers with the name of the event, the wallet that has it and its number. That server belongs to the wallet, not to us.

## What it proves, and what it does not

It proves that the event's contract has a check-in for that account, and that the badge was given for that.

It does not prove by itself that a person was in the room. The organizer runs the door, and could read someone who did not come. When an event has a sponsor who pays per person, [two phones have to sign](presence.md), and that is harder to fake. The badge does not say which of the two it was.

It moves once, from the account that came to a wallet. That wallet can be a friend's. After that it cannot be sold or passed on.

## What is missing

- The app gives the contract and the number to type in the wallet. A wallet does not find it alone.
- Whoever signs in with their own account already has it there, and cannot move it from the app.
- The wallet's server reads it, as shown above. We have not seen it yet inside a wallet on a real phone.
- It is only on testnet, and has not been audited.
