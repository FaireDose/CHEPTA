# 2026-12-25-10: prices of process equipment in Western Europe

Branch `claude/cost-western-europe-c2l`. Records, a script, a test and documents; nothing in the engine or the interface.

## Part 1: the rule, written before any price was compared

Committed while the search was still running. **Known when it was written:** the printed text and price of about 90 contracts of Portugal, Italy,
Catalonia, Germany and Austria, read to choose them. **Not done:** no price was moved in size or year, and none was set against another price
or against a calculated one. Prices found later enter under the same rule.

**What is recorded.** A signed contract, an award or an accepted order for new equipment, with the price without tax and the size printed in the
same open record or in its tender documents. One kind and one size per price. Left out: a price that also buys other equipment, piping or building
work that is more than the erection of the item; a size printed only as a range wider than a quarter; several units of unclear number; contracts
before 2010 (the European index starts there). A text in the singular that prints no number of units is taken as one unit and marked.

**Money.** Euros without tax. Moved to 2025 with the EU producer price index already in `indexes.json`: C2529 (tanks, vessels, exchangers, boilers),
C2813 (pumps, compressors, blowers), C28 (all other machines). Then the mean rate of 2025. Contracts of 2026 stay as they are. Plastic has no index, as before.

**Alike** means the same group of this list, and nothing else is mixed:

| Group | Size | Exponent if the prices give none |
|---|---|---|
| Pumps, submersible or for wells | motor power | 0.8 |
| Pumps, dry | motor power | 0.8 |
| Pumps, all with a printed flow | flow | 0.8 |
| Tanks without pressure: stainless | volume | 0.7 |
| Tanks without pressure: steel, or metal not named | volume | 0.7 |
| Tanks without pressure: plastic and glass-fibre | volume | 0.7 |
| Heat stores, large hot-water tanks from 50 m³, erected | volume | 0.7 |
| Hot-water cylinders, 0.3 to 6 m³, with or without coil | volume | 0.7 |
| Pressure vessels, all others | volume | 0.7 |
| Air compressors | motor power | 0.6 |
| Blowers | motor power, or flow | 0.6 |
| Boilers for hot water, below 2 MW | heat | 0.6 |
| Boilers for hot water or steam, from 2 MW, and separately by fuel (gas; wood) | heat | 0.6 |
| Steam turbines | electric power | 0.6 |
| Shell-and-tube exchangers; plate exchangers | area | 0.7 |
| Agitated reactors | volume | 0.7 |
| Mixers | motor power | 0.5 |
| Reverse osmosis elements, 8 inch (line added later the same day, still before any comparison) | membrane area | 0.7 |

Which record is in which group stands in the record itself (field `group`), written when the record was made. A record whose text leaves open what it is alike to (material or build not printed)
has no group: it is shown and not compared. "Flow" takes every pump with a printed flow, also those that stand in a power group. A price that names no erection counts as without erection.

**The test inside Western Europe.** The method `predict` of `price_test.py`, unchanged: the three like prices nearest in size, moved to the size asked for,
with a whole buyer left out. A size more than a factor of 2 outside the others is refused and counted apart.

- **Inside** means calculated over real, less one, between −37.5 % and +150 % (a shown 100 is a real 40 to 160).
- **Pass:** at least 8 of 10 inside, with at least 5 calculated prices from at least 2 buyers. Fewer: "not testable", no verdict.
- The verdict is that of the prices **without** erection in the text, except for heat stores, boilers from 2 MW and turbines, which are always sold erected.
  All prices together are shown beside it.
- Reported beside it, not a verdict: a whole **country** left out.

**Between countries.** One common slope with size and one factor, over the sizes both have (within a factor of 2), as in `tender_prices.py`: each country
against the US, the Ukrainian and the Czech prices of `main`, and against the rest of Western Europe. At least 2 prices on each side; the number of prices stands beside each factor.

**A West European level can be set** for a kind only if (1) it passes the test, (2) its prices come from at least two countries, and (3) with a whole country left out
at least 8 of 10 are still inside. One level for several countries needs (3), and the factors of the countries with three or more prices within 1.5 of each other.

**The built-up price.** For vessels with a volume and a pressure and for shell-and-tube exchangers with an area: weight and hours as on `main`
(`price_test.vessel`, `exchanger_built_up.py`), with the value added per hour of the trade in the country (Eurostat, `sbs_ovw_act`, AV_HW_EUR, C25.29), brought to the
same quantity as the US rate with the two US shares used there for Ukraine. Same limits, same pass rule. It is not changed after its result is seen.

**Published reference prices** (regional price lists of public works) are not contracts. They are kept in a file of their own as kind B, and are only set beside the contracts.

**Nothing is changed after the result is seen.** What is added later is marked as added and is in no verdict.
