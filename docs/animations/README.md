# Two animations, and what they leave out

They show the two parts of Rumbo that take the longest to explain with words. They are drawn with [Manim](https://www.manim.community), so anyone can change a line and draw them again. In Spanish: [the sponsor](../img/sponsor-dollar-es.webp) and [the vote](../img/secret-vote-es.webp).

## Where each sponsor dollar goes

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../img/sponsor-dollar-en-still.webp">
  <img src="../img/sponsor-dollar-en.webp" width="100%" alt="A sponsor puts in 49 dollars, one for each seat. Someone arrives, their phone and the phone of the door sign, and only then the organizer gets one dollar. The same person tries again and does not count. 35 people are counted, each with the two signatures, and the organizer has 35 dollars. When it ends, 14 dollars go back to the sponsor.">
</picture>

The numbers are the ones of [a run on the Stellar testnet](../replay.md): the counts of a real workshop, repeated with invented people and test money. Nobody paid per person for that workshop.

| In the drawing | In the code |
|---|---|
| The ring of 49 coins | The deposit. [`open`](../../contracts/rumbo-pool/src/lib.rs) takes the amount per person times the seats |
| The two phones that sign | One says "I am at this station" and the other "I read them". [`rumbo-gate`](../../contracts/rumbo-gate/src/lib.rs) checks both signatures and counts the person. The second phone can be the sponsor's own |
| The coin that goes to the organizer | [`settle`](../../contracts/rumbo-pool/src/lib.rs) pays for the people that the gate counted |
| The yellow screen | `AlreadySeen` (101): that account was already counted there |
| The 14 coins that go back | [`close`](../../contracts/rumbo-pool/src/lib.rs), or `cancel` if the organizer ends it before |

**What it leaves out:**

- It counts tickets, not faces. One person with two tickets counts twice, even on one phone, and nothing proves that somebody was in the room. [All the limits](../presence.md#the-limits).
- There is a third signature, made before: the event certifies that a phone belongs to an account.
- The money does not move at that instant. The signatures are sent when there is a signal, and the contract pays when somebody asks it to. In that run, the 35 dollars went out in 31 payments, as people came in.
- What is left does not go back by itself either. Somebody has to ask, and it can be anyone once the door has closed.
- A sponsor can agree to an advance, which is paid even if nobody comes. That run had none.
- No event has been paid this way yet, and the idea is not only ours. [ShowUp](https://github.com/Don-Vicks/showup) paid a host per guest on NEAR testnet, in November 2026.

## How a vote can be secret and its result checked

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../img/secret-vote-en-still.webp">
  <img src="../img/secret-vote-en.webp" width="100%" alt="Sixteen people who came in through the door stand in a circle, and each one leaves a seal on the floor. A vote proves that it is from one of the sixteen, and it does not say which one. The same person votes again, the same number comes out, and it is refused. At the end, anyone can count the votes, and none says whose it is.">
</picture>

| In the drawing | In the code |
|---|---|
| Only people who came in | [`enroll`](../../contracts/rumbo-vote/src/lib.rs) asks the ticket contract if that account checked in |
| The seal that each phone leaves | The commitment, `Poseidon(nullifier, trapdoor)`. Those two secrets stay on the phone |
| The lines from the seals to the center | A Merkle tree and its root. It has 16 places here and 1,024 in the contract |
| People who lose their colors | A Groth16 proof over BLS12-381: "I know the secrets of one of these seals". [The circuit](../../circuits/vote/voto.circom) keeps secret which one |
| The number, 4827 | The nullifier hash, `Poseidon(nullifier, pollId)`. This one is invented: the real ones have up to 77 digits |
| The yellow number | `AlreadyVoted` (6) |
| Count them all | The seals, the votes and the count are on the network. [`leaves` and `info`](../../contracts/rumbo-vote/README.md#functions) read them |

**What it leaves out:**

- With few people, the count talks. If everyone chooses the same, you know what each one voted. The contract asks for at least two people. The app asks for ten and suggests twenty, and it accepted five until we did [this calculation](../paper/README.md#the-two-calculations). Our sample events open with three, so that one person can try them. There, do not count on the secret.
- Who joined is public. What they chose is not.
- Voting right after joining can give you away, because the vote says which version of the list it used.
- The door is trusted. Whoever holds its key, which today is our server, could let in invented accounts, and those would vote too.
- The pattern is the one of [Semaphore](https://semaphore.pse.dev), and [OneOfUs](https://github.com/weijiekoh/oneofus) gave it to the attendees of a conference in 2019. Nobody outside the team has audited ours. [All the limits](../../contracts/rumbo-vote/README.md#what-it-does-not-guarantee).

## Draw them again

You need Python 3.11 or newer, [ffmpeg](https://ffmpeg.org/download.html), and what [Manim asks for on your system](https://docs.manim.community/en/stable/installation.html).

```bash
cd docs/animations
pip install -r requirements.txt
python build.py --draft secret-vote-en   # quick, only in out/
python build.py                          # the four: docs/img for a README, out/ for a video
```

| File | What is there |
|---|---|
| [`captions.json`](captions.json) | Every word, in English and in Spanish. A line with an asterisk goes in orange. If a line does not fit, it says so and stops |
| [`sponsor_dollar.py`](sponsor_dollar.py), [`secret_vote.py`](secret_vote.py) | What happens in each one, in order |
| [`stage.py`](stage.py), [`cast.py`](cast.py) | The compass on the floor, and who and what stands on it |
| [`motion.py`](motion.py) | How things move |
| [`brand.py`](brand.py) | The colors of [the brand](../marca.md) and its two fonts, Inter and Bricolage Grotesque. They are free, and they are in [`app/informes/fuentes`](../../app/informes/fuentes) |

`build.py` also leaves a sheet in `out/`, with one picture for every two seconds. Look at it before you publish.
