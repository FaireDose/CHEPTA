# 0032: Cost estimation from free information: equipment, plant and operating cost, with their year and range

- **Status:** Draft
- **Author(s):** worker Z (Claude Code), for the maintainer's question of 2026-12-03
- **Discussion:** the pull request of this file
- **Roadmap item:** Cost engineering track E2, E3, E4, E6; release plan **P5 Cost, bounded** (v0.7); workstream W4 of
  [proposal 0015](0015-separation-units.md), Part II; the rules in "Cost work must not stall the program"
  ([ROADMAP.md](../ROADMAP.md))

> The maintainer (2026-12-03): a cost calculation proposal, and "I am curious how we get our estimations of costs with
> free information online".

## The short answer: how CHEPTA can estimate costs from free information

Equipment prices are not published openly the way physical properties are. Vendors quote privately, and the cost
correlations in the textbooks (Turton, Seider, Towler and Sinnott, Peters and Timmerhaus, Woods) and the main cost
index (CEPCI) are paywalled. Many websites, lecture notes and open-source libraries copy those tables, but a copy does
not make them open (AGENTS.md rule 1).

What is free and legal comes mostly from **US government reports**. A government laboratory ran a commercial cost
program, or collected vendor quotes, and printed the results. Those printed numbers are public:

1. **Equipment prices:** DOE/NETL's *Process Equipment Cost Estimation* (Loh, Lyons and White, 2002) prints the
   purchased **and** installed cost of 31 equipment types against their size. These are tables, not only charts, and
   they cover vessels, columns, exchangers, furnaces, pumps, compressors, turbines and evaporators. Its weakness is
   its date: first-quarter 1998 dollars, carbon steel.
2. **Moving a 1998 price to today:** the US Bureau of Labor Statistics publishes producer price indexes (PPIs) for
   machinery and metal products, free, monthly and public domain. EPA's cost manual names the PPI as "the most relevant
   price index for private cost estimation".
3. **From equipment to plant:** installed-to-purchased ratios come from the same DOE tables. Plant-level factors
   (site, indirect costs, contingency, working capital) come from NREL's public design reports.
4. **Running cost:** the steam, cooling water, electricity and fuel amounts come from CHEPTA's own duties and powers
   (steam by IAPWS). Prices and wages are the user's inputs. Public sources for them (EIA energy prices, BLS wages) are
   named but not built in.

**Honest consequence:** a cost from free information is an **order-of-magnitude** estimate. The 1998 tables claim
+50 %/−30 % for such estimates at their own date. Both the DOE report and EPA say an index carried over more than 5-10
years is good for an order of magnitude at best. CHEPTA will say exactly that on every result. It will be better when
the user brings their own quote or cost curve (My data, [proposal 0012](0012-user-data.md)), and the interface makes
that the natural next step.

The search behind this answer is recorded in
[validation/data/searches/2026-12-03-cost-sources.json](../validation/data/searches/2026-12-03-cost-sources.json):
what was opened, what each source contains and where it comes from, what is only reprinted, and what could not be
reached.

## Problem

CHEPTA sizes flash drums, decanters and tray columns, and computes the exchangers' areas and the pumps' and
compressors' powers. It gives no cost (E2), no operating cost (E3) and no economics (E4). CHEPTA-Lab's route comparison
(G4) and the v0.7 gate (P5: "every unit sized in E1 has a cost or a stated 'no open data'; a flowsheet shows its cost
of production with the accuracy range") wait for it.

The difficulty is not the arithmetic. It is the source rule: most cost data that engineers use are paywalled, and
most free copies on the web are reprints of paywalled tables. Students, designers and CHEPTA-Lab's agents need a cost
that says where it comes from, how old it is and how far to trust it, and that never turns a missing price into zero.

## Proposal

### 1. The search, and what it found (coverage)

The search followed DATA_RULES.md section 1. Every source was opened in this session; its licence and origin are in
the search record.

**Reprinted, not open** (the rule for open libraries applied to cost):

- Loh 2002's Tables 2-7: its installation factors are cited to an AACE practice of 1990 and its alloy factors to Perry's
  Handbook;
- the CEPCI, Marshall & Swift, ENR and Nelson-Farrar values that the same report prints;
- WaterTAP's crystallizer cost, from Woods (Wiley 2007);
- textbook correlations wherever they are reprinted.

**Open**: numbers that the free document produced itself. Examples are Loh's own ICARUS runs (Appendix B), and the
plant factors and vendor quotes of NREL's design reports.

| Equipment family (CHEPTA block) | Source | Size range | Basis | Accuracy stated |
|---|---|---|---|---|
| Vertical vessel: flash drum, CSTR shell (`flash`, reactors) | Loh 2002, App. B | 100-5,000 gal | 1998 Q1 USD; A515 CS; 15 and 150 psig | +50/−30 % (order of magnitude), at its date |
| Horizontal vessel: drum, decanter (`flash` 3-phase, `decanter`) | Loh 2002 | 100-100,000 gal | as above; two rows likely misprinted | same |
| Tray column, shell with valve or sieve trays (`column`) | Loh 2002 | D 5-20 ft, 2-60 trays | CS; 15 and 150 psig | same |
| Packed column shell; packing per ft³ | Loh 2002; Table 1 (no source named) | D 1-3.5 ft | CS | same |
| Shell-and-tube exchanger (`heater`, `heatExchanger`, condenser, reboiler) | Loh 2002 | 100-70,000 ft² | BES/BEM, CS, 150 psig | same |
| Air cooler, spiral plate | Loh 2002 | as printed | CS | same |
| Plate, double-pipe exchangers | **no open data** | – | – | – |
| Fired heater / furnace (`heater` with fuel) | Loh 2002 | 2-500 MMBtu/h | CS | same |
| Pumps, with motor (`pump`) | Loh 2002 | centrifugal 100-10,000 gpm; inline, rotary, reciprocating, vacuum | CS | same |
| Compressors, fans, blowers (`compressor`) | Loh 2002 | reciprocating 250-60,000 acfm; centrifugal 500-200,000 acfm | with motor | same |
| Drivers: steam turbine, gas turbine (`turbine`, expander) | Loh 2002 | 10-30,000 hp; 1,000-370,000 hp | – | same |
| Electric motor alone | **no open data** (included in Loh's pump and compressor packages) | – | – | – |
| Reactors as such (CSTR, plug flow, fixed bed) | **no open data**; a CSTR as vessel + agitator (Loh, 2-100 hp), stated as a stand-in | – | – | partial |
| Evaporator (`evaporator`) | Loh 2002 | vertical tube 100-6,000 ft²; horizontal 100-10,000 ft² | CS | same |
| Crystallizer (`crystallizer`) | **no open data** (WaterTAP's reprints Woods 2007) | – | – | – |
| Membrane (`membrane`, area) | **no open correlation**; one manufacturer's module costs in a DOE report (Merkel 2016: about $500/m² before, $200/m² after the project, Polaris CO₂ modules) for a user to enter with that context | – | – | – |
| Pipe (`pipe`, cost per length) | **no open data** found; EPA's ductwork chapter not reached | – | – | – |
| Storage tank, cooling tower, package boiler | Loh 2002 | as printed | CS | same |
| Dryers, centrifuges, filters, crushers, mills (solids, later) | Loh 2002 | as printed | CS | same |
| **Material factors** (stainless, alloys) | **reprinted, not open** (Loh Table 7 from Perry's) | – | carbon steel only, or the user's factor | – |
| **Pressure** | open for vessels and columns only (Loh's 15 and 150 psig tables) | – | – | – |

**Searched but not reached** (for a person to download; listed in the record): NREL/TP-5100-47764 (Humbird et al.
2011, the itemised installation factors; nrel.gov refused the connection), NETL's 2021 cost methodology (connection
reset), EPA's equipment chapters (403 to scripts).

### 2. How a purchased cost is computed (E2)

- **Table, not fit.** Each family's printed points are stored as they are (`src/data/cost/loh2002.json`, from
  `validation/data/cost/loh2002/*.json`). Between points the cost is **interpolated linearly in ln C against ln S**.
  No exponent is fitted, so the 48-inch shell step of the exchanger table and the multiple-shell slope above it are
  kept. The interpolation is reproducible and no number is added. The local exponents read from the tables show why a
  single "0.6 rule" would mislead: exchanger 0.20 (100-1,000 ft²), 0.78 (1,000-10,000), 0.98 (10,000-70,000); vertical
  vessel 0.30; centrifugal pump 0.41 and 0.77; evaporator 0.55; furnace 0.69; four-stage centrifugal compressor 0.46.
- **Outside the table: calculate and warn**, as for property records (decision 2026-11-13-03). The cost is continued
  with the end segment's slope. The result carries `COST_OUT_OF_RANGE`, naming the table, its range and the factor
  outside it. The strict range mode refuses.
- **The size parameter comes from sizing (E1)**: a drum's volume, a column's diameter and tray count, an exchanger's
  area, a pump's volumetric flow, a compressor's actual inlet flow and stages, a furnace's duty, a turbine's power.
  A block whose size is not computed yet (a packed column's height, a reactor's volume where not given) is
  `unavailable`, with the reason.
- **Pressure:** for vessels and columns, the 15 or 150 psig table is chosen from the design pressure. Above 150 psig the
  150 psig table is used with a warning that the pressure is outside the source.
- **Material:** carbon steel only, with the user's factor if given (`material_factor`, with source and year), else the
  warning "carbon steel; no open material factor".
- **Misprints:** the two horizontal-vessel rows and the 2 MMBtu/h furnace row are kept as printed but not used. The
  data file says why, so a reviewer can check them.

### 3. The cost index: what CHEPTA ships, and how a user supplies their own

- **Shipped:** the BLS producer price indexes, US public domain, stored as annual averages in
  `src/data/cost/indexes.json` and refreshed by a script at each release (`validation/python/fetch_ppi.py`, BLS public
  API). One series is assigned to each family. Machinery (pumps, compressors, fans, turbines, agitators) uses
  **WPU1141** "Pumps, compressors, and equipment" or **WPU114** "General purpose machinery and equipment". Vessels,
  columns, exchangers, furnaces and tanks use a fabricated-metal series chosen in step 1 (the fabricated plate work,
  heat exchanger and tank series were not reached today because of the keyless API limit).
- **What it costs in accuracy:**
  - The CEPCI is a subscription, so no comparison with it could be made in this search. The CEPCI combines PPIs and
    labour. A single PPI tracks the equipment price, not the plant's installation labour.
  - Measured today: from January 2018 to December 2025, WPU114 rose ×1.575 and WPU1141 ×1.583 (0.5 % apart). Two
    related machinery series agree closely, which says nothing yet about the gap to a plant index.
  - The bigger loss is the time span. Loh 2002 says indexes give "at best, 10% accuracy ... for periods up to 5 years"
    and are "suitable only for order of magnitude estimates" over 10 years. EPA (2017) says escalation over five years
    "is typically not considered appropriate".
  - For raw-material prices, Hubbard (2021) found PPI-escalated prices 11-69 % from the reported ones over about 15
    years.
- **Shown on every cost:** the index used, its two values and their months, and the factor.
- **The user's own index:** `index: { name, source, values: { "1998": v1, "2025": v2 } }` in the request, or a table
  in My data (proposal 0012) with its source. A CEPCI subscriber enters CEPCI there. Any shipped or user index can be
  chosen per family.

### 4. Installed and plant cost (E2, E4)

- **Installed cost per item:** Loh's own installed cost for the same table point (ICARUS's materials and labour for
  setting, foundations, steel, instruments, electrical, piping, insulation and paint), interpolated the same way. This
  is open and specific to size: it falls from 3.7 to 1.7 times the purchased cost for exchangers from 100 to
  70,000 ft², and from 6.7 to 2.8 for pumps from 100 to 10,000 gpm. Loh's worked example (a 5,000 ft² exchanger) gives
  2.28 (ICARUS) where its reprinted AACE factors give 2.42.
- **Plant cost (fixed capital):** the user's factors, with **sourced defaults from NREL's design report** (Davis et
  al. 2013, 2011 dollars, one biorefinery), each labelled as such:
  - warehouse 4.0 %, site development 9.0 % and additional piping 4.5 % of inside-battery-limits cost;
  - prorateable expenses 10 %, field expenses 10 %, home office and construction fee 20 %, contingency 10 % and other
    costs 10 % of total direct cost;
  - working capital 5 % of fixed capital.

  The same report's Lang factor (3.2) is shown as a cross-check, not used.
- **Not used without the maintainer's decision:** EPA's freight, sales tax and instrumentation factors (Table 2.4) and
  its labour rules. They are open in a US government manual, but cited to a 1980 *Chemical Engineering* article by its
  own EPA author (decision 2).

### 5. Operating cost (E3)

| Item | From CHEPTA | Price |
|---|---|---|
| Steam | a heater's or reboiler's duty / (h_vapour − h_condensate) at the user's steam level, by IAPWS-IF97 | user, per t |
| Cooling water | duty / (c_p ΔT) with the user's supply and return temperatures, by IAPWS | user, per m³ |
| Electricity | pump and compressor shaft power / motor efficiency (user, no default) | user, per kWh |
| Fuel | furnace duty / furnace efficiency (user) | user, per GJ |
| Refrigeration | no default (no open source opened) | user |
| Raw materials, products, wastes | the flowsheet's feed and product flows | user, per kg (optional PPI escalation with Hubbard's caveat) |
| Labour | operators per shift × shifts × hours (user) | user wage |
| Maintenance, overheads, insurance | user percentages; none shipped | – |

**Prices: none shipped** (recommended, decision 3). Prices depend on place and month more than anything else. A
built-in default would be wrong for most users and would look authoritative. The cost view names where public prices
are, so the user enters a number they chose, with its source and year: EIA's Electric Power Monthly and natural-gas
prices for the US, and BLS wages for chemical plant operators (51-8091).

### 6. Economics (E4)

These need no data, only formulas, as in EPA's cost manual, chapter 2:

- annual capital charge by the capital recovery factor, i/(1 − (1 + i)^−n);
- cost of production per kg of the chosen product, (annual capital charge + operating cost − by-product credits) /
  annual production;
- net present value of the user's cash flows (price, tax rate, depreciation years);
- simple payback.

A sensitivity on the main assumptions uses proposal 0023's tables when they exist.

### 7. Accuracy, completeness, missing costs

- **Class.** Every result states its estimate class in words an open source uses. EPA's "study" estimate is ±30 %,
  "consistent with ... Class 4" of AACE. Loh's "order of magnitude" is +50 %/−30 %. AACE's own class table (RP
  18R-97) is not open and is not quoted.
- **Range.** A cost from Loh's tables states **+50 %/−30 % at 1998 Q1**. When it is moved more than 10 years by an
  index, the range is reported as **unquantified**, with the reason (Loh 2002, page 46; EPA 2017). No widened range is
  invented. A cost from the user's own quote states the range they give, or none.
- **Status** (the roadmap's three words):
  - `complete within its declared scope`;
  - `partial`, with the list of what it leaves out (`excluded: [{block, reason}]`);
  - `unavailable`.

  **A missing cost is missing, never zero**: a partial total is shown as "at least", it is never used to rank routes,
  and a missing cost is a warning, never a refusal.
- **Comparison guard.** Two flowsheets are compared only with the same currency, index year, location label, capacity
  and boundary. Otherwise the comparison says why it is not made.
- **My data** (proposal 0012): a user cost curve (points or C = a·S^n with its range), a single quote (price, size,
  date, supplier or "quote"), a material factor or an index table. Each has its source, year and currency. It replaces
  the open table for that family or block, and the result names it.

### 8. Interface

```js
CHEPTA.costUnit(block, { sys, family, pressure_kPa, index, material_factor, myData })
// → { purchased: { value, currency: "USD", year: 2025, basis: { table: "loh2002/vertical-vessel-15psig",
//      size: { key: "volume_gal", value: 1840 }, base_year: "1998Q1", base_value } },
//    installed: { value, ratio },
//    index: { name: "BLS PPI WPU1141", from: { period: "1998", value }, to: { period: "2025", value }, factor },
//    range: { low: -0.30, high: 0.50, at: "1998Q1" } | { unquantified: "escalated 27 years; Loh 2002 p. 46" },
//    class: "order of magnitude", status: "complete" | "partial" | "unavailable",
//    source: ["loh2002", "bls-ppi"], warnings: [...] }
CHEPTA.costFlowsheet(project, result, { index, factors, prices, economics })
// → { capital: { items: [...], purchased, installed, fixed, working, total, coverage: { costed, excluded } },
//     operating: { utilities: [...], raw: [...], labour, total_per_year },
//     economics: { annual_capital, cost_of_production, npv, payback }, status, class, range, warnings }
CHEPTA.run({ capability: "cost_flowsheet", input: { project, cost: { ... } } })   // command line and MCP server
```

**The workbench (simple):**

- A **Cost** tab beside the Flowsheet's results: one table per block with its size, purchased cost, installed cost
  and source, and a coverage line ("12 of 14 units costed; missing: crystallizer, membrane").
- An operating-cost table (utility, amount, price, cost per year), with empty prices shown as "enter a price", not 0.
- One headline: the cost of production, its class and range or "unquantified", currency and year.
- Each number links to its table and index row. The manual page (`docs/models/cost.md`, written in step 5)
  explains the method and the sources. No long text in the view.

### 9. Files

| Path | What |
|---|---|
| `validation/data/cost/loh2002/<family>.json` | Appendix B transcribed as printed, with page numbers, units as printed, misprints flagged |
| `src/data/cost/loh2002.json`, `src/data/cost/indexes.json`, `src/data/cost/factors.json` | engine data (SI internally: m³, m², W, m³/s; the printed units kept for display) |
| `src/cost/` | `costUnit`, `costFlowsheet`, `economics` (a new layer above `src/sizing/`, per proposal 0015 contract 4) |
| `validation/python/reference_cost.py` → `validation/fixtures/cost.json` | the independent recomputation |
| `docs/models/cost.md` | the manual page |

## Engineering basis

- **Sources (open):**
  - Loh, Lyons and White, DOE/NETL-2002/1169 (2002), doi:10.2172/797810, Appendix B (pages 52-73), with the
    assessment on page 3 and the index limits on page 46;
  - EPA Air Pollution Control Cost Manual, 7th edition, Section 1, Chapter 2 (2017): the study estimate, the PPI, the
    five-year limit, the capital recovery factor;
  - NETL QGESS Capital Cost Scaling Methodology Rev. 4 (2019): the scaling rule and its limits;
  - Davis et al., NREL/TP-5100-60223 (2013): plant factors;
  - BLS PPI;
  - Hubbard (2021, ASEE): PPI escalation of chemical prices;
  - IAPWS-IF97 (already in CHEPTA): steam.
- **Validation:**
  1. **Independent recomputation:** `reference_cost.py` reads the transcribed tables and interpolates in numpy (log10,
     where the engine uses ln), with the index and the plant factors. The test matches the engine within 1e-9.
  2. **Checked numbers:** every Appendix B point is reproduced exactly at its own size. A person checks each
     transcribed table against the PDF (rule 4).
  3. **Published worked examples:**
     - Loh's Appendix A: the 5,000 ft² exchanger's ICARUS purchased $62,100 and installed $141,800 from the tables;
       the reprinted-factor arithmetic ($150,245) only as a check of arithmetic if decision 2 allows;
     - Davis 2013's capital summary: total direct cost $345.7 M → FCI $553.2 M → TCI $582.7 M with its factors, to
       the printed rounding;
     - EPA chapter 2's example cost estimate for the capital recovery factor and the annual cost.
  4. **End to end:** W7's column case B1 (ethanol + water) and a flash-drum plant costed. Coverage, `partial` with a
     crystallizer, and the "never zero" rule are tested.
- **What is not validated, and says so:** any cost against a real price today. No open data allows that check.

## Effect on existing work

- A new layer, `src/cost/`, above `src/sizing/`. Nothing in the engine below changes.
- Project files gain an optional `cost` section (the next format number, with the upgrade).
- Blocks without a size stay without a cost, marked `unavailable`.
- CHEPTA-Lab's shared study record gets `cost coverage` as the roadmap already says.
- No data or tests change.

## Alternatives considered

- **Textbook correlations (Turton's CAPCOST tables and others):** the usual choice, but paywalled. Free copies are
  reprints. Not allowed by rule 1.
- **Fitting C = a·S^n to Loh's tables:** smoother, but it adds parameters that are not in the source and hides the
  steps (the exchanger's shell limit). Interpolating the printed points is what the source supports.
- **Shipping CEPCI values:** subscription. The user may enter them.
- **Default prices (electricity, steam, wages):** convenient, but place- and month-specific and quickly wrong. Rejected
  for now (decision 3).
- **No cost until open data are better:** the roadmap asks for a bounded start. An order-of-magnitude cost with its
  source is useful for comparing options and is honest about itself.

## Steps (each a pull request)

| # | Step | Tests | Effort |
|---|---|---|---|
| 1 | Data: transcribe Loh's Appendix B (vessels, columns, exchangers, furnace, pumps, compressors, turbines, evaporators, agitator, tanks) into `validation/data/cost/loh2002/`; fetch the BLS series (with a free key or by a person) and choose the metal-products series; `src/data/LICENSES.md` and `sources.json` entries; a person checks the transcription | every point reproduced; the index file against the API's values | 1 session + the person's check |
| 2 | Engine: `costUnit` (purchased, installed, index, pressure, range, status, warnings) on the sized blocks; `reference_cost.py` | 1e-9 against Python; Loh's worked example; out of range | 1 session |
| 3 | Plant and operating cost: `costFlowsheet` with factors, utilities (IAPWS), user prices, coverage; My data cost entries (proposal 0012) | Davis 2013 capital summary; utilities against IAPWS by hand; never zero | 1-2 sessions |
| 4 | Economics (E4): capital recovery, cost of production, NPV, payback; the `cost_flowsheet` capability for the command line and MCP server | EPA chapter 2's example | 1 session |
| 5 | Workbench Cost tab (E6) and `docs/models/cost.md`; visual check (W10) | the UI guide's checks | 1 session |

Total about 5-6 agent sessions plus the person's checks. Steps 1-2 alone meet P5's "every sized unit has a cost or a
stated 'no open data'".

## Risks

- **Age of the main source (1998):** the biggest limit. It is stated on every result as "range unquantified". A newer
  open tabulation would replace it (step 1 searches again for NREL's and NETL's newer item lists).
- **A 1998 table and a 2025 index:** the index basket changes over 27 years. The factor is shown; the user can
  substitute.
- **Transcription errors:** the person's check, and the misprints flagged.
- **US-only basis:** location factors have no open source found. The result says "US Gulf Coast-type basis not stated
  by the source; location not adjusted".
- **Scope creep:** the roadmap's rule holds. No unit or simulation waits for its cost.

## Left for later

- material factors (an open source, or user factors only);
- reactor- and crystallizer-specific costs;
- membranes and pipes;
- location factors;
- NREL's itemised quote lists as reference points;
- EPA's equipment chapters (packed towers, adsorbers) once a person downloads them;
- currencies other than USD (the user's own exchange rate with its date);
- E5 CO₂ from the utilities (it uses E3's amounts).

## Decisions for the maintainer

1. **Loh 2002 as the open equipment source:** numbers from a commercial program (ICARUS) that a DOE report printed.
   Recommended: **yes**; the rule says "unless the same numbers are open", and they are.
2. **Numbers that a US government manual or report adopts from a paywalled source:** EPA's freight, tax and
   instrumentation factors and labour rules (cited to Vatavuk and Neveril, 1980), and Loh's Tables 2-7 (AACE 1990,
   Perry's). Recommended: **not used** (reprinted, as for open libraries). Loh's own installed costs replace them.
3. **Default prices:** recommended **none shipped**; the view names the public sources (EIA, BLS) for the user's own.
4. **The cost index:** recommended **BLS PPI shipped**, one series per family, refreshed at release; the user's own
   index (CEPCI if they have it) in the request or in My data.
5. **The range of escalated costs:** recommended **+50 %/−30 % at the source's date, "unquantified" once moved more
   than 10 years**, with the reason. Never an invented wider band.
6. **Interpolation, not fitting**, of the printed tables. Recommended: **yes**.
7. **Scope for v0.7:** recommended steps 1-4, with step 5 (the view) if time allows. Crystallizer, membrane, pipe and
   alloys stay "no open data / your value" until a source is found.
