# Business model

[En castellano](business.es.md)

**Whoever sells pays 2.5% of each sale made with Rumbo. No sale, no fee. Organizing an event and going to one are free.**

Nobody has paid for Rumbo yet, no live event has run on it, and its money is test money. The 2.5% is a price to test.

## The rule

On a 5 dollar necklace, the buyer pays 5.00, the shop gets 4.875 and Rumbo gets 0.125. The split goes in the same transaction as the payment, and the shop has to see it before it charges. No plans and no monthly fee.

| The seller pays 2.5% | Free |
|---|---|
| What a booth or a small shop sells in USDC with Rumbo | Creating the event, signing up, the door, the redemptions, the vote and the badge |
| A paid ticket, workshop or T-shirt. If the organizer sells it, the organizer is the seller | The sponsor's money: Rumbo takes nothing from it |
| | What the shop charges with its own bank's QR |

## The world of Rumbo, and the discount

Today each event is an island in 3D, with its booths. We want to keep that island open for some days after the event, with its small shops: one sells necklaces, another soft toys. Tap a shop and you get a simple page with photo, price and a buy button. The same page opens from a link, so nobody has to walk around a world to buy. When several islands have real sales, they join in one map.

**You were there, so you pay less.** Whoever came in through the door gets, for example, 10% off, once per shop, for 14 days, when paying with Rumbo. The shop sets the discount and pays for it, or a sponsor does. Our 2.5% cannot pay for it. On that necklace, the buyer pays 4.50, Rumbo gets 0.1125 and the shop 4.3875. That only suits the shop if it wins a new customer, or one who comes back.

None of this is built yet, except the island and its booths.

## What we learned from others

| Who | What happened | What we take |
|---|---|---|
| pretix and Luma | They charge [2.5%](https://pretix.eu/about/en/pricing) and, on the free plan, [5%](https://luma.com/pricing) of paid tickets | A small fee per sale is normal |
| Gumroad | [10% plus 50 cents, or 30% if it brought the buyer](https://gumroad.com/pricing) | Bringing the buyer is worth more than charging |
| Eventbrite | It charged organizers in 2023. A year later, its [paid tickets were down 14%](https://www.sec.gov/Archives/edgar/data/1475115/000147511524000196/shareholderletterq32024f.htm), and the company said that those fees were part of it | Do not charge for organizing |
| Vket, in Tokyo | In December 2026, its event wristband gave [discounts or a free drink in nearby venues](https://virtual-market.prezly.com/vketreal-2026-winter-brings-the-virtual-world-to-shinjuku-on-december-19-20-xr-booths-a-humanoid-robot-fashion-show-and-a-town-wide-collab-with-18-venues) | The discount is not a new idea |
| Online craft fairs | In a 2021 survey, [54% of handmade sellers called their sales bad](https://sunshineartist.com/articles/2021/3/survey-says-virtual-shows-don-t-replace-live-events) | Sell in person first. The page is for the second purchase |

## Bolivia first, then anywhere

In Bolivia, paying with a bank QR is [free up to Bs 69,600](https://www.bcb.gob.bo/webdocs/01_resoluciones/RD%20019%202025.pdf). For a neighbor with bolivianos, that is the best way to pay, and we leave it alone. Rumbo is for the other sale: a buyer without a Bolivian bank, or somebody who won USDC at the event and spends it right there.

The same gap exists elsewhere: in Latin America, Stripe opens accounts [only in Brazil and Mexico](https://stripe.com/global). Wallets like Meru and Wallbit keep and move people's dollars. Rumbo does not want that job, and has no agreement with them.

## The numbers

Examples, not forecasts:

| Rumbo earns in a month | Sales needed |
|---|---|
| 45 dollars, our estimate for paid servers | 1,800 dollars: 360 sales of 5 |
| 2,000 dollars | 80,000 dollars: 16,000 sales of 5, or 27 fairs with 30 booths selling 100 each |

Two shops are a test, not a business.

## What exists today

| Piece | Today |
|---|---|
| 2.5% on a paid ticket | The contract splits it, with test money. The app does not show it yet |
| Booths with their own QR | They charge test USDC, at 0%. Our server keeps their accounts, and they cannot withdraw yet |
| One redemption per person, and who came in | Works on testnet |
| The fee at booths, the discount, and shops open after the event | Not built |
| Real money | Not yet. It needs mainnet, an audit, and accounts that belong to each shop |

## The hard questions

**Why would a shop not use its bank QR?** It should, when that works. Rumbo is for the sales that QR would not bring. If we bring nobody, the shop will skip us.

**Who has USDC to buy a necklace?** We do not know. Sending it from Meru costs [1% plus 1 dollar](https://getmeru.com/fees), too much for a 5 dollar purchase. So we start where the USDC can already be: prizes paid at Stellar events.

**Why Stellar?** The payment and the split can go in together, or neither does. A booth sale cost [0.00001 XLM on testnet](architecture.md#8-measured-costs-and-times), so a small sale makes sense. For the photos and the list of shops, a database is enough.

**Is it big enough?** Not with fairs alone. It grows only if shops keep selling between events, and we have no proof of that.

## What would change our mind

The first test is one event, two shops and 14 days. The shops charge as they always do. We write the fee down and do not collect it.

| If this happens | We were wrong about |
|---|---|
| Fewer than 5 purchases after the event | The world as a place to sell. It stays as the view of the event |
| Fewer than half come from people new to the shop | The fee: it would be a tax on its own customers |
| The shops would not pay 2.5% to do it again | The price, or who we sell to |

[Why Rumbo, and who has this problem](why.md).
