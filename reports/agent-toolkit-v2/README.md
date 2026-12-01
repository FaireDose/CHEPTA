# CHEPTA agent toolkit

Use these command-line tools alongside CHEPTA and CHEPTA-Lab to take a process from a literature source to a small, reproducible simulation. An agent can call each tool, inspect its JSON output, and open the underlying evidence only where it needs to investigate. The scripts can also be run by hand.

## Start here

Unzip the archive and open a terminal in the `chepta-toolkit` folder. Try the first two commands with Python 3.11 or later. They use only the standard library.

```sh
python3 screen_paper.py examples/paper.txt
python3 audit.py examples/audit.json
```

The first example locates the synthetic paper's stream table. The second checks five balances and composition totals in a synthetic example with kg/h and t/h. A zero exit status means those checks are within the declared rounding.

For the unknowns and fitting tools, create a virtual environment. The supplied requirements pin the NumPy and SciPy versions used to test this archive on Python 3.12. For upstream development, compare the version requirements in your CHEPTA checkout.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python unknowns.py examples/unknowns.json
python -m unittest discover -s tests -v
```

For real cases, use Git, Node.js 22+ and your local repository paths. PDF screening uses Poppler's `pdftotext`. The commands below use a POSIX shell, with the two repositories next to the toolkit. On Windows, Git Bash or WSL can run these examples.

```sh
export CHEPTA="$(cd ../CHEPTA && pwd)"
export LAB="$(cd ../CHEPTA-Lab && pwd)"
export METHANOL="$LAB/cases/methanol-co2-campos-2022/results-chepta-0.6.3"
mkdir -p work
python -m unittest discover -s tests -v
```

Tested with [CHEPTA b6598a5](https://github.com/FaireDose/CHEPTA/tree/b6598a5) and [CHEPTA-Lab 8e5ef70](https://github.com/FaireDose/CHEPTA-Lab/tree/8e5ef70). The bundle contains tools and small example inputs. Real cases, engine code, data licences, source papers and published baselines live with their owners.

## Heat exchanger performance experiment

Open [the heat exchanger guide](heat_exchanger/GUIDE.md) for a plant timing reporter, an executable counterflow duty predictor, its CHEPTA integration patch, and a baseline-versus-candidate benchmark. The following command reads a full plant result included in the zip. It requires only Python.

```sh
python3 heat_exchanger/timing_report.py heat_exchanger/results/full/01-plant-pr-warm-B4581.request-candidate-1.json --block HE5 --top-blocks 3
```

## Which tool to use

| Engineering question | Command | Intermediate result |
| --- | --- | --- |
| Does this paper or supplement have usable evidence? | `screen_paper.py` | File hashes, page and line locators, candidate tables and gaps to inspect |
| Do the printed numbers agree? | `audit.py` | Exceptions on a common basis, with residual, rounding allowance and source |
| Which missing quantities can we determine? | `unknowns.py` | Feasible range for each variable or one conflicting subset of observations |
| Can I reproduce just this unit, section or closed recycle? | `section.mjs` | Ordinary CHEPTA request with explicit feed and energy boundaries |
| Does a binary parameter fit help this case? | `fit_job.py` | Source and fit inventory, before/after parameter records, fit log and optional case impact |
| Why is one exchanger expensive? | `heat_exchanger/timing_report.py` and `benchmark.py` | Per-call and cumulative timing, predictor costs, and engineering comparisons |
| Why does this fixed-feed column time out on a bottoms/feed ratio? | `column_ratio_probe.py` | Algebraically equivalent fixed-flow request, full output, and original ratio checked on solved streams |
| How many input tokens did the agent avoid reading? | `context_cost.py --before ... --after ...` | Text token counts for the same question with each workflow |
| Has Lab already run something close? | `find_chepta_runs.py` | Smallest matching cases in a specified run directory and their recorded outcomes |
| Which files matter or which JSON fields moved? | `chepta_agent.py case` / `diff` | Compact paths and differences |

## 1. Screen a paper and its supplement

```sh
python screen_paper.py paper.pdf supplement.pdf --limit 3 > work/paper-index.json
```

Keep each acquisition in its own local directory. If starting from a DOI, CHEPTA already supplies an open-copy finder. Replace the DOI below with the one you are researching. These two commands contact external services and depend on their availability. Then pass the retrieved local PDF and any accessible supplements to the screener.

```sh
DOI=10.1038/s41598-024-77713-y
python "$CHEPTA/validation/python/open_copy.py" "$DOI" --cache work/source-cache --fetch work/paper-download
python "$CHEPTA/validation/python/open_copy.py" "$DOI" --cache work/source-cache --supplements
```

The screener works locally on PDF text layers, TXT and Markdown. It identifies lines mentioning streams, equipment, measurements, simulations, missing inputs, supplements and reuse terms. PDF page numbers are physical pages starting at 1. TXT and Markdown use form-feed page breaks, or a single page. For an image-only page, render it or supply a checked OCR transcription. A keyword hit may describe another author's method, a figure reference or something the paper says it lacks. Inspect the actual table, units and surrounding text.

An agent can pass a small `--metadata review.json` object with the DOI, open-copy URL, rights evidence, and its proposed scope (plant, section, unit, property fit, or insufficient evidence). The output keeps these supplied judgments separate from the extracted lines. Save the index with the case, and keep long excerpts out of shared records unless reuse rights allow them.

## 2. Audit the paper before fitting anything

```sh
python audit.py examples/shehata.json \
  --shehata-streams "$LAB/cases/ethylene-glycol-shehata-2024/streams.json" > work/glycol-audit.json
```

For this worked example **exit 1 is expected**. The tool performs 32 checks and flags five outside rounding. Two fraction sums are off, the water recycle's printed total differs by 3 kmol/h, and two equipment-level water balances exceed rounding. It also derives about 29.798% water removal in the three evaporators alongside the source's “about 75%” claim. An approximate text claim is displayed for interpretation. These comparisons refer to Lab's transcription of the paper's simulation.

For a new paper, start with `examples/audit.json`. Each stream has an ID, flow unit, composition basis, component fractions and locator. Use strings to preserve printed precision (`"1.10e4"` differs from `"11000"`). An explicit interval uses `{"value":"100","plus_minus":"2"}`. For exact stated zeros give a zero allowance. Leave genuinely missing inputs for the unknowns tool. Columns with mixed mass and mole bases require an explicit, traceable conversion first.

The supported flow units are kg/h, t/h, mol/h and kmol/h. Supply a molar mass in kg/kmol for each species in mass-basis rows. Check nonreacting sections by component and reacting sections by element. For the latter, set the block kind to `reacting` and add e.g. `"atoms":{"C":2,"H":6,"O":1}` to each appropriate component. Block inlet and outlet lists define the boundary. Each composition must include the full declared species list. An optional fraction rounding cap is appropriate only when the paper's convention justifies it. The Shehata recipe follows Lab's four-decimal convention. Bounds are conservative rounding allowances; they do not quantify model error or experimental uncertainty. `--all` prints passing checks as well.

## 3. Decide what can be inferred

```sh
python unknowns.py examples/unknowns.json
```

The demo specifies 100 kmol/h of feed and two nonnegative outlet flows. Each outlet can lie anywhere from 0 to 100 kmol/h. Adding the following observation to the observations array fixes distillate at 30 and bottoms at 70 in this synthetic example.

```json
{"id":"meter","coefficients":{"distillate":1},"value":30,"unit":"kmol/h","source":"Illustrative independent outlet meter"}
```

Each observation represents `value - tolerance <= sum(coefficient × variable) <= value + tolerance`. The default tolerance is zero. Variables declare units and lower/upper bounds; a null bound means open. Choose consistent units for coefficients and observations. The tool uses linear programming to minimize and maximize each quantity separately. It flags an unbounded side, reports the bounds behind the answer, and, for an inconsistent system, returns one irreducible conflicting set of observations conditional on those bounds. Variable `resolution` sets the absolute reporting precision (default 1e-8 in the named units). Numerical feasibility is subject to SciPy HiGHS tolerances. A `measure` string records your proposed next observation.

Use this for material balances, known-composition stream splits and linear observation intervals. Unknown flow multiplied by unknown composition is nonlinear. One option is to use component flows as the variables. For nonlinear thermodynamics use CHEPTA design specifications or explicitly bounded simulation variants. Keep calibration targets separate from independent comparisons. The tool cannot infer an omitted equation from prose.

## 4. Isolate and replay a section

First look for a saved experiment.

```sh
python find_chepta_runs.py "$METHANOL" --unit FLASH3 --component carbon-dioxide --model PR --mixing MHV1 --outcome ok
```

That query finds the separate PR + MHV1 drum experiment. For the following extraction, use the successful **plain PR** plant and its matching result. They are different experiments.

```sh
node section.mjs --chepta "$CHEPTA" \
  --request "$METHANOL/plant-pr-B4581.request.json" \
  --result "$METHANOL/plant-pr-B4581.output.json" \
  --block FLASH3 --verify > work/flash3.request.json
node "$CHEPTA/bin/chepta.mjs" request work/flash3.request.json \
  --summary --out work/flash3.output.json
```

Repeat `--block` to include adjoining units or all units in a recycle loop. Internal connections, the property method, unit specifications and reaction definitions are retained. Cut material inlets become feed blocks. Cut outlets become products. External heat entering a retained unit becomes a specified duty at the receiver. Heat flowing to a removed consumer is available as the source block's duty. The tool checks the original result's input hash with CHEPTA's own hash function.

By default a cut inlet is reconstructed from component flows, temperature and pressure. `--state PH` uses enthalpy flow and pressure instead. Reflashing a boundary can change its state, especially after a phase split. **Use `--verify` on a saved result**. It executes the new section and compares every retained material stream's component flows, temperature, pressure, enthalpy flow, vapour fraction, and phase identities, fractions and compositions, plus available selected heat/work duties. It uses a replay tolerance of 1e-8 absolute plus 1e-7 relative in each native field. A mismatch identifies the first differing field. This is a numerical replay check, not a paper acceptance criterion. Failed verification exits 2 without emitting a request; shell redirection may still create an empty file. Use `&&` before any automatic downstream run.

For a **paper inlet**, use the included synthetic example.

```sh
node section.mjs --chepta "$CHEPTA" --request examples/flash.request.json \
  --boundaries examples/boundaries.json --block V > work/from-paper.request.json
node "$CHEPTA/bin/chepta.mjs" request work/from-paper.request.json --summary --out work/from-paper.output.json
```

Replace the boundary stream IDs with real graph IDs and give a source locator and CHEPTA feed spec per cut inlet. A crossing energy input requires its ID, signed duty at the receiving block and locator. Keep this boundary sidecar with the case. For an unsuccessful plant solve, use sourced boundaries or a previous successful result with its own matching request. A flowsheet containing design specifications or sensitivity tables needs an explicit fixed-operating-point variant before extraction. The resulting isolated experiment addresses behaviour at that particular operating point. Full-plant feedback still requires a plant solve.

## 5. Prepare and execute a fitting job

```sh
python fit_job.py --chepta "$CHEPTA" --pair 1-butanol 1-pentanol \
  --model NRTL --temperature-k 401 --pressure-kpa 101
```

This inspects CHEPTA's tracked HEAD in a temporary local clone. It lists installed sets, any recorded temperature ranges, matching ThermoML DOIs, actual fitter definitions and their check files. The operating point names the need. Inspect pressure, temperature, composition, phases and measurement type before choosing a dataset. A fitted temperature range alone does not establish applicability. See CHEPTA's `docs/DATA_RULES.md` and `docs/METHOD_SELECTION.md`.

```sh
python fit_job.py --chepta "$CHEPTA" --pair 1-butanol 1-pentanol \
  --model NRTL --temperature-k 401 --pressure-kpa 101 \
  --request examples/flash.request.json --quantity /value/streams/vapour/F_kmol_h \
  --run work/butanol-pentanol-001
```

Choose a **new directory for each job**. The tool runs the request on the original engine, runs the repository's selected fitter with write access only in its disposable clone, then repeats the same request. `job.json` records the numerical impact of the requested JSON pointer and both engine outcomes. The job directory retains the original request, full results, before/after pair records, archive hits, fitter log, and a Git patch for inspection. A failed process leaves available files in that directory for diagnosis. The fitter can reject a candidate or retain a default; inspect its residuals, warnings, phase checks, check-set evidence and actual changed records. A completed process does not approve parameters.

The pilot produced the same flash vapour flow before and after refitting an existing pair (about 39.108895 kmol/h). An unchanged result is a useful outcome for this reproducibility check. A fit with no independent check set is labelled by its empty check-file list; engineering review must assess evidence quality and source independence.

`--prepare-data /path/to/cache` adds CHEPTA's pair-specific `vle_batch.py` stage before fitting. It can access the network and write to the supplied cache. Read its preparation log to see which data were chosen or rejected. For a new paper outside the index, first prepare the contribution data and fit definition according to CHEPTA's data rules on a branch, **commit the input**, and point the job at that checkout. The toolkit uses the commit, not uncommitted edits. New components, pure-property fits and EOS interaction coefficients have separate upstream tools (`gap_report.py`, `fit_properties.py`, `eos_fit_kij.py`). This adapter targets NRTL, UNIQUAC and Wilson binary activity models.

## Using the toolkit across sessions

1. Record the paper and supplement identities once. Store source locators, printed digits, basis and assumptions with the case. Save a paper useful for one unit even when the full plant is underspecified.
2. Run the audit and list unresolved quantities. Route an inconsistency to its source or to clearly named scenarios. Preserve the initial attempt, bounds and failed solves.
3. Start from an existing request when possible. Compare a unit on the paper's inlet with the same unit on a connected plant inlet. Build up through sections and then close the recycle. This can locate a method or boundary problem before a full plant run.
4. Send CHEPTA a minimal, reproducible development case or a specific data gap. Keep held-out evaluation cases out of this workflow. Run a fit through upstream data rules and independent checks. Return the result to the same Lab case and compare against the original declared targets.
5. Let the agent read the compact JSON first. Open full outputs for unexpected differences or acceptance decisions. Measure usage on the same engineering task with and without the tools. Track tokens, solver seconds and repeated searches separately.

Use Lab's existing rerun and comparison scripts, study records and review workflow for long-term evidence. The toolkit creates working inputs and diagnostics. Each tool works independently, so a new unit or model can use the parts that apply.

## Measure how much the agent reads

For the question “How much time did HE5 accumulate, how many calls were there, and where was its final pinch?”, the complete archived warm plant output is **401,265 text tokens**. The timing report for HE5 is **228**. Both counts use `o200k_base` on the exact UTF-8 text, including JSON formatting. For the narrower question “What were the time and call count?”, reading just the existing HE5 timing object takes **18** tokens in two-space-indented JSON. A precise field query is the cheapest option when you know exactly what to ask.

```sh
python -m pip install tiktoken
python heat_exchanger/timing_report.py "$METHANOL/plant-pr-warm-B4581.output.json" --block HE5 > work/he5-summary.json
python context_cost.py --before "$METHANOL/plant-pr-warm-B4581.output.json" --after work/he5-summary.json
```

The token counter is optional. The first use of an encoding may download its vocabulary. For your own test, pass all files actually shown to the model under each workflow, including extra evidence opened after a summary. Use the API or agent usage log for total billed input, cached input and generated tokens. Numerical work performed by Python or Node can change machine runtime without changing the agent's token usage.

| Task measured on a fixed input | Text the agent might open before | Text returned by the tool |
|---|---:|---:|
| Locate tables in Šulgan et al.'s ethyl acetate paper | Full extracted paper, 32,038 | First-pass page index, 1,022. Reading the chosen pages costs extra. |
| Isolate FLASH3 from the closed PR plant | Original request and result, 406,564. Selecting just its block and connected stream records takes 14,675. | Generated request, 1,173. With stdout saved to file, the agent sees a 14-token verification message. |
| Inspect the effect of refitting the butanol–pentanol pair | Two flash outputs and fitter log, 7,800 | Requested quantity comparison and fitter log, 299 |
| Determine ranges in the synthetic unknowns example | Equations and bounds, 108 | Solver report, 202. The value here is computing the feasible ranges. |

## Verification in this release

- Ran the offline tests and checkout-dependent tests against the commits listed above.
- Replayed FLASH3 from the complete PR methanol plant and checked all three material streams.
- Ran the Shehata audit directly on Lab's Table 3 transcription and matched the worked discrepancies.
- Executed a real NRTL refit in a temporary clone and replayed the synthetic flash before and after it.
- Checked PDF page locators on a two-page synthetic PDF. Live source acquisition and fresh ThermoML downloads were not exercised in release verification.
- The two earlier helpers are bundled unchanged. Use `python chepta_agent.py --help` and `python find_chepta_runs.py --help`. A JSON difference is a diagnostic; use the Lab engineering comparison for case acceptance.
