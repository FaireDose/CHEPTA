# 0032: Cost estimation from free information: recent European sources, real-case costs, and their year and range

- **Status:** Draft, revised 2026-12-04 after the maintainer's answer
- **Author(s):** worker Z (Claude Code)
- **Discussion:** the pull request of this file (#291)
- **Roadmap item:** Cost engineering track E2, E3, E4, E6; release plan **P5 Cost, bounded** (v0.7); workstream W4 of
  [proposal 0015](0015-separation-units.md), Part II; the rules in "Cost work must not stall the program"
  ([ROADMAP.md](../ROADMAP.md))

> The maintainer (2026-12-03): a cost calculation proposal, and "I am curious how we get our estimations of costs with
> free information online". On the first draft: "for the cost estimation look into european countries who have
> potential for cost stuff. then we will look and scan literature with real cases and take some numbers from there.
> the 2002 and 1998 are not enough, it's insane".

The searches behind this proposal are recorded in
[validation/data/searches/2026-12-03-cost-sources.json](../validation/data/searches/2026-12-03-cost-sources.json) (US
government sources) and
[validation/data/searches/2026-12-04-cost-europe-and-cases.json](../validation/data/searches/2026-12-04-cost-europe-and-cases.json)
(European sources, and a pilot scan of real-case costs in the open literature).

## The short answer: where free cost information is

There are three kinds of free cost information. Each has its strength and its gap.

1. **Recent European agency data, per unit or per plant.**
   - The Danish Energy Agency's technology catalogues (CC BY 4.0, datasheet in 2025 euros, updated January 2026) give
     the cost per MW, split into equipment and installation, of heat pumps, mechanical vapour recompression, electric
     boilers, fired boilers and direct firing.
   - The Dutch PBL's SDE++ 2026 advice (February 2026) costs reference installations from **real subsidy
     applications**. For example, a large electric boiler is 407 €/kW: 259 for the boiler, instrumentation and
     installation, 55 for electrical, piping, pumps and civil works, and 92 for the grid connection.
   - IEAGHG's benchmarks give whole plants in 2018 euros, Netherlands location, split by process unit.
   - Eurostat publishes free producer price indexes for machinery (NACE C28) and fabricated metal (C25), EU-27 and per
     country, and the ECB publishes exchange rates.

   These sources are recent, but they cover **energy units and whole plants**. None of the agencies opened publishes
   cost curves for the ordinary process equipment CHEPTA sizes: vessels, columns, shell-and-tube exchangers, pumps,
   compressors.
2. **Real cases in the open literature:** a vendor quote, a built plant's cost, a tender, a subsidy application, with
   size, year, currency and place. They exist, but they are scattered.
   - The pilot read 9 of 20 candidate articles (the other 11 publishers refused the script).
   - One passed: NREL's four vendor quotes for bioreactor vessels, 2014 $, with size, material and pressure.
   - Three passed in part.
   - Most articles that mention quotes do not print them, or compute their costs with Aspen, CAPCOST or textbook
     correlations, which are model outputs and are not data.
   - Collecting real-case points works like collecting VLE data: it is slow, it grows with each case, and a person
     downloads what scripts cannot.
3. **The US government's 1998 equipment tables** (DOE/NETL 2002). They cover the process equipment, but they are 27
   years old. They stay only as a **fallback**, labelled as such, for a family that has no newer source, until real-case
   points replace them.

**What a CHEPTA cost is, then:**

- an energy unit (boiler, heat pump, MVR, electric boiler, furnace) gets a recent European unit cost with its range;
- a process item gets real-case points where enough exist, otherwise the 1998 fallback with "range unquantified";
- the user's own quote in My data always wins;
- every result says which of these it is.

## Problem

CHEPTA sizes flash drums, decanters and tray columns, and computes the exchangers' areas and the pumps' and
compressors' powers. It gives no cost (E2), no operating cost (E3) and no economics (E4). CHEPTA-Lab's route comparison
(G4) and the v0.7 gate (P5: "every unit sized in E1 has a cost or a stated 'no open data'; a flowsheet shows its cost
of production with the accuracy range") wait for it.

The difficulty is the source rule. Most cost data engineers use are paywalled (textbooks, CEPCI, commercial
databases), and most free copies are reprints of them. What is open is either recent but aggregated (agency data per
MW) or detailed but old (the 1998 tables). Real cases fill the gap only as fast as they are collected.

## Proposal

### 1. Where each family's cost comes from (coverage, as of this search)

| Family (CHEPTA block) | Recent European source (unit level) | Real-case points found | 1998 fallback (DOE/NETL 2002) | Status today |
|---|---|---|---|---|
| Fired heater / furnace, direct firing (`heater` with fuel) | DEA: direct firing 2.5 MW, 0.0176 M€/MW, 2025 € (an "experience based guess", note B); electric cracking furnace 3.5-5 M€2018/MWth (MIDDEN, from literature) | – | 2-500 MMBtu/h | DEA unit cost; fallback for large furnaces |
| Steam and hot-water boilers (utility) | DEA: gas/oil boiler 5 MW, 0.09 M€/MW, 2025 € | – | package boiler | **DEA** |
| Electric boiler | **SDE++ 2026**: 407 €/kW (from applications), 2027 decision; DEA: electric boilers | (SDE++ is aggregated real cases) | – | **SDE++ / DEA** |
| Heat pump, steam-generating heat pump | DEA, 2025 € | – | – | **DEA** |
| Evaporator with MVR (`evaporator`) | DEA: MVR 20 MW (5-50 MW), 0.41 M€/MW, 60 % equipment, 2025 € (references include an EPCON offer, 2017) | – | evaporator 100-10,000 ft² | DEA for the MVR unit; fallback for the evaporator body |
| Vessels, drums, decanters, reactor shells (`flash`, `decanter`, reactors) | none found | **4 NREL vendor quotes** (bioreactor vessels 200-3,800 m³, 304/316SS, 2014 $) | 100-100,000 gal, CS | fallback + 4 points (stainless, large) |
| Tray and packed columns (`column`) | none found | – | D 5-20 ft, CS | fallback |
| Shell-and-tube and other exchangers (`heater`, `heatExchanger`) | none found (air coolers: no price printed) | – | 100-70,000 ft², CS | fallback |
| Pumps (`pump`) | none found | – | 100-10,000 gpm | fallback |
| Compressors, fans (`compressor`) | none found (NETL 2023 used quotes but did not print them) | – | 250-200,000 acfm | fallback |
| Steam and gas turbines | DEA's power catalogue (not opened in this search) | – | 10-370,000 hp | fallback |
| Crystallizer, membrane, pipe, plate exchangers, reactors as such, alloy factors | none found | – | none | **no open data**; the user's value |
| Whole plants (for cross-checks and route comparison) | IEAGHG 2020-07 (2018 €, NL, by process unit, Class 4); MIDDEN site reports | 169 recycling plants "built or planned" (De Tommaso et al. 2024, to check in its Supporting Information); small gasification CHP, average of quotes 8,200 €/kWel 2022 (Italy) | – | cross-check only |

**On Loh 2002 (question 4 of the maintainer's review):** keep it only as a fallback. The newer European sources do
not cover the same equipment: they give costs per MW for energy units and per plant, not per equipment item against
size. Where a newer source exists, as for boilers, electric boilers, heat pumps and MVR, the fallback is not used. For
vessels, columns, exchangers, pumps and compressors nothing newer and open was found, so dropping Loh would leave those
families with no cost at all. Each such result says "1998 table, escalated 27 years, range unquantified".

### 2. Real-case cost points: the rule, the record, the curve

**Inclusion rule** (proposed for DATA_RULES.md, like its rule for measured values in modelling papers):

- **Taken:** the cost of a real item or plant, with its size, year, currency and place. Examples: a vendor or EPC
  quote, the final cost of a built plant, a tender award, a purchase, an agency figure made from real applications
  (SDE++). A cost an article quotes is taken only with its original named; where the original is open, it is read
  there.
- **Never taken** (named as a cross-check at most): a cost computed with a textbook correlation (Turton/CAPCOST,
  Seider, Towler, Peters, Woods, Guthrie), Aspen's economic analyzer (APEA/ACCE), H2A, a scaling rule or a factor
  method; an announced or planned plant's budget (it is not a cost); a cost escalated by a paywalled index (CEPCI,
  Richardson), which is taken only in its original year and currency; an "experience based guess", unless no other
  value exists, and then labelled so.
- **Quotes used but not printed** do not count (NETL 2023, the sCO₂ cooling study, INL 2024).

**One record per point**, in `validation/data/cost/points/<family>.json`, each with a `source` block like every data
file:

```json
{ "family": "vessel-vertical", "item": "stirred-tank bioreactor, bare vessel (no agitator)",
  "size": { "value": 200, "unit": "m3", "parameter": "volume" }, "dimensions": "15 ft diameter x 40 ft height",
  "material": "304SS", "pressure": "-0.5 to 1 psig", "scope": "purchased",
  "cost": { "value": 356000, "currency": "USD", "year": 2014 }, "country": "US (NREL; not stated per quote)",
  "kind": "vendor or EPC quote",
  "source": { "citation": "Humbird, Davis, McMillan, Biochem. Eng. J. (2017)", "doi": "10.1016/j.bej.2017.08.006",
              "open_copy": "https://www.osti.gov/servlets/purl/1392775", "access": "accepted manuscript on OSTI",
              "tables": "Table 1" },
  "notes": "ACCE's 383,000 beside it is a model output, not used" }
```

`scope` is one of `purchased`, `installed`, `total`, and a record says what is included (agitator, instruments,
foundations). A point with no size or no year is not taken.

**From points to a curve** (as section 3 of DATA_RULES.md does for vapour-pressure sets):

1. Points are converted to one currency and year before fitting:
   - the year by the producer price index **of the point's country**: Eurostat (EU and national series), BLS (US),
     each shipped as a table;
   - the currency by the ECB's annual reference rate of the cost year;
   - the conversion is stored with the point.
2. A family is fitted as ln C = ln a + n ln S only with **at least five points from at least two sources** over a size
   range of at least a factor of 3. Points of different material or pressure are fitted separately, or not pooled.
3. **Pool only where sets agree:** each source's mean deviation from the pooled curve must lie within the pooled
   scatter. Otherwise the fit stops and the sets are listed, as for property sets.
4. The record states the **scatter** (the standard deviation of ln C), the **size range the points cover** and the
   cost year. The range given with a result is this scatter (±2σ in ln C), not a borrowed class.
5. **Outside the points' size range** the curve is continued and the result warns (`COST_OUT_OF_RANGE`); the strict
   range mode refuses.
6. With fewer points than rule 2 asks, the points are shown next to the fallback as **evidence**, not fitted. A point
   that falls within the fallback's 1998 range after escalation is a check of that table, and the result says so.

### 3. Unit-level European costs (DEA, SDE++)

For units that DEA or SDE++ price per MW or per kW, the cost is the source's value × the unit's duty (heater, boiler,
heat pump, MVR compressor). Each cost keeps:

- the source's year (2025 € for DEA; a 2027 investment decision for SDE++);
- the source's range (DEA's lower and upper columns);
- the source's split between equipment and installation;
- the source's note about its own origin.

The size must lie within the source's stated range (DEA's MVR: 5-50 MW). Outside it the cost is refused, or with the
lenient mode continued at the same specific cost with a warning. No scaling exponent is invented.

### 4. The cost index

- **Shipped:** Eurostat `sts_inppd_a` (EU-27 and national series; C28 machinery, C25 fabricated metal, C2511 metal
  structures), BLS PPI (WPU1141, WPU114, a metal-products series chosen in step 1), and ECB exchange rates. All are free
  to reuse with the source named.
- **The index follows the place of the cost.** A Danish 2025 € cost is moved with the Danish or EU-27 series, a US 2014
  $ quote with BLS, then converted at the ECB rate of the target year.
- **What that is worth:**
  - EU-27 C28 rose ×1.249 from 2018 to 2025 (annual averages).
  - BLS WPU114 rose ×1.575 from January 2018 to December 2025 (monthly values, so not the same basis).
  - The two economies' machinery prices moved differently, so using the wrong country's index is itself an error of
    that size.
  - EU-27 series start in 2000, so the 1998 fallback cannot be moved with a European index. It keeps BLS.
- **The user's own index** (CEPCI for a subscriber, a national index) goes in the request or in My data, with its
  source.

### 5. Installed and plant cost, operating cost, economics (unchanged from the first draft, with European options)

- **Installed cost:**
  - DEA's equipment/installation split for energy units;
  - the scope of each real-case point;
  - the 1998 tables' own installed costs for the fallback.
- **Plant cost:** the user's factors. The defaults to choose from are NREL's (Davis et al. 2013) and IEAGHG 2020-07's
  split of direct materials, construction, EPC services and contingency (2018 €, NL). Each default is labelled with its
  plant.
- **Operating cost (E3):** utilities from CHEPTA's duties (steam by IAPWS, cooling water, electricity, fuel) with the
  user's prices. DEA's fixed and variable O&M for energy units. No default prices.
- **Economics (E4):** capital recovery factor, cost of production, NPV, payback (EPA cost manual, chapter 2: formulas
  only).
- **Status and ranges:**
  - `complete`, `partial` or `unavailable`;
  - a missing cost is never zero;
  - a partial total is "at least" and never ranks routes;
  - the comparison guard (same currency, year, place, capacity, boundary);
  - every item shows its kind: `european unit cost`, `real-case curve`, `real-case points`, `1998 fallback`,
    `your value`.

### 6. Interface

```js
CHEPTA.costUnit(block, { sys, place: "NL", year: 2025, currency: "EUR", myData })
// → { purchased, installed, currency, year, place,
//     basis: { kind: "european unit cost" | "real-case curve" | "real-case points" | "1998 fallback" | "your value",
//              source, size, source_year, index: { series, from, to, factor }, fx },
//     range: { low, high, from: "source range" | "scatter of 7 points" } | { unquantified: reason },
//     points: [ ... the real-case points near this size, for display ],
//     status, warnings }
CHEPTA.costFlowsheet(project, result, { place, year, currency, factors, prices, economics })
CHEPTA.run({ capability: "cost_flowsheet", input: { project, cost: { ... } } })
```

**The workbench Cost tab** stays simple:

- one row per unit: size, cost, kind, source year;
- a coverage line;
- for a family with real-case points, a small log-log chart of the points with the unit's size marked, so the user sees
  how much evidence there is;
- the manual (`docs/models/cost.md`) explains the rest.

### 7. Files

| Path | What |
|---|---|
| `validation/data/cost/points/<family>.json` | real-case points, one record each |
| `validation/data/cost/units/dea-process-heat-2026.json`, `.../sde-2026.json` | the unit-level values as printed, with the source's notes |
| `validation/data/cost/loh2002/<family>.json` | the fallback tables (Appendix B) as printed |
| `src/data/cost/indexes.json` | Eurostat, BLS and ECB series, refreshed at release by `validation/python/fetch_cost_indexes.py` |
| `validation/python/fit_costs.py` | the curve fits by the rules of section 2, writing `src/data/cost/curves.json` with scatter and range |
| `validation/python/cost_case_search.py` | the real-case search: OpenAlex and CORE queries, open copies via `open_copy.py`, a candidates file for a person to read (as `fulltext_search.py` does for properties) |
| `src/cost/` | `costUnit`, `costFlowsheet`, economics |

## Engineering basis

- **Sources:**
  - US government sources of the first search (DOE/NETL 2002, EPA cost manual chapter 2, NETL scaling Rev. 4, NREL
    2013, BLS);
  - DEA Technology Data for Industrial Process Heat (2026, CC BY 4.0);
  - PBL SDE++ 2026;
  - IEAGHG 2020-07;
  - Eurostat `sts_inppd_a`; ECB exchange rates;
  - real-case articles as found (first: Humbird et al. 2017).
- **Validation:**
  1. An independent Python recomputation of every conversion (index, exchange rate) and every fit (numpy), within 1e-9.
  2. Every stored value reproduced exactly from its table.
  3. **Leave-one-source-out:** each real-case curve predicts the points of the source left out, and the test states the
     error. This is the honest measure of a curve's accuracy, and it is what the result's range reports.
  4. **Cross-checks, reported but not used as data:**
     - the 1998 fallback, escalated, against real-case points of the same family (NREL's 2014 vessel quotes against the
       vertical-vessel table, with the material difference stated);
     - DEA against SDE++ for electric boilers;
     - IEAGHG's plant totals against the sum of CHEPTA's items for a comparable case.
  5. A person checks each transcribed number against its source (rule 4).

## Effect on existing work

- A new layer, `src/cost/`, above `src/sizing/`. A new data folder, `validation/data/cost/`.
- A new section in DATA_RULES.md for cost data: the real-case rule and the fitting rules.
- Project files gain an optional `cost` section.
- Nothing existing changes.

## Alternatives considered

- **Drop the 1998 tables now:** vessels, columns, exchangers, pumps and compressors would have no cost until enough
  real cases are found. Rejected: P5 asks for a cost or a stated "no open data", and an old, labelled cost beside the
  real-case points is more useful than nothing. It is dropped family by family as real-case curves replace it.
- **Textbook correlations, CEPCI:** paywalled. Copies are reprints.
- **Aspen/APEA outputs printed in open articles and EU deliverables (CEMCAP D4.4):** model outputs of a commercial
  database. Rejected by the real-case rule, as model results are rejected as property data.
- **Plant-level only (cost per tonne of capacity from agency reports):** recent, but it cannot cost CHEPTA's own
  flowsheets item by item. Kept for cross-checks and for the units the agencies price.

## Steps (each a pull request)

| # | Step | Tests | Effort |
|---|---|---|---|
| 1 | Indexes and exchange rates: Eurostat, BLS (the metal series and 1998), ECB; `fetch_cost_indexes.py` | each value against the source's API | 1 session |
| 2 | Unit-level data: DEA process heat (and DEA's power and CCS catalogues, to open) and SDE++ 2026 categories into `validation/data/cost/units/`; `costUnit` for heaters with fuel, boilers, electric boilers, heat pumps, MVR | values as printed; ranges; out of range | 1 session + check |
| 3 | The real-case rule in DATA_RULES.md; `cost_case_search.py`; the first points (Humbird 2017; De Tommaso 2024's built plants once its Supporting Information is read) | record schema; conversions within 1e-9 | 1 session + a person's downloads |
| 4 | The fallback tables (Loh 2002, Appendix B) and `costUnit` for process equipment, with the points shown beside them | every point reproduced; the fallback against real-case points (reported) | 1 session + check |
| 5 | `costFlowsheet`, utilities, economics, the `cost_flowsheet` capability | EPA chapter 2 example; Davis 2013 capital summary; never zero | 1-2 sessions |
| 6 | Workbench Cost tab and `docs/models/cost.md` | UI guide checks | 1 session |
| ongoing | Real-case collection per family, like the VLE data: searches recorded, points added, `fit_costs.py` run when a family reaches five points from two sources | leave-one-source-out | a session per batch of ~20 candidates read |

**Size of the work:**

- Steps 1-6 take about 6-7 sessions plus a person's checks, and make every family costed (European unit cost,
  fallback, or "no open data").
- The real-case collection is open-ended. The pilot's yield was about 4 usable points per 20 candidates (9 readable).
  Five points from two sources for each of about ten process-equipment families means a few hundred candidates, with a
  person downloading the copies publishers refuse to scripts.
- That is a background task over several releases, as the pair data were, not a v0.7 item.

## Risks

- **Real cases come slowly, and the pilot's yield is low.** The fallback stays visible until they arrive, labelled.
- **Agency data are aggregated and sometimes guesses** (DEA's direct-firing note). Each value keeps its source's note,
  and the result shows it.
- **Place:** European unit costs are for Denmark and the Netherlands, and the US points for the US. A cost is shown
  with its place, and a comparison across places needs a location factor, which has no open source found.
- **Licences:**
  - DEA is CC BY 4.0;
  - PBL allows reproduction with attribution;
  - IEAGHG is "all rights reserved", so its numbers are used as cross-checks with citation, not redistributed in bulk;
  - Eurostat and ECB allow reuse with source.

  Recorded per source in `src/data/LICENSES.md` at step 1.
- **Scope creep:** the roadmap's rule holds. No unit or simulation waits for its cost.

## Left for later

- DEA's other catalogues (electricity and district heating, carbon capture, renewable fuels);
- the Swiss BFE and UBA/Fraunhofer process-heat studies;
- the JRC repository;
- searches in Swedish, French and German for Energimyndigheten, ADEME and national agencies;
- location factors;
- alloys, crystallizers, membranes, pipes;
- E5 CO₂ from the utilities.

## Decisions for the maintainer

1. **Real-case rule** (section 2) for cost data, as for measured values: quotes, built plants, tenders, applications
   taken; Aspen, CAPCOST, textbook and H2A outputs never. Recommended: **yes**, written into DATA_RULES.md at step 3.
2. **Curve rule:** at least five points from two sources over a factor of 3 in size; pooling only where sets agree;
   the range from the scatter and the leave-one-source-out test. Recommended: **yes**.
3. **European unit-level sources** (DEA CC BY 4.0, SDE++ with attribution) for energy units, with their year, range and
   notes. Recommended: **yes**.
4. **Loh 2002 as a labelled fallback** only for families with nothing newer (vessels, columns, exchangers, pumps,
   compressors, turbines), dropped family by family as real-case curves arrive. Recommended: **yes** (the alternative
   is no cost for those families in v0.7).
5. **Index by the place of the cost:** Eurostat (EU-27 and national), BLS, ECB rates; the user's own index allowed.
   Recommended: **yes**.
6. **Factors adopted from paywalled sources** (EPA's freight, tax and instrumentation factors; Loh's Tables 2-7): not
   used. Recommended: **not used** (unchanged).
7. **Default prices:** none shipped. Recommended: **none** (unchanged).
8. **Plant-level sources** (IEAGHG, MIDDEN, plant databases): cross-checks only, not item costs. Recommended: **yes**.
9. **Scope for v0.7:** steps 1-6; the real-case collection starts in step 3 and continues as background work after
   0.7. Recommended: **yes**.
10. **Help needed from a person:** downloading the copies publishers refuse to scripts (11 of 20 in the pilot), and
    choosing a few real cases the maintainer knows of (company cases, theses). Recommended: a short list per batch,
    as for articles behind paywalls today.
