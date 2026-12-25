# 2026-12-25-06: prices of process equipment in Polish tenders of EU-funded projects

Branch `claude/cost-polish-tenders-c2h`. Records, a check script, a test and documents; nothing in the engine or the interface.

## Part 1: the rule of the test, written before any record was made

Written after a first sample of notices was read and before any price was put against another.

**Target** (the maintainer, 2026-12-24): a shown price of 100 means a real price from 40 to 160. So calculated over real, less one, lies between
-37.5 % and +150 %. Pass: at least 8 of 10 prices inside, with a whole buyer left out, and at least 5 prices that can be calculated, from at least 3 buyers.
Fewer: "not testable", without a verdict.

**Method:** the one of `czech_prices.py` (`buyer_out`, `result`), imported and unchanged. It is `predict` of `price_test.py`: the three prices of the same
kind nearest in size, moved to the size asked for; a size more than twice outside the others is refused. Nothing is fitted after the result is seen.

**The buyer** is the tax number (NIP) of the company or public body.

**Money:** zloty moved to 2025 with the Polish producer price indexes of Eurostat (C25 for vessels, tanks and exchangers, C28 for machines), then the mean zloty
rate of 2025 of the National Bank of Poland. A price of 2026 is taken as money of 2025, as in the Czech test. Plastic has no index: dollars of the day.

**Net or gross.** The page labels every price "Cena brutto" (gross), but some buyers write net prices into that field (notice 9269 says so in words). So the
label alone does not count. VAT of 23 % is taken out only in these cases:

| Case | What is done |
|---|---|
| A. A document or comment of the notice prints the net price, or both | that net price |
| B. The price divided by 1.23 is a rounder number of whole zloty than the price itself (12,300.00 gives 10,000.00) | gross; net = price / 1.23 |
| C. Neither number is whole zloty, and the notice says that gross prices are compared | gross; net = price / 1.23 |
| D. The price is a rounder number of whole zloty than price / 1.23, and the notice says that net prices are compared or were entered | net as printed |
| E. Everything else, also a bidder from abroad without a printed net price | left out |

"Rounder" means: divisible by a higher one of 1, 10, 100, 1,000 zloty, within one grosz.

**Groups.** A group is one kind of equipment, one unit of size, and one line of the list `GROUPS` in `validation/python/polish_prices.py`, committed with this file.
A tank with an agitator and a jacket is not mixed with one without a jacket, a vacuum mixer with a homogenizer not with either, a reactor with a design
pressure not with a tank. A kind that is not in the list gets no test.

**Between countries:** one common slope and one factor for each kind, over the sizes both have (`ratio` of `czech_prices.py`), only for like goods. A ratio is
called stable only if at least three kinds can be compared and their factors lie within a factor of 1.5 of each other.

**Shell-and-tube exchangers:** if five or more with an area are found, they are listed as a blind set for the built-up price of decision 2026-12-24-04. That
method is not run on them.
