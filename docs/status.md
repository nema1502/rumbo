# What works and what does not

The long version of the list in the [README](../README.md#what-works-and-what-does-not), piece by piece.

**Rumbo has not run a live event yet, and has no customers.** Everything is on testnet, with test money.

| Piece | State | Good to know |
|---|---|---|
| Free sign-up, pass, door, tables, repeats refused by the contract | **Works** | `pnpm verify` checks it |
| The event as an island: building it by tapping, the live wall, and the day again | **Works** | You can build one without an account; it asks for one when you publish. The wall of a sample event is open to anyone, because its people are made up. The wall of a real event needs the organizer's key. `pnpm day` fills one with a whole day |
| Panel, comparison with the chain, sponsor report, CSV, Luma and Bevy import, booths, teams, raffle list, API, MCP server | **Works** | The raffle list is frozen and hashed, but Rumbo does not draw the winner |
| Offline scanning, and the pass without signal | **Works** | Tested in Chromium, and on [one real Android phone](https://github.com/nema1502/rumbo/issues/165), with its camera and in airplane mode. Still to be tried on an iPhone, and on many phones at a real venue |
| Secret vote for the people who checked in | **Works on testnet** | `pnpm vote` runs it whole. With few voters a vote can be guessed: the app asks for at least ten people and suggests twenty, and [the paper](paper/rumbo.pdf) does the math. Votes go out through our server. The phone reads the list from the network, and looks for its vote there before saying it counts, but it has to trust the page we serve. Whoever runs the door decides who gets in. To invent votes, somebody would need the randomness that Rumbo threw away and also that of a GitHub machine. The [limits](../contracts/rumbo-vote/README.md#what-it-does-not-guarantee) are written down |
| Pool that pays per person who came | **Works on testnet, also at the app's door** | In the app, the sponsor is a test account that our server keeps: they cannot use their own wallet yet, so you still have to trust us and the organizer. `pnpm door` runs it whole, and `pnpm presence` shows the full guarantee, where each side keeps its own keys. It is off unless the server turns it on. No sponsor has used it: that they want it is a hypothesis |
| A booth that charges with its own QR | **Works on testnet, test money only** | The booth taps what the person is taking and shows a QR; the person reads it with their phone's camera and pays with one tap, from the account of their pass. `pnpm fair` makes sixty sales and six attempts to cheat, and compares the panel with the network. Our server keeps both accounts, there are no refunds, and a booth cannot take its money out yet. Not tried at a real fair |
| Paid ticket, split in one transaction | **Test money only** | It charges in the USDC that Circle issues on testnet. New accounts buy it with their test XLM, so there is no faucet to ask |
| Accounts for people who bring none | **Test only** | Our server creates them and keeps the key. It is not how mainnet will work ([#61](https://github.com/nema1502/rumbo/issues/61)) |
| Renewing contract data before it expires | **Test only** | A script, run by hand. Tested against a simulated network |
| Sign-in with Google or email, with an account that is yours | **Depends on [Pollar](https://pollar.xyz)** | Off by default. `pnpm verify` runs that path with a local key instead of the wallet |
| Free ticket without signing in, on a server that has sign-in | **Off by default** | Nothing proves the email is theirs: whoever types yours first holds the same pass you will find in your account. That is why `RUMBO_GUEST_SIGNUP` comes off |
| Speed, and many people at once | **Works on testnet** | Test accounts wait ready for whoever signs up next, and the server sends through eight accounts that take turns. On 27 December, a free sign-up took 3.5 seconds on average, and twenty at the same moment were done in 14. Before that day they took 10 and 105. After the first eight, people still wait their turn, about five seconds per group. Paid tickets still go one by one: eight at once took 44 seconds, because the test USDC of each account goes through a single one. `pnpm crowd` measures it again ([#62](https://github.com/nema1502/rumbo/issues/62)) |
| Email with the link to the pass | **Missing** | The link is shown on screen, or downloaded as CSV ([#60](https://github.com/nema1502/rumbo/issues/60)) |
| A door key held by the organizer, not by our server | **Missing** | Why it matters: [threat model](threat-model.md) |
| Mainnet, an external audit, refunds, payment in local currency | **Missing** | The server refuses to run on any network but testnet |
