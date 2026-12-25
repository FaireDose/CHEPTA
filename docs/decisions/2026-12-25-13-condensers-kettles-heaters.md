# 2026-12-25-13: real prices of vacuum condensers, kettles and fired heaters, and the test of our price methods on them

Branch `claude/cost-condensers-c2o`. Records, scripts and documents only, nothing in the engine or the interface.

## 1. The rule, written before the first run

Committed with the records and the script, before any calculated price was compared with a real one.

**Method for condensers and kettles.** The built-up exchanger price ([COST_METHOD.md](../COST_METHOD.md), section 10) stays frozen. It does not treat a vacuum or a kettle, so two things are added, both from open sources:

| Addition | Rule | From |
|---|---|---|
| Shell under vacuum | wall from p = 2.60 E (t/D)^2.5 / (L/D − 0.45 (t/D)^0.5), p = 3 × 1.013 bar, E = 200,000 MPa; the thicker of this wall and the wall for inside pressure counts. L is the distance of the baffles in a condenser, the whole length in a kettle | Windenburg and Trilling 1934, formula [10]; the factor 3 and E are our own choice |
| Shell of a kettle | twice as wide as the bundle, with one rounded end | [NPTEL lecture](https://archive.nptel.ac.in/content/storage2/courses/103103027/pdf/mod1.pdf), PDF page 36: the bundle is usually 40 to 60 % of the shell; the middle is taken |

**What the method is told:** only what a process study knows: area, materials, pressures, number of shells, and the tube size where the enquiry prints it. Not the printed diameter, length or weight. The pressure is never below 10 bar, as in the list of the five plants. Shells: as printed, one each.

**Which prices count:** a maker's quote or the actual cost of a built plant, with a printed area of plain tubes. Shown but not counted: a second offer of one maker for the same unit; finned tubes; ordinary exchangers; the three condensers of Wooley 1999, which the method had already met.

**Like for like:** where the maker leaves out putting the tubes in, that work is left out of the calculated price too. What the real price holds more (ejectors with their small condensers, a condensate tank) cannot be taken out; this makes our price look low.

**Overhead in the heat pump report:** its prices hold the contractor's overhead, and the percentage is not printed. Divided by 1.32 most of them become round numbers (3,960 is 3,000; 26,400 is 20,000). The counted price is the printed one divided by 1.32; the printed one is shown too.

**Year:** the index for exchangers starts in June 1980. Prices of 1978 and 1979 go to 1980 with the index for tanks and vessels (WPU1072), then on with the one for exchangers (WPU1075).

**Pass:** calculated over real less one between −37.5 % and +150 % for at least 80 % of at least 5 prices from at least 2 sources. One project is one source, also with three makers.

- **All prices together** give the verdict on the method.
- **Each kind** (vacuum condensers, kettles) is counted alone too. An item of a plant is "tested" only when the method passes and its own kind has at least 80 % inside; "provisional" when only its kind has that, with two or more prices; else "without a price".

**Fired heaters:** the textbook formula and the quote formula of the repository, as they stand. Counted: a maker's price of a heater inside the printed limits of the formula, below 40 bar. Fewer than 5 prices from 2 sources: no verdict.

Nothing is changed after the run.
