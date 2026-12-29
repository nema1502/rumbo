# Presence signed by two phones, and a pool that pays for it

A sponsor deposits USDC for an event. A contract releases it **for each person whose presence two phones signed**: the phone of the person who came and the one that read their QR. What is left goes back to the sponsor.

It runs on the Stellar testnet with the USDC that Circle issues there. One command shows all of it, the attempts to cheat included:

```bash
git clone https://github.com/nema1502/rumbo && cd rumbo/app
pnpm install
pnpm presence
```

It needs Node 24. It does not need a `.env` file, a database, Rust or any key, and it takes about three minutes.

The door of the app does it too, with the sponsor's key on the sponsor's phone: `pnpm door` runs it, and [this section](#at-the-door-of-the-app) says who holds each key.

## The problem

Someone who sponsors a community event usually pays before it, and afterwards gets photos and a spreadsheet written by the same people who received the money. If fewer people came, nothing comes back. If more came, the organizer cannot prove it. That is how we see it from organizing events: **we have not tested it with sponsors, and no event has been paid this way.** This is a hypothesis with a working test behind it.

## What exists

**On NEAR, [ShowUp](https://github.com/Don-Vicks/showup) built the same model** in November 2026, on testnet: a sponsor pledges per guest, each guest signs at the door, the contract pays the host for the people who came, and what is left goes back. Its signed check-in already works in its web app, and its receipt says why each guest counted or not. There, the host registers the key of the door. Here, the sponsor authorizes the phone that reads, from their own.

On Stellar we found the pieces, not the whole. [Another project called ShowUp](https://github.com/bilalabic/showup) returns an attendee's own bond when the organizer signs their check-in. [Inowo](https://github.com/inowo-labs/inowo-Contract) holds sponsorships in a contract and pays them out against a published budget. [Trustless Work](https://www.trustlesswork.com) releases escrow by milestone. [Stellar Passport](https://communityfund.stellar.org/submissions/recNtjEdsDndBoRBD) gives stamps for check-ins, booths and workshops.

## The idea

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="img/sponsor-dollar-en-still.webp">
  <img src="img/sponsor-dollar-en.webp" width="100%" alt="A sponsor puts in 49 dollars, one for each seat. Someone arrives, their phone and the phone of the door sign, and only then the organizer gets one dollar. The same person tries again and does not count. 35 people are counted, each with the two signatures, and the organizer has 35 dollars. When it ends, 14 dollars go back to the sponsor.">
</picture>

The numbers are from [a real workshop, repeated](replay.md) with invented people and test money. Nobody paid per person for that workshop. [What each drawing is in the code, and what it leaves out](animations/README.md#where-each-sponsor-dollar-goes).

The **gate** is the event's door contract. A **station** is a place in it that counts people.

1. The sponsor deposits, for example, 5 USDC per person for up to 10 people. The organizer can get a part in advance.
2. The sponsor opens their own station in the gate and authorizes the phone that will read there. Nobody has to give them permission.
3. When a person is read, their phone signs that it is at that station and the sponsor's phone signs that it read them. Neither needs a connection.
4. Later, anyone sends the signatures. The contract checks them and counts the person once.
5. The pool reads that counter and pays the organizer. When the event closes, anyone can send the rest back to the sponsor.

## Who signs what

```mermaid
sequenceDiagram
    participant S as Rumbo's server
    participant A as Attendee's phone
    participant R as Sponsor's phone
    participant G as rumbo-gate
    participant P as rumbo-pool
    R->>G: open a station, authorize this phone
    R->>P: deposit USDC (signed by the sponsor's account)
    S->>A: certificate: this phone belongs to this account, with this ticket
    Note over A,R: At the event, without a connection
    A->>R: QR: I am at this station now (a new signature every 20 seconds)
    R->>R: signs: I read this phone, at this station, at this time
    Note over R,G: When there is a signal
    R->>G: the three signatures, sent by anyone
    G->>G: checks them and counts the person once
    P->>G: how many people?
    P-->>P: pays the organizer, and later returns the rest
```

| Signature | Made by | What stops working without it |
|---|---|---|
| The certificate | The event key, on the server | An unknown phone cannot speak for an account |
| "I am at this station" | The attendee's phone | The sponsor cannot count someone who did not show their QR for that station |
| "I read them" | A phone the sponsor authorized | Neither the organizer nor the server can add a visit |

The contracts are [`rumbo-gate`](../contracts/rumbo-gate/README.md), which counts people, and [`rumbo-pool`](../contracts/rumbo-pool/README.md), which holds the money. Their pages have every function, every error and what each party can do alone.

## What the command does

It creates nine accounts with friendbot, buys 50 USDC from Circle's testnet issuer by swapping XLM on the network, and creates the pool contract and an event with its gate and its tickets. The pool contract creates the gate, so nobody can give it one with invented numbers inside. If nobody is selling that USDC at the moment, it says so and issues a test one, so the run never gets stuck. The phones are keys inside the script.

Then it goes through the event. The readings are signed with the network cut off. Every step is printed with its link, except the registrations and three setup calls, and the balances are read from the network before and after.

**The six attempts to cheat are really sent.** They are on the network as failed transactions. The command reads the reason that the network recorded for each one, and it ends with an error if the reason is not the expected one.

On stellar.expert, the double arrow next to the call says why each one failed: `Execution error 102`, for example, or `failed ED25519 verification` when the signature is false. The command also sends the four that have a code again, in one call to `record_many`: that one goes through, counts nobody and answers the four codes together, `102, 102, 101, 111`. The network itself keeps the reason of a failed one for about a week, and the Stellar CLI reads it from there: `stellar tx fetch events --hash <hash> --network testnet`.

| Attempt | Why it fails |
|---|---|
| Rumbo's server certifies a phone of its own as Dani's and reads it itself | `UnknownKey` (102): the sponsor never authorized that phone |
| The organizer invents a person, with an account, a ticket and a phone, and reads them for the sponsor's station | `UnknownKey` (102): the same |
| The same reading is sent twice | `AlreadySeen` (101) |
| Ana's signature is used to count Dani | `Error(Crypto, InvalidInput)`: the signature is false |
| Someone steals the sponsor's phone and uses a signature Dani gave at the door | `Error(Crypto, InvalidInput)`: Dani signed for the door, not for that station |
| A phone that the sponsor retired reads Dani and says it was before | `LateRead` (111): its time to send old readings ran out |

An honest reading of Dani passes the simulation right before, so the refusals come from what was changed and not from Dani.

**It also shows two things that the contract allows.** The server lets Dani in with one signature: Dani enters and does not count. And the organizer counts the invented person at their own door. That works, and it is why a pool should look at a station the sponsor opened.

With `--fast` it does not wait for the event to close: the organizer ends it early, and it takes under two minutes. With `--test-usdc` it uses its own test USDC.

## A run

27 December 2026, on a clean Linux machine of GitHub ([its log](https://github.com/nema1502/rumbo/actions/runs/52079052061/job/161031180609)), in 165 seconds. Every link opens the transaction, the failed ones too.

| Step | What the network answered | Transaction |
|---|---|---|
| The sponsor swaps XLM for 50 USDC | 50 USDC received | [`b40f815b`](https://stellar.expert/explorer/testnet/tx/b40f815b86c987b7f3edd032afa30667984c3f6d450b9cb723606d2844da1d75) |
| The pool contract creates the gate of the event | a gate that starts empty | [`638bf5fc`](https://stellar.expert/explorer/testnet/tx/638bf5fc7a2d750b62e254394a27a348af0537191715e54278f44852c0304204) |
| The sponsor opens a station of their own | allowed, without asking anyone | [`4ba9e253`](https://stellar.expert/explorer/testnet/tx/4ba9e25396221b08e5595eb9be42c2d9b955c139267b79c575928ba19bba2b0e) |
| The sponsor deposits 50 USDC | 10 paid to the organizer in advance | [`d1f66019`](https://stellar.expert/explorer/testnet/tx/d1f6601909b452e953e6e82c38161408a0f14994ca4f5cf6e9d96b63409cdb06) |
| Three people counted, in one transaction | three codes, all 0 (0 means counted) | [`a9f832d5`](https://stellar.expert/explorer/testnet/tx/a9f832d5c3cc65c6680a29c8ea2a09a1406027949436a1b60ce1c89c660b5ff5) |
| The pool pays for them | 5 USDC to the organizer | [`e46a1838`](https://stellar.expert/explorer/testnet/tx/e46a18386093157579869a04d3ad56fac1801c8d306388ae133c3f4007698a74) |
| The server invents a visit | refused, `UnknownKey` (102) | [`2c8cc025`](https://stellar.expert/explorer/testnet/tx/2c8cc025f7dbb9e6d2a43f23875fbe79d8fb3deccdc09ff853d92c451f61ea20) |
| The organizer invents a person | refused, `UnknownKey` (102) | [`b35d719e`](https://stellar.expert/explorer/testnet/tx/b35d719ea53f6f7fab8da40f43beebad9b19da501b6d90d2077622690ee84e96) |
| The same person twice | refused, `AlreadySeen` (101) | [`903b2545`](https://stellar.expert/explorer/testnet/tx/903b25457ce4031c5e0586991b547c9f740b1f2210b30fc8a7f79d97bb1ea5e8) |
| Someone else's signature | refused, `Error(Crypto, InvalidInput)` | [`8c8df37b`](https://stellar.expert/explorer/testnet/tx/8c8df37b9ea161abda1570e1084bb02dc866cde91a38c3fbd71ce33bdeb3701a) |
| A stolen phone reuses a door signature | refused, `Error(Crypto, InvalidInput)` | [`c4a982f3`](https://stellar.expert/explorer/testnet/tx/c4a982f3475134cc7332641ddaed47b20004044dfd8b5de2113a47967eddf21f) |
| A retired phone lies about the time | refused, `LateRead` (111) | [`8c3bd0c6`](https://stellar.expert/explorer/testnet/tx/8c3bd0c679767a3578bf8102ace77d00f7a75b8b78dd3dffda7defb940cbefee) |
| **The four that have a code, again in one call** | **102, 102, 101, 111: nobody counted. The explorer shows the codes** | [`cdbee508`](https://stellar.expert/explorer/testnet/tx/cdbee50820923134a31ebd35e886436702f5b81e9e8726a778784d0b74dd1fc1) |
| The server lets Dani in with one signature | allowed, and not counted | [`bd0090cd`](https://stellar.expert/explorer/testnet/tx/bd0090cdb358384c2b071d49f863fe9bb1fa45b733a2ff8a60128b1c1f32993e) |
| The organizer counts an invented person at their own door | allowed: it is their door | [`1bf1f375`](https://stellar.expert/explorer/testnet/tx/1bf1f375a1ba4d1681767ab721e421d1d96669085789d7712d85390abb0fa7da) |
| Anyone closes the pool after the event | 35 USDC back to the sponsor | [`da805705`](https://stellar.expert/explorer/testnet/tx/da805705b19a3e09edd58ff89e8f9be38a9db6c3a07d33efbdde76f50a8f13aa) |

| USDC | Sponsor | Pool | Organizer |
|---|---|---|---|
| Before | 50 | 0 | 0 |
| After the deposit | 0 | 40 | 10 |
| After three people | 0 | 35 | 15 |
| After six attempts to cheat, and two more people inside | 0 | 35 | 15 |
| After closing | 35 | 0 | 15 |

| Contract | Address |
|---|---|
| The pool | [`CD3AJMXAD57GJQ527ZK473FQJ5CIET3DTZIDIRW46KVMB7FEGQALQ6NC`](https://stellar.expert/explorer/testnet/contract/CD3AJMXAD57GJQ527ZK473FQJ5CIET3DTZIDIRW46KVMB7FEGQALQ6NC) |
| The gate of the event | [`CBPAABUF6NRAAOWBLHFRHX3F52FQ42XDUVYYC6HHTNJPEUZYVL5RKRYR`](https://stellar.expert/explorer/testnet/contract/CBPAABUF6NRAAOWBLHFRHX3F52FQ42XDUVYYC6HHTNJPEUZYVL5RKRYR) |
| Its tickets | [`CB3DAVFEGY2KNAPVJGU524S2ILYY7PDJVWR25IXOPV3MPTOHUNJ2BSUC`](https://stellar.expert/explorer/testnet/contract/CB3DAVFEGY2KNAPVJGU524S2ILYY7PDJVWR25IXOPV3MPTOHUNJ2BSUC) |
| USDC, the one Circle issues on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

In a copy of the app, `/pozo/CD3AJMXAD57GJQ527ZK473FQJ5CIET3DTZIDIRW46KVMB7FEGQALQ6NC/1` shows the same pool, read from the network, in English and in Spanish. It warns that this pool is not in the contract we published: every run creates its own, and equal code does not prove that a contract started empty. [Why](../contracts/rumbo-pool/README.md#why-the-pool-creates-the-gates). The Solana edition does not have it.

## The limits

1. At their own door, the organizer can invent people with a computer: they have the links of their guest list. A pool on the door believes them.
2. At the sponsor's station, the organizer can still bring people with several phones. The counter counts tickets, not identity documents.
3. The sponsor can count fewer people: by not reading someone, or by not sending the reading. What was already sent cannot be undone.
4. Rumbo's server can delay readings or not send them. It cannot invent them without an authorized key. Anyone who has them can send them. It can also refuse to certify a phone, and then that person cannot be counted at all.
5. Rumbo would serve the page that signs, and it certifies which key belongs to whom. A malicious version could sign more than it should. The code is open: that lowers the risk, it does not remove it.
6. The time of a reading is declared by the phone that reads. It is believed until the grace of its key runs out, a week at most.
7. An event that moves to another date keeps the date of its gate. After it, people enter with one signature and do not count. The pool has to be cancelled and another one opened.
8. Everything about a pool is public: how much each brand put in, and at what time each account was read. There are never names or emails, but whoever knows whose account it is can see when they came. The QR that the phone signs carries that account.
9. Someone who does not open their ticket on their phone enters anyway and does not count. With an imported guest list that can be most people.
10. A QR shown over a video call works for about 40 seconds.
11. The rest does not go back by itself: someone has to ask the contract to close, and it can be anyone.
12. Until the gate closes, only the organizer can end a pool. The event chooses that date, up to 366 days away: the sponsor has to look at it before depositing.
13. If the organizer gets hold of a phone the sponsor authorized, they can invent people at that station too, with the links of the guest list. The sponsor has to retire that phone, and until the grace of its key runs out it can still say that it read someone before.
14. Equal code does not prove an honest pool contract. The one to use is [the one we published](../contracts/rumbo-pool/README.md#the-run-on-testnet), or one you saw being created.
15. No audit, and testnet only.

## At the door of the app

The app does this at its own door, for an event that chose it before publishing. Nothing changes for the other events. It is off unless the server has `RUMBO_PRESENCE=1`; `pnpm demo` turns it on.

**The sponsor's key is made on the sponsor's phone, and never leaves it.** The organizer sends them a link from the panel. They put the money in, and from then on only they authorize the phones at the door: the panel answers no, and our server has nothing to sign with. What each side holds:

| Who opened the pool | Puts the money in | Authorizes the phones that count | You still have to trust |
|---|---|---|---|
| **Whoever opened the link to sponsor** | The key on their phone | The same key. Nobody else can | That it was the sponsor and not the organizer, who has the link too: we do not check. Whoever holds those phones, and [the page that we serve](#the-limits) |
| Someone who plays at `/auspiciar` | The key on their phone | The same key. Nobody else can | The page that we serve. The people are invented |
| The organizer, to try it | A test account that our server keeps | The organizer, from the panel | The organizer, who is the one getting paid, and us |
| The sample event | A test account that our server keeps | Nobody: any phone that runs the door counts | It is there to be tried. It does not say who came |

The page of each pool and the sponsor's report say which of these it is. The test USDC is a gift from our server in all of them: what the sponsor holds is the key that moves it.

```bash
pnpm door           # the whole way through the app, by itself, with both kinds of sponsor: four to six minutes
pnpm demo           # or by hand: it also makes a sample event with its pool open, and the pass guides you
pnpm demo:sponsor   # the same event with fourteen sample people, or to finish it if it was cut short
```

1. When the event is published, the pool contract creates its gate, and the attendees' tickets are born obeying it. The passes of the team work as always.
2. The organizer sets how much per person, for how many people, and the advance, and sends the link to the sponsor. The first phone that uses it is the sponsor's. It builds again each request that the server sends it, compares it with what its screen shows, and signs only its own, and only the steps of what was tapped: it opens their station and deposits. If the organizer changes the amounts while that page is open, it signs nothing and asks to look again.
3. The attendee's phone makes a key, and the event certifies it once. From then on its QR carries the signature "I am at this station", also without a connection. The scanner signs each reading with a key of its own.
4. The person gets in with the server's signature, as always, and at once. Counting them comes after and never delays anyone: the readings wait until the sponsor authorizes that phone on theirs, comparing six letters. The sponsor's phone works those letters out from the key that it is about to authorize, so our server cannot show the letters of one phone and have another one signed. Then the server sends them in batches of ten, and the pool pays.
5. The pass tells the person that their visit counted. The page of the pool names the event, updates by itself and links to the last payment.

Whoever shows a printed pass, is marked by hand, or uses a browser that cannot keep a key gets in anyway, and does not count on that reading.

**Someone who came in with the printed pass can still count.** The scanner asks for the pass on their phone right away, and reads it: the screen says that they are already in, and that they count. It is not another entry, and the time they came in stays the same. Like any other reading, it waits until the phone that made it is authorized. If their phone has no signature to show yet (the pass was just opened, there is no signal, or the browser cannot keep a key), the scanner gives it four seconds and then says that they do not count. If the signature comes later, it reads it. This works only once the door has read the printed pass: someone marked by hand, or read with the usual QR, cannot be read again to count. With two doors, that printed reading may be a double, because the person had come in through the other door and this one had not heard yet. They count all the same, and only once.

`pnpm door` publishes an event, opens a pool of 5 test USDC with the test account and registers three people. A phone at the door reads them without a connection: two with both signatures and one with the printed pass. All three get in. Two count, and only after that phone is authorized. Then the third one opens the same pass on her phone: the door says that she is already in, [the contract counts her](https://stellar.expert/explorer/testnet/tx/a310658724dec69ae34321a0bc84ab4e97db95d6610f2bca417e8ca9de2437b1), and the pool pays for her too. After that it plays the game and sponsors another event with a key of its own, and checks that the key is in no request. It compares the app, the contract and the balances along the way, and makes fourteen attempts to cheat, each of which has to fail for its own reason. Three go out to the network. Twice, our server's own account tries to authorize a phone at the sponsor's station, and the transaction fails. Once, it sends somebody who never came, and the contract answers 102 and counts nobody. The contract turns down two more when it is asked, and the app the other nine: those leave no transaction. If `pnpm demo` is running it uses that app; if not, it starts one with new accounts. The phones are keys inside the script, running the code of the real ones. We also did the journey by clicking in Chrome, with both phones offline.

In the sample event, any phone that opens the door counts without being authorized, so that one person can try it alone. The codes of its stations are public on purpose. Its pass lends itself to the scanner of the same browser: the scanner builds the QR of that moment with the key that the browser already had, and reads it like the camera would, with both signatures. If the browser has a single tab, like the ones inside other apps, going to the scanner closes the pass, and the scanner opens it again with the key of its link. The first people in it were added by the script, with real transactions. Only that script can make such an event, and its pages say so. In any other event the pass keeps nothing for the scanner, and only the organizer sees the station codes, in their panel.

### What to know before using it

- **The signed QR carries the whole account of the person.** The contract needs it. The pass shows that same QR at tables and booths, so whoever reads it there can look up what that account did on the network, even if the person did not agree to share their contact. The scanner of the door and of the tables also keeps the last 12 letters of each account.
- The QR does not sign the number of the pass, because the contract does not ask for it. The scanner compares the account with the list it downloaded, and remembers the ones it read. With an old list, two phones at the door without a connection can let the same new person in twice, as with the usual QR. A booth learns it only when the server refuses the visit.
- From the panel, a pool holds 100 test USDC at most.
- A pass can be opened on five phones or browsers. The sixth shows the usual QR: that person gets in and does not count.
- **The link is for the first phone that uses it, and the organizer has it too.** If they use it themselves, they sponsor their own event, and can count invented people. A sponsor who was sent that link notices, because it no longer works for them. Anyone else has to ask them: the page of the pool says that we do not check it.
- **The sponsor's key lives in one browser, and there is no copy.** Whoever clears its data can no longer authorize phones, nor use what comes back, and Safari clears it by itself after seven days without a visit. The page says so before they put the money in, and does not take it in a browser that cannot keep a key.
- An authorized phone counts anyone it reads. The six letters are 30 bits: enough to compare by eye, and the sponsor has to trust whoever holds that phone.
- When the sponsor holds the key, removing a phone from the door does not retire it: they have to do it. With the test account, the panel does both. Changing the code of the door retires nobody.
- A retired phone stops counting whoever it reads from then on. For ten minutes more it can still send what it read before, and nobody can tell if that is true. If it was offline for longer, those people do not count. In an event published before 28 December 2026 it is a day instead of ten minutes.
- The money of a pool cannot be changed once it is open. After the event the sponsor asks for the rest from their page. For a pool opened with the test account, the organizer can choose **Close test pool** in the event panel once the gate has closed: the contract accepts it from the second after that date. Closing pays what is owed and returns the rest to the test account. Repeating the request does not pay twice.

## What is missing

Not done yet:

- That the sponsor signs with a wallet they already have, instead of a key made in their browser, so that losing the browser does not lose the key. We have not tested whether wallets can sign those calls.
- More than one pool per event, and counting at the booths and not only at the door.
- A test of the new QR with real phones: low brightness, reflections and broken glass. It has 333 letters instead of 274, and we have only read it from a clean picture, in Chrome.

The bytes that each phone signs are the same in the contract and in TypeScript. They are in [`presencia-mensajes.ts`](../app/src/lib/presencia-mensajes.ts), and both sides are tested against [the same file](../contracts/rumbo-gate/vectors.json).
