// The shortcut column's reference state when the feed holds dissolved light gases (decision
// docs/decisions/2026-12-22-02-shortcut-feed-reference.md): q and the relative volatilities at the bubble point of the
// feed without its non-condensable gases. Against the independent reference
// validation/python/reference_shortcut_feed_gases.py, and against CHEPTA's rigorous column.
//
// The methods (docs/METHOD_SELECTION.md): SRK or Peng-Robinson for hydrocarbons with light gases; methanol + water with
// dissolved carbon dioxide on PR + gE (MHV1), since an activity model holds no gas in a mixed solvent (rule 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../src/api/dispatcher.js";
import { shareInReferenceLiquid } from "../src/units/columns/shortcut.js";

const fixture = JSON.parse(readFileSync(new URL("../validation/fixtures/shortcut-feed-gases.json", import.meta.url)));
const near = (u, v, tol, what) => assert.ok(Math.abs(u - v) <= tol, `${what}: ${u} vs ${v}`);
const rel = (u, v, tol, what) => near(u, v, tol * Math.max(Math.abs(v), 1e-300), what);
const ok = q => { const r = run(q); assert.equal(r.outcome, "ok", r.error?.message); return r; };
const req = (thermo, flows, T_K, P_kPa, lk, hk, rl, rh, column = {}) => ({ capability: "solve_column", input: { components: Object.keys(flows), thermo,
  feed: { flow_kmol_h: flows, T_K, P_kPa }, column: { light_key: lk, heavy_key: hk, recovery_light_key_in_distillate: rl, recovery_heavy_key_in_bottoms: rh, reflux_over_minimum: 1.3, condenser: "partial", ...column } } });
const ofCase = c => req({ model: c.model }, c.flow_kmol_h, c.feed.T_K, c.feed.P_kPa, ...c.keys, ...c.recoveries, { P_kPa: c.P_top_kPa, dP_kPa: c.P_bottom_kPa - c.P_top_kPa });
/** The recovery of the light key by the rigorous column at the shortcut's stages, feed stage, reflux and distillate. */
const rigorousRecovery = (q, c) => {
  const g = structuredClone(q);
  g.input.column = { mode: "rigorous", stages: c.stages, feed_stage: c.feed_stage, reflux_ratio: c.R, distillate_kmol_h: c.D_kmol_h, condenser: q.input.column.condenser, P_kPa: c.P_kPa };
  return ok(g).value.distillate.flow_kmol_h[c.light_key] / q.input.feed.flow_kmol_h[c.light_key];
};
const saved = id => fixture.cases.find(c => c.id === `saved-request-gas-x${id}`);
const PR = { model: "PR" };

for (const ref of fixture.cases) {
  test(`shortcut, gases in the feed (${ref.id}): the reference state, q, volatilities, reflux, stages and duties as the independent reference; balances closed`, () => {
    const r = ok(ofCase(ref)), c = r.value.column;
    // the root finders on both sides stop near 1e-9 K
    near(c.profile[1].T_K, ref.T_reference_K, 1e-6, "the reference temperature");
    for (const [id, j] of Object.entries(ref.judged)) {
      if (j.kept === 1) continue;
      rel(c.feed_reference.gases[id].K, j.K, 1e-7, `K of ${id}`);
      near(c.feed_reference.gases[id].kept, j.kept, 1e-7, `share of ${id} kept`);
    }
    if (!Object.keys(ref.judged).length) assert.equal(c.feed_reference, undefined);
    for (const [id, a] of Object.entries(ref.alpha)) rel(c.alpha[id], a, 1e-6, `volatility of ${id}`);
    for (const k of ["q", "N_min", "R_min", "R", "N", "D_kmol_h", "condenser_kW", "reboiler_kW"]) rel(c[k], ref[k], 1e-6, k);
    assert.ok(Math.abs(r.checks.energy_kW) < 1e-6 && r.checks.material_kmol_h < 1e-9, JSON.stringify(r.checks));
    assert.ok(!r.qualifications.warnings.some(w => w.code === "BALANCE"));
  });
}

test("the gas sweep of the saved request: smooth, and the independent rigorous column reaches the recoveries", () => {
  const cs = [0, 0.01, 0.1, 0.5, 1, 1.1, 2, 5, 20, 50].map(saved), zero = cs[0];
  for (let k = 1; k < cs.length; k++) {
    const share = cs[k].flow_kmol_h.hydrogen + cs[k].flow_kmol_h.methane;
    assert.ok(cs[k].R_min < cs[k - 1].R_min && cs[k].N > cs[k - 1].N && cs[k].condenser_kW > cs[k - 1].condenser_kW && cs[k].T_top_K < cs[k - 1].T_top_K, cs[k].id);
    // in proportion to the gas: the minimum reflux falls about as the distillate grows (L_min hardly changes)
    assert.ok(Math.abs(cs[k].R_min / zero.R_min - 1) < 1.1 * share / zero.D_kmol_h, cs[k].id);
  }
  // the mixture's rigorous column (reference_mesh.py) recovers what was asked, 0.99 and 0.988572, or a little more
  for (const c of cs.filter(c => c.rigorous)) {
    assert.ok(c.rigorous.recovery_light_key > 0.99 && c.rigorous.recovery_light_key < 0.993, c.id);
    assert.ok(c.rigorous.recovery_heavy_key > 0.988572 && c.rigorous.recovery_heavy_key < 0.995, c.id);
  }
  // and so does CHEPTA's
  for (const g of ["0.1", "1", "2"]) near(rigorousRecovery(ofCase(saved(g)), ok(ofCase(saved(g))).value.column), 0.9904, 5e-4, `gas x${g}`);
});

test("columns without non-condensable components: the numbers of commit f070aee (before the change)", () => {
  // [q, R_min, N, condenser kW, reboiler kW]
  const cases = [
    [req(PR, { benzene: 40, toluene: 30, "o-xylene": 30 }, 370, 101.325, "benzene", "toluene", 0.99, 0.99), "total", [1.0149073498755496, 1.3119293117556476, 22.343001428460386, 912.1428357418883, 972.5403196775867]],
    [req(PR, { benzene: 40, toluene: 30, "o-xylene": 30 }, 370, 101.325, "benzene", "toluene", 0.99, 0.99), "partial", [1.0149073498755496, 1.3119293117556476, 22.343001428460386, 576.398195285268, 973.938574472688]],
    // a light non-key (benzene, K below 5) is no gas
    [req(PR, { benzene: 10, toluene: 50, "o-xylene": 40 }, 380, 101.325, "toluene", "o-xylene", 0.98, 0.98), "partial", [1.0446938998032416, 0.8881341684648132, 18.4391872581466, 648.0344299185449, 1285.3289045161068]],
    [req({ model: "NRTL" }, { methanol: 50, water: 50 }, 340, 101.325, "methanol", "water", 0.99, 0.99), "total", [1.0116317777489399, 0.6128624047932747, 15.53939029157963, 900.798427744202, 920.1301427593213]],
    // the light key is itself a light gas
    [req(PR, { methane: 50, ethane: 50 }, 200, 3000, "methane", "ethane", 0.98, 0.98), "partial", [1.0504462238214658, 0.19827082475908808, 11.00844132370441, 27.872870490808758, 182.41505672857429]],
  ];
  for (const [q, condenser, want] of cases) {
    q.input.column.condenser = condenser;
    const c = ok(q).value.column;
    ["q", "R_min", "N", "condenser_kW", "reboiler_kW"].forEach((k, i) => rel(c[k], want[i], 1e-11, `${c.light_key}/${c.heavy_key} ${condenser} ${k}`));
    assert.equal(c.feed_reference, undefined);
  }
});

test("a demethaniser (the light key a light gas) with hydrogen: only hydrogen is left out; the rigorous column agrees", () => {
  const q = ofCase(fixture.cases.find(c => c.id === "demethaniser-hydrogen")), c = ok(q).value.column;
  assert.deepEqual(Object.keys(c.feed_reference.gases), ["hydrogen"]);
  near(rigorousRecovery(q, c), 0.98, 0.002, "methane recovery");
});

test("carbon dioxide in methanol + water, PR + gE (MHV1): the design barely changes, and the recovery stays", () => {
  const mk = g => req({ model: "PR", mixing: "MHV1" }, { methanol: 50, water: 50, ...(g ? { "carbon-dioxide": g } : {}) }, 330, 150, "methanol", "water", 0.99, 0.99);
  const c0 = ok(mk(0)).value.column, r0 = rigorousRecovery(mk(0), c0);
  for (const g of [0.1, 2]) {
    const c = ok(mk(g)).value.column;
    assert.ok(c.R_min < c0.R_min && c.R_min > c0.R_min * (1 - 1.5 * g / 50), `R_min ${c.R_min} vs ${c0.R_min}`);
    // (before the change 2 kmol/h gave a minimum reflux of 0.268 for 0.598, and recovered 0.910 for 0.975)
    const rr = rigorousRecovery(mk(g), c);
    assert.ok(rr >= r0 - 1e-6 && rr < r0 + 0.002, `recovery ${rr} vs ${r0}`);
  }
});

test("no jump: a component leaves the reference liquid gradually as its K-value passes from 5 to 10", () => {
  assert.equal(shareInReferenceLiquid(4.999), 1);
  assert.equal(shareInReferenceLiquid(10.001), 0);
  near(shareInReferenceLiquid(Math.sqrt(50)), 0.5, 1e-12, "half way in ln K");
  // 5 % n-pentane in benzene + toluene: the pressure moves its K through the range
  let last = null, step = 0; const kept = [];
  for (let P = 16; P <= 640; P *= 1.05) {
    const c = ok(req(PR, { "n-pentane": 5, benzene: 50, toluene: 50 }, 300, P, "benzene", "toluene", 0.98, 0.98)).value.column;
    kept.push(c.feed_reference?.gases["n-pentane"].kept ?? 1);
    if (last) step = Math.max(step, Math.abs(c.R_min / last - 1));
    last = c.R_min;
  }
  // (without a gas in the range a step of 5 % in pressure changes the minimum reflux by up to 1.5 % too; below 15 kPa this feed vaporizes)
  assert.ok(step < 0.02, `largest step of R_min ${step}`);
  assert.ok(kept[0] === 0 && kept.at(-1) === 1 && kept.some(k => k > 0.4 && k < 0.6), kept.join(", "));
});

test("a feed that is more gas than the shortcut can hold warns; a total condenser with a little gas still solves", () => {
  const f = { hydrogen: 8, methane: 170, benzene: 106, toluene: 35 }, q = ofCase({ ...saved("1"), flow_kmol_h: f });
  assert.ok(ok(q).qualifications.warnings.some(w => w.code === "METHOD_RANGE" && /mol % of the distillate/.test(w.message)));
  const t = ofCase(saved("0.1")); t.input.column.condenser = "total";
  rel(ok(t).value.column.R_min, saved("0.1").R_min, 1e-6, "R_min with a total condenser");
});
