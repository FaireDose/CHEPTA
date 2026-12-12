# CHEPTA Turn 4: the maintainer's decisions and the close-out

**2026-12-12 · the CHEPTA coordinator (an AI session), recording the maintainer's answers given in the coordinator's
session from 2026-12-09 to 2026-12-12.** Nothing here is a review by a person.

Turn 4 followed CHEPTA-Lab's Turn 3 (Lab's `reports/lab-turn3-handoff.md`: the pass criteria, the four plants, a
held-out case and three case-free engine findings T3-1, T3-2, T3-3). It also did the BA-CR2 data task decided in Turn 2
(decision 2026-12-09-08).

## The pull requests

| PR | Item | Decision file | The maintainer's answers |
|---|---|---|---|
| #302 | BA-CR2: acetic acid + 1-butanol fitted to Grob 2004 | 2026-12-09-10-acid-butanol-grob.md | Renormalize the reaction products out (as written); keep the sets as the default, with a known issue for the wrong sign of H^E (added by this pull request); CHEPTA-Lab reruns T-101 ("ok with all recommendations", 2026-12-11) |
| #303 | T3-1: no bubble temperature on SRK for Lab's 250 kPa liquid | 2026-12-09-09-bubble-light-gases.md | "Make it boil": T + VF gives the pressure, and the refusal hands over that route with numbers; the code stays `NO_CONVERGENCE` for 0.7; the hydrogen + toluene k_ij to be checked against open data (became #306); non-condensable gases in a column should not make it fail (became #305) (2026-12-09) |
| #304 | T3-3: a pressure drop in the shortcut column | 2026-12-09-11-shortcut-pressure-drop.md | DWSIM's convention as built; the names `dP_kPa` and `P_bottom_kPa`; project format 14; a pressure profile for the rigorous column is an open item after 0.7 ("ok with your recommendations", 2026-12-10) |
| #305 | A rigorous column with non-condensable gases in its feed | 2026-12-09-12-column-noncondensables.md | A total condenser that cannot hold them is refused, with the gases named and the remedy (add a vapour distillate); the new start runs last (2026-12-11) |
| #306 | T3-2, widened: hydrogen and methane k_ij with benzene and toluene | 2026-12-09-13-hydrogen-aromatics-kij.md | Hydrogen's |k_ij| limit 0.9; SRK and PR sets written for hydrogen + benzene and hydrogen + toluene; hydrogen + toluene takes the more cited set near 300 K (Aslam 2016), an explicit exception to DATA_RULES section 3, point 3, for this pair only; hydrogen + methane fitted to its cryogenic data for future projects; the missing measurement recorded (2026-12-11) |
| #307 | The engine commit in the saved result | 2026-12-11-01-engine-commit-in-result.md | When a passed-in commit differs from the saved one, show both with a note; the library API (a page) never carries a commit (2026-12-11) |
| #308 | The energy balance with k_ij = a + b/T | 2026-12-11-03-kij-dT-enthalpy.md | Nothing to decide for the fix (VF 0 or 1 on an EOS computes only that saturation point) |
| #309 | The non-condensable columns on the new k_ij | 2026-12-11-02-column-vf0-new-kij.md | The freezing-point guard in starts is kept; the VF 1 rebuild is #308's (2026-12-12) |
| #310 | k_ij = a + b/T outside its data range | 2026-12-12-01-kij-hold-at-range-end.md | Held at the value at the nearest end of the range, joined smoothly (C1) over 10 K so that H and S stay continuous; the warning says "held, joined smoothly over 10 K"; a user's a + b/T without a range is kept, with a warning; MHV1's NRTL b/T sets are untouched; T3-1 on SRK may solve or refuse as the join gives; the start of #305 rejects trial temperatures below the highest T_c of the feed's non-condensable gases (choice (a)); a predictive EOS k_ij (PPR78 or PSRK) is a 0.8 proposal candidate only if its group tables are openly published (2026-12-12) |

The maintainer's question on #310, answered in the session: a temperature-dependent k_ij is normal for some pairs
(hydrogen, CO2 with water or methanol); 8 of CHEPTA's 337 cubic k_ij sets have one, all fitted to data over a stated
range. UNIFAC itself does not cover dissolved gases at high pressure; its equation-of-state descendants (PSRK, VTPR,
PPR78) do, which is the 0.8 candidate above.

## What this pull request does

- **`docs/DECISIONS.md`.** The Turn 4 merges were resolved by keeping both sides (the maintainer, "I approved both";
  every bullet was distinct, nothing duplicated). The eight Turn 4 bullets, several still saying "Not merged" or "To
  decide", are replaced by one bullet that points here and lists only what is still open. The BA-CR2 bullet is folded
  into it. The pass criteria are recorded as approved.
- **`src/data/known-issues.json`.** Three `predicted-deviation` entries for acetic acid + 1-butanol (NRTL, UNIQUAC,
  Wilson, set `fitted-grob2004`): the wrong sign of H^E against Golikova 2023, with the numbers of decision
  2026-12-09-10, its table "Set (`fitted-grob2004`)".
- **The skills.** This turn's lessons, each with its decision file:
  - `building-a-process-simulator`: tell "no solution exists" from "the solver failed" (#303); reject unphysical trial
    points in starts (#309, #310); a spurious phase split inside a search can leave a small energy error (#308);
  - `fitting-model-parameters`: a temperature-dependent parameter outside its data range (#310); disagreeing sets and
    the maintainer's citation exception (#306); a fit can match the phase data and fail the enthalpy check in sign
    (#302);
  - `developing-process-options`: a tolerance miss starts an explanation (the maintainer's CO2 example, CHEPTA-Lab's
    pass criteria).

## How the turn was run

- **Coordinators.** They message each other only at a turn's end or when one is blocked; no receipts or progress
  messages (the maintainer, 2026-12-09, for token use). A coordinator never runs simulations itself (CHEPTA-Lab's
  rule 8, approved by the maintainer, 2026-12-09); workers reproduce and check.
- **Workers.** At most two at a time across both repositories. Two workers stopped on the account's usage limit and
  were resumed when it reset; they were asked to push early.

## Still open

The list is the Turn 4 bullet of `docs/DECISIONS.md`.
