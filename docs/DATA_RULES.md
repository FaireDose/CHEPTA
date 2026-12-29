# Rules for adding thermodynamic data

How CHEPTA takes, fits, checks and records thermodynamic data. Read this before adding or changing a component, a
property record or a pair, whether you are a person or an AI assistant. It gathers in one place what
[AGENTS.md](../AGENTS.md), the standing rules of [DECISIONS.md](DECISIONS.md), the proposals and the scripts in
`validation/python/` apply. Where this page and a script differ, the script is what runs: fix the page or the script
in the same pull request, and record the decision in [decisions/](decisions/).

**The method for a fit, a refit or a rejection** (which observations are fitted and which test it, applicability, the
effect in engineering units, naming the exact missing measurement) is the skill
[fitting-model-parameters](../ai/skills/fitting-model-parameters/SKILL.md). This page stays the authority.

## 1. Where numbers may come from

Only from sources anyone can read for free and legally, so that every reviewer can check them. In this order
(AGENTS.md rule 1), and say which one was used:

1. official standards with published equations (IAPWS for water);
2. CoolProp (open source; reference equations of state from the cited literature);
3. the NIST Chemistry WebBook;
4. open databanks and libraries: **ChemSep** (Artistic License 2.0), thermo, chemicals. A table copied from a handbook
   or a commercial databank is not open just because an open library ships it;
5. the NIST TRC ThermoML Archive (its data are open even where the article is paywalled), open-access articles, open
   repositories, and the supplementary information of a paywalled article where the publisher makes it free to read
   (kind "free supplement"; Lomba et al. 2011): its numbers are used, but not the article's own (its stated
   uncertainties, for example);
6. free books (public domain or openly licensed);
7. supplier data, as a last resort, for single constants only (below, "Supplier data").

What to take from where (the maintainer, 2026-10-14): take a number from the source that has it, and do not take a
number that then has to be compared with another source.

| Data | Where from |
|---|---|
| Pure-component properties (constants, vapour pressure, density, heat capacity, enthalpy of vaporization, transport properties, UNIQUAC r and q) | ChemSep when it has them, **taken as they are**: its equations are known and its authors maintain them, so a ChemSep record is not compared with measured data or refitted. The ThermoML Archive and open articles only for what ChemSep and the sources before it do not have. |
| Mixture data (VLE, azeotropes, excess enthalpies, liquid-liquid data) | The ThermoML Archive and open-access articles, **directly**. |
| Components in neither CoolProp nor ChemSep | Measured data only (section 3). |

Never:

- numbers from memory, or from a source not opened in the same session (AGENTS.md rule 2);
- paywalled articles or commercial databanks (DDB, DIPPR, DECHEMA) unless the same numbers are open. A paywalled
  article may be read to understand a method, but it is not cited and its numbers are not used;
- supplier catalogues and data sheets as measurements: they are never fitted, and they are used only as "Supplier
  data" below, with the tier `supplier`;
- estimated values presented as data. Group-contribution estimates (Joback, UNIFAC) are not used for constants;
  Modified UNIFAC 2.0 is used only as a model, with the tier "predicted" (section 7). Where a property has no open
  measured value at all, an open group-contribution method may predict it, labelled tier "predicted" with its method
  and accuracy (section 10); it is never mixed with measured values.

<a id="search-order"></a>**How to search for a missing number.** When CHEPTA lacks a property of a component, CHEPTA's data
file `src/data/components.json` holds a **"no open data" note** in its place: what is missing, and the list of places
already searched (`searched`). The latest `docs/missing-properties/MISSING_PROPERTIES_<date>.md` (section 12) collects all the notes.
To fill one, do these steps in order and stop when the number is found:

1. **Read the note and the latest missing-properties file**, so the same places are not searched again. Start where
   the last search stopped, and with what a person was asked to download.
2. **The databases**: CoolProp, the NIST WebBook, ChemSep and the ThermoML Archive. `gap_report.py` asks them all for a
   component (`--new ID:CAS` for a chemical CHEPTA does not have yet).
3. **The full texts of open articles**: `fulltext_search.py` (section 13) lists the articles where the component and
   the property are named together, with the passage. Read each passage, and take a value only as "Measured values in
   articles" below says.
4. **A free copy of every useful article that is behind a paywall**, and of the original measurement an open article
   names: `open_copy.py --all` (section 13). Where a server refuses scripts, ask the person to download the file.
   **And its supplement**: the supplementary information of a paywalled article is often free, and often holds the
   measured tables (the maintainer, 2026-10-27): `open_copy.py --supplements` finds it for ACS and Elsevier articles,
   and gives the article page for the others.
5. **Beyond the indexes**: a web search, the free NIST reprints of J. Phys. Chem. Ref. Data, open theses, free books.
6. **Supplier data**, only for a single constant (a melting point, a boiling point, a density at one temperature),
   below.
7. **Nothing found**: the note stays "no open data". Add what was searched, the articles that have the number but no
   free copy (with their DOI, so a person can try to get them), and the indexes that could not be used.

Write down every step, found or not: in the note's `searched` list, and for step 3 in the search record
`validation/data/searches/<date>-fulltext.json`, which `missing_properties.py` shows next to each gap. (The scripts call
the note a "marker": `vapourPressure_missing`, `critical`, and `available: false` on a property.)

<a id="modelling-papers"></a>**Measured values in articles, modelling and simulation papers included** (the maintainer, 2026-10-22: "in the
articles where you see simulations they have some data and cited sources for comparison? use those"). An article that
fits a model (an equation of state, PC-SAFT, COSMO-RS) or runs a simulation often prints the measured values it
compares with. An open article counts as the open copy of the measured values it prints:

- its own measurements (Baird et al. 2019 measured levoglucosenone's vapour pressure for a PC-SAFT paper);
- an open thesis counts as an open article (kind "open thesis"): its own measurements, and the values it quotes with
  the measuring article named (Buchholz 2018, the lactide melt; Andreeva 2021, levoglucosenone's enthalpy of
  formation, measured in the same group's article; 2026-10-27);
- values it quotes with the measuring article named: the open article is cited, together with that original. Where
  the original is open, its numbers are checked there and it is the source;
- not values it quotes from a commercial databank or a handbook (DIPPR, Yaws, CRC, DDB): they stay that source's, as
  for open libraries (source 4);
- not its model's or simulation's results, nor its fitted parameters, even when they carry the name of a physical
  quantity: a model's association energy is not a measured enthalpy (2026-10-22: the dimerization parameters of the
  NRHB model, Tsivintzelis et al. 2017). They may be named as a cross-check (Wasik et al. 2025: Monte Carlo
  dimerization enthalpies of formic acid against the fitted -63.2 kJ/mol), never as data.

<a id="free-copies"></a>**Free copies** (the maintainer, 2026-10-15; proposal 0014, step 1). A paywalled article may have a
legal free copy: the publisher's open-access version, or an accepted or submitted manuscript in a repository. Look it
up with `python validation/python/open_copy.py DOI ... --cache DIR --all`, which asks Unpaywall, OpenAlex and CORE for
every copy (in a batch, `gap_report.py --open-copies`, Unpaywall only). Such a copy is open: cite the published
article, the link to the copy and its version, and check the numbers in that copy. A preprint or a manuscript is a
source of the kind "free copy" (`src/data/sources.json`), and the record says when it was not peer reviewed (Nikitin
et al. 2023 and Bogatishcheva et al. 2026, read on SSRN; 2026-10-22). `--fetch DIR` downloads the first
copy that really is a PDF: a server may answer "200 OK" with an HTML page (a login, a robot check), which is never
kept as the article. Where a repository serves its PDFs to browsers only, the script prints the link, for a person to
download (the maintainer, 2026-10-22: "if you want to stop and ask me to download something let me know"). The
indexes do not know every copy (the free NIST reprints of J. Phys. Chem. Ref. Data are in none of them), so "no copy
found" is not "no open data" by itself.

<a id="supplier-data-last-resort"></a>**Supplier data, last resort** (the maintainer, 2026-10-22: "if nothing found in open literature than check
these websites and if they are similar within a small range take from there and note that it is an average for the
values from few places"). Chemical suppliers (Merck/Sigma-Aldrich, TCI, Thermo Fisher/Alfa Aesar and the like) print
a few constants on their product pages and specification sheets, free to read. They may make a record only when:

- the full open search (steps 1-5 of "How to search for a missing number") found no measured value of that
  constant, and the record lists what was searched;
- the constant is a single number: a melting point, a normal boiling point (or a boiling point at a stated
  pressure), or a density at a stated temperature. Never a temperature curve, an enthalpy, a heat capacity, a
  dimerization constant or a mixture property, and never fitted into a correlation;
- the values come from **at least three suppliers**, for products of **at least 98 % assay** (analytical, reagent or
  "for synthesis" grade), and agree **within 2 K** (temperatures) or **1 %** (densities). A printed range (165-168
  degC) counts as its midpoint, with half its width as that supplier's spread;
- the record is their **mean**, with the spread of the values as its uncertainty, tier `supplier`, and says so: "an
  average of the values printed by N suppliers, not a measurement". Each value is cited with the supplier, the
  product number, its grade and assay, the page's address and the date it was read. A value marked "decomposes",
  "sublimes" or "lit." (copied from the literature) is noted as such;
- suppliers often print the same handbook value, so their agreement is not three measurements: a measured value
  found later replaces the supplier record, and a supplier record is never mixed with measured values.

If the values disagree by more than the limits, or fewer than three suppliers print the constant, the property stays
"no open data", with the supplier values listed in its note.

**New chemicals** (AGENTS.md rule 8; the maintainer, 2026-10-21): a chemical met in a task that CHEPTA does not have
is proposed for addition, with the properties the task needs, never replaced silently. `gap_report.py --new ID:CAS`
shows what each open source has; the person decides; it is then added by the path below. A stand-in used until then
(neopentane counted as isopentane in the natural gases of the phase-envelope examples, until it was added on
2026-10-21) is stated in the data file and wherever it is shown.

## 2. Which path a component takes

| The component is | Script | Records from |
|---|---|---|
| a CoolProp fluid | `fit_properties.py` | CoolProp, then the WebBook, then ChemSep (the chain of proposal 0002) |
| in the ChemSep databank | `fit_properties.py` | ChemSep, taken as it is |
| in neither | `measured_components.py` | measured data only: ThermoML Archive, WebBook, open-access articles |

A component's identity (formula, structure, CAS) comes from the `chemicals` library. Where that library files the
compound under another CAS number or stereo form (D-xylose as dl-xylose; cis,cis-muconic acid without its double-bond
geometry), it comes from PubChem instead, stored in `validation/data/pure/identity/` (`pubchem.py`); the data scripts
read it through `pubchem.chemical()`. A sugar is described in its open-chain form, for groups and for matching the
ThermoML Archive's compounds, as glucose and fructose are.

## 3. Records fitted to measured data (`measured_components.py`)

**Targets.** A record must meet the values it is fitted to within 1 % (vapour pressure, liquid density, heat
capacity, enthalpy of vaporization, surface tension) or 3 % (viscosity, thermal conductivity). Values whose stated
uncertainty is above the target make a record only where no open values meet it, at three temperatures or more: the
record is then held to the largest stated uncertainty and says so (`stated_uncertainty_percent`; section 10, "measured
before predicted"). With fewer than three temperatures, the property is "no open data at the target", with the values
listed.

**Surface tension rows** of the ThermoML Archive name the phases liquid and gas (or air at 1 atm). They are kept;
only liquid-density, heat-capacity and viscosity rows that name a gas phase are left out (2026-10-17: the old filter
dropped every surface tension measured against the vapour).

**Ranges: strict data, lenient use** (the maintainer, 2026-11-13; decision
[2026-11-13-03](decisions/2026-11-13-03-extrapolation-policy.md)). A record covers the temperatures that were measured,
and its stated range stays exactly that: nothing in where numbers come from, how they are fitted or their tiers
changes. Outside the range the engine **calculates and warns**: it continues the record in a physically safe form
(`src/thermo/correlations.js`; vapour pressure: its own equation where it stays finite and rising, else Clausius-Clapeyron
from the record's end; heat capacities and thermal conductivities: linear from the end; liquid viscosity: ln mu linear
in 1/T; DIPPR105/106 records and Aly-Lee ideal-gas heat capacities: their own equation; Henry constants: ln H linear in
1/T; solubility curves: their equation; charts and tables: the end value held; a cubic equation's k_ij = a + b/T: held, joined
smoothly over 10 K, decision 2026-12-12-01; IAPWS: its equations where they stay finite), and the result carries a warning naming the component, the property, the record's range, how far outside and
how it was continued ("This is an extrapolation, not data."). It still refuses a physically impossible state (a liquid
or saturation property at or above the critical temperature, a value the continuation makes negative or non-finite), a
property with no record at all, and a solver that does not converge. The strict range mode (`strictRanges: true`, in a
flowsheet's `solver` or a request's `options`) refuses outside every range, as before 2026-11-13. A rigorous column whose start is refused there says so, with the tip that the default mode calculates it with
the records extrapolated and lists them in the warnings. With a measured
critical point, the vapour-pressure curve runs to the critical point and says where only the critical point holds it.
**A pure component below its triple point** (the melting temperature where no triple point is recorded;
`pure().props`, `pure().saturation`) carries the warning that the stable phase there is the solid and the liquid value
a supercooled extrapolation, not data; its normal boiling point (`pure().normalBoilingPoint()`) is "none, the
component sublimes" where the liquid curve reaches 101.325 kPa only below the triple point (carbon dioxide), with a
sublimation temperature only where an open record has one (none is stored; never estimated). Mixtures are unchanged
(decision [2026-11-13-07](decisions/2026-11-13-07-below-triple-point.md)).

**Critical constants.** Measured values only (WebBook or ThermoML Archive), with the article named and, when several
disagree, the reason for the choice. None measured anywhere open: the component has no Tc, Pc or acentric factor
(section 6). They are never estimated.

**Several vapour-pressure sets: when to pool (the maintainer's rule, 2026-10-14).** A small stated uncertainty is
the authors' claim, not proof that a set is right.

1. Pool the sets only when they agree. Fit them together, each article with the same total weight (point weight
   1 / (u √n), u the stated uncertainty with a floor of 0.5 %, 1 % where none is stated). They agree when each set's
   mean deviation from the pooled curve lies within its mean stated uncertainty.
2. A single value is left out only when the fit misses it by more than three times its uncertainty; the record lists
   it with its deviation and the reason.
3. When the sets disagree, the script stops. A set may then be chosen, or left out (`vp_exclude`), only with a stated
   physical reason, for example the method does not suit the substance (transpiration takes the vapour as monomer, so
   it overstates the pressure of an acid that dimerizes) or the set fails the independent checks. Without such a
   reason the component is held, with the data that would decide.
4. Check the curve against evidence it was not fitted to, and state it in the record: the measured normal boiling
   temperatures of other articles, the WebBook average of the measured boiling points, and the calorimetric
   enthalpies of vaporization through the curve's slope.

The details (equal weight per article, the 0.5 % floor, three times the uncertainty) are this project's choices, not a
published standard.

**Compilations** (Stull 1947, CRC tables as listed on the WebBook) are labelled with their year and used as
cross-checks. They are fitted only where no measured set covers the range (levulinic acid above 375 K, 2,3-butanediol);
the record then says so.

**The normal boiling point** is where the vapour-pressure record reaches 101.325 kPa. When the measured vapour
pressures stop far below it, the WebBook's measured boiling temperature may complete the curve, with the maintainer's
agreement (butyl levulinate). It is not used when it contradicts measured vapour pressures near it (tetrahydrofurfuryl
alcohol). When the measured vapour pressures stop short of 101.325 kPa, the curve is extended to it only from a last
measured value at **50 kPa or more** (the maintainer, 2026-10-25: limonene's curve stopped 0.2 K short). The record
then covers the boiling point, says how far it was extended, and states the error that
`validation/python/tb_extrapolation_check.py` measured for such an extension on CoolProp's reference curves of 22
liquids (10 values over a factor of 30 in pressure, 1 % scatter, the worst liquid): from 95 kPa within 0.9 K, from
50 kPa within 2.5 K; from 20 kPa up to 6 K, and from 7 kPa up to 14 K. Below 50 kPa the component has no normal
boiling point, and its `Tb_note` says why and gives the extended value only as an indication (solketal, glycerol
carbonate, levoglucosenone).

**Enthalpy of vaporization.** Calorimetric values over a temperature range: fitted directly. Only one temperature or
none: the Clapeyron equation with the vapour-pressure record, fitted together with the calorimetric values, which it
must meet within their uncertainty. With critical constants: Peng–Robinson volumes, up to 500 kPa or the last measured
vapour pressure, whichever is lower. Without them: an ideal-gas vapour, up to 10 kPa.

**Liquid and vapour states with no overlap ("a gap").** When no temperature has both a vapour pressure and a liquid
density, the component may be added with the gap if its vapour-pressure sets pass the rule above (the maintainer,
2026-10-14; levulinic acid). Each record keeps its own range; outside it the engine continues it with a warning
("Ranges" above).

**Stereoisomers.** Data for either enantiomer, or the racemate, may serve one component (mirror images have the same
thermodynamic properties; limonene, `inchi_no_stereo`). Diastereomers (meso and chiral 2,3-butanediol) may not.

**Melting data** (`fusion_data.py`): the WebBook (triple point, else the average of the measured melting points; the
median of the enthalpies of fusion), else ChemSep, else the ThermoML Archive. Where the WebBook lists no melting
temperature but an enthalpy of fusion measured at a stated temperature, and ChemSep has no melting data, that
temperature is taken (HMF: 308.5 K, DSC; such a temperature is not always the melting point, so ChemSep comes first).
An enthalpy of fusion counts when it was measured within 3 K of the melting temperature; for 1,3-propanediol 3.5 K, by
the maintainer's decision (2026-10-18: its only value, at 249 K, against the triple point of 245.5 K).

**Single values only.** Where the open values of a property are single temperatures from several articles, with no
series, there is no record, except where the maintainer decides otherwise. Dichloromethane's liquid heat capacity
(2026-10-18) is the mean of its open single values, a constant over 292.5 K to its normal boiling point, 313.1 K (10 K
beyond the values, also by the maintainer's decision), held to their largest deviation from it (`cp_single_values`).

## 4. Records refitted before 2026-10-14

Until 2026-10-14 every ChemSep record was compared with the measured values of the ThermoML Archive, and refitted to
them when it missed them clearly (`MEASURED_REFIT` in `fit_properties.py`: glycerol, phenol, N-methyl-2-pyrrolidone and
others; each record says why). Those refits stay. The comparison itself was removed on 2026-10-14 (the maintainer: "I
want something lean"): no script, test or report section compares a ChemSep record with measured data any more, and no
new refit of a ChemSep record is made (section 1).

## 5. Pairs (NRTL, UNIQUAC, k_ij)

- Where a pair has a set fitted to measured mixture data (ThermoML Archive, open articles), that set is the default;
  the ChemSep set of the same pair stays as an alternative the user can choose (`sets`, `prefer`). The ChemSep set is
  the default only where no measured mixture data were fitted (the maintainer, 2026-10-14; `test/library.test.js`).
  One exception (the maintainer, 2026-11-10; proposal 0019, answer 5): a fitted set is the default unless it is
  labelled "predicted-contradicted" and another set of the same model is not; so far only benzene + methanol, whose
  ChemSep NRTL set is the default (`FITTED_DEMOTED` in `two_liquid_labels.py`).
- Open databank sets (ChemSep) are imported as tier "databank".
- **A pair with no set** (the maintainer, 2026-11-13: "we are too strict with the data ... this does not allow the
  simulation to flow"; decision [2026-11-13-05](decisions/2026-11-13-05-missing-pairs-estimated.md)): with NRTL, UNIQUAC
  or Wilson the engine estimates it from Modified UNIFAC 2.0 when the system is built (section 7), labelled tier
  "predicted", set "estimated-mod-unifac-2", with a warning in every result. The estimate is never written to
  `src/data`, never shown as "fitted", and never replaces a stored set; a fit to measured data stays the aim, so the
  pair stays in [DATA_WANTED.md](DATA_WANTED.md). Without groups for a component the pair is ideal, with a louder
  warning; a light gas without groups is refused (an equation of state is its method). The strict range mode refuses
  every missing pair, as before.
- **A pair of ions never measured** (the maintainer, 2026-12-29; decision [2026-12-29-07](decisions/2026-12-29-07-organic-acids-as-ions.md)): it may take
  the Pitzer numbers of a similar measured salt, tier `estimate`, only with the name of that salt (`like`) and the error (`uncertainty`): the largest one
  the same loan makes for salts that were measured. It replaces no measured pair, and a measurement replaces it. Not for ions that form micelles.
- Fits to measured vapour-liquid data from the ThermoML Archive (`vle_batch.py`, then `fit_parameters.py`): isobaric
  T-x-y near 101.3 kPa first, that passes the point test of thermodynamic consistency; then other pressures; then
  isothermal P-x(-y); then bubble temperatures alone. The set's pure-component boiling points must be within 1 K of
  the vapour-pressure records. A set held at one temperature whose recorded temperature drifts by 0.5 K or less is one
  isotherm, at the mean temperature.
- A fit is written when it follows its data within 0.5 K and 0.012 in y (1.5 % in P). Between that and 2.5 K, 0.02,
  3 % it is written with a quality warning and a "fit-quality" known issue.
- **Two liquids** (proposal 0019; the maintainer, 2026-11-04). Before a pair is fitted, it is classed from open
  data (`validation/data/two_liquids/classes.json`, `two_liquid_survey.py`): *partly miscible* where liquid-liquid
  data, mutual solubilities, vapour-liquid-liquid points or a heterogeneous azeotrope are open; *miscible* where it
  was measured as one liquid where a set predicts two; *not known* otherwise. A vapour-liquid set is not evidence of
  one liquid. Each class names its sources and the temperature, pressure and composition range they cover, and holds
  only there; a predicted split is never recorded as measured. Then:
  - miscible: a fit that predicts a liquid split in its data range, or where the pair was measured as one liquid, is
    never written;
  - partly miscible: the fit is joint, to the vapour-liquid and the liquid-liquid data; it must predict the split
    where the liquid-liquid data are and not where a one-liquid point is, and meet the mutual solubilities within
    0.02 in mole fraction (25 % for a minor component below 0.05); between that and 0.04 (50 %) it is written with a
    quality warning and a "fit-quality" known issue;
  - not known: fitted to the vapour-liquid data as above; a predicted split is kept, and the set says "two liquids
    predicted, not checked against liquid-liquid data" with where it splits.
  - one-liquid data only below the temperatures of a predicted split class the pair miscible below them and not
    known above them: the fit is kept with the label, not refused;
  - ChemSep sets are not refitted; their predicted split is labelled by the class of the pair. A ChemSep set whose
    split is contradicted by open data is not the default where another set exists (a fitted set, or the other
    model's).
- **Weight of the tie lines** (the maintainer, 2026-11-12; this project's choice, like the 0.5 % floor of section 3): the
  joint fit of a partly miscible pair tries the weights 1, 3, 5, 7 and 10 of the tie-line residuals, in that order, and
  keeps the first result that passes the same gates (the wider gates, with a quality warning, only if none passes the
  main ones). The weight used is stated in the set's `source`. A set within the wider gates replaces a databank default
  only if it follows the same data as closely, and the comparison counts the mutual solubilities as well as the
  vapour-liquid deviations.
- Wilson cannot give two liquids: it is not fitted to liquid-liquid data, a heterogeneous azeotrope or data with two
  liquids, nor to a pair classed partly miscible whose data range overlaps the measured split.
- The property method of a test or example follows [METHOD_SELECTION.md](METHOD_SELECTION.md).

- **Sets fitted to measured solubilities** (`fit_sle.py`, set `fitted-sle-thermoml`; the maintainer, 2026-11-05): the
  default in the Crystallizer, and elsewhere only where the pair has no other set of the model. The script fits a pair
  only where it has no other NRTL set, so its sets are the default; the Crystallizer takes its solute's solubility from
  such a set even where the flowsheet chose another (`src/units/crystallizer.js`).
- **Solid densities** (`chemsep_solids.py`; the maintainer, 2026-11-06): ChemSep Lite 8.32's (the copy the chemicals
  library ships), taken as they are, each record naming that version; ranges starting at 0 K are placeholders and left
  out.
- **Measured solubility curves** (proposal 0015, section 5; `solubility_curves.py`): x_sat(T) of a solid in one named
  solvent, the Apelblat form ln x = A + B/T + C ln T fitted to one measured set of the ThermoML Archive or an open
  article, stored as the component's `solubility` record with its range, deviations and the sets left out with the
  reason. Several articles are pooled by the rule of section 3 (the maintainer, 2026-11-06): point weight 1 / (u √n),
  u an article's mean stated relative uncertainty of x with the 0.5 % floor, and **10 % for an article that states
  none** (this project's choice for solubilities); they agree when each article's mean deviation from the pooled curve
  is within its u, else the pair is held. Where sets disagree, a set is chosen only with a stated reason, else the
  choice is the maintainer's (terephthalic acid in water, 2026-11-05: held, provisionally Takebayashi 2012). A pair
  with an NRTL set fitted to the same solubilities gets no curve. The engine uses a
  curve in place of the melting-point equation; outside its measured temperatures its equation is used with a warning
  (refused in the strict range mode; "Ranges", section 3); its van't
  Hoff slope gives the apparent enthalpy of solution for the solid's energy balance. A solid with neither melting data
  nor a curve has no solubility (no open data).

## 6. Components without measured critical constants (proposal 0009)

Such a component has `Tc_K`, `Pc_Pa` and `omega` null and a `critical` note with the sources searched.

- Activity models (NRTL, UNIQUAC, Modified UNIFAC 2.0, ideal solution) with an ideal-gas vapour use it.
- Peng–Robinson and SRK, for both phases or for an activity model's vapour, refuse it and say why
  (`src/thermo/critical.js`).
- Its pure vapour is an ideal gas.
- Its records cover the measured temperatures only: the vapour-pressure curve has no critical-point anchor, and liquid
  density and surface tension are polynomials in T.

## 7. Modified UNIFAC 2.0 (predicted tier)

It is a model of its own ("Mod. UNIFAC 2.0"), and since 2026-11-13 it also fills the pairs that NRTL, UNIQUAC or Wilson
lack: their b_ij, b_ji are regressed to its activity coefficients at run time (section 5, "A pair with no set";
`src/thermo/activity/estimate-pairs.js`).

The parameters are those of the paper (Hayer, Hasse and Jirasek 2025; CC BY 4.0), unchanged: no refits. It is a
prediction tool for when there are no data, so every component whose structure the subgroups can describe gets groups,
without waiting for a person to choose (the maintainer, 2026-10-14). A component's groups come from its structure
(thermo SMARTS) and must pass the atom balance; DDBST's published assignment is the check. When the two differ, DDBST's
is used (`CHOSEN` in `mod_unifac_2.py`); a substituted ring carbon counted in the ring's subgroup, as DDBST does, may
leave the balance one H over per such ring (THF, (CH2)2CB, FURFURAL; isosorbide's two THF rings: two H), which is
stated. Where DDBST's assignment itself fails the atom balance (solketal, as the thermo library lists it), it is not
used (`DDBST_FAILS_BALANCE`). Without a DDBST assignment, the structure-based one is used after a
check of the structure (`REVIEWED`), or corrected when it is plainly wrong (`FROM_STRUCTURE`). A ring the method has
no subgroup for is built from the groups it has (the maintainer, 2026-10-14): a furan ring as the ether CH-O (CHO), one
C=C and a ring CH, with what is not represented (the second double bond, the aromatic character) stated. An
anhydride and the small gases cannot be described: those components have no groups, and say so. The UNIFAC
Consortium's newer groups (anhydrides, lactones, ...) are for its members only, so they are not used. Where measured
data show the prediction is off, a "predicted-deviation" known issue says by how much; the user compares the models and
decides.

## 8. What every record carries

- `source` (the citation, the table, the fit and its maximum deviation) and `source_ids` (run `make_sources.py`).
- `tier`: standard, fitted, databank, predicted, or supplier (section 1, "Supplier data").
- The values it was fitted to, in `validation/data/pure/<id>.json` (`test/properties.test.js` checks the record
  against them).
- Values left out, with their deviation and the reason.
- The licence of every new source in [src/data/LICENSES.md](../src/data/LICENSES.md).

## 9. Before the pull request

1. Run the scripts in this order after a component change: the component script, `fusion_data.py --write`,
   `formation_data.py --write`, `make_sources.py`, `mod_unifac_2.py --write`, then `validation/report/make_cases.py` and `make_reference.py`; then
   `npm run wanted`, `npm run build` and `npm test`. When the change fills a gap or finds a new one, write a new
   dated list of the missing properties (section 12).
2. Never change validation data or tests to make results pass (AGENTS.md rule 6). Changing a test that counts or
   lists components, or that a new kind of component makes wrong, is fine; say why in the test.
3. Ask the person to compare every transcribed value with its source (AGENTS.md rule 4).
4. Record what the maintainer decided in a new file of [decisions/](decisions/), and update the open items in
   [DECISIONS.md](DECISIONS.md).

## 10. Predicted properties and nonvolatile components (proposal 0009, step 5)

**Predicted, not refused (the maintainer, 2026-10-14):** "definitely not refuse ... there should be some data or
predicted like Mod. UNIFAC". Where no open source has a measured value of a property a calculation needs, an open
group-contribution method predicts it:

- liquid heat capacity: Ruzicka and Domalski (1993), J. Phys. Chem. Ref. Data 22, 597 and 619 (free NIST reprints),
  transcribed from the page images into `validation/data/gc/ruzicka_domalski_1993.json` (`predict_cp.py`);
- the record has tier "predicted", names the groups and every approximation (a group the method lacks counted as its
  nearest group, as for the furan ring of Modified UNIFAC 2.0), and states the method's accuracy on CHEPTA liquids
  with CoolProp or ChemSep records, computed by `predict_cp.py` on its check set (twenty liquids on 2026-10-16: within
  5.3 % at 300 K for all; up to 400 K within 8.6 % except alcohols and polyols, which it overpredicts more as the
  temperature rises, up to +19 % at 400 K). An earlier version of this page said "within 3.4 % at 300 K for all
  fifteen checked"; that was wrong (diethyl ether -5.3 %, ethyl acetate -3.8 %);
- the range is where every group was fitted, with its upper end raised by 100 K: the authors find that an
  extrapolation of up to about 100 K "has no significant effect on the error of prediction" (part II, p. 620), and on
  furfural the furan ring correction, fitted to 305 K, stays within 3.4 % of the record up to 405 K. Not for polyols
  (two or more alcohol groups): on the check set the polyol groups drift far beyond their range (glycerol +42 % at
  560 K). One group is used beyond that rule, up to 380 K (confirmed by the maintainer, 2026-10-17): the ether and
  ester carbon C-(H)(C)2(O), fitted at 130-170 K only, which THFA, CPME and the triglycerides need; on isopropyl acetate
  (ChemSep record) the prediction with it stays within 8.1 % from 220 to 380 K, and on 2-methyltetrahydrofuran within
  4.5 % of the measured values (`ether_check` in `predict_cp.py`, stated in each record that uses it). Methane
  derivatives (dichloromethane) have no group in the method;
- **measured before predicted** (2026-10-16): where the only alternative is a prediction, measured values whose
  stated uncertainty is above the target of section 3 make the record, with that uncertainty stated (fructose: liquid
  heat capacities stated to 2 %, where the prediction is 7-22 % above them at 200-370 K). Single measured values that cannot
  make a record are listed in the predicted record with the prediction's deviation from them. This holds for every
  component, volatile or not (2026-10-17: the levulinates, levulinic acid, GVL, 2-MeTHF, 1,3-propanediol, isoamyl
  alcohol and diethyl carbonate, with stated uncertainties of 1.5-5.2 %; `cp_measured_or_predicted` in
  `measured_components.py`, also called by `fit_properties.py`); such a record carries `stated_uncertainty_percent`,
  the target it is held to (`test/properties.test.js`). The same holds for every other property of section 3
  (2026-10-17): where no open values meet the target, measured values above it make the record, named "used because
  no open values meet the target" (GVL viscosity, 4.2 %; lactic acid density, 7.2 %; 2-methoxyethanol surface tension,
  2.9 %; `fit_or_marker` in `measured_components.py`).

**Ideal-gas heat capacity without open data** (the maintainer, 2026-10-17, after a literature search found none open
for 15 volatile components): it is derived from the liquid's records by Kirchhoff's path, h_IG(T) = integral of
cp_L + (dHvap - h_R,sat)(T) - (dHvap - h_R,sat)(298.15 K), where the liquid heat capacity and the heat of
vaporization both apply from 298.15 K (`src/thermo/pure.js`); outside that range it refuses. On the CHEPTA liquids with
an ideal-gas record it is within 5 % at 300 K for half of them, 22 % for 90 %, and within 2.6 % for furan and
2-methylfuran, whose records are made the same way as those of the components that use it
(`test/derived-ideal-gas.test.js`). The Burcat–Ruscic database is free to read but forbids inclusion in commercial
software without permission, so it is not used.

**Nonvolatile components:** a component that does not evaporate in the processes where it appears (it decomposes,
polymerizes, or has no measurable vapour pressure) has `"class": "nonvolatile"` and no vapour pressure, critical
constants or vapour properties. Activity models keep it in the liquid (a vapour pressure of 1e-20 kPa keeps the flash
finite: its vapour mole fraction stays below 1e-20); a vapour fraction above the share of the other components, a dew
point and the equations of state are refused with the reason. Nonvolatile components alone make a system too (the
maintainer, 2026-10-16: heat a nonvolatile chemical, then cool it): the feed stays liquid, and a bubble point or a
vapour-fraction specification is refused with the reason. Its liquid enthalpy is the integral of its liquid heat
capacity from 298.15 K, so its reference state is the liquid there; that is enough for energy balances without
reactions. `measured_components.py` (`build_nonvolatile`) builds it from the measured values that meet the targets,
with the heat capacity predicted where none is measured. A volatile liquid without open vapour pressures (solketal,
alpha-angelica lactone) is not made nonvolatile: that would make every distillation with it wrong.

**Liquids without an open vapour pressure** (the maintainer, 2026-10-20): such a component is added with a "no open
data" note for its vapour pressure (`vapourPressure_missing`, with the sources searched; `build_no_vp` in
`measured_components.py`) and its other records from measured data. It has no normal boiling point, critical
constants or vapour records. Activity coefficients, liquid-liquid and solid-liquid equilibria work with it; whatever
needs its vapour pressure (bubble and dew points, flashes, vapour-liquid diagrams) refuses with the sources searched,
until the user gives a vapour pressure of their own in My data (proposal 0012). No vapour pressure is predicted:
SIMPOL.1, the only open group-contribution method that covers these molecules, was checked on 109 CHEPTA components and
not accepted (errors of a factor of 2 and more). Supplier catalogues and compilations that give a single boiling point
are listed in the note, never fitted (section 1; a supplier boiling point is not a vapour-pressure curve). Terephthalic acid is a nonvolatile liquid up to an assumed melting temperature of 400 degC, by the
maintainer's choice (2026-10-17; it sublimes at 402-404 degC). Nor is a substance
that is distilled or sublimed in its own processes (lactide, isosorbide, BHMF, dimethyl FDCA, levoglucosan; held in
batch 4 for want of an open liquid vapour pressure). A substance whose measured volatility is negligible beside its
solvents may be (HMF: its WebBook boiling temperature of 388.2 K at 0.1 kPa, where water's vapour pressure is
169.5 kPa; its vacuum distillation is then not represented, and the record says so).

## 11. Enthalpy and Gibbs energy of formation (proposal 0010, step 1)

`formation_data.py` makes each component's `formation` record (the maintainer, 2026-10-22):

- **ChemSep has the compound:** its ideal-gas enthalpy and Gibbs energy of formation at 298.15 K, **taken as they
  are** (section 1); the elements in their reference state are zero. ChemSep does not state the standard pressure of
  its Gibbs energies in the file. The one exception, by the maintainer's decision, is formic acid (2026-10-22): ChemSep's
  value is 15 kJ/mol below the WebBook's measured gas values, so its record takes those
  (`WEBBOOK_GAS_OVER_CHEMSEP`, with the reason).
- **ChemSep does not:** the measured values, searched in the NIST WebBook, the ThermoML Archive's combustion
  reactions and entropies, and the open literature (the maintainer, 2026-10-22: "search everything now"), stored as
  found in `validation/data/pure/formation/measured.json`, and, for a value printed in an open article or thesis, in
  `validation/data/pure/formation/article_<id>_*.json` with its source (2026-10-27):
  - one value per article: a measured enthalpy of formation of the liquid or the crystal, or an enthalpy or energy
    of combustion turned into one with the CODATA key values of CO2 (g) and H2O (l) (open table, codata.info);
  - the state the component is in at 298.15 K (the crystal above its melting temperature, else the liquid); values of
    the other condensed state are left out and named. One exception, by the maintainer's decision (2026-10-27): HMF,
    which melts at 308.5 K but whose records take the supercooled liquid at 298.15 K as their reference state, takes
    its liquid value (`LIQUID_REFERENCE` in formation_data.py);
  - a liquid or gas value may come from either enantiomer or the racemate; a crystal value only from the crystal the
    component's own records refer to (a racemic and an enantiopure crystal, or two anomers, are different solids);
  - the median of the articles, with their number and spread; a spread above 10 kJ/mol is stated as "uncertain";
  - the Gibbs energy of formation only where an open standard entropy of the same state and form exists, with the
    CODATA entropies of the elements; else none;
  - values that disagree with nothing open to decide between them are held for the maintainer (`HOLD`, xylitol);
  - nothing open: `{available: false, searched}`, the sources searched. Computed (quantum-chemical) and
    group-additivity values are not data and are not used.
- The record keeps the state measured. Turning a liquid or crystal value into the ideal gas, or into the liquid of a
  nonvolatile component, is the reactor step's (proposal 0010, step 3), with the component's own records.

## 12. The list of missing properties: one dated file per update

The maintainer, 2026-10-22: "make a new file with the day of today so we keep track. add this as a rule".

- What the databank still lacks (every "no open data" note, the predicted-only records, the components without
  UNIQUAC r and q or Modified UNIFAC 2.0 groups) is written to a new file, `docs/missing-properties/MISSING_PROPERTIES_<date>.md`, at
  every update. It is made by `validation/python/missing_properties.py --date <date> --since <revision>`; `--since`
  is the commit of the previous file, and the new file says what changed since then.
- A second update on the same day is a new file with `-2` after the date (`MISSING_PROPERTIES_2026-10-22-2.md`).
- The files are kept in their own folder, `docs/missing-properties/` (the maintainer, 2026-10-29: "make a folder with
  missing properties otherwise it gets too crowded").
- The documents a person must download by hand (a free copy whose server refuses scripts) are listed in one place,
  `docs/missing-properties/TO_DOWNLOAD.md`: what to open, the link, what to look for and what it unlocks. A document
  moves to its "Done" section when it has been read. The dated files point to it instead of repeating the list.
- The earlier files are not edited, so the gaps can be followed over time; `docs/README.md` and `docs/DECISIONS.md`
  link the latest one.
- Prose the script does not write (what a search found, the recommendation still to decide) is added below its
  tables, and carried over from the previous file while it is open.

## 13. The search tools (proposal 0014, steps 1 and 2)

Two scripts in `validation/python/` do steps 3 and 4 of "How to search for a missing number" (section 1). They find
articles; they never take a number. Each value is read in the article by a person or an assistant, and a person checks
it against the article before it is added (AGENTS.md rule 4).

**`open_copy.py`: the legal free copies of an article.**

- `python validation/python/open_copy.py DOI ... --cache DIR` prints Unpaywall's best free copy (as before;
  `gap_report.py --open-copies` uses it).
- `--all` lists every copy that three indexes know: Unpaywall (all its locations), OpenAlex and CORE. A repository
  copy is often missing from Unpaywall (Baird et al. 2019: Unpaywall gave only the publisher's copy, OpenAlex also the
  Aalto and OSF copies).
- A CORE record with neither a download nor a text is CORE's copy of the Crossref metadata: it is not listed as a
  copy (2026-10-25).
- `--supplements` lists an article's supplementary files, free even where the article is paywalled (2026-10-27): ACS
  supporting information through the figshare API (by the article's DOI), Elsevier files under the article's PII
  (from Crossref, `mmc1` to `mmc4`); for MDPI, RSC, Wiley, Springer and Taylor & Francis it gives the article page, for
  a person to open. Their numbers are used with the kind "free supplement" (section 1, source 5).
- `--fetch DIR` downloads the first copy that really is a PDF (it starts with "%PDF"). A server may answer "200 OK"
  with an HTML page (a login, a robot check, a landing page): such an answer is never kept. A repository landing page
  is followed to the PDF named in its `citation_pdf_url` tag. Where a server serves PDFs to browsers only (403 to
  scripts: Springer, ScienceDirect, the Aalto and DTU repositories on 2026-10-22), the script prints the link and the
  person downloads it.
- The answers are cached per DOI in the cache directory.

**`fulltext_search.py`: open articles whose full text names a missing property.**

- `python validation/python/fulltext_search.py --cache DIR --out FILE [--only ID ...] [--props KEY ...]
  [--indexes europepmc openalex core]`.
- For each "no open data" note it asks for articles where one of the component's names (the name, the aliases
  without acronyms, the CAS number) appears together with a word for the property ("vapor pressure", "vapour
  pressure", "saturation pressure", ...). By default it searches the properties a calculation needs (vapour pressure,
  liquid density, heat of vaporization, liquid heat capacity, melting data, formation data, critical constants,
  normal boiling point); the transport properties and the ideal-gas heat capacity only with `--props`.
- It reads each article it can get and lists the passages (a table or a paragraph, or twelve lines of a PDF) where a
  name, as a whole word, and the property word appear together; a passage with numbers ranks first. Each listed
  passage is then read, and the article where it points to a value.
- The three indexes:

  | Index | What it covers | Key | How the text is read |
  |---|---|---|---|
  | Europe PMC | the biomedical literature and the journals deposited in PubMed Central (MDPI, ACS Omega, RSC Advances, Scientific Reports); not J. Chem. Eng. Data, J. Chem. Thermodyn., Fluid Phase Equilib. or Int. J. Thermophys. | none | its open full text (XML) |
  | OpenAlex | open-access works of all fields, the chemistry journals included; its data are CC0 | free, a daily budget of US$1 (about 1000 queries); without a key a small budget shared by everyone on the same network address | one query per gap, (names) AND (property words), open-access works only; each hit's open copy fetched as a PDF |
  | CORE | the full texts of open repositories | free, under CORE's personal licence: the maintainer asked CORE (2026-10-22) and has the agreement (2026-10-23) | one query per name form and gap, of single words joined by AND and OR (its parser ignores a group that holds an AND inside an OR, finds nothing for a quoted phrase, and refuses a field name); the passages are then screened for the exact names and property words; the text comes with each hit, else its open copy is fetched as a PDF; paced at one query per 7 s (its limit is 10 per minute) |

- **The keys** are network secrets of the cloud environment (the environment's settings, Network secrets): secret
  type Bearer, allowed website `api.openalex.org` (one secret) and `api.core.ac.uk` (another), header `Authorization`
  with the prefix `Bearer` and the key as its value. The secret adds the header to every request to that website; the
  script never sees the key. On a computer of one's own, the variables `OPENALEX_API_KEY` and `CORE_API_KEY` do the
  same.
- Many publishers refuse scripts: on 2026-10-22, 271 of the 1185 articles OpenAlex found could be downloaded and read.
  An article the script could not read is not "searched": it is listed in the record, for a person to open.
- **The record of a search** is written to `validation/data/searches/<date>-fulltext.json`: for each gap, the
  articles found and read per index, the passages, and what they held, in one line ("none of the pure compound" when
  the passages name the component as a reactant, product, solvent or ligand, or give a value of a mixture). It also
  says which indexes were asked and which were not, and why. `missing_properties.py` shows it next to the gaps.

**`fit_job.py`: a pair's fitting job, as an experiment** (release 0.6.4; decision
[2026-12-01-02](decisions/2026-12-01-02-agent-tools-section.md)).

- `python validation/python/fit_job.py --pair A B --model NRTL|UNIQUAC|WILSON [--temperature-k T --pressure-kpa P]`
  lists, from the working tree and without the network: the pair's installed sets of that model (tier, default,
  recorded range and whether T lies in it, quality warning), the DOIs of the ThermoML index hits
  (`validation/data/vle/index.json`, `archive_index.json`) and the fit definitions `fit_parameters.py` would use (with
  the data files, their sources and hashes; needs numpy and scipy, else it says so).
- `--run DIR [--request R.json --quantity /json/pointer] [--replay-time-ms N] [--prepare-data CACHE]` refits that pair
  with `fit_parameters.py --models M --only A+B --write` in a temporary clone of HEAD (never the working tree), and
  replays the request before and after, each with CHEPTA's time limit (default 300 s) and a process limit a minute
  longer. DIR receives the hits, the sets before and after, `fit.log`, both results, `job.json` and
  `experiment.patch`. `--prepare-data` runs `vle_batch.py` for the pair first, which reads the ThermoML Archive.
- **It is an experiment, not a data change.** Only the fitter runs: the other scripts of section 9 do not, the tests
  do not, and nothing is reviewed or approved. Use it to see whether a refit would help a case; a change to a pair
  still goes through a pull request by sections 5 and 9, with the person checking the data (AGENTS.md rule 4).
- The fitter's flags it uses are checked against `fit_parameters.py` before every run (`FITTER_FLAGS`;
  `test/fit-job.test.js`).

## 14. Equipment prices, factors and indexes (proposal 0032, step C1)

The records are in `validation/data/cost/`: `prices.json`, `formulas.json`, `trade-prices.json`, `factors.json`,
`indexes.json`, `sources.json`, `tender-prices.json` (public contracts), and `second-reading.json` (what was read twice, and what the second reading corrected).
`validation/python/check_cost_records.py` and `test/cost-records.test.js` check them. The engine does not use them yet.
Step C2 added `plant-totals.json` (two priced equipment lists with their printed totals) `price-test.json` (how far the
method is off for each kind of equipment), `price-compare.json` and `program-tables-1998.json` (kind E, comparison only: never a price record). After a change of any price, index or factor run
`python validation/python/price_test.py --write`, `python validation/python/price_compare.py --write` and then `python validation/python/price_test_check.py` and
`python validation/python/cost_examples.py --write` (the worked examples of [COST_METHOD.md](COST_METHOD.md)).

**The kinds of evidence, in their order** (accepted by the maintainer, 2026-12-24). A lower kind is used only where the
ones above it are empty, with its own wider range and its name printed beside the price:

| Kind | What it is | Use |
|---|---|---|
| A | a published real price: a quote, an average of quotes, a purchase, an award, a contractor's own project prices | sets the price level |
| B | a formula a public laboratory fitted to vendor quotes | where A is empty; only inside its printed size limits |
| G | a formula printed in an open paper that passed its test (below; accepted 2026-12-25) | after A and B, inside its printed limits |
| C | a stand-in part that has real prices (a support plate for a tray) | where A and B are empty; named "stand-in" |
| D | a price built up from weight, trade price per kg and work | where A is thin, and as a check |
| E | output of a program (Aspen, ICARUS) or a textbook table | **comparison only:** never sets, shapes or replaces a price |
| F | a price the user types in | wins when there is one; nothing depends on it |

**What each price record carries:** type, material, size with its unit, duty where printed, design pressure and design
temperature (or "not stated"), price, currency and year as printed, how many units the price covers and how that is
known, what the price includes, its basis, what the source says about its origin, the source with page, table or sheet
row, the link (through `sources.json`), and the index that moves it. A field the source does not give is written "not printed". No scatter or uncertainty is added that
the source does not state.

- **No size or no year: no record.** An exchanger with a duty and no area is not taken. One exception: where the report
  itself limits the year to three years or less, the record carries that range and says that the year is not printed.
  A material the source does not name is "not printed", never guessed.
- **Design pressure is only what the source calls design or rating.** A discharge or operating pressure goes into
  `service_pressure` with the word that says what it is. A vessel price without a pressure class (all the EPA vessels) is
  "not stated": no class is assumed for it.
- **A program target or a modelled cost is not a price,** also when a government record prints it.
- **Purchased and installed prices are never mixed.** EPA's unit costs already hold delivery, installation and the
  contractor's profit. An installation factor is never applied to them.
- **Say what the source says.** Where a list mixes quotes with a contractor's database and does not mark the line, the
  record says "not stated".
- **Read the text around the table.** Two of the four corrections of 2026-12-24 (installed prices; motors from a
  program) stood in the manual or the text, not in the table.
- **Look for multiples.** The same price at twice the size is two units, not a larger one.
- **The same price printed in two reports is one price.** The record names the repeats.
- **A price stays with its size.** A price a report scaled to another size is not a second price.
- A formula keeps its size limits, its printed uncertainty, and the pressure and temperature of the quotes behind it.
- A trade price per kg is an average over a customs code. It is never the price of an item.
- **Shop figures** (`shop-work.json`): hours only from a maker's or fabricator's own printed figures, with the hourly rate they were priced at; overhead
  and profit only from published accounts of the trade. Never a factor chosen to make prices agree.

**Prices of public contracts** (kind A, `tender-prices.json`, checked also by `validation/python/tender_prices.py` and
`test/tender-prices.test.js`). They stand in a file of their own, with the field `tender`:

- Only from a portal whose terms clearly allow reuse; the words of the terms go into the decision file. Only facts are
  recorded: no document, no person, no contact, no supplier.
- Only a **signed contract** for new equipment, with one kind and size per price. An estimate or a bid is not a price. In a
  contract with several kinds of item, only a line of the signed specification counts.
- **Without VAT.** Compare the net amount of the record with the VAT mark; a record that contradicts itself is left out.
- The rate is the central bank's on the day of the contract. A contract younger than the last index year stays in its own money.
- The bids belong to the record. A type code gives a size only with an open document that prints the size of that code.
- One portal is not one source: say whether results are grouped by buyer or by portal. A country's level is never mixed
  into another's without saying so.
- **In the Czech register of contracts** (accepted 2026-12-25) an order that the seller accepted counts as signed. The price is a line of the
  order, or of the offer the order accepts, not the value of the register, which may hold work and transport. Where installation cannot be taken out,
  `includes` says it in capitals. A "greatest pressure" or "working pressure" is a `service_pressure`. A size that is only the buyer's least value or a
  pump's greatest flow is said in `design` and `note`.
- **Plate exchangers** (accepted 2026-12-25): the size is the area in the maker's document for the exact type and number of plates. Where that is not open, the area
  per plate may be used if the maker's documents print the area for two or more other numbers of plates and they agree; `design` then says "calculated".
- Crowns move with the Czech index (`CZ-C25`, `CZ-C28`), then with the mean rate of 2025. After a change run `python validation/python/czech_prices.py`.
- **Polish tenders of EU-funded projects** (accepted 2026-12-25; decision [2026-12-25-06](decisions/2026-12-25-06-polish-tender-prices.md)): the price is that of the **chosen
  offer**. `evidence` and `tender.status` say so, and it is never called a contract. The field "Cena brutto" is not proof that a price is gross: VAT is taken out only by the cases A to D
  of the decision (`tender.net_case`), and both numbers stand in the record; everything else is left out. A notice that also allows a used machine is left out. Installation is often asked for only in an attachment: read it before `includes` is written.
  A buyer who is a private person or a partnership of persons is "sole trader" and the number of the notice. Zloty move with `PL-C25` and `PL-C28`, then with the mean rate of 2025. After a change run `python validation/python/polish_prices.py`.
- **Western Europe** (accepted 2026-12-25, decision [2026-12-25-10](decisions/2026-12-25-10-western-europe-prices.md)): `western-europe-prices.json`, in euros without VAT, moved with the EU index. An award counts beside a signed
  contract; `evidence` says which. A text in the singular is one unit, and `units_basis` says so. `group` is written when the record is made: only the same group is compared. Without a printed material or build: no group.
  **Regional price lists** (`western-europe-price-lists.json`) are kind B: the part for the goods only, never among contracts, never a price alone. After a change run
  `python validation/python/western_europe_prices.py --write`, then `western_europe_prices_check.py`.

**Published formulas** (kind G, `published-formulas.json`; **accepted by the maintainer, 2026-12-25**, decision
[2026-12-25-01](decisions/2026-12-25-01-published-formulas.md)). Place in the order: after A and B, before C and D. Only for a kind that passed its test, today pumps; stainless tanks from 48 to 4,540 m³ are
provisional. A textbook formula without that test stays kind E. Formulas that go back to Turton's or Perry's book are allowed when open papers print them (the maintainer, 2026-12-25,
decision [2026-12-25-07](decisions/2026-12-25-07-textbook-formulas.md)).

- A price formula printed in an open paper may set a price when: every constant for the material is printed in a paper under CC BY; a second open document prints the same
  constants; its year is printed; and it passes the test for that kind of equipment (at least 8 of 10 real prices inside ±60 %).
- One formula per kind, chosen before its error is seen, by what is printed (limits, year, basis, material, pressure). All others found are shown beside it.
- Never fitted, never used outside its printed size and pressure limits, never as an installed price and a purchased price at once.
- Single formulas a kind of equipment needs. Never a book's table, also not row by row from many papers. A document without a licence, or with NC or ND, only confirms.
- Papers copy with mistakes: a constant that two documents print differently is not used until it is settled. The mistakes are listed.
- After a change of a price, index or formula: `python validation/python/published_formulas.py --write`, then `published_formulas_check.py`.
- **Further formulas of the same book** (`textbook-formulas.json`, decision [2026-12-25-07](decisions/2026-12-25-07-textbook-formulas.md)) follow the same rules. The file counts how many rows go back to each book. Two forms of one formula
  exist, for the whole price and for the price per m² or m³ (the second constant differs by 1): check which one a paper prints. Constants found only in documents without a licence are named, not stored, and not
  tried on prices, so that a later test stays blind. Then: `python validation/python/textbook_formulas.py --write`, `textbook_formulas_check.py`.

**Equipment without a route** (`missing-equipment-prices.json`, `missing-equipment-formulas.json`; decision [2026-12-25-03](decisions/2026-12-25-03-missing-equipment.md)):

- A formula without a real price of the same thing is recorded with the status "not tested" and may not set a price.
- A contract counts only when it prints the number of units. A text in the singular is not a proof: two orders with the same words differed by a factor of 2.
- The year of a price is the year of its money. Check a table's note on the year against an older print of the same table: one such note was wrong.
- After a change of a price, index or formula: `python validation/python/missing_equipment.py --write`, then `missing_equipment_check.py`.
- Its six recommendations and the five answers on the general cost block were accepted by the maintainer on 2026-12-25.

**Compressors, crushers, conveyors, small boilers** (`compressor-crusher-prices.json`, `compressor-crusher-formulas.json`, `ep-1110-1-8-2016-rows.json`; decision [2026-12-25-04](decisions/2026-12-25-04-compressors-crushers.md)):

- Air and process gas, lubricated and oil-free, stationary electric and trailer-mounted diesel are different kinds. They are never mixed.
- A list price is not a contract. A verdict that rests on list prices says so, and says whether tax and freight are in it.
- A formula says whose price it gives: the maker's to the first customer, or the end customer's. A missing step is named, never filled with a guess.
- The seven points of the decision were accepted by the maintainer on 2026-12-25.
- Two documents where one was scaled from the other are one source. Cases scaled from a quote count as that one quote.
- City and state purchase orders count when the portal's terms allow reuse and the order has a quantity field.
- After a change of a price, index or formula: `python validation/python/compressors_crushers.py --write`, then `compressors_crushers_check.py`.

**Vessels with weight or shape** (`vessel-prices.json`, `steel-and-tanks-index.json`; decision [2026-12-25-08](decisions/2026-12-25-08-vessels-by-weight.md), accepted 2026-12-25):

- The record says where each dimension stands and whether the weight is printed. A weight from the passport of the same type code counts as printed, and names the tender it comes from.
- A printed ratio (cost per kg, per m³) checks its row. A slip is marked with both values, never corrected in silence.
- A maker's estimate, a fabricator's cost and a contract are three things and stand in three lists. Only contracts set a level.
- A vessel sold with pipework, valves or a frame is a system. It shows the effect of a factor, never the price of a vessel.
- `shop-accounts-europe.json` holds Eurostat's accounts of the trade. A price built from them is "calculated, untested" until a real price of that country exists.
- After a change of a price or index: `python validation/python/vessels_by_weight.py --write`, `vessels_factors.py --write`, `vessels_countries.py --write`, then `vessels_by_weight_check.py`.

**Tanks with mixers** (`mixing-tank-prices.json`; decision [2026-12-25-09](decisions/2026-12-25-09-tanks-with-mixers.md)):

- A mixer is recorded with its motor power, and says whether motor, gear, shaft and impeller are in the price. Mixers with a shaft, slow mixers for flocculation, submersible and side-mounted ones are different kinds.
- A complete unit is recorded as one price. Two prices of one tank, vessel and mixer, may be added for a test only when one report prints both.
- When a later report prints the same quote with other numbers, both are named, and the record says which is used.
- Power per volume: each value with its duty, its volume and its source. A "typical" value is our own choice and says so.
- After a change of a price or index: `python validation/python/tanks_with_mixers.py --write`, then `tanks_with_mixers_check.py`.

**Equipment lists of published plants** (`five-plants-*.json`; decision [2026-12-25-11](decisions/2026-12-25-11-five-plants-equipment.md)):

- Each value of an item says where it comes from: printed, a saved result, calculated, or assumed with the reason.
- A number from a route that failed or was not tested is "for ranking only, not a price". It never enters a total that is shown.
- A cost printed in a process paper is the authors' estimate. It gives shares and a comparison, never a price record.
- After a change of a price, index or formula: `python validation/python/five_plants.py --write`, then `five_plants_check.py`.

**Columns** (`column-prices.json`, `column-estimates.json`; decision [2026-12-25-12](decisions/2026-12-25-12-column-prices.md), accepted 2026-12-25):

- `list` is "real" (a maker's quote or a paid purchase) or "unclear" (quotes mixed with other data, or no origin printed). Only "real" is in the test. Estimates stand in their own file. A price set on figures of engineering companies is "provisional" and says so; it is never "tested".
- The record says what the price covers: shell, internals, trays, platforms, assembly on site. A paid price goes before a quote for the same goods.
- Where a bid table leaves lines empty, check with the sum or the average what a price covers.
- After a change of a price or index: `python validation/python/column_prices.py --write`, then `column_prices_check.py`.

**Condensers, kettles and fired heaters** (`condenser-prices.json`; decision [2026-12-25-13](decisions/2026-12-25-13-condensers-kettles-heaters.md)):

- The record says whether ejectors, a tank or the work of putting the tubes in are in the price. Offers of several makers for one project are one source.
- An area with fins is not compared with an area of plain tubes.
- A price that holds a contractor's overhead is stored with the printed number beside it, and how the overhead was found.
- A price older than its index names the stand-in index and shows the result with another one.
- After a change: `python validation/python/condensers_kettles.py --write`, then `condensers_kettles_check.py`.

**Rough estimates** (`rough-estimates.json`; decisions [2026-12-25-16](decisions/2026-12-25-16-rough-estimates.md) and [2026-12-26-01](decisions/2026-12-26-01-rough-items.md)):

- They fill the items of the five plants without a price. They never go into a price record or a test. Only a rule that passed its test and that the maintainer accepted (`accepted`) counts in a share of priced cost.
- A figure is judged with its whole source left out. Two reports that share a design are named as such.
- `engineering-figures.json` holds quotes and figures of engineering companies for large items. They test a rule; they are not price records.
- Text hidden under a black-out box of a report is never used.
- After a change of `five-plants-equipment.json` or an index: `python validation/python/rough_estimates.py --write`, then `rough_estimates_check.py`.

**Customs records** (`customs-shipments.json`; decision [2026-12-26-02](decisions/2026-12-26-02-customs-and-comparison.md)):

- One line is one exporting country, one month and one country of destination, with value, weight and, for motors, the number. It may hold several goods. It is kind D: it sets a price only through a rule that passed its test on real prices.
- The value is at the EU border, without freight, duty and dealer. The document says so beside the price.
- A price for the US uses only shipments to the US. A level is tested with each exporting country left out.
- Weights from a maker's catalogue are single facts, with file and page.
- After a change: `python validation/python/customs_prices.py --write`, `rough_estimates.py --write`, then `customs_prices_check.py` and `rough_estimates_check.py`.

**Follow-up tests** (`follow-up-tests.json`, `poland-shop-rate.json`, `co2-compressor-bids.json`; decision [2026-12-25-14](decisions/2026-12-25-14-follow-up-tests.md)):

- Before a comparison the rule says which prices were already seen, by whom and where. A print-out of records for such a test hides every money field.
- A level is shared by two countries only if each country's prices predict the other's. The same average is not enough.
- Bids for one machine are one source. They are kept in a file of their own and never set a level.
- After a change of a price, index or shop rate: `python validation/python/follow_up_tests.py --compare --write`, then `follow_up_tests_check.py`.

**Exchangers with hydrogen-rich gas** (`hydrogen-exchangers.json`; decision [2026-12-26-09](decisions/2026-12-26-09-hydrogen-exchangers.md)):

- Each exchanger says what its area rests on: a real machine, an engineering company's estimate, or a typical coefficient the author chose. A source that contradicts itself is left out before the comparison.
- Whether an exchanger is covered follows from the limits of the rule, calculated, never marked by hand.
- After a change: `python validation/python/hydrogen_exchangers.py --write`.

**Web shops, only beside a price** (maintainer, 2026-12-26): single prices of catalogue goods such as motors and pumps, with link, date and size, marked as a shop's asking price. They never set a price or a level and never count in a test. Marketplaces stay refused.

**Refused:** web shops for anything else, and marketplaces; "cost guide" pages; files marked confidential or proprietary; values under
"all rights reserved" copied as a table (they may be compared by hand and named); paywalled sources and commercial cost
books, also when a free page repeats them; a price with no traceable origin.

**Factors:** by equipment type and material, with the size where printed; by phase, the item shares of the EIA guide.
Record which costs a factor covers: the 1999 list leaves out what the 2011 list adds for instruments.

**Checks before the pull request:** a second reading of every value by another route, with the differences listed in
`second-reading.json`; `python validation/python/check_cost_records.py`; the source in the "Cost records" section of
[src/data/LICENSES.md](../src/data/LICENSES.md); a short list of the values a person should compare with the source.
