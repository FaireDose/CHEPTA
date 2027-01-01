// Crystals of salts (proposal 0035, step E8). Compared with measured solubilities (validation/data/electrolytes/solubility_measured.json), with published values that
// no constant used (salt_crystals_checks.json) and with a second calculation in Python (validation/fixtures/salt_crystals.json, made by
// validation/python/reference_salt_crystals.py). The method is "PITZER": docs/METHOD_SELECTION.md, rule 5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pure, mixtures } from "../validation/salt_crystals_table.mjs";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
import { runUnit } from "../src/units/units.js";
import "../src/index.js";
import { saltSolubility, saltCrystallisation, crystallisationText, crystallisationCsv } from "../src/equilibrium/salt-solubility.js";
import { CRYSTALS } from "../src/thermo/electrolyte/crystals.js";
import { runFlowsheet } from "../src/flowsheet/document.js";
import { projectOf, readProject, stateFromProject } from "../src/ui/project.js";
import { run } from "../src/api/dispatcher.js";
import { withRangePolicy } from "../src/util/ranges.js";
import { solution } from "./helpers/brines.js";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const refused = (fn, code, words) => assert.throws(fn, e => { assert.equal(e.code, code, e.message); assert.match(e.message, words); return true; });
const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const checks = read("validation/data/electrolytes/salt_crystals_checks.json"), python = read("validation/fixtures/salt_crystals.json");
const solids = r => r.phases.filter(p => p.type === "solid" && p.fraction > 0), closed = r => { for (const v of Object.values(r.balance.material_kmol_h)) near(v, 0, 1e-6, "material"); near(r.balance.energy_kW, 0, 1e-4, "energy"); };

test("solubility in water against measured values", () => {
  // average and largest difference allowed, %: the points of the fits, and those held back (rounded up from what came out on 2026-12-30)
  const rows = pure(), allowed = { "NaCl": [0.2, 0.3, 1, 3.6], "KCl": [0.5, 0.6, 1.1, 11.5], "NH4Cl": [0.5, 1, 0.9, 4], "Na2SO4·10H2O": [1.7, 2.5, 1.9, 11.5], "Na2SO4": [0.5, 1.3, 1.6, 4.1], "K2SO4": [0.2, 0.4, 1.5, 4.6], "(NH4)2SO4": [0.4, 1, 0.8, 2.9],
    "CaSO4·2H2O": [0.6, 1.2, 1.2, 4.7], "Na2CO3·10H2O": [0.9, 1.7, 2.2, 3.9], "Na2CO3·7H2O": [0.5, 0.5, 0, 0], "Na2CO3·H2O": [0.5, 1.2, 0.9, 2.3], "NaHCO3": [0.3, 0.4, 0.7, 1.1], "KNO3": [0.8, 1.1, 4.5, 11.5], "CaCl2·6H2O": [1.7, 2.2, 2.7, 6.5] };
  // (the crystals of the sulfites: test/sulfites.test.js)
  assert.deepEqual(Object.keys(allowed).sort(), CRYSTALS.filter(c => c.tier === "fitted" && !/^Na2S(2O5|O3)/.test(c.id)).map(c => c.id).sort());
  for (const [id, limits] of Object.entries(allowed)) for (const [k, use] of [[0, "fit"], [2, "held back"]]) {
    const d = rows.filter(r => r.solid.replace(" ", "·") === id && r.crystal === id && r.use === use && r.d !== null).map(r => Math.abs(r.d)); if (!d.length) { assert.equal(limits[k + 1], 0, id); continue; }
    const average = d.reduce((a, b) => a + b, 0) / d.length, largest = Math.max(...d);
    assert.ok(average <= limits[k] && largest <= limits[k + 1], `${id}, ${use}: ${average.toFixed(2)} % on average, ${largest.toFixed(1)} % at most`);
  }
  for (const id of ["NaNO3", "CaCl2 4H2O", "CaCl2 2H2O"]) assert.ok(rows.filter(r => r.solid === id).every(r => r.calc === null), `${id}: too strong, so refused`);
});

test("two salts, or a salt and an acid, together: measured values that no fit used", () => {
  const rows = mixtures();
  for (const [set, average, largest] of [["NaCl in HCl", 3.1, 13.2], ["NaCl and KCl", 3.3, 11.9], ["Na2SO4 beside NaCl", 6.6, 20], ["NaCl beside Na2SO4", 2.8, 3.8]]) {
    const d = rows.filter(r => r.set.startsWith(set) && r.d !== undefined).map(r => Math.abs(r.d)), a = d.reduce((x, y) => x + y, 0) / d.length;
    assert.ok(d.length >= 4 && a <= average && Math.max(...d) <= largest, `${set}: ${a.toFixed(2)} %, at most ${Math.max(...d).toFixed(1)} % (${d.length})`);
  }
  assert.ok(rows.every(r => !r.why), "none refused");
});

test("sodium sulfate changes its crystal near 32.4 °C, and the search does not jump between the two", () => {
  const at = t => saltSolubility("Na2SO4", t + 273.15);
  assert.equal(at(31.5).crystal, "Na2SO4·10H2O"); assert.equal(at(33).crystal, "Na2SO4");
  let lo = 31.5, hi = 33; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (at(m).crystal === "Na2SO4") hi = m; else lo = m; }
  near(lo, 32.4, 0.35, "change of the crystal, °C");   // measured: 32.4 °C, in the tables of Seidell 1919
  const s = solution({ Na2SO4: 5 }), one = t => solids(s.sys.flash({ z: s.z, T: t + 273.15, P: 101.325 })).map(p => p.crystal).join();
  let changes = 0, last = null; for (let t = 25; t <= 40; t += 0.25) { const c = one(t); assert.ok(c === "Na2SO4·10H2O" || c === "Na2SO4", c); if (last && c !== last) changes++; last = c; }
  assert.equal(changes, 1);
  // between the two heats at the change both crystals are there, at one temperature
  const cold = s.sys.flash({ z: s.z, T: lo + 273.05, P: 101.325 }), warm = s.sys.flash({ z: s.z, T: lo + 273.25, P: 101.325 }), both = s.sys.flash({ z: s.z, P: 101.325, H: (cold.H_J_mol + warm.H_J_mol) / 2 });
  assert.equal(solids(both).length, 2); near(both.T, lo + 273.15, 0.02, "T with both crystals");
});

test("a second calculation in Python: crystals, solution left and heat", () => {
  const water = 55.50844;
  for (const c of python.stirred) {
    const names = Object.keys(c.molality), extra = names.includes("NaOH") ? ["NaCl"] : [], m = [water, ...Object.values(c.molality), ...extra.map(() => 0)], t = m.reduce((a, b) => a + b, 0);
    const r = system({ components: ["water", ...names, ...extra], model: "PITZER" }).flash({ z: m.map(v => v / t), T: c.t_C + 273.15, P: 1000 }), found = solids(r);
    assert.deepEqual(found.map(p => p.crystal).sort(), Object.keys(c.crystals_mol).sort(), JSON.stringify(c.molality));
    // to 0.0003 mol per kg of water: Python integrates the heat capacities, the engine keeps ln K as polynomials
    for (const p of found) near(t * p.fraction * p.composition.reduce((a, x, i) => a + (i ? x : 0), 0), c.crystals_mol[p.crystal], 3e-4, `${p.crystal} at ${c.t_C} °C`);
  }
  const sys = system({ components: ["water", "Na2SO4"], model: "PITZER" }), r = runUnit("crystallizer", { sys, inlets: { in: stream(sys, { flow_kg_h: { water: 7500, Na2SO4: 2500 }, T_K: 313.15, P_kPa: 101.325 }) }, spec: { solute: "Na2SO4", T_K: 283.15 }, outletCount: 2 });
  near(r.state.crystals_kg_h / python.cooling.crystals_kg_h, 1, 2e-5, "Glauber's salt"); near(r.duty_kW / python.cooling.duty_kW, 1, 1e-4, "heat to take out");
});

test("saturated brine and an evaporating crystallizer beside published values", () => {
  const s = solution({ NaCl: 9 });
  for (const [t, m, bar] of checks.saturated_brine.rows) {
    const r = s.sys.flash({ z: s.z, T: t + 273.15, VF: 0.01 }), L = r.phases.find(p => p.type === "liquid"), far = t > 130;
    near(L.composition[1] / L.composition[0] / 0.018015268 / m, 1, far ? 0.007 : 0.0035, `solubility at ${t} °C`); near(r.P / 100 / bar, 1, far ? 0.011 : 0.0045, `vapour pressure at ${t} °C`);
  }
  const e = checks.evaporating_crystallizer, sys = system({ components: ["water", "NaCl"], model: "PITZER" }), h = 3600;
  const r = runUnit("crystallizer", { sys, inlets: { in: stream(sys, { flow_kg_h: { water: e.feed_kg_s.water * h, NaCl: e.feed_kg_s.NaCl * h }, T_K: e.feed_C + 273.15, P_kPa: e.feed_kPa }) }, spec: { solute: "NaCl", T_K: e.crystallizer_C + 273.15, evaporated_kg_h: e.results.vapour_kg_s * h }, outletCount: 3 });
  near(r.state.crystals_kg_h / h / e.results.crystals_kg_s, 1, 0.01, "salt"); near(r.state.P_kPa / e.results.pressure_kPa, 1, 0.02, "pressure"); near(r.duty_kW / e.heat_kW, 1, 0.035, "heat");
  near(r.state.crystals_kg_h / h / python.evaporating.crystals_kg_s, 1, 2e-5, "salt, Python"); near(r.duty_kW / python.evaporating.duty_kW, 1, 1.5e-3, "heat, Python with IAPWS-95 steam"); near(r.state.P_kPa / python.evaporating.P_kPa, 1, 2e-4, "pressure, Python");
});

test("every flash with a crystal is found again from its enthalpy, its entropy and its vapour", () => {
  for (const [m, T, P] of [[{ NaCl: 8 }, 300, 101.325], [{ Na2SO4: 3 }, 290, 101.325], [{ Na2SO4: 3, NaCl: 3 }, 295, 101.325], [{ Na2CO3: 5 }, 330, 101.325], [{ NaCl: 5, KCl: 4 }, 350, 30], [{ NaHCO3: 3 }, 300, 200], [{ "(NH4)2SO4": 8 }, 320, 101.325], [{ CaCl2: 7 }, 285, 101.325], [{ NaOH: 8, HCl: 8, NaCl: 0 }, 320, 101.325]]) {
    const s = solution(m), a = s.sys.flash({ z: s.z, T, P }, { entropy: true }), text = JSON.stringify(m);
    assert.ok(solids(a).length, text);
    near(a.phases.reduce((x, p) => x + p.fraction * p.h_J_mol, 0), a.H_J_mol, 1e-6, `${text}: H from the phases`);
    for (const b of [s.sys.flash({ z: s.z, P, H: a.H_J_mol }), s.sys.flash({ z: s.z, P, S: a.S_J_molK })]) {
      near(b.T, T, 1e-5, `${text}: T`); near(b.VF, a.VF, 1e-6, `${text}: vapour`);
      assert.deepEqual(solids(b).map(p => p.crystal).sort(), solids(a).map(p => p.crystal).sort()); near(solids(b)[0].fraction, solids(a)[0].fraction, 1e-6, `${text}: crystals`);
    }
  }
  // boiling with crystals: vapour, solution and crystals at once
  for (const m of [{ NaCl: 5 }, { NaCl: 3, KCl: 3 }, { Na2SO4: 3 }]) {
    const s = solution(m), v = s.sys.flash({ z: s.z, P: 50, VF: 0.6 }, { entropy: true }); assert.ok(solids(v).length); near(v.VF, 0.6, 1e-9, "VF"); near(s.sys.flash({ z: s.z, T: v.T, VF: 0.6 }).P, 50, 1e-5, "P");
    for (const b of [s.sys.flash({ z: s.z, P: 50, H: v.H_J_mol }), s.sys.flash({ z: s.z, P: 50, S: v.S_J_molK })]) { near(b.T, v.T, 1e-5, "T"); near(b.VF, 0.6, 1e-6, "vapour"); near(solids(b)[0].fraction, solids(v)[0].fraction, 1e-6, "crystals"); }
  }
});

test("a dry salt as a feed dissolves in water and cools it", () => {
  const { sys } = solution({ KCl: 1 }), T = 298.15;
  const F = (flow, t) => stream(sys, { flow_kmol_h: flow, T_K: t, P_kPa: 101.325 });
  const dry = F({ KCl: 1 }, T); assert.equal(dry.phases[0].type, "solid"); assert.equal(dry.VF, 0);
  const mixed = runUnit("mixer", { sys, inlets: { in: [dry, F({ water: 55.50844 }, T)] }, spec: {}, outletCount: 1 }).outlets.out;
  assert.ok(mixed.T_K < T - 3 && mixed.T_K > T - 5, `1 mol/kg KCl cools the water: ${mixed.T_K - T} K`);
  const hot = runUnit("heater", { sys, inlets: { in: [mixed] }, spec: { T_K: T }, outletCount: 1 });
  // NBS tables 1982 (src/data/salt-crystals.json): 17.21 kJ/mol in very much water; the heat of diluting 1 mol/kg further is small beside it
  near(hot.duty_kW * 3600 / 1000, 17.2, 0.6, "heat of dissolving KCl to 1 mol/kg, kJ/mol");
});

test("solutions without a crystal, and crystals switched off", () => {
  const s = solution({ NaCl: 3 }), off = system({ components: ["water", "NaCl"], model: "PITZER", solids: [] });
  for (const spec of [{ T: 300, P: 101.325 }, { P: 50, VF: 0.2 }, { P: 50, H: -20000 }]) { const a = s.sys.flash({ z: s.z, ...spec }), b = off.flash({ z: s.z, ...spec }); assert.equal(a.T, b.T); assert.equal(a.VF, b.VF); assert.equal(a.H_J_mol, b.H_J_mol); assert.deepEqual(a.phases.map(p => p.composition), b.phases.map(p => p.composition)); }
  const t = solution({ NaCl: 6.3 }), a = off.flash({ z: t.z, T: 298.15, P: 101.325 }); assert.equal(solids(a).length, 0); assert.ok(a.warnings.some(w => /not looked for/.test(w)));
  assert.equal(solids(t.sys.flash({ z: t.z, T: 298.15, P: 101.325 })).length, 1);
  const p = readProject(projectOf(stateFromProject({ ...read("examples/glauber-salt-cooling.chepta.json"), flowsheet: { ...read("examples/glauber-salt-cooling.chepta.json").flowsheet, thermo: { model: "PITZER", vapour: "ideal", solids: [] } } })));
  assert.deepEqual(p.flowsheet.thermo.solids, [], "a project keeps the switch"); refused(() => runFlowsheet(p.flowsheet), "BAD_INPUT", /crystals/i);
});

test("what is refused or named: NaOH, NaNO3, too far from the data, an estimate, an acid that may fall out", () => {
  refused(() => saltSolubility("NaOH", 298.15), "MISSING_DATA", /no crystal of Sodium hydroxide/);
  const n = solution({ NaNO3: 6 }), r = n.sys.flash({ z: n.z, T: 298.15, P: 101.325 }); assert.ok(r.warnings.some(w => /Crystals of Na\+ with NO3-.*not looked for/.test(w)));
  const caustic = solution({ NaOH: 25 }); refused(() => caustic.sys.flash({ z: caustic.z, P: 101.325, VF: 0 }), "NOT_AVAILABLE", /heat only/);   // 50 %: a feed with its heat only (decision 2026-12-30-13)
  const c = solution({ CaCl2: 6.6 }); assert.ok(c.sys.flash({ z: c.z, T: 280, P: 101.325 }).phases.some(p => p.crystal === "CaCl2·6H2O"));
  const k = solution({ KNO3: 6 }); withRangePolicy({ strictRanges: true }, () => refused(() => k.sys.flash({ z: k.z, T: 318, P: 101.325 }), "OUT_OF_RANGE", /./));
  const t = solution({ "disodium-terephthalate": 1 }), q = t.sys.flash({ z: t.z, T: 298.15, P: 101.325 }); assert.equal(solids(q).length, 1); assert.ok(q.warnings.some(w => /solubility of disodium terephthalate is an estimate/.test(w)));
  const a = solution({ "disodium-terephthalate": 0.05, HCl: 0.1 }); assert.ok(a.sys.flash({ z: a.z, T: 298.15, P: 101.325 }).warnings.some(w => /whether terephthalic acid falls out as a solid is not calculated/.test(w)));
});

test("the two examples: salt from brine with its solution going back, and Glauber's salt", () => {
  const p = read("examples/salt-crystallizer-nacl.chepta.json"), r = runFlowsheet(p.flowsheet), kg = (s, i) => r.streams[s].flows[i] * [18.015268, 58.4428][i];
  closed(r); near(kg("SALT", 1), 2313.8, 0.5, "salt, kg/h"); near(kg("SALT", 1) + kg("PURGE", 1), 2500, 1e-3, "all salt leaves"); assert.equal(r.streams.SALT.flows[0], 0);
  near(r.streams.LIQUOR.T_K - 273.15, 66.52, 0.05, "boiling point at 20 kPa"); near(r.blocks.CR1.duty_kW, 4927, 3, "heat, kW");
  const g = runFlowsheet(read("examples/glauber-salt-cooling.chepta.json").flowsheet); closed(g);
  near(g.blocks.CR1.state.crystals_kg_h, 4660, 2, "crystals, kg/h"); near(g.blocks.CR1.duty_kW, -552, 0.5, "heat taken out, kW");
  // Seidell 1919, page 667: 8.3 % by mass of Na2SO4 in the solution left at 10 °C
  near(100 * g.blocks.CR1.state.solubility_mass_fraction, 8.3, 0.2, "solution left, % by mass");
});

test("evaporator, drum, and units that take no crystals", () => {
  const sys = system({ components: ["water", "NaCl"], model: "PITZER" }), feed = stream(sys, { flow_kg_h: { water: 7500, NaCl: 2500 }, T_K: 330, P_kPa: 101.325 });
  const e = runUnit("evaporator", { sys, inlets: { in: feed }, spec: { P_kPa: [80, 20], steam_P_kPa: 200, steam_kg_h: 3500 }, outletCount: 3 }), L = e.outlets.product;
  assert.ok(L.phases.some(p => p.crystal === "NaCl") && L.phases.some(p => p.type === "liquid") && e.profile.at(-1).crystals_kg_h.NaCl > 100, "crystals leave with the product");
  const d = runUnit("flash", { sys, inlets: { in: feed }, spec: { P_kPa: 20, VF: 0.7 }, outletCount: 2 }); assert.ok(d.outlets.liquid.phases.some(p => p.crystal === "NaCl"));
  refused(() => runUnit("pump", { sys, inlets: { in: d.outlets.crystals ?? L }, spec: { P_kPa: 300, npsh: true }, outletCount: 1 }), "BAD_INPUT", /./);
});

test("when does it crystallise: the request, the text and the table", () => {
  const r = saltCrystallisation({ molality: { Na2SO4: 2 }, T_from_K: 323.15, T_to_K: 273.15, steps: 5 });
  assert.equal(r.starts.crystal, "Na2SO4·10H2O"); near(r.starts.T_K - 273.15, 26, 1.5, "first crystals, °C"); assert.equal(r.rows.length, 6);
  assert.match(crystallisationText(r), /Na2SO4·10H2O/); assert.equal(crystallisationCsv(r).trim().split(/\r?\n/).length >= 7, true);
  const q = run({ capability: "salt_crystals", input: { molality: { NaCl: 7 } } }); assert.equal(q.outcome, "ok"); assert.ok(q.value.rows.every(x => x.crystals.length === 1));
  assert.equal(run({ capability: "salt_crystals", input: {} }).outcome, "invalid_input");
});

test("the workbook for Excel has a row for the crystals, and the cost list a tank with a price", async () => {
  const { flowsheetSheets } = await import("../src/ui/flowsheet-excel.js"), { flowsheetRun } = await import("../src/flowsheet/document.js"), { costFlowsheet } = await import("../src/cost/cost.js");
  const p = read("examples/salt-crystallizer-nacl.chepta.json"), { flowsheet, result } = flowsheetRun(p), sheets = JSON.stringify(flowsheetSheets(flowsheet ?? p.flowsheet, result));
  assert.match(sheets, /"Crystals NaCl","kg\/h"/); assert.doesNotMatch(sheets, /NaN/);
  const g = read("examples/glauber-salt-cooling.chepta.json"), cost = { machines: { CR1: { assume: { residence_s: 7200 }, material: "stainless" } } };
  const tankOf = (q, r) => costFlowsheet({ ...q, cost }, r).machines.find(m => m.id === "CR1"), cooled = tankOf(g, flowsheetRun(g).result);
  assert.equal(cooled.status, "priced", cooled.reason); assert.match(cooled.size_text, /2\d(\.\d)? m³/); assert.match(tankOf(p, result).reason, /vacuum/);   // no price rule for a tank under vacuum
});

test("98 % acid and 50 % caustic, both known by their heat only, in water: the heat boils a part of it, and Glauber's salt falls out on cooling", () => {
  const sys = system({ components: ["water", "H2SO4", "NaOH"], model: "PITZER" }), st = kg => stream(sys, { flow_kg_h: kg, T_K: 298.15, P_kPa: 101.325 }), mix = (...l) => runUnit("mixer", { sys, inlets: { in: l } }).outlets.out;
  const feeds = [st({ water: 20, H2SO4: 980 }), st({ water: 799.37, NaOH: 799.37 }), st({ water: 2600 })], hot = mix(mix(feeds[0], feeds[2]), feeds[1]);
  assert.ok(hot.VF > 0.1 && hot.T_K > 373.15, "it boils");
  const { outlets: { out }, duty_kW } = runUnit("heater", { sys, inlets: { in: hot }, spec: { T_K: 288.15 } }), s = out.phases.find(p => p.type === "solid");
  assert.equal(s.crystal, "Na2SO4·10H2O"); near(out.H_kW - feeds.reduce((a, f) => a + f.H_kW, 0), duty_kW, 1e-6, "energy, kW");
  // by hand: 1,419 kg/h of Na2SO4 in 3,780 kg/h of water; 13.4 g per 100 g of water stay dissolved at 15 °C (Seidell 1919, page 667, held back from the fit): 2,494 kg/h of crystals
  near(s.F_kmol_h / 11 * 322.19, 2494, 30, "crystals, kg/h");
});

test("ions that come in with other substances: gas scrubbing, acid and salt, and what must be a component", () => {
  const kg = { CO2: 44.0095, NaOH: 39.9971 }, scrub = (co2, naoh) => ({ CO2: co2 / kg.CO2, NaOH: naoh / kg.NaOH, Na2CO3: 0, NaHCO3: 0 });
  for (const [m, T, P] of [[scrub(224.874, 99.265), 315.5, 278], [scrub(117.905, 115.046), 353, 189]]) {
    const s = solution(m), r = s.sys.flash({ z: s.z, T, P }); assert.equal(solids(r)[0].crystal, "NaHCO3"); assert.ok(r.VF > 0);
    near(s.sys.flash({ z: s.z, P, H: r.H_J_mol }).T, T, 1e-4, "T from the enthalpy");
  }
  // 200 kg of water, 49 kg of H2SO4, 58 kg of NaCl: the same crystals with and without HCl among the components
  const m = { H2SO4: 2.5, NaCl: 4.96212, Na2SO4: 0 }, [a, b] = [solution(m), solution({ ...m, HCl: 0 })].map(s => solids(s.sys.flash({ z: s.z, T: 298.15, P: 101.325 })).map(p => [p.crystal, p.fraction]));
  assert.equal(a.length, 1); assert.equal(a[0][0], b[0][0]); near(a[0][1], b[0][1], 1e-7, "NaCl");
  // CaSO4 falls out and leaves HCl or NaCl
  for (const [x, left] of [["H2SO4", "HCl"], ["Na2SO4", "NaCl"]]) {
    const s = solution({ [x]: 0.1, CaCl2: 0.1, CaSO4: 0 }), t = solution({ [x]: 0.1, CaCl2: 0.1, CaSO4: 0, [left]: 0 });
    for (const spec of [{ T: 298.15, P: 101.325 }, { P: 20, VF: 0.1 }]) refused(() => s.sys.flash({ z: s.z, ...spec }), "BAD_INPUT", new RegExp(`CaSO4·2H2O falls out here, and ${left} is left.*add ${left} to the components`));
    assert.equal(solids(t.sys.flash({ z: t.z, T: 298.15, P: 101.325 }))[0].crystal, "CaSO4·2H2O");
  }
});

test("random mixtures: none fails that works with the crystals switched off", () => {
  let seed = 77, n = 0, found = 0; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const ids of [["H2SO4", "NaCl", "Na2SO4", "HCl"], ["H2SO4", "CaCl2", "CaSO4", "HCl"], ["Na2SO4", "CaCl2", "CaSO4", "NaCl"], ["H2SO4", "NaOH", "Na2SO4"], ["Na2SO4", "KCl", "K2SO4", "NaCl"], ["HNO3", "KCl", "KNO3", "HCl"], ["CO2", "NaOH", "Na2CO3", "NaHCO3"], ["ammonia", "HCl", "NH4Cl"]]) {
    for (let k = 0; k < 12; k++) {
      const m = Object.fromEntries(ids.map((id, i) => [id, i < 2 ? rnd() * (k % 2 ? 6 : 2) : rnd() < 0.6 ? 0 : rnd() * 2])), T = 278.15 + 90 * rnd(), P = 101.325 * (rnd() < 0.5 ? 1 : 0.5 + 3 * rnd()), on = solution(m), off = solution(m, []);
      let without = null; try { without = off.sys.flash({ z: off.z, T, P }); } catch (e) { assert.ok(e.code, e.stack); }
      if (!without) continue;
      const r = on.sys.flash({ z: on.z, T, P }); n++;
      if (solids(r).length) found++; else near(r.H_J_mol, without.H_J_mol, 1e-3, JSON.stringify(m));
    }
  }
  assert.ok(n > 50 && found > 12, `${n} mixtures, ${found} with crystals`);
});
