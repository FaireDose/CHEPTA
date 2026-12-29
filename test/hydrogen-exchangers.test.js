// Exchangers with hydrogen-rich gas (decisions 2026-12-26-09 and 2026-12-27-02): rule A of the engine compared with validation/python/hydrogen_exchangers.py.
// The rule missed its goal (9 of 12, 10 were needed); the maintainer accepted it with the label "rough" on 2026-12-27.
// Method (docs/METHOD_SELECTION.md): Peng-Robinson for gases under pressure. The solved streams are written by hand from the printed ones; nothing is solved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pure } from "../src/thermo/pure.js";
import { mixtureConductivity, wilke } from "../src/units/kinetic-reactors.js";
import { flowsheetSystem } from "../src/flowsheet/document.js";
import { hydrogenFilm, lmtd, overall } from "../src/cost/sizes.js";
import { listMachines } from "../src/cost/machines.js";
import { costFlowsheet } from "../src/cost/cost.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const data = read("validation/data/cost/hydrogen-exchangers.json"), py = read("validation/data/cost/hydrogen-exchangers-test.json");
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);

function props(z, T, P) {
  const ids = Object.keys(z).filter(i => z[i] > 0), n = ids.reduce((s, i) => s + z[i], 0), y = ids.map(i => z[i] / n), c = ids.map(i => pure(i)), M = c.map(p => p.MW);
  const get = name => c.map(p => p.property(name, T)), mu = get("vapourViscosity"), k = get("vapourThermalConductivity"), Mm = y.reduce((s, v, i) => s + v * M[i], 0);
  return { rho: Mm * P / (8.314462618 * T), mu: wilke(y, mu, M), k: mixtureConductivity(y, k, mu, M), cp: 1000 * y.reduce((s, v, i) => s + v * get("idealGasHeatCapacity")[i], 0) / Mm };
}
const film = hydrogenFilm;

test("the film equation gives the printed value for air: Table 1.1, 45 W/(m² K) at 10 m/s in a 20 mm tube, within 10 %", () => {
  near(film(props({ nitrogen: 0.79, oxygen: 0.21 }, 293.15, 101.325)), 45, 0.1, "air");
});

test("rule A with the engine's gas properties: the same coefficients as Python on every covered exchanger against water", () => {
  let n = 0;
  for (const r of py.exchangers.filter(e => e.covered)) {
    const x = data.exchangers.find(e => e.id === r.id);
    if (x.cold !== "water") continue;
    const gas = 1 / film(props(x.hot.z, (x.hot.T_in_K + x.hot.T_out_K) / 2, x.hot.P_kPa)) + 0.0003;
    const water = 1 / overall("water", "water") / 2;   // one water side as src/cost/sizes.js has it
    near(1 / (gas + water), r.A.U, 1e-3, r.id); n++;
  }
  assert.equal(n, 8);
});

test("the verdict: 9 of 12 inside a factor of 2, one short of the goal set before; coverage follows the limits of the rule", () => {
  const cov = py.exchangers.filter(e => e.covered), inside = cov.filter(e => e.A.area_ratio >= 0.5 && e.A.area_ratio <= 2);
  assert.deepEqual([inside.length, cov.length, py.passed], [9, 12, false]);
  assert.deepEqual(py.inside_factor_2.today.all, [2, 12]);
  const rich = s => typeof s === "object" && s.z.hydrogen / Object.values(s.z).reduce((a, b) => a + b, 0) >= 0.5;
  for (const x of data.exchangers) {
    const sides = [x.hot, x.cold].filter(rich);
    assert.equal(py.exchangers.find(e => e.id === x.id).covered, sides.length > 0 && sides.every(s => s.P_kPa >= 1000), x.id);
    assert.ok(data.sources[x.source] && x.where && x.basis, x.id);
  }
});

test("HE4 and HE5: today's error is as much the temperature difference as the coefficient", () => {
  for (const [id, u, dT] of [["HE4", 2.0, 2.35], ["HE5", 2.0, 2.67]]) {
    const m = py.methanol_plant[id];
    near(m.paper.U / m.today.U, u, 0.05, `${id} coefficient`); near(m.paper.dT_K / m.simulated.dT_K, dT, 0.01, `${id} temperature difference`);
  }
});

// ---------------------------------------------------------------- the engine: from streams to the area

/** One block between streams that are given: hot and cold for two process streams; a heater or cooler has only one. */
function plant(sides, block) {
  const components = [...new Set(Object.values(sides).flatMap(s => Object.keys(s.z)))], thermo = { model: "PR" }, sys = flowsheetSystem({ components, thermo, blocks: [], streams: [] }), streams = [], result = { components, blocks: { E: block }, streams: {} };
  for (const [name, s] of Object.entries(sides)) for (const [dir, T_K] of [["to", s.T_in_K], ["from", s.T_out_K]]) {
    const id = `${name}-${dir}`, total = Object.values(s.z).reduce((x, y) => x + y, 0), z = sys.ids.map(c => (s.z[c] ?? 0) / total), VF = (dir === "to" ? s.VF_in : s.VF_out) ?? 1;
    streams.push({ id, [dir]: `E.${block.type === "hx" ? name : dir === "to" ? "in" : "out"}` });
    result.streams[id] = { T_K, P_kPa: s.P_kPa, F_kmol_h: 1000, flows: z.map(v => 1000 * v), VF, z, phases: [{ type: "vapour", F_kmol_h: 1000 * VF, fraction: VF, composition: z }] };
  }
  return [{ components, thermo, blocks: [{ id: "E", type: block.type, spec: {} }], streams }, result];
}
const cooler = (hot, duty_kW = -1000, options) => { const [doc, r] = plant({ hot }, { type: "heater", duty_kW }); return [doc, r, options]; };
const E = ([doc, r, o]) => listMachines(doc, r, o).machines[0], find = id => data.exchangers.find(x => x.id === id);

test("listMachines gives the coefficients of the Python script, for gas against water and gas against gas", () => {
  const seen = [];
  for (const r of py.exchangers.filter(e => e.covered)) {
    const x = find(r.id), gases = typeof x.cold === "object";
    let U, m;
    if (gases) {
      const [doc, res] = plant({ hot: x.hot, cold: x.cold }, { type: "hx", state: { duty_kW: 1000 }, sizing: { dT_mean_K: 20 } }); m = listMachines(doc, res).machines[0]; U = 1000 * 1000 / m.size.area_m2 / 20;
    } else {
      // the coolant is colder where the printed outlet needs it; the coefficient does not depend on it
      m = E(cooler(x.hot, -1000, { assumptions: { cooling_water_K: [278.15, 288.15] } })); U = 1000 * 1000 / m.size.area_m2 / lmtd(x.hot.T_in_K, x.hot.T_out_K, 278.15, 288.15);
    }
    assert.deepEqual([m.size_label, m.size_factor], ["rough", [0.5, 2]], r.id);
    // HP-203: its flue gas is ordinary gas, whose density the list takes at the hotter end and the script at the mean temperature
    near(U, r.A.U, r.id === "HP-203" ? 0.1 : 1e-3, r.id); seen.push(r.id);
  }
  assert.equal(seen.length, 12);
});

test("the simulated methanol plant and the benzene plant: areas of the Python script", () => {
  const p = data.methanol_plant_simulated;
  for (const id of ["HE4", "HE5"]) {
    const x = p.exchangers[id], side = (s, z) => ({ z, T_in_K: s[0].T_K, T_out_K: s[1].T_K, VF_in: s[0].VF, VF_out: s[1].VF, P_kPa: s[0].P_kPa });
    const water = x.cold_side === "boiling" ? { water: 0.5, methanol: 0.5 } : p.z_reactor_feed;
    const [doc, r] = plant({ hot: side(x.hot, p.z_reactor_product), cold: side(x.cold, water) }, { type: "hx", state: { duty_kW: x.duty_kW }, sizing: { dT_mean_K: x.dT_mean_K } });
    near(listMachines(doc, r).machines[0].size.area_m2, py.methanol_plant[id].A.area_simulated_m2, 1e-3, id);
  }
  const b = data.benzene_plant.exchangers.heater, m = E(cooler({ z: b.z, T_in_K: b.T_K[0], T_out_K: b.T_K[1], P_kPa: b.P_kPa }, 1000)), steam = b.T_K[1] + 25;
  near(1e6 / m.size.area_m2 / lmtd(steam, steam, ...b.T_K), py.benzene_plant.heater.U_A, 1e-3, "benzene heater");
});

test("where the rule is used: from half hydrogen and 10 bar; the user's area and U and the block's own area go first; the printed value for condensing gas stays", () => {
  const gas = (h2, P_kPa, more = {}) => ({ z: { hydrogen: h2, nitrogen: 1 - h2 }, T_in_K: 400, T_out_K: 320, P_kPa, ...more }), codes = c => { const [doc, r, o] = c; return listMachines(doc, r, o).warnings.filter(w => w.code === "HYDROGEN_AREA").map(w => w.message); };
  assert.equal(E(cooler(gas(0.5, 1000))).size_label, "rough");
  // a price is never surer than its size (accepted 2026-12-29); with your own area the label of the price rule comes back
  const labelOf = c => { const p = costFlowsheet(...c).machines[0]; return [p.label, p.size_label ?? null]; };
  assert.deepEqual(labelOf(cooler(gas(0.8, 5000))), ["rough", "rough"]);
  { const own = labelOf(cooler(gas(0.8, 5000), -1000, { machines: { E: { size: { area_m2: 50 } } } })); assert.ok(own[1] === null && own[0] !== "rough", String(own)); }
  assert.match(codes(cooler(gas(0.5, 1000)))[0], /is rough.*9 of 12/);
  assert.equal(E(cooler(gas(0.49, 1000))).size_label, undefined); assert.deepEqual(codes(cooler(gas(0.49, 1000))), []);
  const low = cooler(gas(0.8, 990)); assert.equal(E(low).size_label, undefined); assert.match(codes(low)[0], /far too large.*made for heavier gas/); assert.ok(E(low).assumptions.some(t => /used only from 10 bar/.test(t)));
  for (const o of [{ assume: { U_W_m2K: 500 } }, { size: { area_m2: 50 } }]) { const c = cooler(gas(0.8, 5000), -1000, { machines: { E: o } }), m = E(c); assert.equal(m.size_label, undefined); assert.equal(m.size_factor, undefined); assert.deepEqual(codes(c), []); }
  const [doc, r] = cooler(gas(0.8, 5000)); r.blocks.E.sizing = { area_m2: 77, U_W_m2K: 300, U_how: "typical", arrangement: "counter-current" };
  assert.deepEqual([listMachines(doc, r).machines[0].size.area_m2, listMachines(doc, r).machines[0].size_label], [77, undefined]);
  const wet = E(cooler(gas(0.6, 7000, { VF_out: 0.9 }))); assert.equal(wet.size_label, undefined); assert.ok(wet.assumptions.some(t => /U = 300 W/.test(t)));
});

test("a component without a gas viscosity or conductivity: today's coefficient, and the list says so", () => {
  const id = "user:no-gas-data", user_data = { components: { [id]: { name: "No gas data", formula: "C2H6", MW: 30, Tc_K: 305, Pc_Pa: 4.87e6, omega: 0.1, source: "invented for this test", properties: { idealGasHeatCapacity: { equation: "DIPPR100", coefficients: { A: 50 }, units: "J/mol/K", Tmin_K: 200, Tmax_K: 1000, source: { name: "invented for this test" } } },
    vapourPressure: { equation: "DIPPR101", coefficients: { A: 20, B: -3000 }, units: "Pa", Tmin_K: 250, Tmax_K: 450, points: [[300, 22000], [350, 92000]], source: { name: "invented for this test" } } } } };
  const [doc, r] = cooler({ z: { hydrogen: 0.8, nitrogen: 0.2 }, T_in_K: 400, T_out_K: 320, P_kPa: 5000 });
  doc.components.push(id);
  for (const s of Object.values(r.streams)) { s.flows[1] -= 50; s.flows[2] = 50; }
  const l = listMachines({ fugacity_project: 6, workbench: {}, flowsheet: doc, user_data }, r), m = l.machines[0];
  assert.equal(m.size_label, undefined); assert.ok(m.size.area_m2 > 0, m.missing); assert.ok(m.assumptions.some(t => /Its own film cannot be calculated: .*no.gas.data/i.test(t)), m.assumptions.join(" | ")); assert.match(l.warnings.find(w => w.code === "HYDROGEN_AREA").message, /far too large/);
});

test("the price range of such an exchanger is widened by the area's half to twice; a user's price is not", () => {
  const c = o => { const [doc, r] = cooler({ z: { hydrogen: 0.8, nitrogen: 0.2 }, T_in_K: 400, T_out_K: 320, P_kPa: 5000 }, -90000); return costFlowsheet(doc, r, o).machines[0]; };
  const m = c(), typed = c({ machines: { E: { size: { area_m2: m.size.area_m2 } } } });
  assert.equal(m.price, typed.price); assert.deepEqual(typed.range_share, [0.4, 1.6]); near(m.range_share[0], 0.2, 1e-12, "low"); near(m.range_share[1], 3.2, 1e-12, "high"); assert.match(m.range_rests_on, /the size itself may be 0\.5 to 2 times/);
  assert.deepEqual(c({ machines: { E: { own_price: { price: 1e6, currency: "USD", year: 2025 } } } }).range_share, [1, 1]);
});
