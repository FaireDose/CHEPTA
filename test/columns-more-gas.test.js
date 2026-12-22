// Rigorous columns with a partial condenser whose feed carries much non-condensable gas (decision
// docs/decisions/2026-12-22-03-rigorous-column-more-gas.md): the start from the bubble point of the feed without its
// gases, and the specifications' values walked from a solved column. Against the independent reference
// validation/python/reference_column_more_gas.py (reference_mesh.Column, no code shared with src/).
//
// The methods (docs/METHOD_SELECTION.md): SRK for hydrocarbons with light gases (rule 2); methanol + water with dissolved
// carbon dioxide on PR + gE (MHV1), since an activity model holds no gas in a mixed solvent (rule 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";

const fixture = JSON.parse(readFileSync(new URL("../validation/fixtures/column-more-gas.json", import.meta.url)));
const shortcut = JSON.parse(readFileSync(new URL("../validation/fixtures/shortcut-feed-gases.json", import.meta.url)));
const rel = (u, v, tol, what) => assert.ok(Math.abs(u - v) <= tol * Math.max(Math.abs(v), 1e-300), `${what}: ${u} vs ${v}`);
const total = f => Object.values(f).reduce((a, b) => a + b, 0);
const req = (flows, column, feed = { T_K: 353.15, P_kPa: 280 }, thermo = { model: "SRK" }) => ({ capability: "solve_column", input: {
  components: Object.keys(flows), thermo, feed: { flow_kmol_h: flows, ...feed }, column: { mode: "rigorous", condenser: "partial", ...column } } });
const methaneInBottoms = v => ({ specifications: [{ kind: "component_flow", product: "bottoms", component: "methane", flow_kmol_h: v }] });
const FEED = { hydrogen: 0.026, methane: 0.57, benzene: 106, toluene: 35 };
const STAB = { stages: 10, feed_stage: 4, P_kPa: 280 };
/** Solved, with its balances closed and no BALANCE warning. */
const ok = q => {
  const r = run(q);
  assert.equal(r.outcome, "ok", r.error?.message);
  assert.ok(Math.abs(r.checks.energy_kW) < 1e-6 && r.checks.material_kmol_h < 1e-9, JSON.stringify(r.checks));
  assert.ok(!r.qualifications.warnings.some(w => w.code === "BALANCE"));
  return r;
};

for (const c of fixture.cases) {
  test(`much gas, partial condenser (${c.id}): temperatures, product flows and duties as the independent MESH solution`, () => {
    assert.equal(c.failed, undefined);
    const flows = Object.fromEntries(c.ids.map((id, i) => [id, c.flows_kmol_h[i]]));
    const specs = c.distillate_kmol_h ? { distillate_kmol_h: c.distillate_kmol_h, reflux_ratio: c.reflux_ratio }
      : { condenser_T_K: c.condenser_T_K, ...methaneInBottoms(c.bottoms_methane_kmol_h) };
    const r = ok(req(flows, { stages: c.stages, feed_stage: c.feed_stage, P_kPa: c.P_kPa, ...specs }, c.feed,
      { model: c.model, ...(c.mixing ? { mixing: c.mixing } : {}) })), col = r.value.column;
    assert.equal(col.profile.length, c.stages);
    col.profile.forEach((s, j) => assert.ok(Math.abs(s.T_K - c.T_K[j]) < 1e-4, `stage ${j + 1}: ${s.T_K} K, reference ${c.T_K[j]} K`));
    for (const p of ["distillate", "bottoms"]) for (const [id, v] of Object.entries(c[`${p}_flow_kmol_h`])) {
      // (a trace below 1e-9 kmol/h is compared as an amount)
      assert.ok(Math.abs(r.value[p].flow_kmol_h[id] - v) <= 1e-9 + 1e-5 * v, `${id} in the ${p}: ${r.value[p].flow_kmol_h[id]} kmol/h, reference ${v}`);
    }
    rel(col.condenser_kW, c.condenser_kW, 1e-5, "condenser duty");
    rel(col.reboiler_kW, c.reboiler_kW, 1e-5, "reboiler duty");
  });
}

test("the gas sweep: the saved request at 10 and 50 times its gas, and methane alone from 2 to 70 kmol/h, at the shortcut's design", () => {
  const design = (flows, c) => ok(req(flows, { stages: c.stages, feed_stage: c.feed_stage, reflux_ratio: c.R, distillate_kmol_h: c.D_kmol_h, P_kPa: 250 }));
  const shortcutOf = flows => {
    const q = req(flows, {});
    q.input.column = { mode: "shortcut", light_key: "benzene", heavy_key: "toluene", recovery_light_key_in_distillate: 0.99, recovery_heavy_key_in_bottoms: 0.988572, reflux_over_minimum: 1.3, condenser: "partial", P_kPa: 250, dP_kPa: 30 };
    return run(q).value.column;
  };
  const f50 = shortcut.cases.find(c => c.id === "saved-request-gas-x50");
  const r50 = design(f50.flow_kmol_h, shortcutOf(f50.flow_kmol_h));
  // the reference's rigorous column of #313
  assert.ok(Math.abs(r50.value.column.profile[0].T_K - f50.rigorous.T_top_K) < 1e-4);
  rel(r50.value.distillate.flow_kmol_h.benzene / 106, f50.rigorous.recovery_light_key, 1e-6, "benzene recovery");
  const f10 = { ...FEED, hydrogen: 0.26, methane: 5.7 };
  design(f10, shortcutOf(f10));
  let top = Infinity;
  for (const m of [2, 10, 70]) {
    const f = { methane: m, benzene: 106, toluene: 35 }, r = design(f, shortcutOf(f)), T = r.value.column.profile[0].T_K;
    assert.ok(T < top, `the top gets colder with more methane: ${T} K at ${m} kmol/h`);
    top = T;
    // all the methane leaves with the vapour, and the split of the keys stays the design's
    rel(r.value.distillate.flow_kmol_h.methane, m, 1e-9, "methane in the distillate");
    assert.ok(r.value.distillate.flow_kmol_h.benzene / 106 > 0.99 && r.value.distillate.flow_kmol_h.benzene / 106 < 0.995);
  }
});

test("the stabiliser at 6 and 15 stages, by distillate and reflux, and by methane in the bottoms and the condenser's temperature", () => {
  for (const stages of [6, 15]) {
    const a = ok(req(FEED, { ...STAB, stages, distillate_kmol_h: 0.8, reflux_ratio: 5 })).value;
    assert.ok(Math.abs(a.column.profile[0].T_K - 341.86) < 0.02 && a.bottoms.flow_kmol_h.methane < 1e-3);
    // (at 15 stages the search starts from columns that leave 1e-17 mol/s of methane)
    const b = ok(req(FEED, { ...STAB, stages, condenser_T_K: 311.15, ...methaneInBottoms(0.01) })).value;
    rel(b.bottoms.flow_kmol_h.methane, 0.01, 1e-8, "methane in the bottoms");
    assert.ok(Math.abs(b.column.profile[0].T_K - 311.15) < 1e-6 && Math.abs(total(b.distillate.flow_kmol_h) - 0.6386) < 1e-3);
  }
});

test("a vapour distillate smaller than the feed's gases: not converged, and the message says what to give instead", () => {
  const r = run(req(FEED, { ...STAB, distillate_kmol_h: 0.5, reflux_ratio: 5 }));
  assert.equal(r.outcome, "not_converged");
  assert.match(r.error.message, /carries 0\.596 kmol\/h of non-condensable gases \(Hydrogen, Methane/);
  assert.match(r.error.message, /more than the vapour distillate asked for, 0\.5 kmol\/h/);
  assert.match(r.error.message, /Take a vapour distillate above 0\.596 kmol\/h, or give the condenser's temperature \(condenser_T_K\)/);
});

test("a total condenser with five times the gas is still refused, with the gases and the remedy", () => {
  const f = { ...FEED, hydrogen: 0.13, methane: 2.85 };
  const r = run(req(f, { stages: 26, feed_stage: 14, reflux_ratio: 1.41, distillate_kmol_h: 108.3, P_kPa: 250, condenser: "total" }));
  assert.equal(r.outcome, "invalid_input");
  assert.equal(r.error.details.reason, "total_condenser_noncondensables");
  assert.match(r.error.message, /a total condenser cannot condense this column's distillate at 250 kPa/);
  assert.match(r.error.message, /Add a vapour distillate stream: a partial condenser/);
});
