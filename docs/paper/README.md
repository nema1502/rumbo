# The paper

**[rumbo.pdf](rumbo.pdf)**: *Counting at the door: one ticket for the lunch, the vote and the sponsor*. Eight pages and the references, about twenty minutes. If you have four, read the abstract, Table 2, Figure 5 and Section 8. It has:

- the bytes that each phone signs, and what the contract accepts and refuses;
- why nobody can raise the count of a sponsor's station without a phone of that station, and why the money of a pool always adds up;
- how many people a secret vote needs before the secret is worth something;
- what we measured, with the command that repeats it, and who did each thing before us;
- what none of it proves.

**En castellano, [rumbo.es.pdf](rumbo.es.pdf)**: *Contar en la puerta: una sola credencial para el almuerzo, el voto y quien auspicia*. Dice lo mismo, con las mismas figuras.

It is written in LaTeX, and the figures are drawn with TikZ. Everything it takes is free software, the fonts too: Libertinus, Inter and Inconsolata.

## The attempts to cheat, to open from here

GitHub does not follow the links inside a PDF: to use them, download it. These are the ones of Table 2, on the Stellar testnet. They last until its next reset, and `pnpm presence` makes new ones. On the page that opens, the double arrow next to the call says why it was refused.

| Who tries | What the network answered |
|---|---|
| Our server, with a phone of its own | [Refused](https://stellar.expert/explorer/testnet/tx/2c8cc025f7dbb9e6d2a43f23875fbe79d8fb3deccdc09ff853d92c451f61ea20), `UnknownKey` (102) |
| The organizer, with an invented guest | [Refused](https://stellar.expert/explorer/testnet/tx/b35d719ea53f6f7fab8da40f43beebad9b19da501b6d90d2077622690ee84e96), `UnknownKey` (102) |
| Anyone, sending a reading again | [Refused](https://stellar.expert/explorer/testnet/tx/903b25457ce4031c5e0586991b547c9f740b1f2210b30fc8a7f79d97bb1ea5e8), `AlreadySeen` (101) |
| A thief with the sponsor's phone, and what people signed at the door | [Refused](https://stellar.expert/explorer/testnet/tx/c4a982f3475134cc7332641ddaed47b20004044dfd8b5de2113a47967eddf21f): the signature is false |
| The first three again, and a retired phone that lies about the time | [One call that answers](https://stellar.expert/explorer/testnet/tx/cdbee50820923134a31ebd35e886436702f5b81e9e8726a778784d0b74dd1fc1) `102, 102, 101, 111`: nobody was counted |
| The organizer, with an invented guest, at their own door | [Counted](https://stellar.expert/explorer/testnet/tx/1bf1f375a1ba4d1681767ab721e421d1d96669085789d7712d85390abb0fa7da). It is their door, and that is why a sponsor should open a station of their own |

## Compile it

Install LaTeX once, with one of these:

| System | Command |
|---|---|
| Ubuntu, Debian | `sudo apt install latexmk texlive-latex-extra texlive-pictures texlive-fonts-extra texlive-lang-spanish` |
| macOS, with [Homebrew](https://brew.sh) | `brew install --cask mactex-no-gui` |
| Windows, or any of them if you want a small one | [TinyTeX](https://yihui.org/tinytex/), and then the line below |

```bash
tlmgr install latexmk babel-spanish booktabs caption enumitem fontaxes hyphen-spanish inconsolata inter libertinus-type1 libertinust1math microtype pgf titlesec upquote xcolor
```

Then, in this folder:

```bash
latexmk -pdf rumbo.tex rumbo.es.tex   # leaves rumbo.pdf and rumbo.es.pdf here
latexmk -c                            # removes everything else that it left
```

The same source with the same LaTeX gives the same two PDFs, byte for byte.

[A job on GitHub](../../.github/workflows/paper.yml) does the same on Ubuntu each time something in this folder changes, and keeps both PDFs for whoever wants to download them.

## The two calculations

```bash
node docs/paper/how-many.mjs      # Section 5: how much the count of a vote gives away. It needs only Node
node docs/paper/proof-time.mjs    # Section 6: how long the proof of a vote takes. After `pnpm install` in app/
```

The other numbers come from the commands of Table 3, from the [contracts](../../contracts) and from [the replay of a workshop](../replay.md).

## What is where

| File | What it has |
|---|---|
| [`rumbo.tex`](rumbo.tex), [`rumbo.es.tex`](rumbo.es.tex) | The text and the tables, in English and in Spanish. What changes in one changes in the other |
| [`preamble.tex`](preamble.tex), [`references.tex`](references.tex) | The page, the fonts and the references, for both |
| [`figures/`](figures) | One file for each figure, drawn once for both languages. `words.en.tex` and `words.es.tex` have what they say, and `style.tex` the colors: each one is a party, the same in every figure |
