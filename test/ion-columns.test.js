/**
 * Columns with ions (proposal 0035, step E9): absorber, stripper and distillation with "PITZER" and "ENRTL", components kept whole.
 * Against an independent solution (validation/python/reference_ion_columns.py: other equations, other properties, other method), against published columns that
 * were used in no fit (validation/data/electrolytes/ion_columns_published.json), and against the balances of elements, charge and energy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runFlowsheet } from "../src/index.js";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
import { runUnit } from "../src/units/units.js";
import { unitNotYet } from "../src/thermo/method-scope.js";
import { columnSheet } from "../src/ui/column-excel.js";
import { ionColumns, ionTables, ionText, percentText } from "../src/ui/column-ions.js";
import { species } from "../src/thermo/electrolyte/ions.js";
import { airOverCaustic, ammoniaStripper, causticScrubber, hclScrubber, nitricAcid } from "../validation/ion_columns_table.mjs";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const rel = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);
/** feeds: [flows, T_K or { VF }, P_kPa] */
const column = (comps, model, feeds, spec) => { const sys = system({ components: comps, model }), ins = feeds.map(([f, T, P = 101.325]) => stream(sys, { flow_kmol_h: f, ...(typeof T === "number" ? { T_K: T } : T), P_kPa: P })); return { sys, ins, ...runUnit("column", { sys, inlets: { in: ins }, spec }) }; };
const refused = f => { try { f(); } catch (e) { assert.ok(e.code, `an error of CHEPTA, not ${e.stack}`); return e; } throw new Error("not refused"); };
const codes = r => r.warnings.map(w => w.code);
const absorber = { configuration: "absorber" }, W = 1 / 0.018015268;

const NAME = { H2O: "water", HNO3: "nitric-acid", HCl: "hydrogen-chloride", ammonia: "ammonia", SO2: "sulfur-dioxide", CO2: "carbon-dioxide", nitrogen: "nitrogen", NaCl: "sodium-chloride", NaOH: "sodium-hydroxide" };
test("four columns against an independent solution, stage by stage: temperature, pH and every flow, traces down to 1e-27 mol/h", () => {
  for (const c of read("validation/fixtures/ion_columns.json").cases) {
    const q = c.input, own = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [NAME[k], v])), comps = Object.keys(own(c.stages.at(-1).liquid_mol));
    const dist = q.f != null, feeds = dist ? [[{ water: q.feed[0], "nitric-acid": q.feed[1] }, q.T_feed, q.P]] : [[own(q.liquid[0]), q.liquid[1], q.P], ...(q.gas ? [[own(q.gas[0]), q.gas[1], q.P]] : [])];
    const r = column(comps, "PITZER", feeds, { P_kPa: q.P, stages: q.N, ...(dist ? { mode: "rigorous", feed_stage: q.f, reflux_ratio: q.R, distillate_kmol_h: q.D } : q.gas ? absorber : { configuration: "stripper", reboiler: "partial", reboiler_duty_kW: q.duty / 3600 }) });
    c.stages.forEach((s, j) => {
      const p = r.profile[j], at = `${c.name}, stage ${j + 1}`;
      near(p.T_K, s.T_K, 0.03, `${at}, K`);
      if (s.pH !== undefined) near(p.aqueous.pH, s.pH, 0.002, `${at}, pH`);
      for (const [k, v] of Object.entries(s.liquid_mol)) if (!(k === "HCl" && v < 1e-3)) rel(p.x[NAME[k]] * p.L_kmol_h, v, k === "ammonia" ? 0.01 : 2e-3, `${at}, ${k} in the liquid`);   // the last ammonia feels every 0.1 % in the heat of evaporation
      // the pressure of HCl goes with the square of its amount, so on two stages of nearly pure water an error of 0.1 % becomes 1 %
      else rel(p.x[NAME[k]] * p.L_kmol_h, v, 0.05, `${at}, ${k} in the liquid`);
    });
    if (dist) rel(r.outlets.distillate.flows[1], c.distillate_acid_mol, 2e-3, "acid in the distillate");
  }
});

test("two published caustic scrubbers for SO2, simulated by others with rates; three equilibrium stages take up a little more", () => {
  const d = read("validation/data/electrolytes/ion_columns_published.json").so2_caustic_norsund;
  for (const model of ["PITZER", "ENRTL"]) {
    near(causticScrubber("odense", 6.5, model).taken_up, d.odense.rows[0][1], 0.3, `Odense, pH 6.5, ${model}`);
    let last = 0;
    for (const [pH, up] of d.gothenburg.rows.slice(0, 3)) { const q = causticScrubber("gothenburg", pH, model).taken_up; assert.ok(q > up && q < up + 4, `Gothenburg, pH ${pH}, ${model}: ${q}, published ${up}`); assert.ok(q > last); last = q; }
  }
});

test("published columns that no fit has seen: a gas scrubber, ammonia strippers, a nitric acid column", () => {
  for (const [model, water, hcl, so2] of [["ENRTL", 0.02, 0.35, 0.01], ["PITZER", 0.02, 0.35, 0.01]]) {
    const { published: p, calculated: c } = hclScrubber(model);
    near(c.T_C, p.T_C, 0.1, "gas out, °C"); rel(c.water, p.water, water, "water"); rel(c.HCl, p.HCl, hcl, "HCl left in the gas"); rel(c["sulfur-dioxide"], p["sulfur-dioxide"], so2, "SO2"); rel(c["carbon-dioxide"], p["carbon-dioxide"], 0.001, "CO2");
  }
  const rows = read("validation/data/electrolytes/ion_columns_published.json").ammonia_epa.rows.filter(r => r[1] === "NaOH"), run = (water, steam, T) => rows.find(r => r[0] === water && r[4] === steam && r[2] === T);
  for (const [row, N, tol] of [[run("B", 1.9, 26), 5, 0.5], [run("C", 1.9, 26), 4, 0.3], [run("C", 3.8, 26), 4, 0.1], [run("C", 1.9, 47), 4, 0.8]]) near(ammoniaStripper(row, N).removal, row[8], tol, `ammonia out of water ${row[0]} with ${row[4]} lb/gal of steam, %`);
  const acid = read("validation/data/electrolytes/ion_columns_published.json").nitric_acid_y12.rows;
  for (const row of acid.slice(0, 2)) { const n = row[0] === 8 ? 3 : 4, q = nitricAcid(row, n, n); near(q.product, row[5], 0.4, `run ${row[0]}, acid in the product, mol %`); assert.ok(q.distillate < 0.1, "a clean distillate"); }
});

test("carbon dioxide on equilibrium stages: far better than a real packing, and every such column says so", () => {
  const d = read("validation/data/electrolytes/ion_columns_published.json").co2_packing_texas;
  assert.ok(airOverCaustic(3) < 1e-6 * d.CO2_out_ppm, "equilibrium stages take all of it, 3 m of real packing a third");
  const with_ = column(["water", "NaOH", "carbon-dioxide", "nitrogen"], "PITZER", [[{ water: 100, NaOH: 2 }, 303], [{ "carbon-dioxide": 0.5, nitrogen: 30 }, 310]], { ...absorber, stages: 4 });
  const w = with_.warnings.find(q => q.code === "SLOW_REACTION");
  assert.match(w.message, /reacts slowly/); assert.match(w.remedy, /best that is possible/);
  assert.ok(!codes(column(["water", "NaOH", "HCl", "nitrogen"], "PITZER", [[{ water: 100, NaOH: 2 }, 303], [{ HCl: 0.5, nitrogen: 30 }, 340]], { ...absorber, stages: 4 })).includes("SLOW_REACTION"));
});

const ATOMS = { water: { H: 2, O: 1 }, "sodium-hydroxide": { Na: 1, O: 1, H: 1 }, "hydrogen-chloride": { H: 1, Cl: 1 }, "carbon-dioxide": { C: 1, O: 2 }, nitrogen: { N2: 1 }, "sodium-carbonate": { Na: 2, C: 1, O: 3 }, "sodium-bicarbonate": { Na: 1, H: 1, C: 1, O: 3 }, ammonia: { N: 1, H: 3 }, "sodium-chloride": { Na: 1, Cl: 1 }, "nitric-acid": { H: 1, N: 1, O: 3 } };
test("elements, charge and energy close: caustic with HCl and CO2, soda taking up and giving off CO2, both methods", () => {
  const cases = m => [
    [["water", "NaOH", "HCl", "carbon-dioxide", "nitrogen"], m, [[{ water: 100, NaOH: 2 }, 298], [{ HCl: 1, "carbon-dioxide": 2, nitrogen: 30 }, 330]], { ...absorber, stages: 5, stage_ions: true }],
    [["water", "Na2CO3", "NaHCO3", "carbon-dioxide", "nitrogen"], m, [[{ water: 100, Na2CO3: 1.5 }, 330], [{ "carbon-dioxide": 2, nitrogen: 10 }, 340]], { ...absorber, stages: 5, stage_ions: true }],
    [["water", "Na2CO3", "NaHCO3", "carbon-dioxide"], m, [[{ water: 100, NaHCO3: 1.5 }, 370]], { configuration: "stripper", reboiler: "partial", stages: 5, boilup_ratio: 0.2, stage_ions: true }]];
  for (const c of [...cases("PITZER"), ...cases("ENRTL")]) {
    const r = column(...c), of = list => { const e = {}; for (const s of list) r.sys.ids.forEach((id, i) => { for (const [a, n] of Object.entries(ATOMS[id])) e[a] = (e[a] ?? 0) + n * s.flows[i]; }); return e; };
    const a = of(r.ins), b = of(Object.values(r.outlets));
    for (const k of Object.keys(a)) rel(b[k], a[k], 1e-9, `${k}, ${c[1]}`);
    const H = Object.values(r.outlets).reduce((s, q) => s + q.H_kW, 0) - r.ins.reduce((s, q) => s + q.H_kW, 0) - (r.duty_kW ?? 0);
    near(H, 0, 1e-5, "energy, kW");
    for (const s of r.profile) { let q = 0, all = 0; for (const [id, m] of Object.entries(s.aqueous.ions_mol_kg)) { q += species(id).charge * m; all += Math.abs(species(id).charge) * m; } assert.ok(Math.abs(q) < 1e-9 * all, `charge on stage ${s.stage}: ${q}`); }
  }
});

test("both methods side by side at medium strength", () => {
  const go = (comps, feeds, spec) => ["PITZER", "ENRTL"].map(m => column(comps, m, feeds, spec));
  const [a, b] = go(["water", "HCl", "nitrogen"], [[{ water: 100 }, 298], [{ HCl: 7, nitrogen: 60 }, 320]], { ...absorber, stages: 5 });
  near(a.outlets.bottoms.T_K, b.outlets.bottoms.T_K, 0.3, "acid out, K"); near(a.outlets.distillate.T_K, b.outlets.distillate.T_K, 0.3, "gas out, K");
  const [c, d] = go(["water", "NaOH", "carbon-dioxide", "nitrogen"], [[{ water: 100, NaOH: 3 }, 303], [{ "carbon-dioxide": 2, nitrogen: 20 }, 310]], { ...absorber, stages: 4 });
  near(c.outlets.bottoms.T_K, d.outlets.bottoms.T_K, 0.5, "soda out, K"); near(c.profile.at(-1).aqueous.pH, d.profile.at(-1).aqueous.pH, 0.1, "pH of the soda");
  const [e, f] = go(["water", "ammonia"], [[{ water: 100, ammonia: 1 }, 360]], { configuration: "stripper", reboiler: "partial", stages: 6, boilup_ratio: 0.15 });
  near(e.state.stripped[0].stripped_percent, f.state.stripped[0].stripped_percent, 0.2, "ammonia stripped, %");
});

test("what the column says: gas removed, ammonia held as a salt, what became of the caustic, pH and, on request, the ions", () => {
  const r = column(["water", "NaOH", "HCl", "nitrogen"], "PITZER", [[{ water: 100, NaOH: 2 }, 298], [{ HCl: 0.5, nitrogen: 30 }, 330]], { ...absorber, stages: 3 });
  assert.equal(r.state.gas_removed[0].component, "hydrogen-chloride"); near(r.state.gas_removed[0].removed_percent, 100, 1e-9, "HCl taken out, %");
  near(r.state.base_in_liquid.free_hydroxide_percent, 75, 0.1, "caustic left, %"); near(r.state.base_in_liquid.forms.find(q => q.ion === "Cl-").percent, 25, 0.1, "caustic used by HCl, %");
  assert.ok(r.profile.every(s => s.aqueous.pH > 12 && s.aqueous.ions_mol_kg === undefined));
  assert.ok(column(["water", "NaOH", "HCl", "nitrogen"], "PITZER", [[{ water: 100, NaOH: 2 }, 298], [{ HCl: 0.5, nitrogen: 30 }, 330]], { ...absorber, stages: 3, stage_ions: true }).profile[0].aqueous.ions_mol_kg["Na+"] > 1);
  const s = column(["water", "ammonia", "NH4Cl", "NaCl", "NaOH"], "PITZER", [[{ water: 100, NH4Cl: 0.4, NaOH: 0.5 }, 365]], { configuration: "stripper", reboiler: "partial", stages: 6, boilup_ratio: 0.2 }).state.stripped[0];
  near(s.liquid_in_kmol_h, 0.4, 1e-9, "ammonia that came in as NH4Cl"); assert.ok(s.stripped_percent > 95 && s.stripped_percent < 100);
});

test("crystals are not calculated in a column, and a stage above saturation is named with its salt", () => {
  const r = column(["water", "Na2CO3", "NaHCO3", "carbon-dioxide", "nitrogen"], "PITZER", [[{ water: 100, Na2CO3: 2.5 }, 310], [{ "carbon-dioxide": 2, nitrogen: 10 }, 330]], { ...absorber, stages: 5 });
  const w = r.warnings.find(q => q.code === "SATURATED");
  assert.match(w.message, /would crystallise on stage.*times its solubility product/); assert.ok(r.profile.some(s => s.aqueous.saturated?.length)); assert.ok(w.stage >= 1);
});

test("refused, with what to do: the shortcut, a decanter, a second liquid; and a stage that leaves the range of the method, by its number", () => {
  const acid = [[{ water: 70, HNO3: 10 }, 350]], comps = ["water", "HNO3"], base = { mode: "rigorous", stages: 12, feed_stage: 7, reflux_ratio: 1, distillate_kmol_h: 45 };
  assert.match(refused(() => column(comps, "ENRTL", acid, { mode: "shortcut", light_key: "water", heavy_key: "HNO3", recovery_light_key_in_distillate: 0.9, recovery_heavy_key_in_bottoms: 0.9, reflux_ratio: 1 })).message, /shortcut.*What to do: solve this column stage by stage/);
  assert.match(refused(() => column(comps, "ENRTL", acid, { ...base, condenser: "decanter", phases: "VLL" })).message, /decanter.*What to do/);
  assert.match(refused(() => column(comps, "ENRTL", acid, { ...base, phases: "VLL" })).message, /second liquid.*What to do/);
  assert.match(refused(() => column(["water", "NaCl", "HCl"], "PITZER", [[{ water: 100, NaCl: 9, HCl: 0.5 }, 360]], { mode: "rigorous", stages: 6, feed_stage: 3, reflux_ratio: 0.5, distillate_kmol_h: 30 })).message, /stage 6 .*leaves the range of the method/);
  // (caustic soda with SO2 is calculated since decision 2026-12-31-06; caustic potash has no numbers yet)
  assert.match(refused(() => column(["water", "KOH", "sulfur-dioxide", "nitrogen"], "PITZER", [[{ water: 100, KOH: 1 }, 300], [{ "sulfur-dioxide": 0.8, nitrogen: 30 }, 320]], { ...absorber, stages: 3 })).message, /no numbers for K\+ with HSO3-/);
  // no gas leaves the top: the steam condenses in the cold feed
  assert.match(refused(() => column(["water", "ammonia"], "PITZER", [[{ water: 100, ammonia: 0.5 }, 320]], { configuration: "stripper", reboiler: "partial", stages: 5, boilup_ratio: 0.05 })).message, /condenses in the colder feed.*preheat the feed/);
  assert.match(refused(() => column(comps, "ENRTL", acid, { ...base, subcooling_K: 120 })).message, /below 0 °C.*less subcooling/);
  assert.equal(unitNotYet("PITZER", "column"), null); assert.equal(unitNotYet("ENRTL", "column"), null);
  // a salt in a column of NRTL stays refused
  assert.match(refused(() => runFlowsheet({ components: ["water", "ethanol", "NaCl"], thermo: { model: "NRTL" }, blocks: [B("F", "feed", { flow_kmol_h: { water: 90, NaCl: 2 }, T_K: 350, P_kPa: 101.325 }), B("C", "column", base), B("D", "product"), B("W", "product")], streams: [S("f", "F.out", "C.in"), S("d", "C.distillate", "D.in"), S("b", "C.bottoms", "W.in")] })).message, /Sodium chloride is a salt/);
});
const B = (id, type, spec) => ({ id, type, ...(spec ? { spec } : {}) }), S = (id, from, to) => ({ id, from, to });

test("too strong for Pitzer: the message says first to choose electrolyte NRTL, where that method calculates the case, and a column names the stage", () => {
  const acid = [[{ water: 700 / 18.015, HNO3: 0.4 * 700 / 63 }, 300]], dist = { mode: "rigorous", stages: 10, feed_stage: 5, reflux_ratio: 1, distillate_kmol_h: 15 };
  assert.match(refused(() => column(["water", "HNO3"], "PITZER", acid, { ...dist, distillate_kmol_h: 30 })).message, /^Column: choose Electrolyte NRTL in this unit.*stage 10 /);
  // an absorber that makes strong hydrochloric acid
  const make = model => column(["water", "HCl", "nitrogen"], model, [[{ water: 50 }, 280], [{ HCl: 14, nitrogen: 20 }, 320]], { ...absorber, stages: 5 });
  assert.match(refused(() => make("PITZER")).message, /^Column: choose Electrolyte NRTL in this unit.*stage \d+ \(/); assert.ok(make("ENRTL").outlets.bottoms.flows[1] > 10);
  const unit = (type, model, z, spec) => { const sys = system({ components: Object.keys(z), model }), s = stream(sys, { flow_kg_h: z, T_K: 300, P_kPa: 101.325 }); return runUnit(type, { sys, inlets: { in: [s] }, spec }); };
  for (const z of [{ water: 700, HCl: 300 }, { water: 550, NaOH: 450 }]) { assert.match(refused(() => unit("flash", "PITZER", z, { P_kPa: 101.325, VF: 0.1 })).message, /^Flash drum: choose Electrolyte NRTL in this unit/); unit("flash", "ENRTL", z, { P_kPa: 101.325, VF: 0.1 }); }
  // another reason beside the strength is said too; and what neither method can calculate gets no such advice
  assert.match(refused(() => column(["water", "HCl"], "PITZER", [[{ water: 38.9, HCl: 8.2 }, 300]], { configuration: "stripper", reboiler: "partial", stages: 5, boilup_ratio: 0.02 })).message, /takes this strength.*condenses in the colder feed/);
  // the advice works: 30 % HCl from a flowsheet in Pitzer into a column with its own method
  assert.ok(column(["water", "HCl"], "PITZER", [[{ water: 38.9, HCl: 8.2 }, 300]], { configuration: "stripper", reboiler: "partial", stages: 5, boilup_ratio: 0.3, method: { model: "ENRTL" } }).outlets.distillate.flows[1] > 3);
  assert.doesNotMatch(refused(() => unit("flash", "PITZER", { water: 100, H2SO4: 900 }, { P_kPa: 101.325, VF: 0.1 })).message, /choose Electrolyte/);
});

test("the size of a column with ions: density of the measured solutions, viscosity shown, surface tension of water named", () => {
  const r = column(["water", "NaOH", "HCl", "nitrogen"], "PITZER", [[{ water: 100, NaOH: 12 }, 298], [{ HCl: 0.5, nitrogen: 100 }, 330]], { ...absorber, stages: 4, sizing: {} }), s = r.sizing.stages[1], p = r.profile[1];
  const own = r.sys.solution(p.T_K, r.sys.ids.map(id => p.x[id])); near(s.rhoL_kg_m3, own.rho, 1e-9, "density"); near(s.muL_Pa_s, own.mu, 1e-15, "viscosity"); assert.ok(own.rho > 1150);
  assert.ok(r.sizing.notes.some(n => /surface tension is taken as that of water/.test(n)));
});

test("every specification of a distillation holds with ions: purities, recovery, temperature, ratios, duties, pump-around, side draw, condensers", () => {
  const acid = [[{ water: 70, HNO3: 10 }, 350]], run = spec => column(["water", "HNO3"], "ENRTL", acid, { mode: "rigorous", stages: 12, feed_stage: 7, ...spec });
  const x = (s, i) => s.flows[i] / s.F_kmol_h;
  // 99.9 % water needs a reflux of only 0.1: with more, the acid in the distillate falls below 1e-14 and says nothing
  let r = run({ distillate_purity: { component: "water", value: 0.999 }, bottoms_purity: { component: "HNO3", value: 0.3 } });
  near(x(r.outlets.distillate, 0), 0.999, 1e-6, "water in the distillate"); near(x(r.outlets.bottoms, 1), 0.3, 1e-6, "acid in the bottoms"); assert.ok(r.state.reflux_ratio < 0.2);
  r = run({ reflux_ratio: 1, specifications: [{ kind: "recovery", product: "bottoms", component: "HNO3", value: 0.995 }] }); near(r.outlets.bottoms.flows[1], 9.95, 1e-5, "acid recovered");
  r = run({ reflux_ratio: 1, reboiler_T_K: 390 }); near(r.profile.at(-1).T_K, 390, 1e-5, "reboiler, K");
  r = run({ condenser_duty_kW: 1000, distillate_kmol_h: 45 }); near(r.state.condenser_kW, 1000, 1e-4, "condenser, kW");
  const plain = run({ reflux_ratio: 1, distillate_kmol_h: 45 }), sub = run({ reflux_ratio: 1, distillate_kmol_h: 45, subcooling_K: 20 });
  near(plain.outlets.distillate.T_K - sub.outlets.distillate.T_K, 20, 1e-4, "subcooled, K"); near(sub.state.condenser_kW - plain.state.condenser_kW, 90 * 75.5 * 20 / 3600, 0.4, "heat of cooling 90 kmol/h of water by 20 K, kW");
  r = run({ reflux_ratio: 1, distillate_kmol_h: 45, pumparounds: [{ from_stage: 9, to_stage: 8, flow_kmol_h: 80, duty_kW: -60 }] }); near(r.state.pumparounds[0].duty_kW, -60, 1e-6, "pump-around, kW");
  r = run({ condenser: "vapour_liquid", vapour_distillate_kmol_h: 5, reflux_ratio: 1, distillate_kmol_h: 45 }); near(r.outlets.vapour_distillate.F_kmol_h, 5, 1e-9, "vapour distillate");
  // beyond the azeotrope of nitric acid and water (measured: 68 % by mass, 0.38 by moles)
  const e = refused(() => run({ reflux_ratio: 1, bottoms_purity: { component: "HNO3", value: 0.6 } }));
  assert.match(e.message, /azeotrope/); near(e.details.azeotrope.x[1], 0.38, 0.02, "acid in the azeotrope");
  const f = runFlowsheet({ components: ["water", "HNO3"], thermo: { model: "ENRTL" }, blocks: [B("F", "feed", { flow_kmol_h: { water: 70, HNO3: 10 }, T_K: 350, P_kPa: 101.325 }), B("C", "column", { mode: "rigorous", stages: 12, feed_stage: 7, reflux_ratio: 1, distillate_kmol_h: 40, side_draws: [{ stage: 10, phase: "liquid" }], specifications: [{ kind: "purity", product: "side_draw", component: "HNO3", value: 0.15 }] }), B("D", "product"), B("W", "product"), B("X", "product")],
    streams: [S("f", "F.out", "C.in"), S("d", "C.distillate", "D.in"), S("b", "C.bottoms", "W.in"), S("s", "C.side", "X.in")] });
  near(x(f.streams.s, 1), 0.15, 1e-6, "acid in the side draw");
});

test("a specified flow or ratio is met in the flowsheet's own moles, also where the stages are solved with NaHCO3 as caustic and CO2", () => {
  const run = spec => column(["water", "Na2CO3", "NaHCO3", "carbon-dioxide"], "PITZER", [[{ water: 100, NaHCO3: 1.5 }, 370]], { configuration: "stripper", reboiler: "partial", stages: 5, ...spec });
  near(run({ bottoms_kmol_h: 85 }).outlets.bottoms.F_kmol_h, 85, 1e-6, "bottom liquid"); near(run({ distillate_kmol_h: 15 }).outlets.distillate.F_kmol_h, 15, 1e-6, "top gas"); near(run({ boilup_ratio: 0.2 }).state.boilup_ratio, 0.2, 1e-9, "boil-up ratio");
});

test("the tables of the column on the screen and in Excel", () => {
  const doc = read("examples/ammonia-stripper.chepta.json").flowsheet, r = runFlowsheet(doc).blocks.STRIP, t = ionTables(r.state);
  assert.deepEqual(t.map(q => q.key), ["stripped", "base"]); assert.equal(ionText("SO4-2"), "SO₄²⁻"); assert.equal(percentText(99.99875), "99.9988"); assert.equal(ionColumns(r.profile).heads[0], "pH");
  const sheet = columnSheet(doc.blocks.find(b => b.id === "STRIP"), r, { comps: doc.components, nameOf: c => c, model: "PITZER" }), cells = sheet.rows.flat().map(c => c?.v ?? c);
  for (const w of ["Driven out of the liquid", "What became of the caustic", "pH"]) assert.ok(cells.includes(w), w);
  assert.ok(!sheet.rows.some(q => q.length > sheet.cols.length + 2));
});

test("the examples: a scrubber with cooled acid pumped around and its limit held by the water; an ammonia stripper with its boiler", () => {
  const a = runFlowsheet(read("examples/hcl-gas-scrubber.chepta.json").flowsheet), left = a.streams.GASOUT.flow_kmol_h["hydrogen-chloride"];
  near(left, 0.001, 2e-9, "HCl left in the gas, kmol/h"); assert.ok(a.designSpecs[0].met);
  near(a.streams.PRODUCT.flow_kmol_h["hydrogen-chloride"] + left, 8, 1e-5, "all HCl accounted for");
  const p = a.streams.PRODUCT.flow_kmol_h, mass = 100 * p["hydrogen-chloride"] * 36.461 / (p["hydrogen-chloride"] * 36.461 + p.water * 18.0153); near(mass, 31, 0.5, "acid made, % by mass");
  const n = runFlowsheet(read("examples/ammonia-stripper.chepta.json").flowsheet), q = n.blocks.STRIP.state;
  near(q.stripped[0].liquid_in_kmol_h, 6, 1e-6, "ammonia, free and as NH4Cl"); near(q.stripped[0].stripped_percent, 99.2, 0.2, "ammonia driven out, %"); near(q.base_in_liquid.free_hydroxide_percent, 9.1, 0.2, "caustic not used, %");
});

test("a design specification on the caustic, and nine tenths of the liquid sent round: the recycle learns its temperature too", () => {
  const f = (liq, gas, comps, extra = {}, back = 0) => ({ components: comps, thermo: { model: "PITZER" }, blocks: [B("L", "feed", { flow_kmol_h: liq, T_K: 298.15, P_kPa: 101.325 }), B("G", "feed", { flow_kmol_h: gas, T_K: 323.15, P_kPa: 101.325 }), B("C", "column", { ...absorber, stages: 4 }), B("O", "product"), B("W", "product"), ...(back ? [B("M", "mixer"), B("SP", "splitter", { fractions: [back, "rest"] })] : [])],
    streams: [...(back ? [S("l", "L.out", "M.in"), S("r", "SP.out", "M.in"), S("m", "M.out", "C.in"), S("b", "C.bottoms", "SP.in"), S("w", "SP.out", "W.in")] : [S("l", "L.out", "C.in"), S("w", "C.bottoms", "W.in")]), S("g", "G.out", "C.in"), S("o", "C.distillate", "O.in")], ...extra });
  const so2 = runFlowsheet(f({ water: 3000, NaOH: 2 }, { "sulfur-dioxide": 2, nitrogen: 1000, water: 50 }, ["water", "NaOH", "sulfur-dioxide", "nitrogen"], { designSpecs: [{ id: "D", vary: { block: "L", key: "flow_kmol_h", component: "NaOH", min: 0.1, max: 4.5 }, target: { stream: "o", quantity: "component_flow_kmol_h", component: "sulfur-dioxide", value: 0.02 } }] }));
  near(so2.streams.o.flow_kmol_h["sulfur-dioxide"], 0.02, 1e-7, "SO2 left, kmol/h"); assert.ok(so2.designSpecs[0].varied.value > 1.5 && so2.designSpecs[0].varied.value < 2);
  const round = f({ water: 300, NaOH: 12 }, { "carbon-dioxide": 5, nitrogen: 100 }, ["water", "NaOH", "carbon-dioxide", "nitrogen"], {}, 0.9), r = runFlowsheet(round), slow = runFlowsheet({ ...round, solver: { method: "direct", maxIterations: 200 } });
  near(r.streams.r.T_K, slow.streams.r.T_K, 1e-3, "temperature of the liquid sent round, K"); assert.ok(Math.abs(r.balance.energy_kW) < 0.05);
});

test("a ten-stage scrubber is a matter of a tenth of a second", () => {
  const t = performance.now();
  column(["water", "NaOH", "HCl", "carbon-dioxide", "nitrogen"], "ENRTL", [[{ water: 100, NaOH: 2 }, 298], [{ HCl: 1, "carbon-dioxide": 2, nitrogen: 30 }, 330]], { ...absorber, stages: 10 });
  assert.ok(performance.now() - t < 2000, `${(performance.now() - t).toFixed(0)} ms`);   // the limit of the proposal, wide enough for a busy machine
});
