// CR-1 (CHEPTA-Lab; decision docs/decisions/2026-12-22-01-shortcut-partial-condenser.md): the shortcut column with a
// partial condenser takes its vapour distillate at the dew point, the reflux as the liquid in equilibrium with it, and
// the condenser's duty from the energy balance around it, so dissolved light gases no longer stop it. Against the
// independent reference validation/python/reference_shortcut_partial_condenser.py (its dew points also by the open
// thermo library), and against CHEPTA's rigorous column.
//
// The method: SRK, as CHEPTA-Lab's request; benzene + toluene with light gases is a mixture for a cubic equation of
// state (docs/METHOD_SELECTION.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const REQUEST = read("../validation/data/columns/shortcut-partial/srk-gases-partial.request.json");
const fixture = read("../validation/fixtures/shortcut-partial-condenser.json");
const refOf = id => fixture.cases.find(c => c.id === id);

const TOTAL_939EC66 = { T_distillate_K: 385.85314619789773, T_bottoms_K: 422.3500200610228, condenser_kW: 2091.8289030107844, reboiler_kW: 2357.9292144857263, N: 25.494211982677662, R: 1.4497728385661972 };

/** The request with the gases' flows times `gas` (0: without the two components) and changes to the column. */
function request(gas = 1, column = {}) {
  const q = structuredClone(REQUEST), f = q.input.feed.flow_kmol_h;
  for (const g of ["hydrogen", "methane"]) if (gas > 0) f[g] *= gas; else delete f[g];
  q.input.components = q.input.components.filter(c => c in f);
  Object.assign(q.input.column, column);
  return q;
}
const ok = q => { const r = run(q); assert.equal(r.outcome, "ok", r.error?.message); return r; };
const near = (u, v, tol, what) => assert.ok(Math.abs(u - v) <= tol, `${what}: ${u} vs ${v}`);
const rel = (u, v, tol, what) => near(u, v, tol * Math.max(Math.abs(v), 1e-300), what);

for (const [id, gas] of [["gases", 1], ["no-gases", 0]]) {
  test(`shortcut, partial condenser (${id}): as the independent reference, balances closed`, () => {
    const ref = refOf(id), r = ok(request(gas)), c = r.value.column, ids = Object.keys(ref.flow_kmol_h);
    // the root finders on both sides stop near 1e-9 K; 1e-6 K and 1e-7 relative cover them
    near(c.T_distillate_K, ref.T_dew_K, 1e-6, "the distillate's dew point");
    near(c.T_distillate_K, ref.thermo_dew.T_K, 1e-6, "the dew point by thermo's SRK");
    ids.forEach((k, i) => {
      rel(c.profile[0].y[k], ref.y_D[i], 1e-7, `y of ${k}`);
      rel(c.profile[0].x[k], ref.x_reflux[i], 1e-7, `reflux x of ${k}`);
      rel(c.profile[0].x[k], ref.thermo_dew.x[i], 1e-7, `reflux x of ${k} by thermo's SRK`);
    });
    near(c.T_bottoms_K, ref.T_bottoms_K, 1e-6, "the bottoms' bubble point");
    for (const k of ["q", "R_min", "R", "N_min", "N", "condenser_kW", "reboiler_kW"]) rel(c[k], ref[k], 1e-7, k);
    rel(c.alpha_keys.top, ref.alpha_keys_top, 1e-7, "the keys' relative volatility at the top");
    assert.equal(r.value.distillate.VF, 1);
    // the balances of the flowsheet and of the block, and no BALANCE warning
    assert.ok(Math.abs(r.checks.energy_kW) < 1e-6 && r.checks.material_kmol_h < 1e-9, JSON.stringify(r.checks));
    assert.ok(Math.abs(r.checks.blocks.C1.energy_kW) < 1e-6);
    assert.ok(!r.qualifications.warnings.some(w => w.code === "BALANCE"));
  });
}

test("the reported request: the warning describes the dew point, and the feed's cold bubble point is said", () => {
  const w = ok(request()).qualifications.warnings.find(q => q.code === "VOLATILITY_VARIES");
  assert.match(w.message, /at the top \(the vapour distillate at its dew point\)/);
  assert.match(w.message, /feed's bubble point \(312 K\).*can be far too low\. Check them with the rigorous column/);
  // without the gases neither is said
  const plain = ok(request(0)).qualifications;
  assert.deepEqual(plain.warnings.filter(q => q.code === "VOLATILITY_VARIES"), []);
  assert.ok(!plain.notes.some(n => /far too low/.test(n.note)));
  // where the volatility varies by less than 20 %, the cold feed is a note
  assert.ok(ok(request(0.3)).qualifications.notes.some(n => /far too low/.test(n.note)));
});

test("limits: the gases tending to zero give the gas-free column continuously; more gas lowers the top temperature", () => {
  const zero = ok(request(0)).value.column;
  let last = Infinity;
  for (const g of [1e-2, 1e-4, 1e-6]) {
    const c = ok(request(g)).value.column;
    const d = Math.max(...["T_distillate_K", "condenser_kW", "reboiler_kW", "N", "R_min"].map(k => Math.abs(c[k] / zero[k] - 1)));
    // proportional to the gas: a relative change of about 0.24 per share of the request's gas
    assert.ok(d < 0.3 * g && d < last, `gas ${g}: largest relative change ${d}`);
    last = d;
  }
  const T = [0, 0.1, 0.5, 1].map(g => ok(request(g)).value.column.T_distillate_K);
  for (let k = 1; k < T.length; k++) assert.ok(T[k] < T[k - 1], T.join(", "));
});

test("against the rigorous column at the shortcut's stages, reflux and distillate: temperature and duties", () => {
  // The rigorous column has one pressure, so both run at 250 kPa here.
  const flat = q => { delete q.input.column.dP_kPa; q.input.feed.P_kPa = 250; return q; };
  const rigorous = (q, c) => { const g = flat(structuredClone(q)); g.input.column = { mode: "rigorous", stages: c.stages, feed_stage: c.feed_stage,
    reflux_ratio: c.R, distillate_kmol_h: c.D_kmol_h, condenser: "partial", P_kPa: 250 }; return ok(g).value; };
  // without gases the shortcut's assumptions hold, and so does the separation it promises
  const c0 = ok(flat(request(0))).value.column, r0 = rigorous(request(0), c0);
  near(c0.T_distillate_K, r0.column.T_distillate_K, 0.1, "top temperature");
  rel(c0.condenser_kW, r0.column.condenser_kW, 1e-3, "condenser duty");
  rel(c0.reboiler_kW, r0.column.reboiler_kW, 1e-3, "reboiler duty");
  near(r0.distillate.flow_kmol_h.benzene / 106, 0.99, 0.002, "benzene recovery");
  // with them: the duties at the same reflux agree, but the reflux the shortcut finds is too low for the recoveries
  // (the feed's reference state; decision 2026-12-22-01, "What this does not fix"), as the warning above says
  const c1 = ok(request()).value.column, r1 = rigorous(request(), c1);
  near(c1.T_distillate_K, r1.column.T_distillate_K, 2, "top temperature with gases");
  rel(c1.condenser_kW, r1.column.condenser_kW, 0.02, "condenser duty with gases");
  assert.ok(r1.distillate.flow_kmol_h.benzene / 106 < 0.97, "the known limit of the shortcut here");
});

test("a total condenser: the gas-free column is unchanged, and dissolved gases are refused naming the remedy", () => {
  // the values of commit 939ec66 (before this change)
  const c = ok(request(0, { condenser: "total" })).value.column;
  for (const [k, v] of Object.entries(TOTAL_939EC66)) rel(c[k], v, 1e-12, k);
  assert.equal(c.profile[0].y, undefined);
  const r = run(request(1, { condenser: "total" }));
  assert.equal(r.outcome, "not_converged");
  assert.equal(r.error.code, "NO_CONVERGENCE");
  assert.match(r.error.message, /a total condenser cannot condense this column's distillate at 250 kPa: it carries non-condensable gases, Hydrogen .*Methane/);
  assert.match(r.error.message, /Use a partial condenser \(condenser "partial"\).*Or remove the gases before the column/);
  assert.equal(r.error.details.reason, "bubble_pressure_above_P");
  assert.deepEqual(r.error.details.noncondensable, ["hydrogen", "methane"]);
  near(r.error.details.partial_condenser.T_K, refOf("gases").T_dew_K, 1e-6, "the dew point named");
});

test("a partial condenser beyond an azeotrope is refused, naming the dew point", () => {
  // ethanol + water, polar below 10 bar: NRTL (docs/METHOD_SELECTION.md, rule 3)
  const r = run({ capability: "solve_column", input: { components: ["ethanol", "water"], thermo: { model: "NRTL" },
    feed: { flow_kmol_h: { ethanol: 50, water: 50 }, T_K: 350, P_kPa: 101.325 },
    column: { light_key: "ethanol", heavy_key: "water", recovery_light_key_in_distillate: 0.99, recovery_heavy_key_in_bottoms: 0.99, reflux_ratio: 5, condenser: "partial" } } });
  assert.equal(r.error?.code, "BAD_INPUT");
  assert.match(r.error.message, /the distillate at its dew point.*azeotrope/);
});
