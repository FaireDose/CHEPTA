// CHEPTA-Lab's requests R1 and R3 on CHEPTA 0.6.4, from its ethylene glycol plant (Shehata et al. 2024), reduced by
// Lab to small public requests (FaireDose/CHEPTA-Lab, main 7d567ac: reports/lab-turn1-handoff.md, "Technical detail",
// rows R1 and R3; the inputs copied unchanged into validation/data/columns/lab-requests-064-lab-7d567ac/; decision
// 2026-12-09-03):
//   R1  a bubble-point feed (P and VF = 0) of ethylene oxide at 3534 kPa with diethylene or triethylene glycol listed at
//       zero flow was refused: the bracket of the bubble temperature took the boiling point of every listed component,
//       and triethylene glycol has none at 3534 kPa (its critical pressure is 3320 kPa), so its vapour-pressure curve
//       was extrapolated to 775 K, where it has no finite value. Now only the components present bracket it;
//   R3  the MEG column (28 stages, a free liquid side draw on stage 4, the glycol in the bottoms asked) inside a recycle:
//       the side draw's search stopped at 80 % of the feed (98 % for Newton's method) and its refusal said "exceeded,
//       not out of reach" where the answer was a larger draw. Now the search reaches the feed less the other products,
//       the restart from the last answer keeps the bottoms specification on the draw's row, and the refusal tells "not
//       reached in the range searched" from "exceeded at every feasible rate" (CHEPTA-Lab R19's refusal is unchanged:
//       test/lab-requests-063.test.js).
// Methods: Lab's own, Wilson with an ideal-gas vapour for the glycols, water and ethylene oxide (docs/METHOD_SELECTION.md
// rule 3: polar, one liquid; the pairs with ethylene oxide and the glycol pairs are Modified UNIFAC 2.0 estimates, as
// the result says). The refusal cases use benzene + toluene with Peng-Robinson (rule 2), as the side-draw tests of
// test/columns-specifications.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";
import { system } from "../src/index.js";
import { createSystem } from "../src/thermo/system.js";
import { flash } from "../src/equilibrium/flash.js";
import { solveCascade, cascadeThermo } from "../src/units/columns/engine.js";
import { solveSpecified } from "../src/units/columns/specifications.js";
import { anyBubbleT } from "../src/equilibrium/bubble-any.js";

const DIR = "../validation/data/columns/lab-requests-064-lab-7d567ac/";
const load = name => JSON.parse(readFileSync(new URL(DIR + name, import.meta.url)));
const clone = o => JSON.parse(JSON.stringify(o));
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

// ---- R1 ------------------------------------------------------------------------------------------------------------
// The independent values, validation/python/reference_r1_bubble.py (run 2026-12-09; scipy brentq and CoolProp 8.1.0):
// ethylene oxide's own vapour-pressure record (components.json) meets 3534 kPa at 422.686312 K; CoolProp's reference
// equation of state (Thol et al. 2015, the record's source) at 422.708263 K.
const T_RECORD = 422.686312, T_COOLPROP = 422.708263;

test("R1: ethylene oxide's bubble point at 3534 kPa with triethylene glycol listed at zero flow is pure ethylene oxide's", () => {
  const r = run(load("r1-eo-teg-bubble.request.json"));
  assert.equal(r.outcome, "ok", r.error?.message);
  const T = r.value.streams.s.T_K;
  assert.ok(Math.abs(T - T_RECORD) < 1e-5, `${T}`);
  assert.ok(Math.abs(T - T_COOLPROP) < 0.05, `${T} against CoolProp ${T_COOLPROP}`);
  // Lab's control without triethylene glycol listed: the same temperature
  const c = run(load("r1-control-eo-only.request.json"));
  assert.equal(c.outcome, "ok");
  assert.ok(Math.abs(c.value.streams.s.T_K - T) < 1e-6);
  // Lab's saved output on 0.6.4: the refusal this replaces
  assert.match(load("r1-eo-teg-bubble.output.json").error.message, /extrapolated to 775\.00 K/);
});

test("R1: diethylene glycol listed, both glycols, and the dew point (VF = 1): pure ethylene oxide's too", () => {
  for (const comps of [["ethylene-oxide", "diethylene-glycol"], ["ethylene-oxide", "diethylene-glycol", "triethylene-glycol"]]) {
    const sys = createSystem({ components: comps, model: "WILSON" });
    const z = comps.map((_, i) => (i === 0 ? 1 : 0));
    for (const VF of [0, 1]) {
      const T = flash(sys, { z, P: 3534, VF }).T;
      assert.ok(Math.abs(T - T_RECORD) < 1e-5, `${comps.join(" + ")}, VF ${VF}: ${T}`);
    }
  }
});

test("R1: a trace of triethylene glycol present is bracketed by ethylene oxide's boiling point; pure triethylene glycol above its critical pressure is refused with the reason", () => {
  const sys = createSystem({ components: ["ethylene-oxide", "triethylene-glycol"], model: "WILSON" });
  // a heavy trace raises the bubble point a little (the liquid's ethylene oxide is diluted)
  const T = flash(sys, { z: [0.9999, 1e-4], P: 3534, VF: 0 }).T;
  assert.ok(T > T_RECORD && T < T_RECORD + 0.1, `${T}`);
  assert.throws(() => flash(sys, { z: [0, 1], P: 3534, VF: 0 }), e => e.code === "OUT_OF_RANGE"
    && /no component of this mixture has a boiling point at 3534 kPa/.test(e.message) && /Triethylene glycol: its vapour-pressure curve/.test(e.message)
    && /A pressure above a component's critical pressure gives it no boiling point/.test(e.message));
});

// ---- R3 ------------------------------------------------------------------------------------------------------------
// Lab's R3 input: the MEG column in its recycle (distillate -> mixer -> column)
const R3 = load("r3-side-draw-free-in-loop.request.json");
const KMOL_EG_BOTTOMS = 0.4719;   // asked

/** R3 cut open: the column fed with the valve's outlet and the loop's tear guess as a second feed (a construction). */
function standalone() {
  const req = clone(R3), fs = req.input.flowsheet, top = fs.streams.find(s => s.id === "top");
  fs.blocks.push({ id: "TOPGUESS", type: "feed", spec: { flow_kmol_h: top.guess.flow_kmol_h, T_K: top.guess.T_K, P_kPa: top.guess.P_kPa } }, { id: "P-TOP", type: "product" });
  fs.streams = fs.streams.map(s => (s.id === "top" ? { id: "top", from: "MEGCOL.distillate", to: "P-TOP.in" } : s));
  fs.streams.push({ id: "top-in", from: "TOPGUESS.out", to: "MIX.in" });
  return req;
}

/** Each component's flow in kmol/h, the sum of the named streams. */
const flows = (st, ids, comps) => comps.map(c => ids.reduce((a, id) => a + (st[id].flow_kmol_h[c] ?? 0), 0));

test("R3 cut open: the column alone reaches the side draw that meets the bottoms' glycol, near the feed less the other products; its balances close", () => {
  const r = run(standalone());
  assert.equal(r.outcome, "ok", r.error?.message);
  const st = r.value.streams, comps = R3.input.flowsheet.components;
  // the specification, met
  assert.ok(Math.abs(st["DEG+TEG"].flow_kmol_h["ethylene-glycol"] - KMOL_EG_BOTTOMS) < 1e-5 * KMOL_EG_BOTTOMS);
  // the material balance of the column, component by component: what enters leaves (an independent check, not the
  // solver's own residual)
  const into = flows(st, ["fm"], comps), out = flows(st, ["top", "MEG", "DEG+TEG"], comps);
  comps.forEach((c, i) => assert.ok(Math.abs(into[i] - out[i]) < 1e-6 * Math.max(1, into[i]), `${c}: ${into[i]} in, ${out[i]} out`));
  // the side draw: the feed less the distillate (5 kmol/h, given) and the bottoms; the bottoms hold the heavy glycols,
  // about 20 kmol/h, so the draw is about 97 % of the feed. Lab's standalone value, 1107.99 kmol/h, is of the column
  // without the recycle's 5 kmol/h (a comparison, not a target)
  const S = st.MEG.F_kmol_h, F = sum(st.fm.flow_kmol_h);
  assert.ok(Math.abs(S - (F - 5 - st["DEG+TEG"].F_kmol_h)) < 1e-6 * F);
  assert.ok(S > 0.95 * F && S < 0.99 * F, `${S} of ${F}`);
  assert.ok(S > 0.8 * F, "beyond the 0.6.4 scan's 80 % of the feed");
});

test("R3: the MEG column with its free side draw inside the recycle converges; the loop's balance closes", () => {
  const r = run(R3);
  assert.equal(r.outcome, "ok", r.error?.message);
  const st = r.value.streams, comps = R3.input.flowsheet.components;
  assert.ok(Math.abs(st["DEG+TEG"].flow_kmol_h["ethylene-glycol"] - KMOL_EG_BOTTOMS) < 1e-5 * KMOL_EG_BOTTOMS);
  // the loop as a whole: the fresh feed leaves as the side draw and the bottoms (the distillate is recycled)
  const into = flows(st, ["f"], comps), out = flows(st, ["MEG", "DEG+TEG"], comps);
  comps.forEach((c, i) => assert.ok(Math.abs(into[i] - out[i]) < 1e-4 * Math.max(1, into[i]), `${c}: ${into[i]} in, ${out[i]} out`));
  const S = st.MEG.F_kmol_h;
  assert.ok(Math.abs(S - (sum(st.f.flow_kmol_h) - st["DEG+TEG"].F_kmol_h)) < 1e-3, `${S}`);
  // the later passes restart from the last answer, the specification among the MESH equations (one Newton solve)
  const tried = r.value.blocks.MEGCOL.state.solver.specifications.tried;
  assert.match(tried[0], /among the MESH equations from the last answer's profile: converged/);
});

// ---- the column's search, on a small column (benzene + toluene, Peng-Robinson) ----------------------------------------
const bt = () => {
  const sys = system({ components: ["benzene", "toluene"], model: "PR" }), P = 111.4575, z = [0.5, 0.5], F = 100;
  const T = anyBubbleT(sys, z, P).T;
  return { sys, P, opts: { sys, P_kPa: P, stages: 10, ends: { condenser: "total" }, feeds: [{ stage: 5, flows: z.map(v => v * F), H_W: F * sys.enthalpy("liquid", T, P, z) }],
    draws: [{ stage: 8, phase: "liquid" }] } };
};
// a reflux ratio and a distillate flow given, a free liquid draw on stage 8, the toluene in the bottoms asked (mol/s)
const btSpecs = value => [{ kind: "reflux_ratio", value: 3 }, { kind: "distillate_rate", value: 40 }, { kind: "component_flow", product: "bottoms", component: 1, value }];

test("a found draw restarts from the last answer among the MESH equations when the reboiler would take the bottoms' specification", () => {
  const { opts } = bt();
  const o = { ...opts, specs: btSpecs(2) };
  const r0 = solveCascade(o);
  // the draw lies beyond 80 % of the feed less the distillate (60 mol/s): 57.9 mol/s
  assert.ok(r0.adjusted[0].value > 0.95 * 60, JSON.stringify(r0.adjusted));
  const r1 = solveCascade({ ...o, start: r0, startEarly: true, startAdjusted: r0.adjusted });
  assert.match(r1.solver.specifications.tried[0], /among the MESH equations from the last answer's profile: converged/);
  assert.ok(Math.abs(r1.adjusted[0].value - r0.adjusted[0].value) < 1e-5 * r0.adjusted[0].value);
});

test("refused: a specification exceeded at every feasible rate of the side draw says so, with the largest rate", () => {
  const r = run({ capability: "solve_column", input: { components: ["benzene", "toluene"], thermo: { model: "PR" },
    feed: { flow_kmol_h: { benzene: 180, toluene: 180 }, P_kPa: 111.4575, VF: 0 },
    column: { mode: "rigorous", stages: 10, feed_stage: 5, reflux_ratio: 3, distillate_kmol_h: 150, side_draws: [{ stage: 8 }],
      specifications: [{ kind: "component_flow", product: "bottoms", component: "toluene", flow_kmol_h: 0.05 }] } } });
  assert.equal(r.error?.code, "OUT_OF_RANGE", r.error?.message);
  const m = r.error.message;
  assert.match(m, /Every column solved is higher than asked; the least at the rate of side draw 1 58\.27 mol\/s, 99\.9 % of the largest rate the side draw can take \(58\.33 mol\/s, the feed less the other products given\): the specification is exceeded at every feasible rate, not out of reach/);
  // the largest rate: the feed (100 mol/s) less the distillate given (150 kmol/h)
  assert.ok(Math.abs(58.33 - (100 - 150 / 3.6)) < 0.01);
});

test("refused: where the columns beyond the last one solved cannot be solved, the value lies outside the range searched (not \"exceeded\")", () => {
  // the stage solver made to fail on every draw above 53 mol/s: the toluene asked in the bottoms, 4.7 mol/s, is met
  // near 55 mol/s, so the search sees every column solved above it and cannot go on
  const { sys, P, opts } = bt();
  const failing = o => {
    const S = o.draws?.[0]?.rate;
    if (S != null && S > 53) throw Object.assign(new Error("Column: (test) the stage solver did not converge here."), { code: "NO_CONVERGENCE" });
    return solveCascade(o);
  };
  let err;
  try { solveSpecified({ ...opts, specs: btSpecs(4.7) }, failing, cascadeThermo(sys, P)); } catch (e) { err = e; }
  assert.equal(err?.code, "NO_CONVERGENCE", err?.message);
  assert.match(err.message, /was not reached in the range searched/);
  assert.match(err.message, /the columns beyond it, toward the largest rate the side draw can take, 60 mol\/s \(the feed less the other products given\), could not be solved: the value asked lies outside the searched range, so this is not a statement that the specification is exceeded at every feasible rate/);
  assert.doesNotMatch(err.message, /exceeded, not out of reach/);
  assert.ok(err.details.searched_to <= 53 && err.details.largest_rate === 60, JSON.stringify(err.details));
  // the same search with a solver that does not fail meets it
  const r = solveCascade({ ...opts, specs: btSpecs(4.7) });
  assert.ok(r.adjusted[0].value > 53 && r.adjusted[0].value < 58, JSON.stringify(r.adjusted));
});
