# A badge that asks the door

When you come to an event, you take a badge home, like a POAP. **There is no link to claim it and no code to share.** The contract asks the event's own contract if the door read you. If it did, the badge is yours. If it did not, the contract refuses, whoever asks.

One command shows it on the Stellar testnet, five attempts to cheat included:

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm badge
```

It needs Node 24, and no keys. It takes about a minute.

## Get yours

1. Open the [sample event](https://rumbo-eventos.vercel.app/e/community-hackathon?lang=en) and go through it: the gate, the T-shirt, the vote. It takes a minute or two. In the sample event you open the gate yourself, so this shows how it works, and not that you were anywhere.
2. At the end your pass lights up, and a medal lands on it. By then it is already on Stellar. You did not press anything.
3. Tap the medal. You can check it on Stellar, show it to a friend, or take it to your own wallet. The picture and the video of your pass carry it too.

To see it in [Freighter, now called Varial](https://docs.varialwallet.com/whats-new), with the wallet on testnet: take the badge to your address first. Then open **Collectibles**, add one by hand, and paste the two things that the app gives you, the contract and the number.

## Why not a link

Attendance badges are loved, and they are useful. The Stellar Development Foundation gave one per session at Meridian 2025, with a QR that popped up for a few seconds. It calls them [one of the most loved parts of Meridian](https://stellar.org/blog/ecosystem/art-smart-contracts-nfts-at-meridian-2025), and says that they gave it data it never had: "The number of NFTs claimed in each session (visible through on-chain data) was a good proxy to give us signal on which sessions were most popular and what resonated with attendees."

We wanted the step after that. A QR on a screen, or a link in a chat, gives the badge to whoever has it. That is fine for a souvenir, and it is a good hint for a conference. It is not enough when a sponsor pays for each person, or when twenty verified attendees decide if an event counts.

At an event with Rumbo the door already read you, and that is on Stellar. So the badge does not need a second ceremony: it reads the first one.

## What happens

| Step | Who | On Stellar |
|---|---|---|
| The door reads your pass | A volunteer's phone | `check_in` in [`rumbo-pass`](../contracts/rumbo-pass/README.md) |
| You open your lit pass, and it asks for the badge | Our server sends it and pays. Anybody could | `claim` in [`rumbo-badge`](../contracts/rumbo-badge/README.md), which asks `rumbo-pass` if you checked in |
| You take it to your wallet, if you have one | You. The account that came signs | `transfer`, once |

In the sample event your pass lights up by itself at the end. At any other, you light it up with **Share**, from the moment you came in. The door never waits for this.

The badge has the number of your pass, and the medal the place in which you arrived. The collection has the name of the event, and that name stays in public: if the event is renamed later, or made private, the old one is still there. When the event only lets in people from a list, it says Rumbo.

The page of a badge says which event it was, the day, the hour and in what place you arrived. **It never says your name.** Who it is, you say when you show it.

## What the wallet reads

A wallet asks the contract who has the badge, what the collection is called and where its card is. The names of those functions are the ones of [SEP-50](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0050.md), so it does not need to know Rumbo. This is the same question that Freighter sends to its own server, about a badge from the sample event:

```bash
curl -s "https://freighter-backend-v2.stellar.org/api/v1/collectibles?network=TESTNET" -H "content-type: application/json" -d '{"owner":"GDOOAUTM4ULYWS5CIVQJMCA7IN4DFUVNISBPGQD37XEVNQJEYRNBLFVR","contracts":[{"id":"CA2FYIYCTHNNE62IQUIJJXCJ3W5LJVJS34WBCVASDGILQIYCP3GBJCMH","token_ids":["45"]}]}'
```

It answers with the name of the event, the account that has it, its number and the address of its card. That server belongs to the wallet, not to us. [This is the page of that same badge](https://rumbo-eventos.vercel.app/insignia/CA2FYIYCTHNNE62IQUIJJXCJ3W5LJVJS34WBCVASDGILQIYCP3GBJCMH/45?lang=en). The ones from `pnpm badge` have no card or picture, because our site only shows those that it created.

## What it proves, and what it does not

It proves that the event's contract has a check-in for that account, and that the badge was given for that. Anyone can compare the two.

It does not prove by itself that a person was in the room. **The badge is worth as much as the door.** The organizer runs it, and could read someone who did not come. Our server keeps its key today, so whoever runs the server could write down an entry that never happened ([threat model](threat-model.md)). When an event has a sponsor who pays per person, [two phones have to sign](presence.md), and that is harder to fake. The badge does not say which of the two it was.

It moves once, from the account that came to a wallet. That wallet can be a friend's. After that the contract does not move it again. It cannot stop somebody from selling the wallet itself.

## Deleting a badge

Open the medal on your pass and choose **Delete badge**. Confirm only if you are sure: deletion is permanent. Your check-in stays on record. The badge disappears from the pass and the public profile, and reopening the pass cannot issue it again.

The server can sign only while it still holds the badge for you. The button stays hidden for your own account, after a transfer, or until migration 056 is applied. The database keeps the badge number and marks the deletion instead of removing the row. If the network response is lost, the profile hides the link until the result is known.

## Renewal

The [Testnet renewal script](../app/MANUAL.md#mantener-vivos-los-contratos-publicados-stellar-testnet) checks collections and badge numbers, including empty collections and deleted badges. It does not renew balances, restore archived entries or run automatically. Review the report before using `--execute`.

## What is missing

- The app gives the contract and the number to type in the wallet. A wallet does not find it alone.
- Whoever signs in with their own account already has it there, and cannot move it from the app.
- The wallet's server reads it, as shown above. We have not seen it yet inside a wallet on a real phone.
- It is only on testnet, and has not been audited.
