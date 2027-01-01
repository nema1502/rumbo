# Business model

[En castellano](business.es.md)

**Whoever funds the event pays. Organizing a free event, and going to one, is always free.**

Nobody has paid for Rumbo yet, and no live event has run on it. The prices below are the ones we will test first, not prices that somebody accepted.

## Who pays, and for what

Our customer is **a program that funds many small events that other people organize**, in several cities: an ambassador program, a developer community, a company with user groups. It pays for food and venues, and has to know who came. One yes brings many events.

| What we sell | To whom | Price to test | Today |
|---|---|---|---|
| **The program plan:** the door, the count and the report of all its events | The program | 149 dollars a month | The product works on testnet. Nobody has been charged |
| **Paying per person who came** | The same program, or a single sponsor | 5% of what is paid, billed apart | The contract [has no fee and no owner](../contracts/rumbo-pool/README.md), on purpose |
| **Tickets, T-shirts and workshops** | Whoever sells them | 2.5% | The ticket contract splits it in the same operation, with test money |

Free events stay free however big they are, because they are how people find us.

## The numbers

An example, with made-up numbers: a program funds 4 events a month, with 40 people in each one, and pays 5 dollars per person. It moves 800 dollars a month. Rumbo earns 149 from the plan and 40 from the 5%: **189 dollars a month.**

- **What it costs us.** Network fees, which we pay, were [0.09 XLM per person on testnet](architecture.md#8-measured-costs-and-times): under 4 XLM for an event of 40. The servers, with paid plans, would be about 30 dollars a month. That is our estimate.
- **When it pays for itself.** One program covers the servers. Fourteen programs are about 2,000 dollars a month from the plan alone.
- **Why not live off tickets.** An event that sells 150 tickets at 10 dollars leaves 37.50. That is why tickets come last.

## The hard questions

**Does anybody need this badly?** There are programs with the rule already written. Stellar counts an event only with [twenty verified attendees](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). MLH pays back [up to a rate per verified check-in](https://hacktoberfest-handbook.mlh.com/reimbursements), and built its own platform for it. Microsoft pays [15 dollars of food per person](https://plainsightevents.com/microsoft), and asks for a number and a photo. None of them uses Rumbo.

**Why not just use Luma?** Keep it for the invitations: Rumbo takes your guest list. What Luma gives the sponsor is a list written by the organizer, who is the one who gets paid.

**Why a blockchain?** For the door and the report, a database is enough, and we say so. It matters when money depends on the count: the sponsor's money is visible before the event, nobody can change the rule later, and Rumbo is not the judge and the cashier at the same time.

**Why would an organizer accept being paid per head?** Because people not showing up is a risk they cannot carry alone. The contract pays an advance that is theirs even if nobody comes, and has a maximum. They also get the door and the tables for free.

**Can somebody copy it?** The code is open, so yes. What is hard to copy is that both sides, who pays and who gets paid, already trust the same count. That is earned event by event, and we have not earned it yet.

**Is it big enough?** With communities alone, it is a good small business. It gets big only if companies that run trainings, product launches and brand events pay the same way. We have no proof of that.

## How it grows

1. **By the end of March 2027:** five events of three organizations that are not ours, and three payments.
2. **By the end of 2027:** fourteen programs, twenty events in a month, and half of the customers from outside crypto.
3. **After that:** companies with trainings and brand events. And the piece underneath, for others to build on: *release this payment when this person was here*.

These are goals, not forecasts.

## What would make us change our mind

| What we will ask | If this happens, we were wrong |
|---|---|
| "How many events did you reject or pay less for last year because few people came, and how did you find out?" | Out of six programs, fewer than two have a real case |
| We do the report of three past events by hand, for free | Two of the three already do it in less than two hours |
| We say the price out loud, fifteen times, before the end of February | Nobody pays: we change the customer, not the slogan |

[Why Rumbo, and who has this problem](why.md).
