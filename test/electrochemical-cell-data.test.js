// Proposal 0036: the worked examples of an electrochemical cell (validation/python/electrochemical_cell.py). No engine
// block exists yet; these tests hold the saved results to the records, and compare the theoretical minimum with what
// CHEPTA's own formation data and property records give (an independent route: ChemSep and WebBook against USGS and LeRoy).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { speciesProperties } from "../src/reactions/reaction.js";

const read = f => JSON.parse(readFileSync(new URL(`../validation/data/electrochemistry/${f}.json`, import.meta.url)));
const settings = read("settings"), measured = read("measured"), results = read("results"), { sources } = read("sources");
const F = 96485.33212;

test("the reversible and thermoneutral voltage of water: CHEPTA's records against the script, within 2 mV", () => {
  for (const [T, key] of [[298.15, "water, 25 C, LeRoy equation"], [353.15, "water, 80 C, LeRoy equation"]]) {
    const at = (id, phase) => speciesProperties(id, phase, T);
    const w = at("water", "liquid"), h = at("hydrogen", "vapour"), o = at("oxygen", "vapour");
    const d = k => (h[k] + o[k] / 2 - w[k]) / (2 * F);
    assert.ok(Math.abs(d("G_J_mol") - results.minimum[key].E_rev_V) < 0.002, `${key}: ${d("G_J_mol")}`);
    assert.ok(Math.abs(d("H_J_mol") - results.minimum[key].thermoneutral_V) < 0.002, `${key}: ${d("H_J_mol")}`);
  }
});

test("the electricity per kg follows from the charge: the printed kWh/kg of two papers from their voltage and efficiency", () => {
  // Kikuchi 2024, Table 5: 2.23 V, 89.6 % -> 1.67 kWh/kg NaOH; 2.20 V, 88.9 % -> 1.66
  for (const r of measured.sulfate_bipolar.filter(r => r.source === "kikuchi-2024")) {
    assert.ok(Math.abs(r.V * F / r.CE / 3600 / 39.997 - r.kWh_kg_NaOH) < 0.01, r.name);
  }
  // DOE status, solid oxide: 1.28 V, 34 kWh/kg H2
  assert.ok(Math.abs(1.28 * 2 * F / 3600 / 2.016 - measured.water_status["solid oxide"].stack_kWh_kg) < 0.5);
});

test("the saved comparison: every measured point counted, deviations and verdicts as the frozen limits say", () => {
  assert.equal(measured.alkaline_curve.rows.length, 35);
  assert.equal(results.alkaline.all.points, 35);
  const curves = [...Object.values(results.pem).flatMap(t => Object.values(t)), ...Object.values(results.alkaline)];
  for (const c of curves) {
    const w = Math.abs(c.worst_percent);
    assert.equal(c.verdict, w <= 5 ? "design" : w <= 15 ? "first estimate" : "not good enough");
  }
  for (const [T, rows] of Object.entries(measured.pem_curve.T_K)) assert.equal(results.pem[`${(T - 273.15).toFixed(0)} C`].rule.points, rows.length);
  // no measured voltage lies below the reversible one
  for (const [, , , , V] of measured.alkaline_curve.rows) assert.ok(V > 1.229);
});

test("every value names a source that is listed", () => {
  const seen = new Set();
  const walk = o => {
    if (!o || typeof o !== "object") return;
    if (typeof o.source === "string") seen.add(o.source);
    Object.values(o).forEach(walk);
  };
  walk(settings); walk(measured); walk(read("alkaline_plant_3mw"));
  for (const id of seen) assert.ok(sources[id], `source ${id} is not in sources.json`);
  assert.deepEqual(Object.keys(sources).filter(id => !seen.has(id)), []);
});

test("the 3 MW alkaline plant (Sakas 2022): the authors' curve gives the power that follows from their text, within 3 %", () => {
  const p = read("alkaline_plant_3mw"), { I_A, parallel_stacks, cells_in_series, cell_diameter_m, T_C: T, P_bar, KOH_wt } = p.plant, c = p.curve, K = T + 273.15;
  const i = I_A / parallel_stacks / (Math.PI / 4 * cell_diameter_m ** 2) / 1e4, total = p.power.shunt_kW / p.power.shunt_share;   // A/cm2, kW
  const E0 = 1.5184 - 1.5421e-3 * K + 9.523e-5 * K * Math.log(K) + 9.84e-8 * K * K, rev = E0 + 8.314 * K / (2 * F) * 1.5 * Math.log(P_bar - 0.312 * (1 - KOH_wt));   // LeRoy's equation; water vapour over the lye roughly
  const V = rev + (c.r1 + c.r2 * T) * i + c.s * Math.log((c.t1 + c.t2 * T + c.t3 / T ** 2) * i + 1);
  assert.ok(Math.abs(V * cells_in_series * I_A / 1000 / total - 1) < 0.03, `${V} V`);
  const kg_h = p.plant.current_efficiency * parallel_stacks * cells_in_series * I_A / parallel_stacks / (2 * F) * 2.016 * 3.6;
  assert.ok(Math.abs(total / kg_h - 57.3) < 0.2, `${total / kg_h} kWh/kg`);
  assert.ok(Math.abs(kg_h * 39.4 / total - p.power.hydrogen_share) < 0.01, "the hydrogen's share is on the higher heating value");
});
