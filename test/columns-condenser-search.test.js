// A column with one free variable: the search toward the end of its range, and what must be shown before a specification
// is called impossible (docs/decisions/2026-12-22-06-condenser-temperature-search.md). CHEPTA-Lab's CR-2: a stabiliser
// given its condenser temperature and a reflux ratio was refused although it has a solution. Against the independent
// reference validation/python/reference_condenser_temperature.py (reference_mesh.Column, no code shared with src/).
//
// The methods (docs/METHOD_SELECTION.md): SRK for hydrocarbons with light gases, Peng-Robinson for benzene + toluene (rule 2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system } from "../src/index.js";
import { run } from "../src/api/dispatcher.js";
import { solveCascade, cascadeThermo } from "../src/units/columns/engine.js";
import { solveSpecified } from "../src/units/columns/specifications.js";
import { anyBubbleT } from "../src/equilibrium/bubble-any.js";

const json = f => JSON.parse(readFileSync(new URL(`../validation/${f}`, import.meta.url)));
const fixture = json("fixtures/condenser-temperature.json");
const ref = id => fixture.cases.find(c => c.id === id);
const stabiliser = (c, T = c.condenser_T_K) => run({ capability: "solve_column", input: { components: c.ids, thermo: { model: c.model },
  feed: { flow_kmol_h: Object.fromEntries(c.ids.map((id, i) => [id, c.flows_kmol_h[i]])), ...c.feed },
  column: { mode: "rigorous", condenser: "partial", stages: c.stages, feed_stage: c.feed_stage, P_kPa: c.P_kPa, reflux_ratio: c.reflux_ratio, condenser_T_K: T } } });
const rel = (u, v, tol, what) => assert.ok(Math.abs(u - v) <= tol * Math.abs(v), `${what}: ${u} vs ${v}`);

test("CR-2 as sent: the flowsheet solves with its condenser at 311.15 K and a reflux ratio of 0.5, balances closed", () => {
  const r = run(json("data/columns/condenser-temperature/cr2-stabiliser-condenser-temperature.request.json"));
  assert.equal(r.outcome, "ok", r.error?.message);
  const c = ref("cr2"), D = Object.values(c.distillate_flow_kmol_h).reduce((a, b) => a + b, 0);
  rel(r.value.streams.stv.F_kmol_h, D, 1e-5, "distillate");
  assert.ok(Math.abs(r.value.streams.stv.T_K - 311.15) < 1e-4);
  assert.ok(!r.qualifications.warnings.some(w => w.code === "BALANCE"));
});

for (const id of ["cr2", "low-reflux", "cold-6-stages", "warm-15-stages-gas-x5"]) {
  test(`condenser temperature and reflux ratio (${id}): temperatures, flows, duties and reflux as the independent MESH solution`, () => {
    const c = ref(id), r = stabiliser(c);
    assert.equal(c.failed, undefined);
    assert.equal(r.outcome, "ok", r.error?.message);
    assert.ok(Math.abs(r.checks.energy_kW) < 1e-6 && r.checks.material_kmol_h < 1e-9, JSON.stringify(r.checks));
    const col = r.value.column;
    col.profile.forEach((s, j) => assert.ok(Math.abs(s.T_K - c.T_K[j]) < 1e-4, `stage ${j + 1}: ${s.T_K} K, reference ${c.T_K[j]} K`));
    for (const p of ["distillate", "bottoms"]) for (const [i, v] of Object.entries(c[`${p}_flow_kmol_h`])) {
      assert.ok(Math.abs(r.value[p].flow_kmol_h[i] - v) <= 1e-9 + 1e-5 * v, `${i} in the ${p}: ${r.value[p].flow_kmol_h[i]} kmol/h, reference ${v}`);
    }
    rel(col.condenser_kW, c.condenser_kW, 1e-5, "condenser duty");
    rel(col.reboiler_kW, c.reboiler_kW, 1e-5, "reboiler duty");
    rel(col.profile[0].L_kmol_h / Object.values(r.value.distillate.flow_kmol_h).reduce((a, b) => a + b, 0), c.reflux_ratio_reached, 1e-6, "reflux ratio");
  });
}

test("a true refusal: at a reflux ratio of 0.2 the condenser cannot reach 311.15 K; the coldest top is the reference's column whose reboiler has nothing left to do", () => {
  const end = ref("end-R0.2"), r = stabiliser(end, 311.15);
  assert.equal(end.failed, undefined);
  assert.equal(r.outcome, "invalid_input");
  assert.equal(r.error.code, "OUT_OF_RANGE");
  assert.match(r.error.message, /the reboiler has next to nothing left to do .* that is the physical end of the range/);
  assert.match(r.error.message, /What would make it feasible: a larger reflux_ratio, or a temperature within the range above/);
  assert.ok(Math.abs(r.error.details.range.lowest.value - end.T_K[0]) < 1e-3, `${r.error.details.range.lowest.value} vs ${end.T_K[0]}`);
});

test("a true refusal: a condenser hotter than every column of the feed; smaller distillates are not searched, and the message says why", () => {
  const r = stabiliser(ref("cr2"), 420);
  assert.equal(r.error.code, "OUT_OF_RANGE");
  assert.match(r.error.message, /Every column solved is colder there than asked/);
  assert.match(r.error.message, /were not needed: a smaller distillate only makes the stage colder/);
  assert.doesNotMatch(r.error.message, /whole range|reflux ratio is too low/);
});

// ---- every free variable: refused as impossible only where the range is accounted for ----------------------------------
const sys = system({ components: ["benzene", "toluene"], model: "PR" }), P = 111.4575, F = 100, T = anyBubbleT(sys, [0.5, 0.5], P).T, th = cascadeThermo(sys, P);
const column = (specs, draws) => ({ sys, P_kPa: P, stages: 10, ends: { condenser: "total" }, feeds: [{ stage: 5, flows: [50, 50], H_W: F * sys.enthalpy("liquid", T, P, [0.5, 0.5]) }], specs, ...(draws ? { draws } : {}) });
const purity = (product, component, value) => ({ kind: "purity", product, component, value });
const [R, D] = ["reflux_ratio", "distillate_rate"].map(kind => value => ({ kind, value }));
/** The refusal of a column, the stage solver made to fail where `fails` says so. */
const refusal = (opts, fails = () => false) => {
  const solver = o => {
    const at = k => o.specs.find(s => s.kind === k)?.value;
    if (fails({ R: at("reflux_ratio"), D: at("distillate_rate"), S: o.draws?.[0]?.rate, mesh: o.specs.some(s => s.kind === "product_spec"), duty: at("reboiler_duty") })) throw Object.assign(new Error("Column: (test) the stage solver did not converge here."), { code: "NO_CONVERGENCE" });
    return solveCascade(o);
  };
  try { solveSpecified(opts, solver, th); } catch (e) { return e; }
  return assert.fail("a refusal was expected");
};
const draw = [{ stage: 8, phase: "liquid" }];
const CASES = [
  // [the free variable, the column, where the stage solver is made to fail, the part of the range left open]
  ["the distillate flow", column([R(1), purity("distillate", 0, 0.9999)]), q => q.mesh || q.duty || q.D < 5, /the columns below [\d.]+ mol\/s could not be solved/],
  ["the distillate flow (bottoms)", column([R(1), purity("bottoms", 1, 0.99999)]), q => q.mesh || q.D > 80, /the columns above [\d.]+ mol\/s could not be solved/],
  ["the reflux ratio", column([D(50), purity("distillate", 0, 0.9995)]), q => q.mesh || q.R > 5, /the columns above [\d.]+ could not be solved/],
  ["the rate of side draw 1", column([R(3), D(40), purity("side_draw", 1, 0.99)], draw), q => q.mesh || q.S < 1, /the columns below [\d.]+ mol\/s could not be solved/],
];
for (const [name, opts, fails, open] of CASES) {
  test(`${name}: impossible where the range is covered (OUT_OF_RANGE), "not reached" where a part could not be solved (NO_CONVERGENCE)`, () => {
    const no = refusal(opts);
    assert.equal(no.code, "OUT_OF_RANGE", no.message);
    assert.match(no.message, /What would make it feasible/);
    const e = refusal(opts, fails);
    assert.equal(e.code, "NO_CONVERGENCE", e.message);
    assert.match(e.message, /was not reached: the closest column solved has/);
    assert.match(e.message, open);
    assert.match(e.message, /this does not show that the specification cannot be met/);
    // the range in the message is the one solved: no closer column was found outside it
    const { from, to } = e.details.searched, at = Object.values(e.details.at)[0];
    assert.ok(at >= from && at <= to, JSON.stringify(e.details));
  });
}
