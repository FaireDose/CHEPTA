---
name: estimating-process-cost
description: Estimate, check or explain what a process costs with CHEPTA (the price of a machine, the installed plant, the cost of running it, the cost per kg of product), and add or change a price rule. For CHEPTA cost workers, CHEPTA-Lab workers who compare routes, and assistants who answer a cost question. Use when a price or a total looks wrong, when a machine has no price, when a complete process is costed or compared with a published study, when somebody brings a new price or formula, or when two routes are compared. It starts with the size, asks what a price is compared with, tests a rule only after it is written down, and says how far the answer can be off. A wrong stream, duty or flow behind the size goes to ai/skills/building-a-process-simulator/SKILL.md; several explanations that all fit go to ai/skills/developing-process-options/SKILL.md.
---

# Estimating the cost of a process

This skill is the **method** for a cost question. The **rules** stay where they are, and they win where this page
differs: [docs/COST_METHOD.md](../../../docs/COST_METHOD.md) (every rule with its formula and limits),
[docs/DATA_RULES.md](../../../docs/DATA_RULES.md) section 14 (which prices may be used),
[AGENTS.md](../../../AGENTS.md), and the dated files in [docs/decisions/](../../../docs/decisions/). Numbers below are
quoted from those records; never use a price from memory (AGENTS.md rule 2).

## When to use it

- "What does this machine, this plant, this kilogram cost?"
- A price or a total looks too high or too low, or two answers disagree.
- A machine has no price.
- Somebody brings a price, a formula, a price book or a paper, and it could become a rule.
- Two routes or designs are compared by cost.

Not for: a duty, flow or temperature that is wrong before any price is involved
([building-a-process-simulator](../building-a-process-simulator/SKILL.md)).

## What CHEPTA promises

An **estimate calculated from the size of the machine**, in US dollars of 2025 at the US price level, with a range and a
label. Not an offer. The target is ±60 % for at least 8 of 10 prices (the maintainer, 2026-12-24). The search for more
prices stopped on 2026-12-26 ([decision](../../../docs/decisions/2026-12-26-03-how-other-simulators-price.md)): do not
start a new one without the maintainer.

## Step 1: the size before the price

Most large errors sit in the size, not in the price rule. Before you look at any price:

| Check | Why |
|---|---|
| Which size drives the price (volume, area, kW, m³/h) and where it comes from: simulated, printed, or an assumption | an assumed residence time or heat transfer coefficient is the user's to confirm |
| For an exchanger: coefficient **and** temperature difference **and** duty, one after the other | each can be wrong by 2 times (HE4 below). With calculated tubes in the block ([2026-12-30-06](../../../docs/decisions/2026-12-30-06-exchanger-tubes.md)) the price takes that area; read `sizing.tubes.uncertain` before the price |
| Is the size usual for this service? | a paper's machine can be far from practice (methanol reactors below) |
| Pressure, vacuum and material: from the process, or a proposal | they change the wall, the weight and sometimes the kind of machine |
| How many units: working, standing by, in parallel | the same money for one or for three |

`chepta cost project.chepta.json --format json` prints for every machine the size, the assumptions behind it and the
reason if there is no price ([docs/COST_USE.md](../../../docs/COST_USE.md)).

## Step 2: compare like with like

Two prices can only be compared when all of these agree. Go through the list each time; the first "no" is usually the
explanation.

| Question | A case where it went wrong |
|---|---|
| **What is in it?** The machine alone, with motor, with ejectors, installed | EPA's prices hold installation, 1.03 to 1.73 times the machine ([2026-12-24-01](../../../docs/decisions/2026-12-24-01-cost-records.md)) |
| **The same kind of machine?** | air receivers among process vessels, small propellers among tank mixers: part of the first test's error was sorting (COST_METHOD section 13) |
| **The same service?** | at 1 MW a compressor for process gas costs about 9 times one for air (COST_METHOD section 19) |
| **Which pressure was printed with the price?** Outlet or design | with the design pressure a pump became 30 % cheaper as its pressure rose ([2026-12-26-06](../../../docs/decisions/2026-12-26-06-cost-of-a-flowsheet.md)) |
| **Which year, moved with which index?** | the choice of index alone moves a price by 15 to 42 % ([2026-12-26-03](../../../docs/decisions/2026-12-26-03-how-other-simulators-price.md)) |
| **Which country?** | compressors in Czechia and Poland do not share one level ([2026-12-25-14](../../../docs/decisions/2026-12-25-14-follow-up-tests.md)); prices of one country never set the level of another |
| **One unit or several?** | the same price at twice the size is often two units (DATA_RULES section 14) |

## Step 3: say what the other price is

"Compared with a real price" is not enough. Name the class, always
([2026-12-26-02](../../../docs/decisions/2026-12-26-02-customs-and-comparison.md)):

1. **Paid or offered:** an order, a public contract, a customs record, a maker's quote.
2. **Estimated by an engineering company:** they know real orders, but nobody paid this sum.
3. **A textbook or a cost program:** a second opinion, never a price. Most open programs use the same few books, so
   three programs that agree are not three witnesses.

Never used: paywalled books, confidential price lists, marketplaces, cost guides, text under a black-out box. Web shops
only as a comparison beside a price. A person's own licensed price book stays with that person: CHEPTA reads their price
file for one estimate and keeps nothing of it; do not copy from it into the repository, a decision or a chat summary.

## Step 4: a new rule is tested, not argued

1. **Write it down first.** Rule, limits, what counts as a pass; commit; only then calculate the first comparison. A rule
   changed after seeing the result gets a new test on prices it has not seen, or stays unproven.
2. **Leave out a whole source or buyer,** not single prices. Prices of one buyer resemble each other, and leaving out
   one at a time flatters the rule.
3. **Pass:** at least 8 of 10 inside ±60 %, at least five prices, at least two sources.
4. **Report every case,** the failures by name with a reason. One short of the goal is "not passed"
   ([hydrogen exchangers](../../../docs/decisions/2026-12-26-09-hydrogen-exchangers.md): 9 of 12, goal 10).
5. **Do not leave the tested range.** The formula for CO₂ compressors came from 245 to 345 bar; on ordinary
   compressors 0 of 6 were inside (COST_METHOD sections 8 and 13).
6. A rule needs **dimensions**, not only a weight and a sum. A price per kg tells nothing about a machine whose size is
   unknown: Chile's import records were dropped for that (2026-12-26-03).

Labels: **tested** (passed), **provisional** (passed on few or on estimates), **rough** (not passed, only how large the
item is). The maintainer decides about a new rule; the worker recommends.

## Step 5: a range as wide as the errors really are

- Take it from the test, also when it looks bad: seven small exchangers under vacuum
  cost 1.5 to 4.4 times the estimate, so their range goes up to 4.5 times (2026-12-26-06).
- A range so wide that it says nothing is a finding: improve the rule or the size, or say so. Do not narrow it by hand.
- **The price range does not hold the error of the size.** Say both. In the simulated methanol plant the range was 140
  to 301 million $ while two areas were 5 times too large. Only exchangers with hydrogen-rich gas carry the error of their
  area in the price range (decision 2026-12-27-02).
- Errors of one kind of machine add up; errors of different kinds partly cancel. One machine above half of the money
  gets a warning.

## Step 6: the total

- A missing price is **named**, never zero, and the total reads "at least". Do not rank routes with such a total.
- Show the parts by label, the largest machines, and what the drawing does not hold (storage, spare pumps, vacuum, waste).
- Purchased, installed and the whole plant are three numbers. State which one you quote; a question like "is it not too
  high?" is often a mix of two.
- The plant by type of machine is **the** plant cost; the one factor is only a check. Far apart: look at the largest machine first. Never take a mean, and never
  let the check widen the range: a range says how far the main number can be off, not what a coarser formula gives.
- Compare with a published plant of the same product **after** moving capacity, year and scope.

## Step 7: running cost and cost per kg

- Count only what crosses the border of the plant: a recycle costs nothing, a purge counts once.
- Prices of energy and raw materials are the user's, or an official statistic chosen by name with place and year. No
  silent default.
- Say what is left out. With income tax, building time and start-up missing, a published plant came out at 4.80 instead
  of 5.35 $ per gallon, although its running costs agreed within 0.1 %
  ([2026-12-26-10](../../../docs/decisions/2026-12-26-10-operating-cost.md)). For a comparison with a study choose the
  method "after tax" and the study's own settings: the same plant then gives 5.36
  ([2026-12-27-06](../../../docs/decisions/2026-12-27-06-tax-and-building-time.md)). Check the study's factors too: one report
  used the factor of year 20 for its year 30.
- Ask in which country the plant stands. The tax, the use of old losses and the write-off differ; for Germany set
  `"country": "DE"`. Say what stays American: the plant cost and most shares
  ([2026-12-29-02](../../../docs/decisions/2026-12-29-02-germany-and-energy-prices.md)).
- **Electricity and gas:** show the user the official prices of their country (`energy_prices`, or `chepta cost
  --energy-prices`) and let them choose. Compare only prices with the same content: network, taxes, size of customer.
  A large customer in Germany pays 25 % less for electricity than a medium one.
- End with what matters most, each thing at a **realistic** low and high with its source. 10 % for everything hides the plant (easily half to double) and the
  interest (5 to 15 %).

## Costing a complete process

For a plant from the feed to the price per kg. The steps above hold for each machine; this is the order around them, taken
from eleven published studies ([decision 2026-12-27-05](../../../docs/decisions/2026-12-27-05-complete-process-studies.md)).
Their figures by topic are in the card [complete-process](cards/complete-process.md).

### The order

1. **Fix the basis first:** product and purity, t/year, hours in a year, place, year of the money, new or existing site, first
   plant of its kind or a proven one.
2. **Close the mass and energy balance,** with recycles, purges and heat recovery. Nothing after this repairs a wrong yield.
3. **Draw the border** and write down what is outside. Say for each utility: bought, or made in the plant.
4. **Size and price each machine** (steps 1 to 5 above). Largest machines first.
5. **Add what stands beside the process** (list below).
6. **Go from purchased to installed to plant,** one named step after the other. Then the owner's costs, if the question is the money needed.
7. **Running cost** (step 7 above), with people, catalyst and waste.
8. **Price per kg,** with interest, years, tax and building time stated beside it.
9. **Change the main assumptions by realistic amounts,** not all by 10 %: a price of raw material moves by half, a catalyst
   life by a factor of 2. Always include plant size, yield, hours and return.
10. **Compare with a published plant or a market price,** after step 2 above.

### What is commonly forgotten

| Forgotten | How large it was | CHEPTA today |
|---|---|---|
| Boiler, cooling tower, waste water, power supply, control, buildings | 9 to 54 % of the capital | a checklist: drawn, bought, not needed, left out, not answered. A price of steam holds the boiler; a price of electricity does **not** hold the plant's transformers |
| Storage, spare pumps, loading | storage 2 to 5 % (McAloon) | only what is drawn or added |
| Owner's costs: start-up, spare parts, first fill, fees | 22 to 29 % on top of the plant, 3 to 7 % of the price | `shares.owner`, 0 until given |
| Catalyst, adsorbent, membranes, cell stacks replaced | about 5 % of the price | `replaced`: name, amount, price or sum, life, first fill |
| Income tax, building time, start-up | tax alone 6 to 12 % of the price | with the method "after tax"; not in the simple one |
| Extra contingency for a new kind of unit | 17 to 18 % of that unit | no: say so |
| People: a place in a shift is 8,760 paid hours a year | 5 to 16 places | asked from you |

Never count a utility twice: either buy steam at a price, or price the boiler and its fuel.

### Ranges to check a total

- **Plant over purchased machines: 2.6 to 3.6** (nine of the eleven cases). Below 2: complete packages, or prices that
  already hold the erection. Above 4: look at what was added.
- **CHEPTA's way by type of machine came within +7 to +22 %** of three studies with machine lists. **The one factor for a new site is
  too high in all eleven,** by 19 to 197 %: CHEPTA no longer has it.
- **Capital in the price:** 13 % for hydrogen from natural gas, 31 % for power with capture, about half, tax included, for ethanol from wood. Where it
  is small, better feed prices help more than better machine prices.

### Reading a published study before you compare

| Check in its tables | Why |
|---|---|
| Which total is it: installed, fixed capital, with working capital, "overnight", "as spent" | the same methanol plant is 2,172, 2,644 or 3,123 million $ |
| Percent **of what** | "3 % maintenance" is taken of the machines in one study and of the whole plant in another: 4 % of the price |
| Does "purchased" hold erected units or packages | then a factor counts the erection twice |
| Year of the money, and the ton (short or metric), dry or wet | |
| Utilities bought or own | the same author's two ethanol plants: 9 and 40 % of the capital |
| First plant or "nth" plant | nth means: many are built and run well. The first one: investment 2.2 to 2.3 times, price +57 to +90 % (Swanson) |
| Is it a target? | some reports calculate with yields hoped for in later years |
| What the accuracy covers | ±10 to 30 % is for the investment of a mature plant, not for yield, market or a first plant |
| Do the totals add up, do text and table agree | four of eleven studies had a slip; the decision lists them |

Several studies share authors, factors and one cost program. Agreement among them is not proof.

## When a price looks wrong: five kinds of cause

Ask in this order.

| Kind | The question | What to do |
|---|---|---|
| **1. The size** | Does the machine have a sensible size? | step 1; a wrong stream goes to the simulator skill |
| **2. Not alike** | Same content, service, pressure, year, country, number? | step 2 |
| **3. Outside the rule** | Is size, pressure or material outside the tested limits? | label "rough" or no price; do not stretch the rule |
| **4. The rule** | Does it fail for like machines inside its limits? | step 4: a new rule with a new test |
| **5. The other price** | Is it a textbook, an estimate, a special order? | step 3; it may be the one that is wrong |

Never change a rule to repair kind 1, 2 or 5.

## Worked cases

### HE4: five times too large, and the coefficient was only half of it (kind 1)

- **Lesson:** take the error apart before you repair the part you suspect. The largest exchanger of the simulated
  methanol plant came out 5.4 times the printed area: 2.1 from the coefficient (that of air, for a gas rich in hydrogen),
  2.35 from the temperature difference, 1.08 from the duty. The paper uses the end temperatures; CHEPTA sees the
  condensation inside, where the two sides come within 6 K. That part may be the paper's error, not ours.
- **Record:** [2026-12-26-09](../../../docs/decisions/2026-12-26-09-hydrogen-exchangers.md). **Test:**
  [test/hydrogen-exchangers.test.js](../../../test/hydrogen-exchangers.test.js).
- **Range:** gas with half hydrogen or more, from 10 bar; one real exchanger among the twelve tested.

### The methanol plant at 441 or 155 million $ (kind 1)

- **Lesson:** a printed size can be unusual. The reactors drawn in the paper are about 15 times larger than usual for the
  same gas and held most of the money. Show the usual size as the main number and the drawn one beside it.
- **Record:** [2026-12-26-01](../../../docs/decisions/2026-12-26-01-rough-items.md); COST_METHOD section 29.

### Air priced as process gas (kind 2)

- **Lesson:** when two halves of a program are joined, check that they use the same words. The machine list said
  "nitrogen, oxygen", the prices knew "air", and the machine got the price for process gas, about four times as much.
- **Record:** [2026-12-26-06](../../../docs/decisions/2026-12-26-06-cost-of-a-flowsheet.md), "Small gaps". **Test:**
  [test/cost-flowsheet.test.js](../../../test/cost-flowsheet.test.js).

### Exchangers built up from material and work (kind 4)

- **Lesson:** where few prices exist, a price made of weight, metal price and shop hours can pass where a line through
  prices fails: 14 of 17 prices kept aside were inside ±60 %, a narrow pass; on five US prices known before it gets 4, the old
  way 0. Its limits come with it: helical tubes came out 17 to 31 times too high.
- **Records:** [2026-12-24-04](../../../docs/decisions/2026-12-24-04-exchanger-built-up.md),
  [2026-12-25-14](../../../docs/decisions/2026-12-25-14-follow-up-tests.md).

## Where things are

| What | Where |
|---|---|
| Sizes from the flowsheet | `src/cost/machines.js`, `sizes.js`; [docs/models/machines.md](../../../docs/models/machines.md) |
| Prices, plant, running cost | `src/cost/price.js`, `plant.js`, `operating.js`; [docs/models/cost.md](../../../docs/models/cost.md) |
| Rules and indexes the engine uses | `src/data/cost.json`, `src/data/operating-cost.json` |
| Price records and their sources | `validation/data/cost/` |
| Figures from complete studies | [cards/complete-process.md](cards/complete-process.md); `validation/data/cost/process-studies.json` |
| Independent calculation | `validation/python/`: `process_studies.py`, `cost_data.py`, `price_test.py`, `cost_examples.py`, `operating_cost.py`, `after_tax_cost.py`, `country_costs.py`, `energy_prices.py`, `hydrogen_exchangers.py` |
| The five published plants, the check for every change | `validation/fixtures/cost-plants.json`; `node --test test/cost-*.test.js` |

## When you change the cost program

- **A raised constant** (the project format, a limit): search the whole `test/` folder for the old number. A test about
  columns stated the newest format too, and the related cost tests alone did not show it.
- **A changed sentence can remove a button.** The Cost tab chose some of its fields by the words of an assumption. Search
  `src/ui/` for the old words first, and do not build new choices on a sentence.
- **Decision numbers, index codes and field names do not belong in a sentence for a person.** Keep them in fields of
  their own (decision 2026-12-27-02).
- **A country's tax rate is a sum of parts.** Write each part with its law, and check whether one tax lowers the base of
  another. Name later changes that are already law, and say which year the starting value belongs to.
- **Write the rule for choosing a column of a statistic before you read its numbers** (size, taxes, year, missing halves).
  A 0 in Eurostat's price tables means no customer of this size, not a price of 0.
- **The answer is a table, not text.** The parts of the cost, the total, its lowest and highest value; numbers of one column with the same decimals. Explanations are folded. Only what is missing stays open
  (the maintainer, 2026-12-29, when the page had grown to five screens). Operating time: show percent and hours, keep the hours.
- **A code before a name:** "DE" also began "Denmark"; a test with a hand-read number found it.
- **Two places can hold the same rule,** the engine and `validation/python/`. Change both and compare them.

- **An exponent for the size** is a shortcut: check it against the price rules before you trust it. 0.65 came within ±15 % in 9 of 10 cases; one plant alone needs 1.07
  ([decision 2026-12-29-01](../../../docs/decisions/2026-12-29-01-complete-process.md), `validation/plant_size_exponent.mjs`).

- **Steam pressure alone saves no money.** From one boiler a kWh of steam costs the same at every pressure, so two levels cost as much as one. The saving comes from a cheaper low-pressure steam (behind a turbine) or from less heat:
  ask for the user's price before you praise a level ([decision 2026-12-30-08](../../../docs/decisions/2026-12-30-08-several-utilities.md), `test/heat-utilities.test.js`).

- **Heat recovery changes the price on both sides.** Less steam, more exchanger area. Judge a network by the cost per kg with the exchangers in it, not by the steam it saves; the Energy page's areas are rough until the exchangers are drawn
  ([decision 2026-12-29-09](../../../docs/decisions/2026-12-29-09-heat-network.md)).
- **Salt, acid and caustic ask for another material.** A stream that carries chloride, strong acid or hot caustic is a reason to ask the user about the material before any price; CHEPTA's material is a proposal.
- **A limit in a rule makes a jump in the price.** Known and not repaired yet: motors at 37 kW, exchangers at 70 bar. Before you compare two designs on both sides of such a limit, calculate one of them on each side.

## Before you report

- [ ] Size, pressure, material and number checked before the price.
- [ ] Every comparison names what the other price is and what it contains.
- [ ] A new rule was committed before its first comparison; failures are listed.
- [ ] The five plants before and after, with every changed number.
- [ ] A complete process: what stands beside it, what the owner pays, and first or later plant are said.
- [ ] Range from the test; the error of the size said separately; missing items named.
- [ ] Purchased, installed or whole plant stated; currency, year and country stated.
- [ ] Nothing from a private or paywalled price list in files, commits or messages.
- [ ] The answer starts with the number and its range, in words an engineer reads at once.

## Keeping this page alive

After each piece of cost work, add what was learned here: one lesson, its record, its test, the range it holds for.
Change a line that turned out wrong; do not add a second one beside it. A rule or a number belongs in COST_METHOD.md, a
decision in its dated file; this page only says how to work. Expected next: electrochemical cells.
