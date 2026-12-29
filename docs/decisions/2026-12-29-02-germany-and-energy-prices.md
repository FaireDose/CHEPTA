# 2026-12-29-02: Germany beside the USA, and prices of electricity and gas by country

Branch `claude/cost-germany-prices`. Asked by the maintainer on 2026-12-29: "Add also Germany in addition to the USA, using assumptions like for the USA. Let the user put in electricity and gas prices. You can only give a table of indications per country with last year's."

## In short

- **You can now choose Germany for the starting values of the cost.** The United States stay the default, with the same numbers as before.
- **Germany makes a published plant 3.6 % dearer per gallon:** 5.44 $ against 5.25 $ (Davis et al. 2013, NREL). The higher tax does most of it.
- **Three values differ:** tax 30.2 % (21 %), old losses 60 % (all), write-off in equal amounts over 10 years (US schedule, 5 years). For the others no official German value was found.
- **A table shows what industry pays for electricity and gas** in 41 countries and regions: 2025, 2024, 2023 and the first half of 2026. A click takes a price over.
- **CHEPTA still fills in no price by itself.**

This is an estimate, not tax advice.

## Germany beside the United States

| Starting value | United States | Germany | Source for Germany |
|---|---|---|---|
| Tax on the profit of a company | 21 % | **30.175 %** | below |
| Old losses that may be used | all | **60 %** of a year's profit | § 10a GewStG; § 10d EStG with paper 20/9341 of the Bundestag |
| Write-off for the tax | US schedule, 5 years | **equal amounts, 10 years** | § 7(1) EStG; the ministry's table for the chemical industry (AfA-Tabelle), No. 2.1 |
| Operating hours, interest, years, stocks | 7,884 h; 10 %; 30; 5 % | the same | none found |
| Overhead on salaries | 90 % | the same | The social cost alone is 31 % of wages in Germany (Eurostat). That is a part of the 90 %, which also hold safety, laboratory and services |
| Maintenance | 3 % of the machines | the same | A German article takes 3 % too (Horst et al. 2020) |
| Insurance and local tax | 0.7 % of the plant | the same | see point 3 below |
| Building time, start-up, loan | 8, 60, 32 %; 6 months; none | the same | none found |
| Wages | you type them | you type them | Eurostat by name: 37.70 € an hour in manufacturing, 2025 |
| Hours of a full-time job | you type them | you type them | shown beside the field: 1,575 worked in 2024 (Eurostat) |

**The tax rate** is a sum of parts:

| Part | Rate | Source |
|---|---|---|
| Corporation tax (Körperschaftsteuer) | 15 % | law of 14 July 2025, BGBl. 2025 I No. 161, page 2 |
| Solidarity surcharge (Solidaritätszuschlag) | 5.5 % of it = 0.825 % | § 4 SolZG |
| Trade tax (Gewerbesteuer) | 3.5 % × 410 % = 14.35 % | § 11(2) GewStG; Destatis, table 71231-05: weighted mean of all towns, 2025 |
| **Together** | **30.175 %** | the trade tax may not be deducted: Federal Fiscal Court, IV R 16/23 |

**Later changes that are already law**

- Corporation tax falls to 14 % in 2028, then 13, 12, 11, and 10 % from 2032. The whole rate is then 24.9 %.
- For corporation tax, old losses count up to 70 % until 2027, then 60 % again. For trade tax it is 60 % throughout.
- Falling write-off, up to 30 % of what is left each year, holds for machines bought or made from 1 July 2025 to 31 December 2027.

**Why equal amounts are the starting value.** A plant takes three years to build here. One started today is ready after 2027, too late for the falling amounts. They are there as a choice.

## What it does to a published plant

Davis et al. 2013, a plant of 553 million $, with CHEPTA's starting values. Dollars per gallon.

| Case | $ per gallon |
|---|---|
| United States | **5.25** |
| only the German tax rate | 5.39 |
| only the German rule for old losses | 5.26 |
| only the German write-off | 5.28 |
| **Germany** | **5.44** |
| Germany with the tax rate of 2032 | 5.34 |
| Germany with falling write-off | 5.40 |
| Germany, municipal rate 280 % or 490 % | 5.36 or 5.50 |

A small case that can be followed with a pencil is in [COST_METHOD.md](../COST_METHOD.md#germany-beside-the-united-states).

## Prices of electricity and gas

Some of the table, $ per MWh in 2025. All: `chepta cost --energy-prices`.

| Country | Electricity, medium | Electricity, large | Gas, medium | Gas, large |
|---|---|---|---|---|
| United States (all sizes) | 85.1 | the same | 16.5 | the same |
| European Union, 27 countries | 183 | 139 | 58.1 | 51.2 |
| Germany | 218 | 163 | 64.0 | 52.5 |
| France | 142 | 86.7 | 53.8 | 49.2 |
| Netherlands | 210 | 147 | 70.6 | 53.8 |
| Belgium | 182 | 130 | 46.7 | 44.7 |
| Italy | 225 | 163 | 56.4 | 54.0 |
| Poland | 196 | 163 | 60.0 | 50.8 |
| Romania | 189 | 164 | 50.6 | 36.2 |
| United Kingdom | 341 | 291 | 54.4 | – |

- **Source:** Eurostat (nrg_pc_205, nrg_pc_203); the US Energy Information Administration; the UK energy department, which uses Eurostat's sizes.
- **The rule was written down and committed before the prices were read:** `validation/data/cost/energy-prices-rule.json`. Medium is the size of the named prices CHEPTA already had. Large is the largest size with an upper limit, because the open one above it holds a few users and is most often secret.
- **In the price:** network cost and all taxes a company cannot get back, no VAT. The US price is the average of all industrial customers, as delivered. So the two are not fully alike.
- **Range of the US states, 2025:** electricity 58.5 $ (New Mexico) to 315 $ (Hawaii); gas 11.3 $ (Texas) to 91.6 $ (Hawaii).
- **Missing values are shown as missing.** Eurostat prints 0 where there is no customer of a size; that is a missing value too.
- **Left out:** China, India, Japan, Korea, Canada and others. One search found no official open table of the same kind. The UK took its international tables of industrial prices off its site, because the International Energy Agency's terms do not allow them.

## Choices made

| Choice | Why |
|---|---|
| The country changes starting values only | what you typed always counts, in both directions |
| A write-off you chose stays as you saw it, years and way together | 7 years of the US schedule would mean something else in equal amounts |
| Owner's costs and first fills are written off by the German rules too | the program treats them like the plant |
| The table's years in order, 2025 with its dollars to click | asked by the maintainer |
| Euros beside the cost per kg for Germany, nothing more | a German reader thinks in euros; a second currency through the whole program would double every table |
| One rate for all years | the program has one rate; the coming steps are named beside it |
| The first million € of old losses a year, free of the limit, is not counted | small for a plant of this size; the result is a little on the safe side |
| The short list of named prices stays | projects use the names; the table adds the other countries |

## Limits

- The plant cost is at the price level of the United States, for Germany too. The answer says so.
- With a loan, a quarter of its interest is taxed by the trade tax after all (§ 8 No. 1 GewStG, for sums above 200,000 €). That is not counted.
- Buildings (25 years), pipes (15) and tanks outside production (20) have longer lives in the ministry's table. We take the 10 years of machines for the whole plant.
- Subsidies, relief from energy taxes and special network prices for large users are not in it.
- The law texts were read at dejure.org: the government's own site refused the connection. The ministry's table was read in a copy of a chamber of commerce.

## For the maintainer to decide

> **All six accepted by the maintainer on 2026-12-29, as recommended.** All are as built.

1. **Tax rate: today's 30.2 %, or 24.9 % of 2032?** Recommended: today's, with the later one named beside it, as built. The other lowers the price of the plant above by 0.10 $ per gallon.
2. **Plant cost for Germany: keep the US level?** Recommended: yes, for now. The World Bank's comparison of 2021 is the one official source found: machinery in Germany 7 % dearer than in the USA, construction 31 % cheaper, all investment together 13 % cheaper. With −13 % the plant above gives 5.13 $, with +7 % 5.62 $. It compares whole countries, not chemical plants, and moves with the exchange rate.
3. **Insurance and local tax: keep 0.7 %?** Recommended: yes. Horst et al. 2020 take 3 % for Germany (1 % insurance, 2 % property tax and local charges), but after British and German textbooks, not from data. It would matter more than the tax: 5.86 $ in place of 5.44.
4. **Write-off in equal amounts over 10 years as the starting value?** Recommended: yes. The falling amounts lower the price by 0.04 $.
5. **The two sizes of customer?** Recommended: as built.
6. **Euros only beside the cost per kg?** Recommended: yes.

## The screen made simpler

The maintainer, 2026-12-29, after seeing the first version: too much explanation about tax, a table in place of text, and the operating time as a percentage. Done in the same pull request:

- **One table is the answer:** each part of the cost by year, by kilogram and as a share, then the total with its lowest and highest value. Tax, building time and start-up are one row of it. A second small table when a selling price is given. The cards with sentences are gone.
- **Operating time in percent of the year,** with the hours beside it. The project keeps the hours, so nothing changes in the calculation or the files. A year has 8,760 hours.
- **Explanations are folded:** in "About this estimate", in an open line, or in a field's tooltip. The five things that matter most are a table; the reasons are in a fold.
- What is missing for the full cost stays visible: a price that is not complete must not look complete.

## Checks

- `test/cost-countries.test.js` (7 tests) and `test/cost-energy-prices.test.js` (4 tests): the pencil case, the published plant, the falling write-off, every European price against its two half-years, names, screen logic, command line and assistant. The answer for the United States is unchanged.
- `python validation/python/country_costs.py` calculates both countries without the JavaScript; `python validation/python/energy_prices.py` compares the table with the printed values and with the named prices.
- `scripts/check-cost-screen.mjs`: the choice of the country, typed values that stay, a price taken by a click, 375 to 1680 px, light and dark.
- A test with a number read by hand found a mistake: "DE" also gave Denmark. Corrected.
- Pictures; the plant cost and the prices of materials, steam and water are invented: [Germany](../ui-review/2026-12-29-germany-and-energy-prices/1-germany.png), [energy prices](../ui-review/2026-12-29-germany-and-energy-prices/2-energy-prices.png), [dark](../ui-review/2026-12-29-germany-and-energy-prices/3-dark.png), [phone](../ui-review/2026-12-29-germany-and-energy-prices/4-phone.png).

**Please check against the source:** BGBl. 2025 I No. 161, page 1 (§ 7) and page 2 (§ 23); the ministry's table, PDF pages 113 and 114 of the collection; Destatis table 71231-05, last block; § 10a GewStG; Eurostat nrg_pc_205 and nrg_pc_203, Germany, 2025; EIA Table 2.4, year 2025, column Industrial.

## Once a year

In November, when Eurostat has the second half of the last year. The steps are in [COST_METHOD.md](../COST_METHOD.md#prices-of-electricity-and-gas-by-country).
