# Threat model

What Rumbo protects, from whom, and what you are trusting today. It covers the Stellar edition in this repository: testnet only, not audited. How the pieces fit is in [architecture.md](architecture.md). To report a problem in private, use the Security tab of the repository.

## What you trust today, plainly

**The door key lives on our server.** `check_in` and `redeem` need the signature of the event's door account, and the server holds it. The contract stops anyone, us included, from recording the same thing twice. It does not stop whoever runs the server from recording an entry that never happened. So the chain proves *at most once*, not *was there*.

**One door key serves every event of a server**, and a published contract cannot change its door.

**People without their own account trust us with one.** In test mode, and always for imported guests, door sign-ups and teams, the server creates the attendee's account and keeps its key. With their own account, the wallet provider (Pollar) holds the key and our server never sees it.

**The accounts of a sale at a booth are ours too.** The booth's account and the one the buyer pays from are test accounts, and this server keeps both keys. The buyer's phone signs each bill with the key of their pass, but that signature convinces our server, not the network: whoever runs the server could move those test dollars without it. It is written on both screens that the money is not real and that Rumbo keeps the account. Real money needs accounts that belong to the artist and to the buyer.

## What we protect

1. Nobody enters or redeems twice.
2. The money of a ticket reaches the organizer, or never leaves the buyer.
3. Names, emails and diets stay with the organizer.
4. The attendance count that a sponsor or a raffle relies on.
5. A bill at a booth is paid once, for the amount on the buyer's screen, to that booth. Who bought what is not shown to anyone.

## If a key or a code is stolen

| What | What the thief can do | What they cannot do | Way out |
|---|---|---|---|
| Door key | Check in and redeem for any pass, in any event of that server | Move money, undo a check-in, take a pass for someone else's account | None for a published event. New events need a new key |
| Sponsor key | Spend the server's XLM, also that of the channel accounts, whose keys come from this one, and so stop the service. **Close any open vote, for good:** every vote is created with this account as its `admin` | Check in, redeem, or change an event, unless the server uses this same key for the door. Vote, change a vote or reopen one | Replace the account. The contracts of the events do not mention it. A vote that already exists keeps the old one, so it can still be closed early: that one has to be created again |
| The key of whoever sponsors an event, from their browser | Authorize phones at that event, and so count people who did not come. Spend what comes back to that account | Take the deposit out before the event closes, or send it to anyone else | None: there is one key, in one browser |
| Database without `RUMBO_DATA_KEY` | Read names, emails, station codes and pass links. What each booth sold, but not who bought: for that they would have to open the passes one by one on the live server | Open a panel, sign QR codes or use test accounts, also those of the booths: those keys are encrypted (AES-256-GCM) | Change the station codes |
| Station code | Open that station, see the names it needs, record what it is allowed to: a table only with a real QR, the door also by hand. With a booth's code, also change its products, make bills in its name, and give its own gift to people who visited it, up to its stock | Open the panel, see emails, redeem at another table. Take money from a booth: what is charged always goes to its account | The organizer changes the code, and open sessions close |
| Volunteer's phone | The same, for that one station | Forge a pass: the phone only holds the event's public key | The same |
| Pass link. The organizer has the one of every pass in the event | Use that person's pass, until it is used, and pay at the booths of that event with the test dollars of that pass | See or use anyone else's | The organizer revokes the pass: the door refuses it, and it stops paying |

## Attacks we considered

| Attack | What stops it | What is left |
|---|---|---|
| Showing a friend's screenshot | The QR changes every 20 seconds, and the scanner accepts one window on each side | A live video call would work. A printed QR is fixed, and the scanner says "printed" |
| Eating twice, at two tables without signal | Each benefit belongs to one table. On sync the contract refuses the second | The food is already gone. The panel lists the duplicate |
| Checking yourself in from home | Only the door account can sign a check-in | |
| Filling a free event with fake people | Sign-up limits per connection on the server | The contract accepts anyone who calls it directly and pays the fee, so seats can be taken. After "verify", the panel shows how many passes the contract issued |
| Paying a booth's bill twice: a double tap, two tabs, a retry, a crash | The bill is taken in the database with the hash of its only payment, before that payment is sent. The network accepts a hash once | |
| Two people paying the same bill at once | One takes it. The other is told that it is taken, and is not charged | |
| Charging someone by reading their pass | A payment needs a signature over that bill and that amount, made by the phone that opened the pass. The QR for the door says something else | |
| Paying with someone else's money by signing them up in another event, which takes only their email | Each pass buys from an account of its own. What someone has in one event cannot be reached from another | |
| Paying with the wrong pass, on a phone that has more than one | The screen says whose pass pays before the tap, and asks if there are two | Whoever has the phone in their hand can pay with a pass that is saved in it |
| A page in another site that makes people pay by clicking on something else | The bill does not open inside a frame, and paying needs the key that is in the browser's storage for this site | |
| Changing the price or the account that gets paid | Neither comes from a phone. The price is read from the database and the account is the booth's | A booth can show a bill for something the buyer did not take. The screen says what and how much before the tap |
| Showing a fake receipt to the booth | The booth's own phone turns green when the network has the payment. There is no need to look at the other phone | If the booth's phone has no signal, it says so |
| Filling the server with bills | Limits per booth and per event: 300 bills in ten minutes for a booth, twenty waiting at once, 300 booths. What nobody paid is deleted an hour later, the next time any booth of that event charges | |
| Emptying the accounts that pay the fees | The server puts 100 XLM in the account of each pass that buys, once, and sign-ups have a limit per connection. Whoever spends more gets it from friendbot | |
| Making a booth look like it sold more, by buying from yourself | Nothing, while the money is free test money. Every sale is a transfer that anyone can look up | The totals say what was paid, not that something was sold |
| Losing the money of a booth by deleting it | The database refuses to delete a booth that has sold, whoever asks | |
| Paying less, or keeping the fee | Price and split are fixed in the contract, in one atomic call | |
| Adding people so that a sponsor pays for more, by the organizer or by our server | Only a phone that the sponsor authorized counts, and that takes the key in the sponsor's browser. The panel cannot do it, and the network refuses it from our own account ([`pnpm door`](presence.md#at-the-door-of-the-app) tries) | Whoever holds an authorized phone can count people whose passes they have, and for ten minutes after it is retired it can still say that it read someone before. The organizer has the link too: if they are the ones who open it, they sponsor their own event, and we do not check. We serve the page where the key is made. And with a test account that our server keeps, this does not hold |
| Guessing a station code | 60 random bits, plus a lock that grows with each failure | |
| Swapping what a person signs | The server accepts only the exact authorization it asked for, once, within about five minutes | The person trusts the wallet to show what it signs |
| Learning what someone voted, or bending the count | The phone proves that its owner is on the list without saying who. The contract counts one vote for each account that checked in | A small vote gives itself away. Whoever holds the door key can add voters, our server can hold a vote back, and the sponsor key can close it early. All of [its limits](../contracts/rumbo-vote/README.md#what-it-does-not-guarantee) |
| Learning who bought what | The booth, the organizer and the sponsor never see it, and the page of a paid bill shows nothing to anyone but the buyer. The account that buys appears nowhere else: not on the pass, not in the contract, not in our database. Next to a sale there is only a mark, and it goes away when that person's data is erased | The transfer is public: anyone can see that one account bought at two booths, but not whose it is. Our server can work it out. So can an organizer who takes the trouble of opening the link of every pass, as if they were each person, to see how much each one has left |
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
