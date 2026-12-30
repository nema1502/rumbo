# Evidence on testnet

Everything here can be opened in the explorer, or read from the network with the Stellar CLI. To make new evidence of your own, run the commands in the [README](../README.md#how-to-run): the first six link to their transactions.

The first two tables are from the early hours of 27 December 2026 in Bolivia. In this one, the first six are from one `pnpm verify` run (04:40 UTC), the vote is from the sample vote, and the pool is the one we published:

| Step | Contract call | Transaction |
|---|---|---|
| Free registration | `register` | [`d31e2799…`](https://stellar.expert/explorer/testnet/tx/d31e2799db29760c3e3c7fb0de58fbf3521abe7ea4fb71d08aea1b07effdcb58) |
| Free registration, signed by the attendee's own key | `register` | [`13b6e9f5…`](https://stellar.expert/explorer/testnet/tx/13b6e9f5bd2076e3d3f19cb8e12404c28851d3e357fb55eabff3ffdb57e24a06) |
| The buyer turns test XLM into 20 USDC on Stellar's own exchange | path payment | [`117c490c…`](https://stellar.expert/explorer/testnet/tx/117c490c7fa07f9a9342ea0d93f70cce2408c96a1aa13b25cabb280b62d4730f) |
| Paid ticket: 9.75 USDC to the organizer and 0.25 to Rumbo, at once | `buy` | [`58ed1aba…`](https://stellar.expert/explorer/testnet/tx/58ed1aba01462b39c0676edaf7da992be6cedee89582d419c8f432266cd4e217) |
| Check-in, signed by the door | `check_in` | [`d387230b…`](https://stellar.expert/explorer/testnet/tx/d387230b2559f284d1b9d1eee12ded6569ace7cc40a9aeb0cad9a192417e6bbf) |
| Lunch, signed by the door | `redeem` | [`dc51bad5…`](https://stellar.expert/explorer/testnet/tx/dc51bad5b802347c8918c3022c343d7f0bfcbdcdc91766f6d1545e64e794b3f9) |
| A secret vote: the transaction does not say who voted | `vote` | [`c3cc2ea5…`](https://stellar.expert/explorer/testnet/tx/c3cc2ea5eba1cb487fdb9a2769ede7745cbc846087ba67692aa44fc85a92da26) |
| A sponsor's pool: three people counted in one transaction, each with the signatures of two phones | `record_many` | [`d0e02d1e…`](https://stellar.expert/explorer/testnet/tx/d0e02d1e1a5894d8030be4f5d766c77ad413bba0c1872d6c66f33ea1d3aca3b5) |
| That pool ends, and the 35 USDC left go back to the sponsor | `cancel` | [`de0c4033…`](https://stellar.expert/explorer/testnet/tx/de0c4033d3208b24ad43745bba3959490f6661caf75b1701ff4483b771d8cd9b) |

**And the one that matters: two tables, the same person, the same instant.** `pnpm race` goes around our server. Each table sends with its own account, the network simulates both transactions as valid, and they go out at once. The contract accepted one and refused the other, in the same ledger:

| Call | Accepted | Refused |
|---|---|---|
| `check_in` | [`8a1d5bdc…`](https://stellar.expert/explorer/testnet/tx/8a1d5bdcc52902e658f1d1b4c876d65b83040eb825a279a0980a599b12abb361) | [`bd7ace47…`](https://stellar.expert/explorer/testnet/tx/bd7ace47531a468b4994a546cce72fb3b30a31d6c977587f1ac6e6faeb14f078), `AlreadyCheckedIn` (#4) |
| `redeem` | [`cb07497e…`](https://stellar.expert/explorer/testnet/tx/cb07497e8dea01d64e5a3a527dd239649af7926e6fd24c0679d1c9598887cd14) | [`7226141f…`](https://stellar.expert/explorer/testnet/tx/7226141f4d35bbe56b4d7dbf1ae8389c1e536f0eaed0233a8724f7290ec464f2), `AlreadyRedeemed` (#6) |

**The secret vote refuses cheats too.** `pnpm vote` makes five attempts to cheat, and sends two of them for real, from an account that is neither the voter's nor the server's. These are from one run, on the night of 27 December in Bolivia (02:05 UTC of the 28th), in three ledgers in a row. All three votes carry the same number, which tells the contract that it is the same person, and not who:

| What was sent | What the contract did | Transaction |
|---|---|---|
| A vote, with the option changed on the way | Refused it: `InvalidProof` (#8) | [`23c6fabe…`](https://stellar.expert/explorer/testnet/tx/23c6fabec2bf6f91f34486da7da364e703293b48a1c7cc544ccee99f67524141) |
| The same vote, as it was made | Counted it | [`dbfcaa0f…`](https://stellar.expert/explorer/testnet/tx/dbfcaa0f43f4d9869431a5f9a1825c712081f69baf20f434e893e30d7d7e2547) |
| The same person again, with another proof and another option | Refused it: `AlreadyVoted` (#6) | [`0d4ef1a1…`](https://stellar.expert/explorer/testnet/tx/0d4ef1a19a915d7290000dd74f5e616e38ccf90d34daefb277dcc45132c59d62) |

The other three attempts are only asked: joining the list without having checked in, voting from a made-up list, and voting after the close. The contract refuses them in simulation, before anything is sent, so they leave no transaction.

To see why the two refused votes failed, open their links and touch the double arrow next to the call: `Execution error 8` is `InvalidProof`, and `Execution error 6` is `AlreadyVoted`. The two refusals of `pnpm race`, above, show theirs in the same place. The network itself keeps the reason for about a week, and the Stellar CLI reads it from there. For these two it says `{"error":{"contract":8}}` and `{"error":{"contract":6}}`:

```bash
stellar tx fetch events --network testnet --hash 23c6fabec2bf6f91f34486da7da364e703293b48a1c7cc544ccee99f67524141
stellar tx fetch events --network testnet --hash 0d4ef1a19a915d7290000dd74f5e616e38ccf90d34daefb277dcc45132c59d62
```

**A sponsor with a key of their own.** These are from one run of `pnpm door` on a clean GitHub machine, on 28 December (04:53 UTC). The key was made for that run, and never sent to our server:

| What was sent | What the contract did | Transaction |
|---|---|---|
| The sponsor puts in 5 USDC | Moved them to the pool | [`643abb53…`](https://stellar.expert/explorer/testnet/tx/643abb53d52e5c5edce739f985b056e25095cc5f05f9c02eabd31e80dc02456e) |
| Our server says that somebody else came too, signed by a phone of its own | Answered 102, `UnknownKey`, and counted nobody. The transaction itself went through, so the explorer says that it was successful: the answer is what counts | [`62eeed48…`](https://stellar.expert/explorer/testnet/tx/62eeed484c0e2142898f180b556019c54e3bd77741805ae3219cf3356239b40d) |
| The organizer ends the event | Sent back the 3 USDC that nobody earned | [`5086f0e2…`](https://stellar.expert/explorer/testnet/tx/5086f0e2caf7dc4918bb3c38d73f44f6d19288aaeef37aa856631aae601b1881) |

**Someone who came in with a printed pass.** Paper has no phone to sign, so the door lets Caro in and nobody pays for her. Then she opens the same pass on her phone, and the door reads it: the screen says that she is already in, and that she counts. From one run of `pnpm door` on 29 December (11:04 UTC), 35 seconds apart:

| What was sent | What the contract did | Transaction |
|---|---|---|
| Our server says that Caro came in, with its signature alone | Let her in, and counted nobody | [`1261b5b8…`](https://stellar.expert/explorer/testnet/tx/1261b5b877777c3ff77ad87dbcb84f89f3a79f1cc958d8fa965516d5fe975463) |
| The two signatures: her phone's and the one of the phone that read it | Counted her, the third person of that pool. It did not let her in again: she already was | [`a3106587…`](https://stellar.expert/explorer/testnet/tx/a310658724dec69ae34321a0bc84ab4e97db95d6610f2bca417e8ca9de2437b1) |
| The request to pay, which anyone can send | Moved 1 USDC more to the organizer | [`6a29dce9…`](https://stellar.expert/explorer/testnet/tx/6a29dce9a44dcf69d93a1545f0a46ab47c51ce1c2b0d9df0878078c09d3b8c92) |

**A badge that asks the door.** From one run of `pnpm badge`, on 28 December (10:12 UTC). Ana and Caro were read at the door. Beto has a ticket and stayed at home:

| What was sent | What the contract did | Transaction |
|---|---|---|
| A stranger asks for Ana's badge | Gave it to Ana, with the number of her ticket | [`79a1303b…`](https://stellar.expert/explorer/testnet/tx/79a1303bb1ab9f8b2ee6aee3ed1aa463422dd7af024655b72375cfc178978083) |
| Ana takes it to her own wallet | Moved it, for the only time | [`65e91134…`](https://stellar.expert/explorer/testnet/tx/65e911340acb6d1341c06497d4376651e101c20c5874ca45c50e416062440345) |
| Beto asks for his | Refused it: `NotCheckedIn` (#301) | [`4ff00cdd…`](https://stellar.expert/explorer/testnet/tx/4ff00cdd1321ace54434f4b5bad7a34482cf55e3405513501d4d806dbcafe279) |
| The server asks for one for someone who never signed up | Refused it: `NotCheckedIn` (#301) | [`7555a8f3…`](https://stellar.expert/explorer/testnet/tx/7555a8f36ceadf8b5a2f22dfdbe66ea3e77545bd82579e5221442c2a75301bc6) |
| Ana asks for a second one | Refused it: `AlreadyGiven` (#302) | [`06bc4165…`](https://stellar.expert/explorer/testnet/tx/06bc416587ca79af64a0d35df47074d421cd502af22e3f058c4e7698f25db9c4) |
| Ana's wallet sells it | Refused it: `AlreadyMoved` (#305) | [`e9b43526…`](https://stellar.expert/explorer/testnet/tx/e9b435269262e4f577f1538370cfcb632d675323639e3c598c037a9e1ba60863) |
| Caro lets a market move hers | Refused it: `NotForSale` (#306) | [`a19c47a1…`](https://stellar.expert/explorer/testnet/tx/a19c47a16d71cf86fef828882b8d91fbeb2f795c781d98575e15a0f8674bc6d4) |

**Booths that charge with their own QR.** From one run of `pnpm fair`, on 29 December (11:57 UTC): six booths, twenty made-up people and 62 sales for 709.54 test dollars. No contract of ours takes part: each sale is one transfer of Circle's test USDC. At the end, the panel, the balance of each booth and the 62 transactions, read one by one, said the same:

| What happened | What the network recorded | Transaction |
|---|---|---|
| Somebody buys for the first time, for 18.06 | One transaction that opens the account their pass buys with, accepts the USDC, buys 20 of it with test XLM and pays the booth. It all goes in or nothing does | [`73e9140c…`](https://stellar.expert/explorer/testnet/tx/73e9140c31e2be3be8493bd0c7c6f5dd92867e9c642b573e5a4f1e8c39ca4579) |
| The same person taps **Pay** five times at once, and once more later | One transfer | [`54e7d4c9…`](https://stellar.expert/explorer/testnet/tx/54e7d4c95d72f2f05856a27465e0d8d8e4d5464fbdb4bc9c8e4a1ad1aca2cc2d) |
| Two people pay the same bill at the same instant | One transfer, from one of them. The other is told that it is taken | [`130d4d23…`](https://stellar.expert/explorer/testnet/tx/130d4d23433983800abfbc98f51444a02dba7059857b45b8acae1bb4a3dfddb0) |

[The account of the booth that sold the most](https://stellar.expert/explorer/testnet/account/GCCVLJGASHTPNMQYKMCI3CNGGUB6XKUEZW2WBY3AHKVSJ2JV5JEP5FKS) has 185.13, which is what its 12 sales add up to.

**A whole day, on 27 December, from 16:04 to 19:04 in Bolivia.** `pnpm day` ran a sample hackathon on the published site, at the pace of a real one: made-up people, and each entry, meal, vote and payment sent when it happened: **1,115 transactions in three hours**. 167 passes, 142 people in, 415 things handed out, 70 secret votes, and 125 people that two phones signed for: the sponsor paid 62.50 test USDC for them, and 12.50 went back. Nine times, one of those people tried to take something twice. The contract refused all nine in simulation, before anything was sent, so they left no transaction. `pnpm race`, above, is where a repeat goes out for real. At the end, the command compared the app, the contracts and the balances, line by line, and they said the same. [Watch it again in a minute](https://rumbo-eventos.vercel.app/vivo/whole-day?dia=1&lang=en), or read it from the network:

| Contract of that day | Address | In Stellar's Lab |
|---|---|---|
| `rumbo-pass`, the participants: who came in, and what each one took | [`CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR`](https://stellar.expert/explorer/testnet/contract/CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR) | [Lab](https://lab.stellar.org/r/testnet/contract/CB2VQT7ICA3GVVMFCALQZCMUZNCOBDTKL2XUUAWON6ZYXXC27DGWU2CR) |
| `rumbo-gate`, the people that two phones signed for | [`CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6`](https://stellar.expert/explorer/testnet/contract/CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6) | [Lab](https://lab.stellar.org/r/testnet/contract/CAQIU4GMRBZFSTV27S3V2OSA4DSTTLGHLIUMO2SYD3ZZU6STIJQ6FUW6) |
| `rumbo-pool`, the sponsor's money: [its page](https://rumbo-eventos.vercel.app/pozo/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3/4?lang=en) | [`CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3`](https://stellar.expert/explorer/testnet/contract/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3) | [Lab](https://lab.stellar.org/r/testnet/contract/CBK6TOK6EMOIPZQ4R6MRE2MMHMH375HU6BY7CY5RBNHZVM5LRKWISRN3) |
| `rumbo-vote`, the vote for the audience award | [`CCWJTBP6DPRYCVN5NMI7CTE5MVFZW3ILCIMBBE2GRTLCOMMEB6NDITWT`](https://stellar.expert/explorer/testnet/contract/CCWJTBP6DPRYCVN5NMI7CTE5MVFZW3ILCIMBBE2GRTLCOMMEB6NDITWT) | [Lab](https://lab.stellar.org/r/testnet/contract/CCWJTBP6DPRYCVN5NMI7CTE5MVFZW3ILCIMBBE2GRTLCOMMEB6NDITWT) |

The contracts of the first three tables, and the ones we use everywhere:

| Contract | Address | In Stellar's Lab |
|---|---|---|
| `rumbo-pass`, free ticket of that run | [`CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC`](https://stellar.expert/explorer/testnet/contract/CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC) | [Lab](https://lab.stellar.org/r/testnet/contract/CAT77DLPOLUHEH3JZNLMMEG2RWCJSUGOND4XTGA2SIK63HAY4NDQEZPC) |
| `rumbo-pass`, paid ticket of that run | [`CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2`](https://stellar.expert/explorer/testnet/contract/CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2) | [Lab](https://lab.stellar.org/r/testnet/contract/CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2) |
| `rumbo-pass`, the two tables at once | [`CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG`](https://stellar.expert/explorer/testnet/contract/CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG) | [Lab](https://lab.stellar.org/r/testnet/contract/CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG) |
| `rumbo-pass`, the sample deployment with the Stellar CLI only | [`CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S`](https://stellar.expert/explorer/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) | [Lab](https://lab.stellar.org/r/testnet/contract/CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S) |
| `rumbo-vote`, the one that refused those two votes | [`CCQI42KJ5HG7UTLWAVTD6AVAA7VEHJ6NKMR6DXJ5YS4YCB4URCTZLGHS`](https://stellar.expert/explorer/testnet/contract/CCQI42KJ5HG7UTLWAVTD6AVAA7VEHJ6NKMR6DXJ5YS4YCB4URCTZLGHS) | [Lab](https://lab.stellar.org/r/testnet/contract/CCQI42KJ5HG7UTLWAVTD6AVAA7VEHJ6NKMR6DXJ5YS4YCB4URCTZLGHS) |
| `rumbo-vote`, the sample vote, left open | [`CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB`](https://stellar.expert/explorer/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) | [Lab](https://lab.stellar.org/r/testnet/contract/CA5IM6U55M6D45P2KWZWJHHZPCL5JGR5KZ4HC5RBET7NZX2ZY6T5WYEB) |
| `rumbo-pool`, the one we published | [`CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B`](https://stellar.expert/explorer/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) | [Lab](https://lab.stellar.org/r/testnet/contract/CDVBW4JNRCY4PJTT2SYTMBMDX725GJVLORH526KSSC5I77HRJKIOH26B) |
| `rumbo-gate`, the door of its sample event | [`CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP`](https://stellar.expert/explorer/testnet/contract/CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP) | [Lab](https://lab.stellar.org/r/testnet/contract/CCMJA2NOR45W7IR6ZZ6TLEB6KD64RMC6K2HJ2KFXXCSV5CT6CBDD6HIP) |
| `rumbo-badge`, the badges of that run | [`CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M`](https://stellar.expert/explorer/testnet/contract/CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M) | [Lab](https://lab.stellar.org/r/testnet/contract/CB3LYXRRPW3HY7RMWUJLCCUOUGETT22J3QGCNPLKZYTKWLCVYQWXIS4M) |
| USDC, the one Circle issues on testnet | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) | |

**The code on the network is the code in this repository, and you do not have to believe us.** GitHub compiled it from `main`, in public runs, and signed the result: `rumbo-pass` in [this one](https://github.com/nema1502/rumbo/actions/runs/52035919111), `rumbo-vote` in [this one](https://github.com/nema1502/rumbo/actions/runs/52057292319), `rumbo-gate` and `rumbo-pool` in [this one](https://github.com/nema1502/rumbo/actions/runs/52080809430), and `rumbo-badge` in [this one](https://github.com/nema1502/rumbo/actions/runs/52297401449). Later runs signed the same bytes again. We deployed those exact bytes. Stellar's own Lab looks for that record on GitHub: open any contract of ours there, with the links above, and it says **Verified Build**, with a link to this repository. The orange **Unverified Source Code** next to it [appears on every contract that names its repository](https://github.com/stellar/laboratory/blob/main/src/app/%28sidebar%29/smart-contracts/contract-explorer/components/ContractInfo.tsx#L403). The Lab [does not check the signature](https://developers.stellar.org/docs/build/guides/conventions/verify-deployed-contract#read-the-attestation-in-lab). These two commands do:

```bash
stellar contract fetch --network testnet --id CBLDQF45KMWZQG4GW74EKZ4IY62D2REFRIHHCIIBGXDH5EDBND5C7B7S --out-file rumbo_pass.wasm
gh attestation verify rumbo_pass.wasm -R nema1502/rumbo
```

It works the same for every Rumbo contract in the table above, the vote, the pool, the gate and the badge included: change the address.

**Count the lunches without us.** With only the [Stellar CLI](https://developers.stellar.org/docs/tools/cli), ask the paid contract of that run who came in and what each one redeemed. It reads the network, not our server, and signs nothing. The long address is the door account of that event, because the CLI asks for one:

```bash
rumbo() { stellar contract invoke --quiet --network testnet --source-account GDFTVD5JHNTK2M27I4UHYJWERIPQ43XKLSKKIQJJEPQLHHQN4TUHINZ5 --id CCQTVMQBVOZDKAOLM3AOYQQVNLLXGPPP7FOW52LLLZSGIDRXGGXB77F2 --send no -- "$@"; }
rumbo info
for who in $(rumbo attendees | tr -d '[]"' | tr , ' '); do rumbo status --who $who; done
```

Each line is one person who came in. `redeemed` lists what they took: in this contract, 0 is Lunch and 1 is T-shirt. The sponsor report says what each number is for its own event, under **How to check it**.
