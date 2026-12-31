/**
 * Density, viscosity and heat conductivity of water with salts, acids and bases (decision 2026-12-31-04), against measured values that no fit used
 * (validation/data/electrolytes/solution_properties_tests.json), and in the units against validation/python/reference_salt_flow.py.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system } from "../src/system.js";
import { compare, stat, scan } from "../validation/solution_properties_table.mjs";
import { stream, runUnit } from "../src/index.js";
import { tubeSide } from "../src/units/tube-side.js";
import { dissolvedSalts, saltAlone, solutionProperties, volumeOf, viscosityOf } from "../src/thermo/electrolyte/solution.js";
import { flashSolution, flashSolutionText } from "../src/equilibrium/solution-flash.js";
import { findSalt } from "../src/thermo/electrolyte/ions.js";
import { stateTP } from "../src/thermo/iapws/if97.js";
import { componentRecord } from "../src/thermo/components.js";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not within ${tol} of ${b}`);
const all = compare(), of = (q, key, inside = true) => all.filter(x => x.q === q && x.key === key && (inside === null || x.inside === inside));
const moles = (ids, w) => { const n = ids.map((id, i) => w[i] / (findSalt(id)?.MW ?? componentRecord(id).MW)), s = n.reduce((a, b) => a + b, 0); return n.map(v => v / s); };

test("measured values that no fit used: one salt alone, and mixtures", () => {
  // [what, alone, count at least, mean, 9 of 10 within], all in %
  for (const [q, alone, n, mean, p90] of [["rho", true, 2500, 0.2, 0.5], ["rho", false, 400, 0.4, 1], ["mu", true, 800, 2.5, 6], ["mu", false, 150, 6, 13]]) {
    const v = all.filter(x => x.q === q && x.inside && x.key.includes(" + ") !== alone), s = stat(v);
    assert.ok(s.n >= n, `${q} ${alone}: ${s.n}`); assert.ok(s.mean < mean && s.p90 < p90, `${q}, ${alone ? "alone" : "mixtures"}: mean ${s.mean}, 9 of 10 within ${s.p90}`);
  }
  // strong caustic, acid and brine: [salt, mean %, 9 of 10 within %]. One article gives brine of 26 % at 0 °C a third less viscosity than the tables of 1929 lead to; it stays in the mean
  for (const [q, key, mean, most] of [["rho", "Na+|OH-", 0.1, 0.2], ["rho", "K+|OH-", 0.1, 0.2], ["rho", "H+|SO4-2", 0.2, 0.5], ["rho", "Na+|Cl-", 0.12, 0.3], ["mu", "H+|SO4-2", 2, 4], ["mu", "Na+|Cl-", 1.5, 2.5]]) {
    const v = of(q, key); assert.ok(v.length > 5, key); const s = stat(v); assert.ok(s.mean < mean && s.p90 < most, `${q} ${key}: ${s.mean}, ${s.p90}`);
  }
});

test("nothing unphysical in between: pairs of salts, 0 to 90 %, 0 to 200 °C", () => {
  const s = scan(["NaCl", "NaOH", "KOH", "H2SO4", "HNO3", "Na2SO4", "Na2CO3", "CaCl2"], { steps: 15 });
  // twice the step of the table script, so its limit of a jump does not fit here
  assert.deepEqual(s.bad.filter(b => !/jumps/.test(b)), []); assert.ok(s.jump < 0.16, String(s.jump));
});

test("only the ions count; very dilute it is water; the order of writing does not matter", () => {
  const T = 313.15, a = dissolvedSalts([["Na+", 1], ["K+", 2], ["Cl-", 1], ["NO3-", 2]]), b = dissolvedSalts([["NO3-", 2], ["K+", 2], ["Cl-", 1], ["Na+", 1]]);
  near(volumeOf(a, 1, T).kg_m3, volumeOf(b, 1, T).kg_m3, 1e-9, "density"); near(viscosityOf(a, 1, T).mu, viscosityOf(b, 1, T).mu, 1e-15, "viscosity");
  const none = solutionProperties({ salts: dissolvedSalts([]), water_kg: 1 }, T), little = solutionProperties({ salts: dissolvedSalts([["Na+", 1e-6], ["Cl-", 1e-6]]), water_kg: 1 }, T);
  for (const k of ["rho", "mu", "k"]) near(little[k] / none[k], 1, 1e-6, k);
  near(none.rho, stateTP(T, 101.325).rho, 1e-3, "water at 40 °C, IAPWS-IF97");
});

test("no jump where a strong feed becomes heat only, and the same with both methods for ions", () => {
  for (const [id, percents] of [["NaOH", [10, 20, 30, 52, 53, 54]], ["H2SO4", [30, 60, 72, 74, 90]], ["HCl", [20, 37]]]) for (const w of percents) {
    const x = moles(["water", id], [100 - w, w]), one = ["PITZER", "ENRTL"].map(model => { try { return system({ components: ["water", id], model, solids: [] }).solution(313.15, x); } catch { return null; } }).filter(Boolean);
    const { salts, water_kg } = saltAlone(id, w), alone = solutionProperties({ salts, water_kg }, 313.15);
    assert.ok(one.length, `${id} ${w} %`);
    for (const p of one) { near(p.rho / alone.rho, 1, 2e-3, `${id} ${w} %, density`); near(p.mu / alone.mu, 1, 0.02, `${id} ${w} %, viscosity`); }
  }
});

test("estimates and extrapolations are always named", () => {
  const at = (ids, w, T = 298.15) => { const sys = system({ components: ["water", ...ids], model: "PITZER", solids: [] }); return sys.solution(T, moles(["water", ...ids], w)).notes; };
  assert.deepEqual(at(["NaCl"], [80, 20]), { rho: [], mu: [], k: [] });
  assert.match(at(["disodium-terephthalate"], [85, 15]).rho.join(), /extrapolation.*disodium terephthalate/);
  assert.match(at(["NaOH"], [50, 50], 333.15).mu.join(), /measured solutions go with 18 °C only \(NaOH, above 36 %\)/); assert.deepEqual(at(["NaOH"], [50, 50], 333.15).rho, []);
  assert.match(at(["ethanol", "NaCl"], [80, 10, 10]).mu.join(), /partly an estimate, not measured.*average organic molecule/);
  assert.equal(system({ components: ["water", "NaCl"], model: "PITZER" }).solution(298.15, [1, 0]), null, "without a salt the units calculate as always");
  const r = flashSolution({ molality: { NaCl: 3 }, T_K: 313.15, P_kPa: 101.325 });
  assert.match(flashSolutionText(r), /density 109\d\.\d kg\/m3, viscosity 0\.89\d mPa s, heat conductivity 0\.6/);
});

test("pipe, pump and tubes with brine and 50 % caustic against the hand calculation in Python", () => {
  const f = JSON.parse(readFileSync(new URL("../validation/fixtures/salt_flow.json", import.meta.url))), id = { "Na+|Cl-": "NaCl", "Na+|OH-": "NaOH" };
  const feed = (W, kg_h, t) => { const salts = Object.keys(W).map(k => id[k]), sys = system({ components: ["water", ...salts], model: "PITZER", solids: [] }), w = [1 - Object.values(W).reduce((a, b) => a + b, 0), ...Object.values(W)];
    return { sys, s: stream(sys, { flow_kmol_h: Object.fromEntries(["water", ...salts].map((c, i) => [c, kg_h * w[i] / sys.MW[i]])), T_K: t + 273.15, P_kPa: 900 }) }; };
  for (const c of f.cases) {
    const { sys, s } = feed(c.W, f.line.kg_h, c.t_C), p = runUnit("pipe", { sys, inlets: { in: s }, spec: { length_m: f.line.L_m, diameter_m: f.line.D_m, roughness_m: f.line.roughness_m } });
    near(p.state.Re_in / c.pipe.Re, 1, 2e-3, `${c.name}: Reynolds number`); near(p.state.velocity_in_m_s / c.pipe.velocity, 1, 1e-3, `${c.name}: velocity`); near(p.state.dP_kPa / c.pipe.dP_kPa, 1, 3e-3, `${c.name}: pressure drop`);
    const q = runUnit("pump", { sys, inlets: { in: s }, spec: { P_kPa: 1300, efficiency: 0.75 } }); near(q.state.power_kW / c.pump.kW, 1, 1e-3, `${c.name}: power of the pump`); near(q.state.volume_m3_h / c.pump.m3_h, 1, 1e-3, `${c.name}: volume`);
  }
  const b = f.tubes, { sys, s } = feed(f.cases[0].W, b.kg_h, b.t_C), t = tubeSide(sys, { stream: s, tubes: { D_i_m: b.D_m, D_o_m: 0.01905, length_m: b.L_m, per_pass: b.n, passes: b.passes, roughness_m: b.roughness_m }, properties: { cp_J_kgK: b.cp } });
  near(t.Re / b.result.Re, 1, 2e-3, "Re"); near(t.h_W_m2K / b.result.h_W_m2K, 1, 3e-3, "h"); near(t.dP_kPa.friction / b.result.friction_kPa, 1, 3e-3, "friction");
});
