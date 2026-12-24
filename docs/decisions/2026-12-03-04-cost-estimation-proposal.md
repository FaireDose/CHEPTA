# 2026-12-03-04: cost estimation from free information (proposal 0032)

Branch `claude/proposal-cost-estimation`, for release 0.7 (P5 Cost, bounded). Task from the coordinator (2026-12-03).

## What was asked

The maintainer (2026-12-03) asked for a cost calculation proposal, and: "I am curious how we get our estimations of
costs with free information online". This is a proposal only: no engine code, no data in `src/data`.

## What was done

- **A recorded search** (`validation/data/searches/2026-12-03-cost-sources.json`), following DATA_RULES.md section 1.
  It covers each equipment family, the cost index, installation and plant factors, prices and accuracy classes. Each
  source was opened in this session, with its licence, its origin (open, or reprinted from a paywalled source) and
  the numbers read. It also lists what could not be reached: nrel.gov (502), NETL's 2021 methodology (connection
  reset), EPA's equipment chapters (403), and BLS's second request (the keyless daily limit).
- **Proposal 0032** (`proposals/0032-cost-estimation.md`):
  - purchased and installed cost from the printed tables of DOE/NETL-2002/1169, interpolated in log-log;
  - escalation by BLS producer price indexes;
  - plant factors from NREL/TP-5100-60223;
  - operating cost from CHEPTA's duties, with the user's prices;
  - economics by EPA chapter 2's formulas;
  - the accuracy statement, the coverage and the "never zero" rule;
  - the interface, the validation plan, five steps.

## What the person must check

- In the search record and the proposal, each number quoted from the opened documents:
  - Loh 2002's Appendix B rows and pages 3, 46 and 51;
  - EPA chapter 2's Table 2.4 and its sentences on the PPI and the five-year limit;
  - Davis 2013's capital summary;
  - the BLS values;
  - Hubbard 2021's Tables 1-4;
  - Merkel 2016's module costs;
  - WaterTAP's crystallizer parameters and references.
- The anomalies flagged in Loh's tables (two horizontal-vessel rows, the 2 MMBtu/h furnace).

## To decide

The seven questions at the end of the proposal, each with a recommendation:

1. Loh 2002 as the open source: yes.
2. Factors that a government document adopts from paywalled sources: not used.
3. Default prices: none.
4. The index: BLS PPI shipped, plus the user's own index.
5. The range: +50/−30 % at 1998, "unquantified" past 10 years of escalation.
6. Interpolate the printed tables rather than fit them.
7. Scope for 0.7: steps 1-4, with the view if time allows.

## Revision of 2026-12-04, after the maintainer's answer

The maintainer (2026-12-03, relayed by the coordinator, verbatim): "for the cost estimation look into european
countries who have potential for cost stuff. then we will look and scan literature with real cases and take some
numbers from there. the 2002 and 1998 are not enough, it's insane".

### What was done

- **European sources searched and opened**, recorded in
  `validation/data/searches/2026-12-04-cost-europe-and-cases.json`:
  - the Danish Energy Agency's Technology Data for Industrial Process Heat (CC BY 4.0, datasheet in 2025 €, January
    2026);
  - PBL's Advies basisbedragen SDE++ 2026 (February 2026; costs from real applications, for example a large electric
    boiler at 407 €/kW);
  - PBL/TNO MIDDEN (Dow Terneuzen, 2022);
  - IEAGHG 2020-07 (3Q2018 €, Netherlands, Class 4);
  - CEMCAP D4.4 (Horizon 2020, CC BY 4.0; equipment costs from Aspen APEA, so not taken);
  - Element Energy for DECC/BIS (2014);
  - Eurostat `sts_inppd_a` (C28, C25, C2511, EU-27);
  - ECB exchange rates.
- **Seen but not opened:** JRC ETRI (403), UBA TEXTE 161/2023 (404), the Swiss BFE study, SINTEF's white paper,
  Energimyndigheten and ADEME (not found in English).
- **What they cover:** recent costs per MW or per plant for energy units (boilers, electric boilers, heat pumps, MVR,
  direct firing) and whole plants. No recent open equipment curves for vessels, columns, exchangers, pumps or
  compressors were found.
- **A pilot scan of real-case costs:** 20 OpenAlex candidates; 9 read; 1 pass (NREL's four bioreactor vessel quotes,
  Humbird et al. 2017, Table 1), 3 partial, 5 fail (model outputs, or quotes used but not printed). 11 copies were
  refused to scripts. `fulltext_search.py` was not used: it searches property gaps of components.
- **The proposal was rewritten:**
  - European unit-level costs for energy units;
  - a real-case rule and point record, with fitting rules modelled on DATA_RULES section 3;
  - indexes by the place of the cost (Eurostat, BLS, ECB);
  - Loh 2002 only as a labelled fallback, dropped family by family;
  - ten decisions;
  - steps 1-6 for v0.7 and the real-case collection as ongoing work.

### What the person must check

- **DEA datasheet:** the MVR, gas/oil boiler and direct-firing values and notes.
- **SDE++ 2026:** Table 13.4.
- **IEAGHG 2020-07:** the price basis and the accuracy sentence.
- **CEMCAP D4.4:** sections 3 and 8.
- **Eurostat and ECB:** the values.
- **Humbird et al. 2017:** Table 1.
- **The pilot:**
  - De Tommaso et al. 2024's database description;
  - the 2025 gasification CHP article's quote sentence;
  - the NETL 2023, sCO₂ cooling and INL 2024 passages.

## The maintainer's answers, 2026-12-04

Verbatim (relayed by the coordinator): "ok to all except 2, you don't need to make important curves for these
estimates. maybe some are from different materials and will have many outliers. i say we judge after we have the data
and we see what we have".

- **Accepted as recommended:** decisions 1 and 3-10. These are the real-case rule; DEA and SDE++ unit costs for energy
  units; Loh 2002 as a labelled fallback only; indexes by the place of the cost (Eurostat, BLS, ECB); no factors
  adopted from paywalled sources; no default prices; plant-level sources as cross-checks only; steps 1-6 for v0.7 with
  the real-case collection as background work; and a person's help with downloads and known cases.
- **Not accepted, deferred:** decision 2, the curve rule. No curve rule is fixed now. Real-case points are collected
  and stored as records (material, pressure, scope, currency, year, place, source). Until the maintainer decides how to
  use them (curves, pooling, outliers by material), once the data are in, a point is shown as a point.
- **Proposal 0032:** Accepted, except decision 2 (deferred).
