// How many people a secret vote needs, before the count alone gives the votes away: the sum of Section 5 of the paper.
// It needs only Node:   node docs/paper/how-many.mjs
//
// An observer subtracts from the count the votes that they already know. `votes` are the ones that remain. Each was cast on
// its own. In the first two tables there are two options, and the favorite takes each vote with probability `share`.
const SHARES = [0.5, 0.7, 0.9];

/** The chance that all of them chose the same: then the count tells how everyone voted. */
const everyone = (votes, share) => share ** votes + (1 - share) ** votes;

/** How often betting on the winner is right about one person: the mean of the winner's share of these votes. */
function oneGuess(votes, share) {
  let chance = (1 - share) ** votes; // of nobody choosing the favorite
  let mean = 0;
  for (let k = 0; k <= votes; k++) {
    mean += (chance * Math.max(k, votes - k)) / votes;
    chance *= ((votes - k) / (k + 1)) * (share / (1 - share));
  }
  return mean;
}

/** The chance that some option gets no vote, in an even race: then the count tells that nobody chose it. */
function someoneAtZero(votes, options) {
  let chance = 0;
  let ways = 1; // of choosing which options stay empty
  for (let empty = 1; empty < options; empty++) {
    ways *= (options - empty + 1) / empty;
    chance += (empty % 2 ? 1 : -1) * ways * (1 - empty / options) ** votes;
  }
  return chance;
}

const percent = (x) => (x < 0.0001 ? "under 0.01%" : `${(100 * x).toFixed(x < 0.01 ? 2 : x < 0.1 ? 1 : 0)}%`).padStart(12);
console.log("            the count tells how everyone voted        a bet about one person");
console.log("votes " + SHARES.map((s) => `${100 * s}%`.padStart(12)).join("") + "    " + SHARES.map((s) => `${100 * s}%`.padStart(12)).join(""));
for (const votes of [2, 5, 10, 20, 35, 50, 100]) {
  console.log(String(votes).padStart(5) + " " + SHARES.map((s) => percent(everyone(votes, s))).join("") + "    " + SHARES.map((s) => percent(oneGuess(votes, s))).join(""));
}

console.log("\nVotes needed for a chance under 1%, and the simple bound 1 + ln(0.01) / ln(share):");
for (const share of SHARES) {
  let votes = 1;
  while (everyone(votes, share) > 0.01) votes++;
  console.log(`  a favorite at ${100 * share}%: ${votes} votes. The bound says ${(1 + Math.log(0.01) / Math.log(share)).toFixed(1)}`);
}
console.log("\nHow far ahead the favorite can be for a chance under 1%:");
for (const votes of [5, 10, 20, 35]) {
  const most = 0.01 ** (1 / votes);
  console.log(`  ${String(votes).padStart(2)} votes: ${most < 0.5 ? "not even in an even race" : `${(100 * most).toFixed(0)}%`}`);
}

const OPTIONS = [2, 3, 5];
console.log("\nAn option without votes tells that nobody chose it. How often that happens in an even race:");
console.log("votes " + OPTIONS.map((n) => `${n} options`.padStart(12)).join(""));
for (const votes of [5, 10, 20, 35, 50]) console.log(String(votes).padStart(5) + " " + OPTIONS.map((n) => percent(someoneAtZero(votes, n))).join(""));
