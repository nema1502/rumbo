# Threat model

What Rumbo protects, from whom, and what you are trusting today. It covers the Stellar edition in this repository: testnet only, not audited. How the pieces fit is in [architecture.md](architecture.md). To report a problem in private, use the Security tab of the repository.

## What you trust today, plainly

**The door key lives on our server.** `check_in` and `redeem` need the signature of the event's door account, and the server holds it. The contract stops anyone, us included, from recording the same thing twice. It does not stop whoever runs the server from recording an entry that never happened. So the chain proves *at most once*, not *was there*.

**One door key serves every event of a server**, and a published contract cannot change its door.

**People without their own account trust us with one.** In test mode, and always for imported guests, door sign-ups and teams, the server creates the attendee's account and keeps its key. With their own account, the wallet provider (Pollar) holds the key and our server never sees it.

## What we protect

1. Nobody enters or redeems twice.
2. The money of a ticket reaches the organizer, or never leaves the buyer.
3. Names, emails and diets stay with the organizer.
4. The attendance count that a sponsor or a raffle relies on.

## If a key or a code is stolen

| What | What the thief can do | What they cannot do | Way out |
|---|---|---|---|
| Door key | Check in and redeem for any pass, in any event of that server | Move money, undo a check-in, take a pass for someone else's account | None for a published event. New events need a new key |
| Sponsor key | Spend the server's XLM, also that of the channel accounts, whose keys come from this one, and so stop the service. **Close any open vote, for good:** every vote is created with this account as its `admin` | Check in, redeem, or change an event, unless the server uses this same key for the door. Vote, change a vote or reopen one | Replace the account. The contracts of the events do not mention it. A vote that already exists keeps the old one, so it can still be closed early: that one has to be created again |
| The key of whoever sponsors an event, from their browser | Authorize phones at that event, and so count people who did not come. Spend what comes back to that account | Take the deposit out before the event closes, or send it to anyone else | None: there is one key, in one browser |
| Database without `RUMBO_DATA_KEY` | Read names, emails, station codes and pass links | Open a panel, sign QR codes or use test accounts: those keys are encrypted (AES-256-GCM) | Change the station codes |
| Station code | Open that station, see the names it needs, record what it is allowed to: a table only with a real QR, the door also by hand | Open the panel, see emails, redeem at another table | The organizer changes the code, and open sessions close |
| Volunteer's phone | The same, for that one station | Forge a pass: the phone only holds the event's public key | The same |
| Pass link | Use that person's pass, until it is used | See or use anyone else's | The organizer revokes the pass, and the door refuses it |

## Attacks we considered

| Attack | What stops it | What is left |
|---|---|---|
| Showing a friend's screenshot | The QR changes every 20 seconds, and the scanner accepts one window on each side | A live video call would work. A printed QR is fixed, and the scanner says "printed" |
| Eating twice, at two tables without signal | Each benefit belongs to one table. On sync the contract refuses the second | The food is already gone. The panel lists the duplicate |
| Checking yourself in from home | Only the door account can sign a check-in | |
| Filling a free event with fake people | Sign-up limits per connection on the server | The contract accepts anyone who calls it directly and pays the fee, so seats can be taken. After "verify", the panel shows how many passes the contract issued |
| Paying less, or keeping the fee | Price and split are fixed in the contract, in one atomic call | |
| Adding people so that a sponsor pays for more, by the organizer or by our server | Only a phone that the sponsor authorized counts, and that takes the key in the sponsor's browser. The panel cannot do it, and the network refuses it from our own account ([`pnpm door`](presence.md#at-the-door-of-the-app) tries) | Whoever holds an authorized phone can count people whose passes they have, and for ten minutes after it is retired it can still say that it read someone before. The organizer has the link too: if they are the ones who open it, they sponsor their own event, and we do not check. We serve the page where the key is made. And with a test account that our server keeps, this does not hold |
| Guessing a station code | 60 random bits, plus a lock that grows with each failure | |
| Swapping what a person signs | The server accepts only the exact authorization it asked for, once, within about five minutes | The person trusts the wallet to show what it signs |
| Learning what someone voted, or bending the count | The phone proves that its owner is on the list without saying who. The contract counts one vote for each account that checked in | A small vote gives itself away. Whoever holds the door key can add voters, our server can hold a vote back, and the sponsor key can close it early. All of [its limits](../contracts/rumbo-vote/README.md#what-it-does-not-guarantee) |
| Getting the badge of an event without going, or selling yours | The contract of the badge asks the event's own if the door read that account. It gives one per pass, it moves once, and it refuses every permission to move it | The organizer runs the door, and our server has its key: either could let in someone who did not come. Our server also has the keys of the accounts it gives to people who have none, and could move their badges. Whoever came can take theirs to a friend's wallet, or sell the wallet |
| Learning who went | No names, emails or hashes on the chain | Accounts are public. Knowing someone's account shows their events. So does their wallet, if they took a badge to it. In an event with a sponsor who pays per person, the QR carries that account, so whoever reads it at a booth can look it up |
| Getting in with someone else's pass number, in an event with a sponsor who pays per person | The signed QR does not sign the number. The scanner compares the account with its list and with what it already read, also offline, and the server checks again | With an old list, two phones at the door without a connection can let the same new person in twice, as with the usual QR |
| Changing the raffle list after the draw | The list is frozen and its SHA-256 is shown before the draw. Once the winner is written down, the list cannot change, and the winner keeps that SHA-256 | Between the draw and that moment, the organizer can still unfreeze it and draw again. Only someone who noted the SHA-256 on the screen would notice |
| Uploading a page or a script as the logo of an event | The server reads the bytes, not the name: only PNG, JPEG or WebP, up to 40 KB and 1024 pixels a side, never SVG. It goes out with a fixed type and a policy that loads and runs nothing | Nobody looks at what the picture shows |

## Signals that something is wrong

- **Duplicates to review**, in the panel: two stations recorded the same thing.
- **Differences**, after "verify": the chain and the database disagree, someone checked in on the chain who is not in the panel, or the contract issued more passes than the panel shows.
- **Entries by hand**: the panel shows which ones had no QR.

Nobody is paged. Today a person has to look at the panel.

## What would shrink the trust, in order

1. **A second signature on each check-in**, from the attendee's own device. The server alone could no longer invent an entry for a person who holds their key.
2. **A door key per event, held by the organizer**, that can be replaced.
3. **A guarded sign-up for free events**, so that a seat needs the organizer's approval as well.
4. **The rest of the [security review of 23 December](https://github.com/nema1502/rumbo/issues/142).** The panel keys ([#129](https://github.com/nema1502/rumbo/issues/129)) are done: they are encrypted, and the browser gets a pass that expires instead of the key.
5. **An external audit** before any real money.

The app does not have any of these for every event. The first one is there for an event that chose a sponsor who pays per person: its [gate](../contracts/rumbo-gate/README.md) counts only the readings that two phones signed ([how](presence.md#at-the-door-of-the-app)). There, if the sponsor put the money in from their phone, neither our server nor the organizer can add a person to what they pay for: that takes a phone that the sponsor's key authorized, and our server does not have that key. What is left to trust is the page, which we serve, and whoever holds those phones. People can still get in with the server's signature alone, and then they do not count. Until 1 and 2 are in the app for everyone, read a Rumbo attendance count as *the organizer's word, recorded once and impossible to edit quietly*.
