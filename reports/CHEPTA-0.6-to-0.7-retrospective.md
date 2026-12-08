# CHEPTA 0.6 to 0.7: retrospective of the four complete-plant simulations

Written by the CHEPTA coordinator (session_01FPbeWU4uw4v3pDoUjAjH7E) on 2026-12-08, from records it could already
read: its log `docs/HANDOVER.md` (branch `claude/trusting-euler-2prvu8`, including the part before 2026-11-27 now in
`docs/history/HANDOVER-to-2026-11-27.md` on main), the decision files `docs/decisions/2026-11-13-*` to
`2026-12-04-*`, `ROADMAP.md` ("The next gate"), `reports/lab-notes-0.6.3.md`, `reports/lab-notes-next-phase.md`, and
the Lab coordinator's handoffs as logged when they were received. No worker was started, woken or asked. The other
coordinator's retrospective was not read. "HO" below means a line or entry of `docs/HANDOVER.md` on my branch. "PR N"
means `https://github.com/FaireDose/CHEPTA/pull/N`. "Lab PR N" means a CHEPTA-Lab pull request I know only from Lab's
handoffs. Inferences are marked *(inferred)*. Where my records are silent, the text says "unknown from our records".

**Cutoff.**

- **Hold received:** 2026-12-08 11:34 UTC.
- **Repository revision:** main `53769a5`, the v0.6.4 tag (released 2026-12-04 09:09 UTC; npm serves 0.6.4). My log
  branch is at `4ea97cf`, with the cutoff entry.
- **Active runs at receipt:** none of mine. My 40 child sessions are all idle (completed or review_ready). There are no
  scheduled tasks and no background jobs. Lab side, outside my control and not contacted: the Lab coordinator
  `session_01FPbeWUJu4MrkqCuGX3UKYB`; its last known state (12-04) was a worker running the butyl acetate plant and
  Lab PR 43 (0.6.4 replay table) under AI review.
- **Queued work held:**
  - L1 (EOS three-phase flash failures);
  - W1 (workbench 60 s cap);
  - log(impurity) column steps;
  - EOS VLL on column stages;
  - workbench text cleanup;
  - builds of proposals 0031 (heat integration) and 0032 (cost).
- **Pending decisions:**
  - L1/W1 now or after Lab (asked 12-04, unanswered);
  - PR 286's liquid order (liquid 1 = the lighter);
  - PR 291 (cost) kept open by you;
  - person checks (AGENTS rule 4) of the King 1992 values, PR 278's citation, the N2 rows of PR 268, the TEG and EO
    values of PR 284, and the Seo 2024 rows.

---

## 1. Executive summary

**Intended 0.7 gate** (you, 2026-11-13): Lab simulates four complete plants from their papers and compares them stream
by stream. 0.7.0 comes only after all four pass. **At cutoff**, my records show no plant passed or failed. Ethyl
acetate and methanol close and converge on 0.6.4. Ethylene glycol and n-butyl acetate became runnable only through
data added under rule exceptions.

**First consequential divergence (E04):** the gate was set without a written pass criterion or a step that sorts
failures by cause. So each Lab phase ended in capability requests, not plant verdicts.

**Strongest explanation:** plant failures reached CHEPTA as engine work before anyone reduced them to the smallest
input and sorted them into: specification, data, engine defect, or engine limitation. Fixes were then checked at
points, and the next plant run met the next defect (E06, E21-E23, E28-E29). Scope additions shared the same release
lanes.

**Genuine progress:**
- design-spec run 108 min → about 2-5 min;
- PR+MHV1 methanol plant converges;
- three-phase EOS flash;
- release replay gate;
- TEG and water + butanediol data.

**Uncertain:** Lab's own stream comparisons, and the roster change dates.

**Hold:** dispatch frozen since 11:34 UTC; nothing running.

---

## 2. Timeline and causal map

Status words: **P** = proposal, **M** = merged on main, **R** = in a published release, **V** = verified on the Lab
plant by Lab.

| ID | Date · release/commit | Plant, unit or cross-cutting item | Expected outcome | Observed outcome and evidence | Decision or missing decision | Downstream effect |
|---|---|---|---|---|---|---|
| E01 | 11-13 · PR 241, PR 243 (M, R 0.6.2) | Cross-cutting: range policy, missing pairs | Lab's cases stop being refused for range or missing pairs | Merged; outside a record's range: calculate and warn; missing pairs estimated by Mod. UNIFAC 2.0 with a warning (decisions 2026-11-13-03, -05; HO 76-91) | You: "strict data, lenient use" | Plants could run at all. It also created a class of results that carry extrapolations. |
| E02 | 11-13 ~15:40 · before 0.6.2 | Release gate | (Mine) 0.7.0 after PR 240 | I recommended 0.7.0 on the basis of merged PRs (HO 89) | You: 0.6.2 next, 0.7.0 only once Lab has solved its first four cases (HO 93) | **First over-broad reading of local success.** Caught the same day by you. |
| E03 | 11-13 17:40 · v0.6.2 (9fa4c02) | Release | Lab reruns its four cases | Released. Lab phase 1 on 0.6.2 (HO 96, 123) | — | — |
| E04 | 11-13 ~19:50 | Gate definition | Four complete plants from papers, stream by stream. Roster from Lab's CANDIDATE_PROCESSES: CO2→methanol (Medrano-Garcia 2025), ethyl acetate (Piotrowski & Kubica 2021), ethanol→ethylene (Van der Borght 2019), cumene→phenol (paper missing) | Gate recorded (HO 125-130; ROADMAP "The next gate" item 4). No streams, tolerances, property method, pinned version or rule for wrong paper values written down. Lab promised a per-plant dataset table before runs. | **Missing decision:** the pass criterion per plant, and who classifies a failure | **First consequential divergence.** No phase could end in "pass/fail". Each ended in requests. |
| E05 | 11-14 15:57 · 0.6.2 | Ethyl acetate (EA-8…15), methanol (M1-M4; paper now Campos 2022) | Requests are engine gaps | Batch approved by you. CHEPTA phase: PR 250 design specs, PR 251 column fixes, PR 252 strict mode; all M on 11-17/18 (HO "Queue" 0b) | Roster paper change Medrano-Garcia → Campos: when and why unknown from our records | 3 PRs, about 25 tests added |
| E06 | 11-14 16:45 · PR 254 | Ethyl acetate plant | Recycle safeguards make the plant converge | Worker E: the plant does not converge because of **its specification**. Column 11's bottoms at 141.5 kmol/h takes 0.42 kmol/h more ester than is formed (HO "16:45") | Engine work went on (PR 254). You, 11-18: "you invent things that are not done in simulators … look at the specs" → retries removed (HO "08:30") | First evidence that a Lab failure was a specification problem. No triage rule followed from it (I2). |
| E07 | 11-14 17:54 – 11-17 · P 0024 | EA column 11 (two liquids with acetic acid) | Columns with a second liquid | Proposal 0024 (PR 253); your choice "A" (1 mol %) (HO "2026-11-17") | Accepted | Started the VLL column line |
| E08 | 11-17/18 · PR 255 | EA column 11; 0.6.3 gate | Column 11 with acid converges → release 0.6.3 | It converges, all 7 inputs (HO "17:50"). You, 11-18 07:39: "we do not release now … rigorous LLV … like RadFrac" (HO "2026-11-18 08:10") | Release criterion changed from "Lab's column converges" to a general capability | 0.6.3 moved from 11-18 to 11-27: proposals 0025, 0026, then 0027-0029 |
| E09 | 11-18 11:05 | Cross-cutting | — | You: "recap all the points on hold … fix important ones before going to next version" | PR 257 (balance check), 0025 step 1, M5 condenser added | More scope in the same release |
| E10 | 11-19 22:50 · main 415da41 | Methanol (condenser), regression | Lab checks M5 and regressions | Lab PR 24 (methanol), Lab PR 25: no regressions vs 0.6.2 (HO 11-20 13:40, 19:20) | — | — |
| E11 | 11-20 19:20 | EA speed; req 16-19; CO2; M6; M4 | Lab's priorities 1-8 | You: all eight into 0.6.3. My release list omitted PR 250-252 (HO 11-20 09:35). You asked for one best-case simulation per plant for regression checks (HO 11-20 09:35). | **Missing decision:** where those per-plant cases live. CHEPTA's replay later holds only one Lab plant (E27). | 0.6.3 grows again |
| E12 | 11-20 → 11-25 · PR 264, PR 266, PR 268 (M, R 0.6.3) | Methanol: CO2 in the liquid; N2 sets | CHEPTA's 3.4 % CO2 vs the paper's 18.5 % | Measured data say about 2-3 %. The paper's (Aspen) 18.5 % is not physical. PR k_ij too high; PR+MHV1 follows the data. N2 MHV1 sets missing: the pair list had been made from Lab's *first* separator and never rechecked (decision 2026-11-20-01; HO 11-25) | You: build N2 sets; move the methanol cases to PR+MHV1. **Missing decision:** how a stream comparison treats a paper value judged non-physical. | Routed methanol to PR+MHV1 (E18 → E19) |
| E13 | 11-20 19:53 → 11-25 | Cross-cutting | Workers A, C finish | Both stopped on the usage limit for five days; main unchanged (HO 11-25) | — | Five days with nothing moving |
| E14 | 11-25/26 · PR 267, PR 269, PR 271 (M, R 0.6.3) | EA design-spec case (ds-ethanol0.0004) | Under 10 min | 108 → 14.9 min (0027); my run 13.6 min. 0028: 208 s (HO 11-26 12:55) | You: 0028 as a general column feature (11-26 06:35) | Speed line |
| E15 | 11-26 13:50 → 11-27 08:35 · PR 272, PR 274 | EA design-spec case | 0028's 208 s stands | My check: part of the 208 s came from **stale recycle reads**. Fixed: 297 s. Fixed-feed replay matches within 1.8e-6 (HO "13:50", "15:30", 11-27 "08:35") | Accepted; target met as defined (ROADMAP item 2) | **Rework loop closed by a distinguishing check.** Not a defect seen by Lab. |
| E16 | 11-25 19:00 · PR 265 (R 0.6.3) | EA "column 15" (SCDS15, waste-water bottoms) | Request 19: "refuses 0.9999 it exceeds" | Specification problem, not refusal: a purity equality met at every distillate rate fixes no column (HO 11-25 19:00) | Advice in 0.6.3 notes (row 13, advice 3) under the label "column 15", without the plant's name | Lab applied it to the methanol column (E19) |
| E17 | 11-26/27 · PR 273 (M, R 0.6.3); PR 272 into wrong base → PR 274 | Methanol M6; 0029 spec package | M6 converges on Lab's feed | Column alone ok (PR 7 s; PR+MHV1 20 s); 9/10 PR plants ok; `plant-vl-boilup` still fails; PR+MHV1 closed plant stops at MIXER1 / CP3 (HO 11-27 08:50) | Released as known limits | Carried into 0.6.4 |
| E18 | 11-27 09:35 · v0.6.3 (b6598a5) | Release + notes | Lab can run its plants | Notes list 14 features. Claim 2: "time limit … reports … the best point so far". Advice 2: move methanol to PR+MHV1, known limit stated (lab-notes-0.6.3.md l.17, 60-61). You: no 0.6.2 reruns; no new simulation while a chemical is missing; skills only after the four plants (HO 11-27, ROADMAP item 6). | Release | Claim 2 had been shown on the design-spec path only *(inferred: it was not tested on a single column's spec search)* |
| E19 | 12-01 18:33 · 0.6.3 (V partly) | Methanol; EG; BuAc; EA col 15 | Lab's phase on 0.6.3 | **Methanol PR k_ij:** product flows within 0.2 % of the paper; CO2 recycle 7× smaller. **PR+MHV1:** M7 (31 K root), M8 (no split found), M9 (column specs time out with **no best point**). **"Column 15":** asked which. **EG (Shehata 2024):** blocked, TEG missing. **BuAc (Al-Rabiah 2022):** watch list. (HO 12-01 18:33) | Roster now EG and BuAc in place of ethanol→ethylene and cumene: date and reason unknown from our records | M9 contradicts claim 2 of E18; leads to E21-E26 |
| E20 | 12-01 18:55 → 12-02 · PR 277, PR 278 (M, R 0.6.4) | Cross-cutting: agent toolkit review | — | You: review and implement the toolkit first, then fix CHEPTA. Duty predictor HE5 77 → 8 s. My audit of Lab's EG case: 5 of 32 checks outside rounding; evaporators remove 29.8 % of the water against the paper's "about 75 %" (HO 12-01 18:55; lab-notes-next-phase) | Done | Toolkit first; EG audit finding not yet resolved by Lab |
| E21 | 12-02 06:50 · PR 279 (M, R 0.6.4, V) | Methanol PR+MHV1 | M7, M8 fixed; plant runs | M7 was a CHEPTA defect (MHV1 γ overflow) → fixed. M8 is real physics: MHV1 predicts two liquids (independent Python reference; King 1992). CP3 P-S search fixed. **Plant next stops at CP1**, loop iteration 7 (HO 12-02 06:50) | Two-liquid EOS: proposal later; Broyden step kept non-negative | **Fix worked; next run exposed a different defect** |
| E22 | 12-02 18:26 · PR 283 (M, R 0.6.4, V) | Methanol PR+MHV1 | Broyden non-negative closes the plant | Broyden had clipped five flows silently. CP1 isentropic flash BAD_INPUT (start at 92 K). Both fixed. Plant converges in 51 iterations; **not compared with the paper** (HO 12-02 08:35, 18:26) | — | **Fix worked; next defect found and fixed in the same task** |
| E23 | 12-02 08:37 → 19:02 · PR 282, PR 285 (M, R 0.6.4, V) | Methanol M9; `plant-vl-boilup` | M9 specs solve | 693 → 20 s etc. `plant-vl-boilup` "converges on 0.6.3 too; could not reproduce; closed". With PR 279 on main, the M9 test **fails on main** (42 K start → OUT_OF_RANGE); fixed by PR 285 (HO 12-02 18:20, 19:02) | Each PR was verified against main alone | **Passing PR test read as passing on main** |
| E24 | 12-02 → 12-03 14:55 · P 0030, PR 286 (M, R 0.6.4) | EOS three-phase flash (from M8) | PR/SRK return L1+L2(+V) | Built and validated **at points**: Python Gibbs reference, thermo FlashVLN (2e-6), water + cyclohexane (0.19 K), Gomis, King. No sweep over a Lab operating range (decision 2026-12-02-06; HO 12-03 14:55) | You: in 0.6.4; "liquid 1, liquid 2 and vapour" | Released (E27); Lab found L1 (E28-E29) |
| E25 | 12-02 18:43 → 12-03 14:50 · PR 284 (M, R 0.6.4) | EG: TEG, water+TEG, EO+water | EG unblocked | TEG added (ChemSep as is). Water+TEG fitted (NRTL 1.59 K) **with your exceptions** (2009 set out, 1 K rule waived). DEG+TEG estimated. EO+water not fitted. EO above Tc: Lab's 195 °C instead of the paper's 199-203 °C stands (HO 12-02 18:43, 12-03) | Exceptions by you; rule-4 checks open | EG runnable with workarounds whose limits were not tested |
| E26 | 12-03 20:02 → 12-04 · PR 289, PR 292 (M, R 0.6.4) | BuAc: water + butanediol, 3 missing pairs | A measured set to replace ChemSep's false split | No open data for 3 pairs. Seo 2024 found, with a licence conflict. Rule-2 relay blocked the worker, so I wrote the data files. You overrode the 1 K end rule. T-dependent sets predict two liquids at 414-492 K → refused. Constant NRTL/UNIQUAC 3.9 K written as default **outside the 2.5 K limit** by exception. Wilson 3.61 K; T-dependent Wilson rejected on excess enthalpy, 21.5 kJ/mol off (HO 12-03, 12-04) | Your exceptions | BuAc runnable; quality warning; isomer to confirm (I11) |
| E27 | 12-04 09:09 · v0.6.4 (53769a5) | Release | Lab's 0.6.4 items fixed | 2010 tests, 0 fail; replay 7/7 (plant 224 s). The replay has **no three-phase EOS case**. Version footer had read 0.6.2 because the version-0.6.3 sync branch was never merged (decision 2026-12-04-02) | Released | — |
| E28 | 12-04 · Lab PR 43 (AI review, not person-checked) | All | Fixes verified on Lab's inputs | M7, M8, M9, PR+MHV1 methanol (51 it, 328 s), EA (identical, 122 s vs 2776 s) better. **New:** W1 (workbench stops at 60 s), L1 (SRK three-phase flash fails at 340 K / 200 kPa). I relayed L1 as one point with "use PR meanwhile", and `plant-vl-boilup` as "better" (HO 12-04) | — | Over-broad relay |
| E29 | 12-04 · Lab correction | L1; `plant-vl-boilup` | — | L1 fails at 28/96 grid points (SRK) and 32/96 (PR), scattered; PR fails too. `plant-vl-boilup` is the **same** as 0.6.3 (HO 12-04, last Lab entry) | **Missing decision:** L1/W1 now or after Lab | Open |
| E30 | 12-04 → 12-08 11:34 | All four plants | Lab finishes BuAc, then EG, then EA SCDS15 | BuAc worker running (last known). EG waits for Lab PRs 40/41 and a Table 3 recheck. **HOLD** at 11:34 UTC | Hold | — |

```mermaid
flowchart TD
  classDef div fill:#fde2e1,stroke:#b42318,stroke-width:2px;
  classDef open fill:#fff4d6,stroke:#9a6700;
  classDef closed fill:#e3f4e8,stroke:#1a7f37;

  E02["E02 0.7 proposed on merged PRs"] -->|caused| E04["E04 gate: 4 plants, no pass criterion, no triage<br/>FIRST DIVERGENCE"]:::div

  subgraph S1["Branch A: requests without triage"]
    E05["E05 Lab batch → engine PRs"] -->|caused| E06["E06 EA failure = its specification"]
    E06 ---|next| E16["E16 'column 15' = specification"]
    E16 -->|caused| E19c["E19 Lab applies advice to wrong column"]
  end
  E04 -.->|inferred| E05

  subgraph S2["Branch B: scope in the release lane (your decisions)"]
    E08["E08 0.6.3 held for RadFrac-rigorous VLL"] -->|caused| E09["E09 on-hold items added"]
    E09 ---|next| E11["E11 all 8 Lab items in 0.6.3"]
    E11 ---|next| E20["E20 toolkit review before fixes"]
  end
  E04 -.->|inferred| E08

  subgraph S3["Branch C: methanol method chain (rework loop)"]
    E12["E12 paper CO2 non-physical → PR+MHV1"] -->|caused| E18["E18 0.6.3 advice: use PR+MHV1"]
    E18 -->|caused| E19["E19 M7, M8, M9 on PR+MHV1"]
    E19 -->|caused| E21["E21 M7 fixed, M8 real"]
    E21 ---|next| E22["E22 CP1, Broyden fixed; plant converges"]:::closed
    E19 -->|caused| E23["E23 M9 fixed alone; main red → fixed"]:::closed
    E21 -->|caused| E24["E24 EOS 3-phase flash, point checks"]
    E24 -->|caused| E27["E27 0.6.4, replay has no 3-phase case"]
    E27 -->|caused| E28["E28 Lab: L1 at one point"]
    E28 ---|next| E29["E29 L1 on 28-32 of 96 points, PR too"]:::open
  end

  subgraph S4["Branch D: speed (loop closed)"]
    E14["E14 108 min → 208 s"] -->|caused| E15["E15 stale reads found; 297 s; fixed-feed replay"]:::closed
  end
  E11 -->|caused| E14

  subgraph S5["Branch E: data for the new plants"]
    E19b["E19 EG, BuAc on roster"] -->|caused| E25["E25 TEG, water+TEG by exception"]:::open
    E19b -->|caused| E26["E26 water+butanediol by exception"]:::open
  end

  E29 -.->|inferred| E30["E30 HOLD, no plant verdict"]:::open
  E25 ---|next| E30
  E26 ---|next| E30
```

Key: solid arrow = caused (the record shows the link); dashed arrow = inferred; plain line labelled "next" = happened
next, no causal claim. Red = first divergence; green = loop closed; amber = open at cutoff.

Uncertainty of the dashed links:

- **E04 ⇢ E05 and E04 ⇢ E08.** My records show no pass criterion was written. They cannot show that one would have
  stopped E05's batch from being sent wholesale, or stopped E08's change of the 0.6.3 condition. You may have widened
  scope on purpose in any case.
- **E29 ⇢ E30.** The hold may have other reasons that I do not know.

---

## 3. Detailed issue analysis and unfinished state

Classes: **SI** = scientific iteration, **AR** = avoidable rework, **WM** = waiting on the maintainer, **NL** = newly
exposed limitation.

### I1. The gate had no pass criterion (E04) — WM, then AR

- **Expectation:** four plants "pass" when compared stream by stream.
- **Evidence then:**
  - ROADMAP item 4 points to Lab's CANDIDATE_PROCESSES for "plants and status".
  - No tolerance, stream list, property method, pinned version, or rule for paper values that are wrong was written in
    CHEPTA.
  - Lab promised a per-plant dataset table (HO 11-13). I did not record receiving it *(unknown from our records whether
    it was sent)*.
- **Decision:** none.
- **First detectable:** 11-20. Campos 2022's 18.5 % CO2 was found to be non-physical (decision 2026-11-20-01), so the
  methanol plant can never match the paper on that stream.
- **Next attempt:** none.
- **Status:** open. No plant is recorded as passed or failed.
- **Roster:** the four plants changed from E04's list to ethyl acetate, methanol (Campos 2022), ethylene glycol and
  n-butyl acetate. The when and why are unknown from our records; the first CHEPTA record of the last two is 12-01
  (E19).

### I2. Plant failures entered CHEPTA before triage (E06, E16, E20) — AR

- **Expectation:** Lab's requests are engine gaps.
- **Evidence then:** three times, the cause was the plant's specification or data, not the engine:
  - EA column 11's bottoms took more ester than was formed (E06, 11-14);
  - "column 15" asked for a purity equality that its feed already exceeded (E16, 11-25);
  - Lab's EG evaporators remove 29.8 % of the water against the paper's "about 75 %" (E20, 12-01; not resolved).
- **Decision:** the specification findings were answered as advice; no triage step was introduced. You rejected
  CHEPTA-side "too little entrainer" warnings (11-19: "the person should learn this from LL curves").
- **First detectable:** 11-14 16:45.
- **Next attempt:** the 0.6.3 notes advised Lab to respecify.
- **Status:** a triage step is still absent. *(Inferred.)* The real fix belongs to how Lab files requests, and that is
  outside CHEPTA.

### I3. Scope grew inside the release lanes (E08, E09, E11, E20, E24) — WM (your decisions), with SI inside

- **Expectation:** 0.6.3 follows Lab's column 11.
- **Evidence then:** column 11 converged (E08), and you then asked for RadFrac-level VLL. Over 11-18 to 12-04 the
  lanes also took:
  - 0025, 0026 and 0029;
  - the toolkit review (E20);
  - the advanced design review;
  - heat integration (0031) and cost (0032) proposals;
  - workbench catch-ups.
- **Decision:** yours, each recorded.
- **Effect:** 0.6.3 slipped by nine days. The four-plant work waited for those releases.
- **Status:** delivered. Most of it is real capability, but it was not measured against the gate.

### I4. EA design-spec speed (E14-E15) — SI, closed

- **Expectation:** under 10 min.
- **Evidence:** 108 min, then 14.9 min, then 208 s. My check of PR 272 showed that some of the 208 s solves read
  recycles that had not moved. Corrected: 297 s, and then 249 s on PR 273. A fixed-feed replay at tolerance 1e-7
  matched within 1.8e-6.
- **Decision:** target met as defined (11-27).
- **Lab:** identical answer at 122 s on 0.6.4, against 2776 s before (Lab PR 43; AI review).
- **Status:** closed.
- This is the model loop: a local success was doubted, a measurement that tells the explanations apart (the
  fixed-feed replay) settled it, and the result was recorded.

### I5. The methanol method chain (E12, E18, E19, E21-E22) — NL, mostly closed

- **Expectation:** after the CO2 finding, the methanol cases move to PR+MHV1.
- **Evidence then:** the 0.6.3 notes stated that the closed plant on PR+MHV1 stops (E18). Lab's runs then found M7, M8
  and M9 on that path. The fixes came in sequence, and each one exposed the next stop:

  | Stop | Kind | Event |
  |---|---|---|
  | MIXER1 | defect | E21 |
  | CP3 | real two liquids, plus a search defect | E21 |
  | CP1, Broyden clip | defect | E22 |
  | CP1 isentropic flash | defect | E22 |

- **Status:** the plant converges on 0.6.4 (Lab confirms 51 iterations, 328 s).
- **Not done:** a comparison of the PR+MHV1 plant with the paper, stream by stream; and the decision on how to treat
  the paper's non-physical 18.5 %.
- **N2:** the missing N2 sets were AR. The pair list made for Lab's first separator was never rechecked when the plant
  changed. PR 268 added a coverage script (`validation/pair_coverage.mjs`).

### I6. M9 passed alone, failed on main (E23) — AR, closed

- PR 282 was verified against main; PR 279, ready at the same time, changed the error a column start throws. After
  both merged, the M9 test failed on main. First detectable when PR 282 was verified, by testing the stack of ready
  PRs in merge order.
- PR 285 fixed it the same day.

### I7. EOS three-phase flash L1 (E24, E27-E29) — NL, plus an over-broad claim; open

- **Expectation:** PR 286 handles L1+L2+V for PR and SRK.
- **Evidence then:** five independent point checks. There was no sweep over a requester's operating range, and no
  replay case.
- **Lab:** 28/96 (SRK) and 32/96 (PR) grid points fail, scattered.
- **My relay** (one point; "use PR meanwhile") went beyond Lab's first message, and Lab corrected it.
- **First detectable:** at PR 286's verification, with a grid sweep near the three-phase boundary.
- **Status:** open, held (the decision is due from you).

### I8. W1: workbench stops every solve at 60 s — NL, open

- PR 281 added a project time limit to the workbench. *(Inferred)* no test ran a workbench solve longer than 60 s.
- **First detectable:** PR 281's screenshots and tests, if a long solve had been part of them.
- **Status:** open, held.

### I9. "Column 15" (E16, E19) — AR, closed by explanation

- A label used in requests and answers without the plant's name.
- Answered in `reports/lab-notes-next-phase.md` (SCDS15 of the ethyl acetate plant).
- Whether Lab has redone its methanol column run is unknown from our records.

### I10. Ethylene glycol data (E19, E25) — SI with WM, partly open

- **Done:**
  - TEG added;
  - water + TEG fitted under two exceptions;
  - DEG + TEG kept as an estimate.
- **Not done:**
  - EO + water has no measured fit (Lab uses ChemSep Wilson);
  - no open data for MEG + TEG, EO + TEG, or EO above its Tc (Lab runs 195 °C instead of 199-203 °C).
- The limits of these workarounds (Wilson for EO + water; 195 °C) were not tested against the plant's sensitivity.
- **Status:**
  - the person checks are open;
  - Lab's EG run on 0.6.4 had not started (waits for Lab PRs 40/41 and a Table 3 recheck);
  - the 29.8 % vs 75 % evaporator gap is unexplained.

### I11. Water + butanediol fit decision (E26) — SI under exceptions; WM for checks

- **Expectation:** replace ChemSep's set, which predicts two liquids that are not measured.
- **Evidence:**
  - Seo 2024's four isobars; the point test shows mean |dy| 0.020 at 101 kPa;
  - T-dependent sets fit to about 2.25 K but predict a split at 414-492 K, so they were refused under section 5;
  - constant sets at 3.9 K were written as default by your exception (limit 2.5 K);
  - Wilson's T-dependent set was rejected because it misses the excess enthalpies by 21.5 kJ/mol. That check used a
    measurement that tells the explanations apart.
- **What went well:** the two-liquid rule and the excess-enthalpy check worked.
- **Avoidable:**
  - the rule-2 relay block: I sent the rows by message, and the worker rightly refused them;
  - the licence question: settled only after you downloaded the file.
- **Uncertain:**
  - Seo's fitted Table 3 is 1,4-butanediol, and 2,3-butanediol was not fitted (stereo form). My records do not show
    which isomer Lab's butyl acetate plant uses. *(Check before Lab relies on it.)*
  - The data's own consistency at 101 kPa.
- **Status:** merged and released; the Seo rows are unchecked by a person.

### I12. `plant-vl-boilup` — AR (claims)

- Reported failing on 0.6.3 (E17). Closed by PR 282 as "could not reproduce" (E23).
- I relayed Lab's 0.6.4 result as "better"; Lab corrected it to "same".
- Closing an item on non-reproduction, without the original failing input and version, left its status ambiguous.

### I13. Release and review practice — AR

- The version sync branch was never merged (footer read 0.6.2).
- Two PRs (PR 258, PR 272) were merged into a non-main base, which needed PR 259 and PR 274.
- Person checks (rule 4) were deferred for data that shipped in 0.6.3 and 0.6.4: N2 rows, King values, TEG and EO
  values, Seo rows.
- The release replay (PR 288, from 12-03) holds one Lab plant and no new-capability case.

### I14. Conditions — interruptions (not causes of the loops, but of the delay)

- **Usage limits** stopped workers on 11-14 (weekly), 11-18, 11-20 → 11-25 (five days), 11-26, 12-02 and 12-03.
- **The permission classifier** refused three worker starts (M6, Q, W) and `add_repo` for Lab.
- **A container reset** (12-04) lost the scratchpad.
- **Timings** varied by about a third between machines.

### (a) My coordination mistakes

1. **E02:** I recommended 0.7.0 on the basis of merged PRs (11-13).
2. **E11:** the release list for Lab omitted PR 250-252; since then I build it from the merge log.
3. **Lost log pushes:** from 11-20 to 11-26 my log commits went to a detached HEAD, and an output filter hid the failed
   push (HO 11-26 06:50). The log was not durable for six days.
4. **Wrong brief to D:** my brief said "fit ThermoML" where the agreed decision said IAPWS G7-04; this became question
   (a) of PR 268.
5. **Misread answer:** I read "points 1-3" as PR 272's when other questions were also open (HO 11-26).
6. **Over the worker limit:** three workers ran at once for a few minutes on 11-26, above the two-worker rule.
7. **E23:** I verified ready PRs each against main, not as the stack in merge order.
8. **E28:** I relayed L1 and `plant-vl-boilup` beyond Lab's evidence.
9. **E26:** I relayed data rows to a worker, which conflicts with rule 2.
10. **E18 claim 2:** the time-limit "best point" claim was written from the design-spec path only; I did not ask for
    it on a column's own spec search.
11. **Worker briefs:** my briefs (HO "How to start a worker") asked for an independent reference and an open worked
    example. They did not ask for Lab's own request file as the acceptance test, a sweep over Lab's operating range, or
    the plant-level effect. That shaped E23, E24 and I8.
12. **No gate check:** I did not tell you when a scope addition would delay the gate; my records show no such note.

**What worked:**
- every PR was verified locally before it was declared ready;
- the stale-recycle catch and the fixed-feed replay;
- tracing the N2 gap to its cause;
- tracing the version footer to its cause;
- the release replay;
- keeping CHEPTA and Lab phases apart.

### (b) Contributing instructions, skills and conditions

- **Task guide.** `CLAUDE.md` routes to `AGENTS.md`, `DATA_RULES.md`, `METHOD_SELECTION.md` and `UI_GUIDE.md`. These
  cover data and method choice well. None of them covers reproducing a Lab failure, classifying it, or proving a fix
  on the requester's inputs.
- **Property method.** METHOD_SELECTION was followed. The methanol move to PR+MHV1 came from measured data (E12): sound
  science that exposed four defects downstream.
- **Version.** Lab pinned releases; CHEPTA workers worked from main. Interactions between ready PRs went untested
  (E23).
- **Operating range and acceptance test.** These were not in the worker briefs (a.11) or in the gate (I1).
- **Skills.**
  - `ai/skills/chepta-contributor` (with two cards added 11-27) is a distributable for chat users. It is not in
    `.claude/skills/`.
  - My brief template does not name it. *(Inferred: workers could not reach it from their prompt; the prompts
    themselves are not in my records.)*
  - The fitting and simulator-building skills were deferred until after the four plants (ROADMAP item 6). The
    iterations ran without the skills now proposed to come first.
- **Decision rights.**
  - You answered several workers directly in their sessions (11-14, 11-18, 11-19). It was efficient, but twice I
    learned of a decision only by reading the transcripts.
  - Rule exceptions (1 K rule, the 2.5 K limit) were granted case by case, with no record of what evidence would undo
    them.
- **Incentives.** *(Inferred.)* "All Lab items into the release" plus "fail loudly" pushed toward many small engine PRs
  per request. Nothing rewarded proving that a failure was not the engine's.

### (c) Parked items, outstanding decisions, last artifact

| Item | State | Last artifact |
|---|---|---|
| L1 EOS three-phase flash failures | open, held | Lab's correction (HO 12-04); decision 2026-12-02-06 |
| W1 workbench 60 s cap | open, held | Lab PR 43 (HO 12-04) |
| L1/W1 now or after Lab | your decision, unanswered | HO 12-04 |
| PR 286 liquid order (liquid 1 lighter) | your decision | decision 2026-12-02-06 |
| EOS VLL on column stages | later proposal | decision 2026-12-02-06 |
| log(impurity) column steps | open item | DECISIONS.md open items (from PR 281) |
| Workbench text cleanup (hx, pipe, My data, Project) | open | decision 2026-12-02-02 |
| 0031 heat integration build | accepted, not started | PR 290, decision 2026-12-03-03 |
| 0032 cost | PR 291 open by your choice | PR 291 (head bce6510 + merge) |
| Person checks: King 1992, PR 278 citation, N2 rows, TEG/EO values, Seo rows | open (rule 4) | PRs 268, 278, 279, 284, 289/292 |
| Methanol: paper's 18.5 % CO2 in the comparison | missing decision | decision 2026-11-20-01 |
| EG evaporator water 29.8 % vs about 75 % | unexplained | reports/lab-notes-next-phase.md |
| Butanediol isomer of the BuAc plant | to confirm | decision 2026-12-04-01 |
| Per-plant pass criterion | missing decision | ROADMAP "The next gate" item 4 |
| Per-plant regression cases (your 11-20 request) | not built in CHEPTA | HO 11-20 09:35; replay has one Lab plant |

### Smallest change that might have broken each loop (hypotheses)

- **Gate loop (I1):** before the first Lab phase, write one line per plant: the streams compared, the tolerance, the
  method, the pinned version, and what happens when the paper's value is unphysical.
- **Request loop (I2, I9):** a request carries the smallest reproducing input and one of four labels, filled in by
  Lab: specification, data, engine defect, engine limitation. A CHEPTA PR then passes that file.
- **Point-check loop (I7, I8, E18 claim 2):** each new capability is swept over the requester's operating range, and
  added to the replay, before a release names it.
- **Integration loop (I6):** test the ready PRs as a stack, in merge order.
- **Relay loop (E28, I12, a.8, a.9):** relay Lab's numbers verbatim, with their basis. Close nothing on
  "could not reproduce" without the original input.
- **Data-exception loop (I10, I11):** state with each exception the measurement that would reverse it (an excess
  enthalpy, a liquid-liquid point), and test the workaround's limit on the plant.

### The provisional 0.7 sequence

Skills for fitting and for building a simulator, carrying the review's lessons (test the limits of workarounds, find a
measurement that tells explanations apart, test whether a lesson transfers), then one more complete flowsheet:

- **It would address** the core of I2, I7, I10 and I11. Failures would be classified with a distinguishing measurement
  before engine work; workarounds like "use PR meanwhile", 195 °C or Wilson for EO + water would be tested at their
  limits; and point fixes would be tested for transfer to a range.
- **It would leave** I1 (no pass criterion for the four existing plants: none is passed or failed); the open L1 and W1
  defects; the person checks; the release practice of I13 and the stack testing of I6; scope intake into the release
  lanes (I3); and the usage-limit conditions (I14). Skills shape how a worker acts; they do not change gates, release
  steps or decision rights.
- **The fifth simulation must show:**
  - a pass criterion written before the run;
  - a pinned version;
  - every failure reduced to a smallest input and classified, with the measurement that decided it, before any CHEPTA
    request;
  - each workaround's limit tested over the plant's operating range;
  - at least one lesson from the four plants transferring, meaning a defect class caught before the plant run finds it;
  - a stream-by-stream verdict, with the number of CHEPTA rounds and the elapsed time compared with the four.

It should be a plant no CHEPTA-writing session has seen, as for Lab's held-out cases.
