# 2026-12-25-01: prices of process equipment in Czech public contracts

Branch `claude/cost-czech-contracts-c2d`. Records, a check script, a test and documents; nothing in the engine or the interface.

## Part 1: the rule of the test, written before the test was run

Written after the first sample was read and before any price was compared with another by calculation.

- **Target** (the maintainer, 2026-12-24): a shown price of 100 means a real price from 40 to 160. So calculated over real, less
  one, lies between -37.5 % and +150 %. Pass: at least 8 of 10 prices inside, with a whole buyer left out.
- **Method:** the one of `price_test.py` (`predict`), unchanged: the three prices of the same kind nearest in size, moved to the
  size asked for. The slope is that of the other prices when there are three that span a factor of 3, else the exponent of
  that script. A size more than twice outside the other sizes is refused and counted apart.
- **Testable:** at least 5 prices that can be calculated, from at least 3 buyers. Fewer: "not testable", without a verdict.
- **Money:** Czech crowns moved to 2025 with the Czech producer price index of Eurostat (C25 metal products for vessels, tanks and
  exchangers; C28 machinery for pumps, compressors, blowers and mixers), then the mean crown rate of 2025. A contract of 2026 is
  taken as money of 2025, as in decision 2026-12-24-03.
- **The same thing bought again by the same buyer** (same type code) stays in the records; in the test the whole buyer is left out,
  so it cannot predict itself.
- **Between countries:** one common slope and one factor for each kind, over the sizes both have, as in `tender_prices.py`. A ratio
  is called stable only if at least three kinds can be compared and their factors lie within a factor of 1.5 of each other.
- **Shell-and-tube exchangers:** if five or more are found, they are listed here as a blind set for the built-up price of
  decision 2026-12-24-04. That method is not run on them.
- **The groups** are the twelve of `validation/python/czech_prices.py` (list `GROUPS`), committed with this line, before the records
  were added and before the script was run on them. A dry pump and a submersible one, and flow and motor power, are not mixed.
