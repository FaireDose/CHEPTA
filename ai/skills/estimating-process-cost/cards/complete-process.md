# Card: figures from complete process studies

**Use it** to check a total, to fill a gap knowingly, or to compare with a published plant. Method: [SKILL.md](../SKILL.md),
"Costing a complete process". Source, page and table of every number: `validation/data/cost/process-studies.json`; reading and
tests: [decision 2026-12-27-05](../../../../docs/decisions/2026-12-27-05-complete-process-studies.md).
These are the authors' estimates. No plant here was built, and most rest on a cost program. Never use them as a price.

## The studies

| Study | Product | Good example for |
|---|---|---|
| Dutta 2011, NREL | ethanol from wood gas | machine list with factors, reviewers' questions, long sensitivity chart |
| Swanson 2010, Iowa State and NREL | fuels from stover | first plant against a later one |
| Jones 2013, PNNL | fuels from pyrolysis oil | hydrogen made on site, catalyst life |
| McAloon 2000, USDA and NREL | ethanol from corn and from stover | same plant size, bought against own utilities |
| Davis 2016, NREL | dry algae | a plant that is not a normal chemical plant: own factors |
| NETL 2014 | methanol | effect of the financing |
| NETL 2022 (hydrogen; power; CO₂ from industry) | hydrogen, electricity, captured CO₂ | owner's costs, contingency for new technology |
| Wendt 2022, INL | hydrogen by electrolysis | replaced stacks, learning |
| Humbird 2021, CC BY | cell mass for meat | clean rooms, price of the medium |

## From the machine to the plant

| Step | Printed range | Note |
|---|---|---|
| purchased → installed, whole plant | 1.98 to 2.1 | Dutta; Swanson |
| the same, compressors | 1.2 (Swanson) to 1.8 (Dutta) | Swanson: with 3.0 instead of 1.2 the product costs 17 % more |
| the same, complete packages | about 1.05 | Davis 2016, dewatering |
| purchased → plant without land and working capital | 2.6 to 3.6 | 1.7 where units came already erected (methanol); 2.0 for packages |
| contingency | 10 % (NREL), 20 % (Swanson; NETL for CO₂ capture) | each of a different sum |
| extra contingency for a new unit | 17 to 18 % of that unit | NETL, CO₂ capture |
| owner's costs: start-up, spares, first fill, fees, land, other | 22 to 29 % of the plant | NETL; the NREL reports count only start-up, permits and land |
| price rises and interest while building | 4 to 18 % more | one to five years of building |
| working capital | 5 % (NREL) or 15 % (Swanson) of fixed capital | |

## Beside the process

| Plant | Counted beside the process | Share of the capital |
|---|---|---|
| Ethanol from stover | boiler and turbine, waste water, utilities, storage | 40 % |
| Ethanol from corn, utilities bought | waste water, storage, air | 9 % |
| Ethanol from wood gas | steam, power, cooling water | 19 % |
| Fuels from stover, hot gasifier | power, air separation, cooling tower and the like | 33 % |
| Hydrogen from natural gas | water and fuel gas, cooling, electrical, control, site, buildings | 49 % |
| Compressing the CO₂ of an ammonia plant | electrical, control, cooling, site | 54 %; the electrical part alone costs as much as the compressor |

## People

| Plant | Places in every shift |
|---|---|
| CO₂ compression beside a plant; CO₂ capture | 1; 2.3 more |
| Hydrogen from natural gas, 483 t/day | 5 |
| Gas-fired power with capture | 6.3 |
| Ethanol, 25 million gal/year: from corn; from stover | 7; 14, with maintenance |
| Methanol, 10,200 t/day: from gas; from coal | 10; 16 |

- One place filled all year is 8,760 paid hours, not one person. NETL multiplies exactly so.
- On the payroll: 62 (Dutta), 83 (Jones), 95 (Humbird), 100 (Davis 2016), with office, laboratory and maintenance. INL takes 15.
- People grow slowly with size: exponent 0.25 (INL).

## Running cost: the same words, other sums

| Item | Printed |
|---|---|
| maintenance | 3 % **of the fixed capital** (Dutta, Jones); 3 % of the installed machines (INL; Davis 2016, without the ponds); 2 % (Swanson) |
| insurance and local tax | 0.7 % of fixed capital (NREL, PNNL); 1.5 to 2 % (McAloon, NETL, INL) |
| on top of the pay | 90 % (NREL); 60 % (Swanson); 30 % social cost, then 25 % administration (NETL) |

## What decided the price

| Change | Price of the product |
|---|---|
| return on own money 10 → 20 % | +36 % (Dutta) |
| plant 2,000 → 600 t/day; → 1,000 t/day | +39 % (Dutta); +18 % (Jones) |
| investment +30 % | +18 to 19 % (Dutta, Swanson) |
| natural gas twice as dear | +50 to 55 % (methanol) |
| electricity +33 % | +22 % (electrolysis) |
| life of a catalyst: 2 years or half a year instead of 1 | −7 %; +9 % (Jones) |
| first plant instead of a later one | +57 to +90 % (Swanson) |
