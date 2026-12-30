# Who did parts of this before

If one of these is all you need, use it. This is what each one does, and what Rumbo does not do yet.

| Project | What it does | Next to Rumbo |
|---|---|---|
| [pretix](https://pretix.eu/about/en/features/checkin) | Several check-in lists for one event, each ticket once per list, offline too | It has years of real events behind it. Rumbo has none yet |
| [Luma](https://help.luma.com/p/check-in) | Invites people and scans the door fast | Rumbo imports its guest list |
| [Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) | Stamps for check-ins, booths and workshops, on Stellar. At Meridian 2025, people traded them for merch | It reports more than 2,000 scans in less than two days. Rumbo has none at a real event |
| [Stellar Event Manager](https://github.com/nickthelegend/events-stellar) and [Kaizen](https://github.com/somewherelostt/KaizenX) | Event pages on Stellar with a token for whoever attended. The first one also scans a QR at the door, and Kaizen sells tickets | In the first one the owner marks who came, and that same contract gives the token. In Kaizen the administrator gives it, or you get it when you sign up. Here [the badge](badge.md) is another contract, with no owner, that reads the check-in from the event's own. And having been there also opens the lunch, the vote and the payment |
| [POAP](https://poap.xyz) | The attendance badge that everybody knows. It is given with a link, a QR or a secret word | By its own count, millions of them. [Ours](badge.md) has no link: the contract asks the door |
| [HorneroHub](https://github.com/mariaelisaaraya/hornerohub) | Runs a hackathon on Stellar: teams, a public vote of the judges, and prizes that the contract pays | Rumbo does not pay prizes. Its vote is for everyone who came in, and it is secret |
| [Fewticket](https://communityfund.stellar.org/submissions/recV2lnVEljSRjLjo) | Sells tickets and has its own door scanner. The Stellar Community Fund backed it to charge in USDC | If you sell tickets at volume, it is far ahead of us |
| [ShowUp](https://github.com/Don-Vicks/showup) | Paid a host per guest out of a sponsor's deposit, in November 2026, on NEAR testnet. Its receipt says why each guest counted or not | There, the host registers the key of the door. Here, the sponsor authorizes the phones that count, from their own |
| [ShowUp, another one, on Stellar](https://github.com/bilalabic/showup) | Returns an attendee's own bond when the organizer signs their check-in | There, the attendee puts the money and gets it back. Here, a sponsor puts it and pays for whoever came |
| [Trustless Work](https://www.trustlesswork.com) | Releases escrow on Stellar by milestone | Rumbo releases it by person, and only for sponsorships |
| [Inowo](https://github.com/inowo-labs/inowo-Contract) | Holds sponsorships in a contract on Stellar testnet, and shows what the money was spent on | Rumbo does not show that |
| [POAP Vote](https://github.com/poapxyz/poap-vote), [OneOfUs](https://weijiek.medium.com/private-voting-and-whistleblowing-in-ethereum-using-semaphore-449b376808e) and [Zupoll](https://github.com/efdevcon/DIPs/blob/master/DIPs/DIP-31.md) | Anonymous or secret votes for the people who were at an event, on Ethereum. POAP Vote and OneOfUs asked for the attendance token | They came years before us |
| [Booth](https://github.com/stetang98/booth) and [ShadowKit](https://github.com/Batuhan4/shadowKit) | Secret votes on Stellar. Booth freezes the voter list before voting opens, and ShadowKit hides the count until it closes | Rumbo does neither yet |

## What Rumbo adds

**The join.** One scan at the door lets you take the lunch, lets you vote, counts you for the sponsor, and lets you take a badge home. And anyone can count it on Stellar.

Two things that we did not find on Stellar:

- **The door is the voter list.** Nobody types it, but [whoever holds the door key](threat-model.md) could add someone, and today that is our server. [`rumbo-vote`](../contracts/rumbo-vote/README.md) asks [`rumbo-pass`](../contracts/rumbo-pass/README.md) if you checked in, and refuses you if you did not.
- **The sponsor pays for the people who came, and authorizes the phones that count them, from their own phone.** A person counts only when [two phones signed](presence.md), theirs and the one that read them.

If you know of something that we missed, [tell us](https://github.com/nema1502/rumbo/issues/new) and we will add it.
