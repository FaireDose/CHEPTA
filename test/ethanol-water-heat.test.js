// Water + ethanol with one set per model for boiling and for the heat of mixing, and the optional term c ln T that makes it possible
// (decision 2027-01-01-01; fit: validation/python/ethanol_water_heat.py). Against data that the fit did not see, the fit script's own
// independent code, and itself. Methods (docs/METHOD_SELECTION.md): NRTL, UNIQUAC and Wilson for a polar pair at low pressure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { system, checkUserData } from "../src/index.js";
import { library } from "../src/thermo/library.js";
import { nrtl } from "../src/thermo/activity/nrtl.js";
import { binaryAzeotropes } from "../src/equilibrium/azeotrope.js";
import { pairColumns, withPairValues } from "../src/ui/pairs-groups-logic.js";

const MODELS = ["NRTL", "UNIQUAC", "WILSON"], ids = ["ethanol", "water"], OLD = { "ethanol+water": "fitted-kamihama2012" };
const data = f => { const d = JSON.parse(readFileSync(new URL(`../validation/data/${f}.json`, import.meta.url))); return d.rows.map(r => ({ T_K: d.T_K, P_kPa: d.P_kPa, ...Object.fromEntries(d.columns.map((c, i) => [c, r[i]])) })); };
const mean = a => a.reduce((s, v) => s + Math.abs(v), 0) / a.length;
const sys = (model, sets) => system({ components: ids, model, ...(sets ? { sets } : {}) });

test("mixing cold water with cold ethanol warms it: 50/50 by weight at 25 °C", () => {
  // the heats of Nagamachi 2006 (25 and 50 °C, between their compositions) with the same heat capacities give +6.7 K
  const n = [1 / 46.068, 1 / 18.0153], x = n.map(v => v / (n[0] + n[1]));
  for (const [model, dT] of [["NRTL", 6.7], ["UNIQUAC", 5.9], ["WILSON", 6.7]]) {
    const rise = s => { const H = (z, T) => s.enthalpy("liquid", T, 101.325, z); return s.flash({ z: x, P: 101.325, H: x[0] * H([1, 0], 298.15) + x[1] * H([0, 1], 298.15) }).T - 298.15; };
    assert.ok(Math.abs(rise(sys(model)) - dT) < 0.15, `${model}: ${rise(sys(model))}`);
    assert.ok(rise(sys(model, OLD)) < -4, `${model}: the old set, by name, still cools`);
  }
});

test("data that no fit saw: heats at 60 to 110 °C and 17 to 42 °C, boiling at 13 to 33 kPa, pressures at 40 °C; the azeotrope", () => {
  for (const model of MODELS) {
    const s = sys(model), heat = rows => mean(rows.map(r => s.excessEnthalpy([r.x_1, 1 - r.x_1], r.T_K) - 1000 * r.HE_kJ_mol));
    const brandt = data("ethanol_water_HE_brandt2014"), bose = data("ethanol_water_HE_bose1907");
    for (const T of [333.15, 363.15, 383.15]) assert.ok(heat(brandt.filter(r => r.T_K === T)) < 85, `${model} ${T} K`);
    for (const T of [290.48, 315.2]) assert.ok(heat(bose.filter(r => r.T_K === T)) < 200, `${model} ${T} K`);
    for (const p of [13, 20, 33]) assert.ok(mean(data(`ethanol_water_${p}kPa_voutsas2011`).map(r => s.bubbleT([r.x_1, 1 - r.x_1], r.P_kPa).T - r.T_K)) < 0.31, `${model} ${p} kPa`);
    assert.ok(mean(data("ethanol_water_pxy_313K_vu2006").filter(r => r.x_1 > 0 && r.x_1 < 1).map(r => s.bubbleP([r.x_1, 1 - r.x_1], 313.15).P / r.P_kPa - 1)) < 0.02, model);
    // measured at 101.3 kPa: 0.891 and 351.32 K (Lai 2014), 0.895 and 351.3 K (Brits 2017), both in the ThermoML Archive
    const [az] = binaryAzeotropes(s, 101.325); assert.ok(az.x > 0.865 && az.x < 0.9 && Math.abs(az.T - 351.32) < 0.1, `${model}: ${az.x} ${az.T}`);
  }
});

test("one liquid from -20 to 200 °C, tame heat capacity, and the heat is the temperature slope of the activities", () => {
  for (const model of MODELS) {
    const s = sys(model), R = 8.314462618, ln = (x, T) => s.gammas([x, 1 - x], T).map(Math.log);
    for (let T = 253.15; T <= 473.2; T += 20) for (let x = 0.02; x < 0.99; x += 0.04) {
      const d = (ln(x + 1e-4, T)[0] - ln(x - 1e-4, T)[0]) / 2e-4; assert.ok(1 + x * d > 0.25, `${model} ${T} ${x}: would split`);
      const cp = s.excessEnthalpy([x, 1 - x], T + 0.5) - s.excessEnthalpy([x, 1 - x], T - 0.5); assert.ok(cp > -1 && cp < 40, `${model} ${T} ${x}: ${cp} J/(mol K)`);
      const h = 0.5, g = t => ln(x, t).reduce((a, v, i) => a + [x, 1 - x][i] * v, 0), slope = (8 * (g(T + h) - g(T - h)) - (g(T + 2 * h) - g(T - 2 * h))) / (12 * h);
      assert.ok(Math.abs(s.excessEnthalpy([x, 1 - x], T) + R * T * T * slope) < 2e-3, `${model} ${T} ${x}`);
    }
  }
});

test("the term c ln T: absent or zero changes no digit, and it reads the same from both sides, in the library, as own data and on the Pairs screen", () => {
  const p = { a: [[0, 1.2], [-0.4, 0]], b: [[0, 300], [150, 0]], alpha: [[0, 0.3], [0.3, 0]] };
  assert.deepEqual(nrtl({ ...p, c: [[0, 0], [0, 0]] })([0.3, 0.7], 320), nrtl(p)([0.3, 0.7], 320));
  for (const model of MODELS) {
    const x = [0.3, 0.7], bank = sys(model), turned = system({ components: ["water", "ethanol"], model });
    assert.ok(Math.abs(bank.gammas(x, 300)[0] / turned.gammas([0.7, 0.3], 300)[1] - 1) < 1e-13);
    const set = library.sets("water", "ethanol", model).find(q => q.default); assert.ok(set.params.c_ij && set.params.c_ji);
    for (const [a, b] of [["ethanol", "water"], ["water", "ethanol"]]) {
      const d = pairColumns(a, b, model).databank.find(q => q.default), typed = Object.fromEntries(Object.entries(d.values).map(([k, v]) => [k, String(v)]));
      const ud = withPairValues(null, a, b, model, typed, "test"); checkUserData(ud);
      assert.equal(system({ components: ids, model, userData: ud }).bubbleT(x, 101.325).T, bank.bubbleT(x, 101.325).T, `${model}, ${a} first`);
    }
  }
  assert.throws(() => checkUserData({ pairs: { "ethanol+water": { NRTL: { b_ij: 1, b_ji: 2, c_ij: "x" }, source: "test" } } }), /c_ij/);
});
