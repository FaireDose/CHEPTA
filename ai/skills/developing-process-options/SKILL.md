---
name: developing-process-options
description: Decide between genuinely different process or simulator explanations and options, and record a short decision, for CHEPTA engine work and CHEPTA-Lab plant work. Use when tuning repeats without producing new information, when a target lacks an owner or a purpose, or when more than one mechanism could explain a result. A routine fit goes to fitting-model-parameters; a clearly diagnosed engine defect goes to building-a-process-simulator.
---

# Developing process options

This skill is shared by CHEPTA (the engine) and CHEPTA-Lab (the plant cases). Follow the rules of the repository you
are working in: their source, validation and review rules override this skill. In CHEPTA those rules are
[AGENTS.md](../../../AGENTS.md). In particular, numbers come only from sources you opened or libraries you ran in this
session, and validation data and tests are never changed to make an option pass.

## When to use it

Use it when:

- **tuning repeats without producing new information:** the same plant, column or block fails again for the same
  kind of reason, and the next adjustment of the same setting will not teach you anything new;
- **the target lacks an owner or a purpose:** nobody has said who needs it, or what observation would settle it;
- **more than one mechanism could explain the result.**

Do not use it for:

- **A routine fit.** Use [fitting-model-parameters](../fitting-model-parameters/SKILL.md).
- **A clearly diagnosed defect with one plausible cause.** Reduce it and fix it with
  [building-a-process-simulator](../building-a-process-simulator/SKILL.md).
- **Successive fixes to different, well-evidenced defects.** These can be real progress. For example, Lab's methanol
  plant on PR + MHV1 stopped at MIXER1, then at CP3, then at CP1, and then converged
  ([decision 2026-12-01-03](../../../docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md),
  [decision 2026-12-02-03](../../../docs/decisions/2026-12-02-03-recycle-step-nonnegative.md)). Only the CP3 stop
  needed this skill.

## 1. Start from existing work

Name these:

- the last credible result and its revision;
- the inputs and the imposed settings;
- the predicted quantities;
- the adjustments already tried.

Then compare what is available:

- **For a plant:** compare the affected unit fed with the paper's inlet against the same unit inside the loop, when
  that comparison is available and informative.
- **For the engine:** compare the failing internal state (where the search was) with the state the equipment actually
  reaches.
- **Saved controls:** use them where they are equivalent, before any new run.

## 2. Check the requirement and its physical limits

**The owner.** Identify who owns the target. Tell apart these three kinds of target, because each is settled by a
different observation:

- reproducing a paper;
- meeting a product grade;
- supporting a software capability.

**The physical limits.** Track each component on one basis: entering, generated, consumed, recovered and leaving.
Check:

- the degrees of freedom;
- the measured phase behaviour;
- useful limiting cases (total reflux, all of one component sent to one product).

A product can be richer or leaner than the feed in a component. Feed composition alone establishes neither feasibility
nor infeasibility.

**A minimum specification that is already exceeded.** Ask whether the caller needs:

- an inequality;
- an exact target;
- a recovery;
- an outlet flow.

**The observable.** Name a meaningful observable before any run, with its unit and tolerance, and the outcome that
would settle the decision.

Label each statement as either the source's requirement or your design assumption. Where the source gives no value,
write "not stated in the source". Never fill a value in from memory.

## 3. Consider genuinely different mechanisms

- **Keep the current baseline.** The current design, run unchanged, is the control.
- **When needed, find a different mechanism:**
  - **Invert an assumption.** For example, "this failing state is a numerical artefact" becomes "this state is real:
    does the method predict it, and does nature?"
  - **Step back from the equipment setting to its purpose** (Edward de Bono's concept fan), then forward to other
    routes. "Raise the reflux" steps back to "remove the water at the required recovery", which also opens: change
    where the water enters, separate it elsewhere, or finish the product afterwards.
  - **Transfer a mechanism by analogy,** and state where the analogy breaks.
- **Prefer a small set of alternatives that predict different outcomes.** If changing the same number would "fix" both
  options, they are one option.
- **For solver work, keep three explanations apart:**
  - the search path;
  - the physical model;
  - the behaviour at an unsupported state.

  More than one can be true at once.
- **Multiple perspectives are optional.** Use them when they reveal a missing constraint.

## 4. Choose the cheapest distinguishing observation

- **Predict before you run.** Write down what each explanation predicts, and what a negative or an inconclusive result
  would change.
- **Compare like with like.** Compare product recovery, impurities, duty and equipment on the same basis.
- **For a numerical capability, name:**
  - the supported region, as a range rather than a point;
  - representative success and refusal cases, with the message the user sees in each;
  - the expected message.
- **Discontinuous behaviour.** Where it is the concern, test the neighbouring states. A phase capability checked at a
  few points can still fail on a grid: Lab's sweep of the three-phase flash on 0.6.4 failed at 28 of 96 points with
  SRK and 32 of 96 with PR (L1, open).
- **Validation effort.** Match it to the range claimed. One test is a good starting point. A second can be warranted
  if it separates a newly exposed cause. Run the existing refusal tests as well.
- **Timing claims.** Use comparable starts, residuals, and product and recycle states. A design-specification run once
  looked faster partly because some of its solves read recycles that had not moved. A re-run with the feed fixed at
  the value found settled it ([decision 2026-11-26-08](../../../docs/decisions/2026-11-26-08-column-design-specs.md)).

## 5. Before you repair: collect, then order

Added from the work on 0.8 ([decision 2027-01-01-03](../../../docs/decisions/2027-01-01-03-skills-lessons.md)).

- **Look for relatives of the fault first.** One wrong heat of mixing (ethanol and water) led to a screen of all pairs; a list of faults costs less to repair than the same fault five times.
- **Order the list by what depends on it.** What changes the numbers of the next plants comes before them; what only annoys comes after. Otherwise the plants are simulated twice.
- **Say what is dropped first.** When a large job has parts, name in advance the part that goes if time is short (for the ions: the amines). Nobody has to argue about it later.
- **One base, then the second opinion.** Two ion models were built on one shared solver. The second then cost little, and where the two differ the user sees how sure the answer is.
- **Look at how others do it before you design,** also to find out that they do it in the same poor way: most open cost programs use the same few books
  ([decision 2026-12-26-03](../../../docs/decisions/2026-12-26-03-how-other-simulators-price.md)).
- **Stop a search that no longer changes the answer.** The price search ended with a rule ("calculated from size, ±60 %"), not with the last source. Write down what would open it again.

**Asking the person who decides:**

- One question, in everyday words, with your recommendation first and what it costs to choose the other way.
- Translate the number into what they see: "mixes 7 °C too cold" and not "excess enthalpy off by 900 J/mol".
- Say with what you compare, each time. "Within 60 %" means nothing until the other number has a name: paid, offered, estimated or printed in a book.
- Their practical doubt ("is that not too high?", "why only 60 seconds?") is a test case. It has found a reactor 15 times too large and a hidden limit.

## 6. Record and act

Give these in plain language:

- the recommendation;
- the reason;
- the evidence;
- the uncertainty;
- the owner;
- the next action.

> We recommend ___ for this use because ___. The evidence is ___. The remaining uncertainty could change ___. The
> owner is ___. The next action is ___.

**Stopping and parking.** The worker may stop, and the coordinator may park a target. A parked target says what new
evidence would reopen it.

**Where the result goes:**

- **A changed flowsheet** enters CHEPTA-Lab as a separate design variant with its own record. It is never a silent
  change to the paper's plant.
- **An engine change** follows the proposal and decision process. A new model, algorithm, interface or format needs a
  proposal first ([proposals/0000-template.md](../../../proposals/0000-template.md)). A decision goes in a new file of
  [docs/decisions/](../../../docs/decisions/).
- **A request from a plant to the engine** is one public reduced example. It names:
  - the case;
  - the operation, in plain language;
  - the block or stream;
  - the engine revision;
  - the expected physical result and the actual result;
  - the decision sought.

  Held-out plant inputs stay in CHEPTA-Lab.

**Keep these claims distinct:**

- numerical convergence;
- independent physical evidence;
- product-grade screening;
- release approval.

For an engine item, also keep its four states distinct: proposal accepted, merged, released, and verified by Lab
([docs/HANDOVER.md](../../../docs/HANDOVER.md)).

## Worked examples

These are summaries. The linked records hold the numbers. Neither case requires a rerun during a handover.

### Engine: a second liquid on the methanol compressor's path (M8)

**The failure.** Lab's methanol plant on PR + MHV1 stopped at compressor CP3 with "may split into two liquids". A real
two-liquid state occurred at an intermediate search point, while the compressor's actual outlet was vapour.

**The observations.** Three observations answered different questions:

1. **An independent calculation** (a Python cubic + MHV1 reference with its own stability test) found the same split.
   So the split was not a numerical artefact.
2. **Measured CO2 + water solubility** near the relevant conditions showed that nature splits there too.
3. **The operating path** (the compressor's P-S flash) showed that the compressor never reaches that state. The stop
   was a search defect.

**The lessons.**

- Two explanations were true at once.
- The fix changed the search and left the model and the data alone.
- The refusal at a real two-liquid state was made clearer, and returning both liquids came later, by
  [proposal 0030](../../../proposals/0030-eos-three-phase-flash.md).
- The first version of the fix broke an expected refusal (`test/columns-vll.test.js`). Running the existing refusal
  tests caught it.

**Records:**

- [decision 2026-12-01-03](../../../docs/decisions/2026-12-01-03-mhv1-flash-m7-m8.md);
- the test [test/mhv1-flash-m7-m8.test.js](../../../test/mhv1-flash-m7-m8.test.js);
- the reference [validation/python/reference_mhv1_m8.py](../../../validation/python/reference_mhv1_m8.py);
- the data [validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json](../../../validation/data/eos/king1992_carbon-dioxide_water_lle_298K.json).

### Engine: how ions enter a flowsheet (proposal 0035)

**The options.** Show every ion as a component, as the equations do; or keep whole salts in the streams and find the ions inside each liquid.

**What decided it.** The user types and buys salts, not ions. Balances, prices and crystals need whole salts too, and a unit that knows nothing of ions must go on working. So streams carry salts, and the ions are shown on request.

**The lesson.** Ask who reads the result before choosing the unknowns of the model: the inside and the outside need not be the same. The price of it: one mixture can be written with different salts, so every unit must give the same
answer for each way of writing ([decision 2026-12-31-02](../../../docs/decisions/2026-12-31-02-ion-reactions.md)).

**Record:** [proposal 0035](../../../proposals/0035-electrolytes-and-ionic-reactions.md).

### Engine: one property method for the plant or one for each unit

**The options.** Convert whole flowsheets, allow another method in columns only, or let every unit have its own.

**What decided it.** The maintainer's question: why can a column do it and a drum not? The same rule everywhere was also the smaller program: one layer around all units in place of a special case in each.

**The lesson.** When a user is surprised by a limit, first ask whether the limit has a reason. If it has none, take it away everywhere at once. What is kept at the border (flow, pressure, enthalpy) was decided before the code.

**Record:** [decision 2026-12-30-01](../../../docs/decisions/2026-12-30-01-own-method-every-unit.md).

### Engine: a purity specification the feed already exceeds (R19, "column 15")

**The request.** Lab asked a column for a minimum water purity in its bottoms that every column solved already
exceeded, because the feed was nearly pure water.

**What went wrong.** The engine's first answer advised more reflux and stages, the opposite of what helps.

**The fix.** It now says that the specification is exceeded, not out of reach, and it names the alternatives:

- a stricter purity;
- a smaller reflux or fewer stages;
- a flow specification.

**The lesson.** The question in step 2 ("does the caller need an inequality, an exact target, a recovery or an outlet
flow?") resolves the request without engine work.

**Records:**

- the input [R19-column-purity-always-exceeded.request.json](../../../validation/data/columns/lab-requests-main-415da41/R19-column-purity-always-exceeded.request.json);
- the test [test/lab-requests-063.test.js](../../../test/lab-requests-063.test.js);
- [decision 2026-11-20-03](../../../docs/decisions/2026-11-20-03-lab-requests-17-19.md).

### Plant: ethyl acetate product short of the paper's purity (CHEPTA-Lab)

**The comparison.** The saved run of the product column fed with the paper's inlet reproduced the reported purity
closely. The closed plant delivered a wetter inlet to that column. Changing the column's settings did not close the
gap.

**What was productive:**

1. Investigate what wets the inlet: the extraction step and the ethanol circulating in the plant.
2. Tell the paper's target apart from a product requirement.

The 99.90 % chase was parked, with the evidence that would reopen it.

**Records:** [Lab's case README at 7d567ac](https://github.com/FaireDose/CHEPTA-Lab/blob/7d567ac/cases/ethyl-acetate-piotrowski-2021/README.md)
(its disposition box, and the saved run `new-iso-scds11-acid0.01-bottoms140.5`).

### Plant: a tolerance miss that follows from another difference (methanol, CHEPTA-Lab)

**The comparison.** The paper's high-pressure flash liquid holds 18.5 mol % CO2. CHEPTA gives about 3.4 %, and the
measured solubility of CO2 in methanol + water near those conditions supports CHEPTA's direction. With less CO2
dissolved, less gas is released and compressed downstream, so the CO2 recycle, the compressors and several exchangers
are bound to differ from the paper by far more than any tolerance.

**What was productive:** treat the miss as the start of an explanation, not the verdict (the maintainer, 2026-12-09).
Trace each dependent quantity back to the one difference, and compare it by direction and explanation, not by
tolerance. Ask whether the paper used another model, other fitted pairs, or made a mistake. A printed value that
contradicts the paper's own balance or independent measured data is "not physical": it is excluded from the tolerance
test, but stays monitored in every comparison, with the quantities that follow from it.

**Records:** CHEPTA-Lab's pass criteria, approved by the maintainer on 2026-12-09
(`reports/lab-turn3/PASS_CRITERIA.md` in CHEPTA-Lab); [decision 2026-12-12-02](../../../docs/decisions/2026-12-12-02-turn4-decisions.md).
