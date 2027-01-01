/**
 * Columns with ions against published ones (validation/data/electrolytes/ion_columns_published.json; proposal 0035, step E9). Nothing here was used in a fit.
 *   node validation/ion_columns_table.mjs [hcl|nh3|hno3|co2]
 */
import { readFileSync } from "node:fs";
import "../src/index.js";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
import { runUnit } from "../src/units/units.js";

const data = JSON.parse(readFileSync(new URL("./data/electrolytes/ion_columns_published.json", import.meta.url)));
const column = (sys, ins, spec) => runUnit("column", { sys, inlets: { in: ins }, spec });
const sig = (v, n = 4) => +Number(v).toPrecision(n);

/** The scrubber of the Lund thesis: 10 stages, its own two inlets. T: temperature of the liquid in, °C. */
export function hclScrubber(model = "ENRTL", T = 59.71) {
  const d = data.hcl_scrubber_lund, g = d.gas_kmol_h, l = d.liquid_kmol_h;
  const sys = system({ components: ["water", "HCl", "CaCl2", "sulfur-dioxide", "carbon-dioxide", "oxygen", "nitrogen"], model });
  const gas = stream(sys, { flow_kmol_h: { water: g.water + g["H3O+"], HCl: g.HCl + g["Cl-"], "sulfur-dioxide": g["sulfur-dioxide"], "carbon-dioxide": g["carbon-dioxide"], oxygen: g.oxygen, nitrogen: g.nitrogen }, T_K: 273.15 + g.T_C, P_kPa: d.P_kPa });
  const liquid = stream(sys, { flow_kmol_h: { water: l.water + l["H3O+"], HCl: l["Cl-"] - 2 * l["Ca+2"], CaCl2: l["Ca+2"], "sulfur-dioxide": l["sulfur-dioxide"] + l["HSO3-"], "carbon-dioxide": l["carbon-dioxide"], oxygen: l.oxygen, nitrogen: l.nitrogen }, T_K: 273.15 + T, P_kPa: d.P_kPa });
  const r = column(sys, [liquid, gas], { configuration: "absorber", stages: d.stages, P_kPa: d.P_kPa }), top = r.outlets.distillate, at = id => top.flows[sys.ids.indexOf(id)];
  return { r, published: d.gas_out_kmol_h, calculated: { T_C: top.T_K - 273.15, water: at("water"), HCl: at("hydrogen-chloride"), "carbon-dioxide": at("carbon-dioxide"), "sulfur-dioxide": at("sulfur-dioxide") } };
}

/** An ammonia stripper of the EPA study with N stages: the caustic brings the pH to 11.5 or more. */
export function ammoniaStripper(row, N, model = "PITZER") {
  const d = data.ammonia_epa, [water, , T, , steam, nIn] = row, ions = d.waste_mg_L[water], mol = (mg, M) => mg / M;   // mmol/L
  const sys = system({ components: ["water", "ammonia", "NaCl", "Na2SO4", "NaOH"], model });
  // per litre; magnesium (8 mmol/L) falls out at this pH and is left out; the sodium that the anions need, as in Table 1
  const so4 = mol(ions.SO4, 96.06), cl = mol(ions.Cl, 35.453), nh3 = mol(nIn, 14.007);
  const feed = stream(sys, { flow_kmol_h: { water: 55.4 - 0.02 * 55.4 * (so4 + cl) / 1000, ammonia: nh3 / 1000, NaCl: cl / 1000, Na2SO4: so4 / 1000, NaOH: 0.02 }, T_K: 273.15 + T, P_kPa: 101.325 });
  const live = stream(sys, { flow_kmol_h: { water: steam * 0.45359237 / 3.785411784 / 0.0180153 * 1 }, T_K: 374.15, P_kPa: 101.325 });
  const r = column(sys, [feed, live], { configuration: "stripper", stages: N }), q = r.state.stripped[0];
  return { r, removal: q.stripped_percent, T_out_C: r.outlets.bottoms.T_K - 273.15 };
}

/** A run of the Y-12 nitric acid column with n stages above and m below the feed (condenser and reboiler besides). */
export function nitricAcid(row, n, m) {
  const d = data.nitric_acid_y12, [, , F, xf, , , , B] = row, sys = system({ components: ["water", "HNO3"], model: "ENRTL" });
  const feed = stream(sys, { flow_kmol_h: { water: F * (1 - xf / 100), HNO3: F * xf / 100 }, P_kPa: d.P_kPa, VF: 1 });
  const r = column(sys, [feed], { mode: "rigorous", stages: n + m + 2, feed_stage: n + 1, reflux_ratio: d.reflux_ratio, bottoms_kmol_h: B, P_kPa: d.P_kPa });
  const x = s => 100 * s.flows[1] / s.F_kmol_h;
  return { r, distillate: x(r.outlets.distillate), product: x(r.outlets.bottoms), boilup: r.profile.at(-1).V_kmol_h, T_C: r.outlets.bottoms.T_K - 273.15 };
}

/** Air over 0.1 mol/L caustic, one to a few equilibrium stages. */
export function airOverCaustic(N) {
  const d = data.co2_packing_texas, sys = system({ components: ["water", "NaOH", "carbon-dioxide", "nitrogen"], model: "PITZER" }), T_K = 273.15 + d.T_C;
  const r = column(sys, [stream(sys, { flow_kmol_h: { water: 500, NaOH: 500 * 0.018 * d.NaOH_mol_L }, T_K, P_kPa: 101.325 }), stream(sys, { flow_kmol_h: { water: 3.2, "carbon-dioxide": d.CO2_in_ppm / 1e4, nitrogen: 100 }, T_K, P_kPa: 101.325 })], { configuration: "absorber", stages: N });
  return r.state.gas_removed.find(q => q.component === "carbon-dioxide").gas_out_ppm_dry;
}

/** A caustic scrubber for SO2 of the Chalmers thesis: N equilibrium stages, once through, with the sulfate and sulfite of its liquid; the caustic is that which gives the pH of the liquid out. */
export function causticScrubber(plant, pH, model = "PITZER", N = 3) {
  const d = data.so2_caustic_norsund[plant], sys = system({ components: ["water", "NaOH", "sulfur-dioxide", "Na2SO4", "carbon-dioxide", "oxygen", "nitrogen"], model }), T_K = 273.15 + d.T_C, m3 = d.liquid_m3_h;
  const gas = stream(sys, { flow_kmol_h: Object.fromEntries(Object.entries(d.gas_mol_s).map(([k, v]) => [k, 3.6 * v])), T_K, P_kPa: d.P_kPa }), so3 = m3 * d.SO3_mg_L / 80063;
  const run = NaOH => column(sys, [stream(sys, { flow_kmol_h: { water: m3 * 955 / 18.015, NaOH, "sulfur-dioxide": so3, Na2SO4: m3 * d.SO4_g_L / 96.06, "carbon-dioxide": 1 }, T_K: T_K - 1, P_kPa: d.P_kPa }), gas], { configuration: "absorber", stages: N, P_kPa: d.P_kPa });
  let lo = so3, hi = 5 * so3, r;
  for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; r = run(mid); if (r.profile.at(-1).aqueous.pH > pH) hi = mid; else lo = mid; }
  return { r, pH: r.profile.at(-1).aqueous.pH, taken_up: 100 * (1 - r.outlets.distillate.flows[2] / (3.6 * d.gas_mol_s["sulfur-dioxide"])) };
}

const show = (what, f) => { const only = process.argv[2]; if (!only || only === what) f(); };
if (process.argv[1]?.endsWith("ion_columns_table.mjs")) {
  show("hcl", () => { for (const m of ["ENRTL", "PITZER"]) { const q = hclScrubber(m); console.log(`HCl scrubber, ${m}, kmol/h out with the gas: published`, q.published, "calculated", Object.fromEntries(Object.entries(q.calculated).map(([k, v]) => [k, sig(v, 6)]))); } });
  show("nh3", () => { for (const row of data.ammonia_epa.rows.filter(r => r[1] === "NaOH")) console.log("ammonia", row[0], `${row[2]} °C, ${row[4]} lb/gal: measured ${row[8]} %, calculated`, [3, 4, 5, 6, 8, 12].map(N => { try { return `${N}: ${sig(ammoniaStripper(row, N).removal, 5)}`; } catch (e) { return `${N}: ${e.message.slice(0, 160)}`; } }).join("; ")); });
  show("hno3", () => { for (const row of data.nitric_acid_y12.rows) console.log(`nitric acid run ${row[0]}: measured distillate ${row[4]} mol %, product ${row[5]} mol %, boil-up ${row[8]} mol/h;`, [[2, 3], [3, 3], [4, 4], [5, 5], [8, 8]].map(([n, m]) => { const q = nitricAcid(row, n, m); return `${n}+${m}: ${sig(q.distillate, 3)}, ${sig(q.product, 4)}, ${sig(q.boilup, 4)}, ${sig(q.T_C, 4)} °C`; }).join("; ")); });
  show("so2", () => { for (const [plant, d] of Object.entries(data.so2_caustic_norsund).filter(([, v]) => v.rows)) for (const [pH, up] of d.rows) console.log(`SO2 into caustic, ${plant}, pH ${pH}: published ${up} % taken up; calculated with 3 stages`, ["PITZER", "ENRTL"].map(m => { const q = causticScrubber(plant, pH, m); return `${m} ${sig(q.taken_up)} (pH ${sig(q.pH)})`; }).join(", ")); });
  show("co2", () => console.log("air over 0.1 mol/L caustic, ppm CO2 out: measured 250 (60 to 320) after 3 m of packing; calculated for 3 and 4 stages", airOverCaustic(3), airOverCaustic(4)));
}
