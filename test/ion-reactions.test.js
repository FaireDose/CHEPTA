// Reactors with salts, acids and caustic (proposal 0035, step E7). Compared with analytic solutions, with a second calculation in Python
// (validation/fixtures/ion_reactions.json, made by validation/python/reference_ion_reactions.py) and with measured values that no fit used
// (validation/data/electrolytes/ion_reactions.json, densities_measured.json). The method is "PITZER" on purpose: docs/METHOD_SELECTION.md, rule 5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../src/index.js";
import { system } from "../src/system.js";
import { stream } from "../src/stream/stream.js";
import { runUnit } from "../src/units/units.js";
import { runFlowsheet } from "../src/flowsheet/document.js";
import { checkReaction, checkReactions, reactionProperties, equilibriumConstant } from "../src/reactions/reaction.js";
import { onElements } from "../src/reactions/aqueous.js";
import { componentRecord } from "../src/thermo/components.js";
import { readProject, checkProject } from "../src/ui/project.js";
import { run as request } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";
import { flowsheetSheets } from "../src/ui/flowsheet-excel.js";
import { targetText } from "../src/ui/design-specs-view.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} (allowed ${tol})`);
const refused = (fn, code, words) => assert.throws(fn, e => { assert.equal(e.code, code, e.message); assert.match(e.message, words); return true; });
const fixture = read("validation/fixtures/ion_reactions.json"), measured = read("validation/data/electrolytes/ion_reactions.json");
const T0 = 298.15, P = 101.325, W = 1 / 0.018015268, PZ = components => system({ components, model: "PITZER" });
const sapComps = ["water", "ethyl-acetate", "NaOH", "CH3COONa", "ethanol"], sapSt = { "ethyl-acetate": -1, NaOH: -1, CH3COONa: 1, ethanol: 1 };
const law = forward => ({ form: "power-law", forward });
const rx = (id, stoichiometry, more = {}) => ({ id, name: id, phase: "aqueous", stoichiometry, ...more });
const sap = (more = {}, st = sapSt) => checkReactions([rx("sap", st, { rate: law({ k: { k0: fixture.arrhenius.k0, Ea_J_mol: fixture.arrhenius.Ea_J_mol }, ...more }) })]);
const feedOf = (sys, flow_kmol_h, T_K = T0, P_kPa = P) => stream(sys, { flow_kmol_h, T_K, P_kPa });
const go = (type, sys, feed, spec, reactions = []) => runUnit(type, { sys, inlets: { in: Array.isArray(feed) ? feed : type === "mixer" ? [feed] : feed }, spec, reactions });
const closed = r => { assert.ok(Math.max(r.balance.material, ...Object.values(r.balance.elements)) < 1e-9, "material"); assert.ok(Math.abs(r.balance.energy_kW) < 1e-5, "energy"); };

test("a second-order reaction in a stirred tank and in a tube against the analytic solution", () => {
  const sys = PZ(sapComps), f = feedOf(sys, { water: 1000, "ethyl-acetate": 1, NaOH: 1 }), k = 1e-4, rs = checkReactions([rx("sap", sapSt, { rate: law({ k: { k0: k, Ea_J_mol: 0 } }) })]);
  const L = sys.water.read(T0, f.phases[0].composition), Q = f.F_kmol_h * L.m3 * 1000, V = 5, tank = go("cstr", sys, f, { reactions: ["sap"], V_m3: V, T_K: T0 }, rs), C0 = 1000 / Q, tau = Q2 => V / Q2 * 3600;
  // the volume flow changes by a few hundredths of a percent, so the analytic answer takes the flow in the tank
  const Qt = tank.reaction.kinetic.Q_m3_h, a = k * tau(Qt) * 1000 / Qt, X = 1 + (1 - Math.sqrt(1 + 4 * a)) / (2 * a);
  near(tank.reaction.keyConversion["ethyl-acetate"], X, 1e-7, "tank"); closed(tank);
  const tube = go("pfr", sys, f, { reactions: ["sap"], L_m: 100, D_m: Math.sqrt(4 * V / 100 / Math.PI), T_K: T0 }, rs), b = k * tau(Q) * C0;
  near(tube.reaction.keyConversion["ethyl-acetate"], b / (1 + b), 2e-4, "tube"); closed(tube);
  assert.ok(tube.reaction.kinetic.profile[0].pH > tube.reaction.kinetic.profile.at(-1).pH, "the pH falls along the tube");
});

test("tank, tube, density and equilibrium against the calculation in Python", () => {
  for (const c of fixture.reactors) {
    const comps = [...sapComps, ...(c.feed.NaCl ? ["NaCl"] : [])], sys = PZ(comps), h = v => 3.6 * v, f = feedOf(sys, { water: h(c.feed.H2O), "ethyl-acetate": h(c.feed["ethyl-acetate"]), NaOH: h(c.feed.NaOH), ...(c.feed.NaCl ? { NaCl: h(c.feed.NaCl) } : {}) }, c.T_K);
    near(sys.water.read(c.T_K, f.phases[0].composition).kg_m3 / c.density_kg_m3, 1, 1e-4, "density");
    near(go("cstr", sys, f, { reactions: ["sap"], V_m3: c.V_m3, T_K: c.T_K }, sap()).reaction.extents_kmol_h.sap / h(c.tank), 1, 2e-4, "tank");
    near(go("pfr", sys, f, { reactions: ["sap"], L_m: 10, D_m: Math.sqrt(0.4 * c.V_m3 / Math.PI), T_K: c.T_K }, sap()).reaction.extents_kmol_h.sap / h(c.tube), 1, 2e-4, "tube");
  }
  for (const c of fixture.equilibrium) {
    const sys = PZ(["water", "ethyl-acetate", "acetic-acid", "ethanol", "HCl"]), rs = checkReactions([rx("h", { "ethyl-acetate": -1, water: -1, "acetic-acid": 1, ethanol: 1 }, { equilibrium: { lnK: { A: c.lnK } } })]);
    const r = go("equilibrium-reactor", sys, feedOf(sys, { water: W, ...c.feed }, c.T_K), { reactions: ["h"], T_K: c.T_K }, rs);
    near(r.reaction.extents_kmol_h.h, c.extent, 2e-4 * c.extent, "equilibrium"); closed(r);
  }
});

test("pH targets against Python: how much caustic; stable from any start", () => {
  const names = { "acetic acid": "acetic-acid", "citric acid": "citric-acid" };
  for (const c of fixture.pH) {
    const acid = names[c.acid] ?? c.acid, comps = ["water", "NaOH", acid];
    const flow = guess => runFlowsheet({ components: comps, thermo: { model: "PITZER" }, blocks: [{ id: "A", type: "feed", spec: { flow_kmol_h: { water: W, [acid]: c.mol_kg }, T_K: T0, P_kPa: 200 } }, { id: "B", type: "feed", spec: { flow_kmol_h: { NaOH: guess, water: 0.001 + 5 * guess }, T_K: T0, P_kPa: 200 } },
      { id: "M", type: "mixer" }, { id: "H", type: "heater", spec: { T_K: T0 } }, { id: "O", type: "product" }],
    streams: [{ id: "1", from: "A.out", to: "M.in" }, { id: "2", from: "B.out", to: "M.in" }, { id: "3", from: "M.out", to: "H.in" }, { id: "4", from: "H.out", to: "O.in" }],
    designSpecs: [{ id: "pH", vary: { block: "A", key: "flow_kmol_h", component: "NaOH", min: 0, max: 2 }, target: { stream: "4", quantity: "pH", value: c.pH } }] });
    // the caustic itself goes into the acid feed, so the water is the water of the Python case; B is a trace
    const r = flow(1e-9).designSpecs[0];
    near(r.target.reached, c.pH, 1.01e-3, `${c.acid} pH`); near(r.varied.value, c.NaOH, 3e-3 * c.mol_kg, `${c.acid} to pH ${c.pH}`); assert.ok(r.solves < 40, `${r.solves} solves`);
  }
});

test("carbon dioxide out of soda ash with acid: gas and heat against Python; reactors find the same gas", () => {
  for (const c of fixture.soda_and_acid) {
    const sys = PZ(["water", "Na2CO3", "HCl", "NaCl", "CO2"]), f = [feedOf(sys, { water: W, Na2CO3: 1 }, c.T_K), feedOf(sys, { water: W, HCl: 2 }, c.T_K)];
    const m = go("mixer", sys, f, {}).outlets.out, h = go("heater", sys, m, { T_K: c.T_K, P_kPa: c.P_kPa }).outlets.out, V = h.phases.find(p => p.type === "vapour"), g = i => V.composition[i] * V.fraction * h.F_kmol_h;
    near(g(4), c.vapour.CO2, 2e-3, "CO2"); near(g(0), c.vapour.H2O, 2e-3 * c.vapour.H2O + 1e-4, "steam");
    near((h.H_kW - f[0].H_kW - f[1].H_kW) * 3.6, c.heat_kJ, 0.15, "heat");
  }
});

test("the published tube: conversion of ethyl acetate within 0.025, nothing fitted to it", () => {
  const d = measured.tube, sys = PZ(sapComps);
  // the Arrhenius line through the five rate constants of the International Critical Tables
  for (const [t, k] of measured.rate_constant.rows) near(fixture.arrhenius.k0 * Math.exp(-fixture.arrhenius.Ea_J_mol / 8.314462618 / (t + 273.15)) * 60000 / k, 1, 0.013, `k at ${t} °C`);
  for (const [t, X] of d.rows) {
    const n = d.feed_L_h_each * d.feed_mol_L / 1000, f = feedOf(sys, { water: 2 * d.feed_L_h_each * 0.9965 / 18.015268, "ethyl-acetate": n, NaOH: n }, t + 273.15);
    near(go("pfr", sys, f, { reactions: ["sap"], L_m: d.L_m, D_m: d.D_m, T_K: t + 273.15 }, sap()).reaction.keyConversion["ethyl-acetate"], X, 0.025, `${t} °C`);
  }
});

test("heat of neutralisation against Thomsen's calorimeter, and one zero for molecules and ions against the NBS tables", () => {
  const T = 292.15, salts = { HCl: "NaCl", HNO3: "NaNO3", "acetic-acid": "CH3COONa", H2SO4: "Na2SO4" };
  for (const [acid, n, w, cal] of measured.neutralisation.rows) {
    const sys = PZ(["water", "NaOH", acid, salts[acid]]), a = feedOf(sys, { water: w, [acid]: 1 }, T), b = feedOf(sys, { water: 200 * n, NaOH: n }, T), m = go("mixer", sys, [a, b], {}).outlets.out;
    near((a.H_kW + b.H_kW - feedOf(sys, m.flows, T).H_kW) * 3600 / (cal * 4.184), 1, 0.016, acid);
  }
  // formation enthalpies in water, kJ/mol (NBS 1982): ions that CHEPTA finds from the molecule and its dissociation
  const on = onElements(), H = (s, v, tol) => near(on.H(s, T0) / 1000, v, tol, s);
  H("OH-", -229.994, 0.2); H("NH4+", -132.51, 0.6); H("CH3COO-", -486.01, 3); H("HCO3-", -691.99, 3); H("HSO4-", -887.34, 0.6); H("Cl-", -167.159, 1e-6);
  const neutral = reactionProperties(checkReaction(rx("s", sapSt)), T0); near(neutral.dH_J_mol, -50.8e3, 0.3e3, "saponification");
});

test("the heat arrives in the temperature: an adiabatic tank warms by the heat of the reaction", () => {
  const sys = PZ(sapComps), f = feedOf(sys, { water: 1000, "ethyl-acetate": 5, NaOH: 5 }), r = go("cstr", sys, f, { reactions: ["sap"], V_m3: 5, duty_kW: 0 }, sap()), x = r.reaction.extents_kmol_h.sap;
  closed(r); near(r.outlets.out.T_K - T0, x * 50.8e3 / (1000 * 75.3 + 5 * 170), 0.15, "warming");   // 75.3 J/(mol K): water
  const iso = go("cstr", sys, f, { reactions: ["sap"], V_m3: 5, T_K: T0 }, sap()); assert.ok(iso.duty_kW < 0, "cooling keeps it at 25 °C");
});

test("a reaction written with ions is the same as written with whole substances; crystals and orders", () => {
  const sys = PZ(sapComps), f = feedOf(sys, { water: 1000, "ethyl-acetate": 3, NaOH: 2 }), spec = { reactions: ["sap"], V_m3: 2, T_K: 303.15 };
  const a = go("cstr", sys, f, spec, sap()), b = go("cstr", sys, f, spec, sap({}, { "ethyl-acetate": -1, "OH-": -1, "acetate ion": 1, ethanol: 1 }));
  near(a.reaction.extents_kmol_h.sap, b.reaction.extents_kmol_h.sap, 1e-9, "extent"); near(a.outlets.out.H_kW, b.outlets.out.H_kW, 1e-6, "heat");
  assert.deepEqual(sap()[0].species, { "ethyl-acetate": -1, "OH-": -1, "CH3COO-": 1, ethanol: 1 });
  // first order in OH- alone, C[OH-] of 2 kmol/h: X = k tau/(1 + k tau)
  const one = go("cstr", sys, f, spec, checkReactions([rx("sap", sapSt, { rate: law({ k: { k0: 1e-4, Ea_J_mol: 0 }, orders: { "OH-": 1 } }) })])), kt = 1e-4 * one.reaction.kinetic.residence_s;
  near(one.reaction.keyConversion["sodium-hydroxide"], kt / (1 + kt), 1e-4, "first order in OH-");
});

test("catalysis by acid, a reversible reaction and K with temperature", () => {
  const sys = PZ(["water", "ethyl-acetate", "acetic-acid", "ethanol", "HCl"]), st = { "ethyl-acetate": -1, water: -1, "acetic-acid": 1, ethanol: 1 };
  const expr = { form: "expression", rate: "k * a['H+'] * (a['ethyl-acetate'] * a['water'] - a['acetic-acid'] * a['ethanol'] / K)", constants: { k: 0.11 } };
  const f = HCl => feedOf(sys, { water: 1000, "ethyl-acetate": 5, HCl }), X = HCl => go("cstr", sys, f(HCl), { reactions: ["h"], V_m3: 50, T_K: 330 }, checkReactions([rx("h", st, { reversible: true, rate: expr })])).reaction.extents_kmol_h.h;
  assert.ok(X(2) > 3 * X(0.4) / 1.5 && X(0.4) > 0, "more acid, faster");
  // a very large tank ends where the equilibrium reactor ends
  const rs = checkReactions([rx("h", st, { reversible: true, rate: { ...expr, constants: { k: 1e5 } }, equilibrium: { lnK: { A: 1, B: 0 } } })]), e = go("equilibrium-reactor", sys, f(2), { reactions: ["h"], T_K: 330 }, rs);
  near(go("cstr", sys, f(2), { reactions: ["h"], V_m3: 1e3, T_K: 330 }, rs).reaction.extents_kmol_h.h, e.reaction.extents_kmol_h.h, 1e-4, "same end"); assert.ok(e.reaction.water.pH < 2);
  // van 't Hoff: the slope of ln K is the heat of the reaction
  const r = checkReaction(rx("s", sapSt)), K = T => equilibriumConstant(r, T).lnK, T = 320, dH = 8.314462618 * T * T * (K(T + 0.5) - K(T - 0.5));
  near(dH, reactionProperties(r, T).dH_J_mol, 60, "slope of ln K");
});

test("gas and crystals inside a reactor", () => {
  // the ester makes acid, the acid takes the CO2 out of soda; gypsum from sulfuric acid and calcium chloride
  const sys = PZ(["water", "ethyl-acetate", "acetic-acid", "ethanol", "CH3COONa", "NaHCO3", "CO2"]), rs = checkReactions([rx("h", { "ethyl-acetate": -1, water: -1, "acetic-acid": 1, ethanol: 1 })]);
  const r = go("conversion-reactor", sys, feedOf(sys, { water: 100, "ethyl-acetate": 0.5, NaHCO3: 0.5 }), { reactions: [{ reaction: "h", key: "ethyl-acetate", conversion: 0.9 }], T_K: 330 }, rs);
  closed(r); assert.ok(r.reaction.water.gas["carbon-dioxide"] > 0.3, "CO2 leaves"); near(r.outlets.out.flows[4], 0.45, 0.06, "acetate");
  const ca = PZ(["water", "CaCl2", "H2SO4", "HCl", "CaSO4", "ethyl-acetate", "ethanol", "acetic-acid"]), g = go("mixer", ca, [feedOf(ca, { water: 100, CaCl2: 1 }), feedOf(ca, { water: 50, H2SO4: 1 })], {}).outlets.out;
  assert.ok(g.phases.some(p => /CaSO4/.test(p.crystal ?? "")), "gypsum");
});

test("what is refused, and what to do instead", () => {
  for (const st of [{ HCl: -1, NaOH: -1, NaCl: 1, water: 1 }, { "acetic-acid": -1, NaOH: -1, CH3COONa: 1, water: 1 }, { "H+": -1, "OH-": -1, water: 1 }, { CO2: -1, NaOH: -2, Na2CO3: 1, water: 1 }, { CaCl2: -1, Na2SO4: -1, CaSO4: 1, NaCl: 2 }])
    refused(() => checkReaction(rx("n", st)), "BAD_INPUT", /happens by itself.*mix the streams in a mixer/);
  refused(() => checkReaction({ ...rx("s", sapSt), phase: "liquid" }), "NOT_AVAILABLE", /in water/);
  refused(() => checkReaction(rx("s", sapSt, { rate: law({ k: { k0: 1, Ea_J_mol: 0 }, orders: { CH3COONa: 1 } }) })), "BAD_INPUT", /Name the ion/);
  const sys = PZ(["water", "ethyl-acetate", "NaOH", "ethanol"]), f = feedOf(sys, { water: 100, "ethyl-acetate": 0.1, NaOH: 0.1 });
  refused(() => go("cstr", sys, f, { reactions: ["sap"], V_m3: 1, T_K: T0 }, sap()), "BAD_INPUT", /CH3COONa.*not a component/);
  const nrtl = system({ components: ["water", "ethyl-acetate", "ethanol", "acetic-acid"], model: "NRTL" });
  refused(() => go("cstr", nrtl, feedOf(nrtl, { water: 100, "ethyl-acetate": 1 }), { reactions: ["h"], V_m3: 1, T_K: T0 }, checkReactions([rx("h", { "ethyl-acetate": -1, water: -1, "acetic-acid": 1, ethanol: 1 }, { rate: law({ k: { k0: 1, Ea_J_mol: 0 } }) })])), "BAD_INPUT", /in water with ions/);
});

test("electrolyte NRTL in the reactors: beside Pitzer at medium strength; strong feeds straight into a tank, with both; the density says where it is only an extrapolation", () => {
  const sets = ["PITZER", "ENRTL"].map(model => system({ components: sapComps, model })), rs = checkReactions([rx("sap", sapSt, { rate: law({ k: { k0: fixture.arrhenius.k0, Ea_J_mol: fixture.arrhenius.Ea_J_mol } }), equilibrium: { lnK: { A: 3 } } })]);
  for (const NaOH of [1.2, 36]) for (const [type, spec] of [["cstr", { reactions: ["sap"], V_m3: 5, duty_kW: 0 }], ["pfr", { reactions: ["sap"], L_m: 50, D_m: 0.3, T_K: 303 }], ["conversion-reactor", { reactions: [{ reaction: "sap", key: "ethyl-acetate", conversion: 0.6 }], T_K: 303 }], ["equilibrium-reactor", { reactions: ["sap"], T_K: 303 }],
    ["yield-reactor", { key: "ethyl-acetate", conversion: 0.5, basis: "mole", yields: { NaOH: -1, CH3COONa: 1, ethanol: 1 }, T_K: 303 }]]) {
    const [p, e] = sets.map(sys => go(type, sys, feedOf(sys, { water: 1000, "ethyl-acetate": 1.5, NaOH }, 303), spec, rs)); for (const r of [p, e]) if (type === "yield-reactor") assert.ok(r.balance.material < 1e-9 && r.balance.mass < 1e-9 && Math.abs(r.balance.energy_kW) < 1e-5); else closed(r);
    near(e.reaction.keyConversion["ethyl-acetate"], p.reaction.keyConversion["ethyl-acetate"], type === "equilibrium-reactor" ? 0.005 : 0.002, `${type}, conversion`); near(e.reaction.water.pH, p.reaction.water.pH, 0.07, `${type}, pH`); near(e.outlets.out.T_K, p.outlets.out.T_K, 0.35, `${type}, T`);   // since 2026-12-31-05 the ethanol made here has the heat of mixing of the NRTL pair in electrolyte NRTL, and its own volume at the temperature, not in Pitzer (before: 0.25 K and 0.3 kg/m3); caustic also drives it out, which holds the equilibrium back a little (0.993 against 0.997)
    near(e.reaction.water.density_kg_m3, p.reaction.water.density_kg_m3, 0.5, `${type}, density`);
  }
  // 37 % HCl, 50 % NaOH and water: the tank finds what a mixer finds
  const kg = (sys, o) => feedOf(sys, Object.fromEntries(Object.entries(o).map(([id, m]) => [id, m / componentRecord(sys.ids[["water", "HCl", "NaOH"].indexOf(id)]).MW])));
  for (const model of ["PITZER", "ENRTL"]) {
    const sys = system({ components: ["water", "HCl", "NaOH", "NaCl"], model }), ins = [kg(sys, { water: 630, HCl: 370 }), kg(sys, { water: 405, NaOH: 405 }), kg(sys, { water: 3000 })];
    const m = go("mixer", sys, ins, {}).outlets.out, t = go("cstr", sys, ins, { reactions: [], V_m3: 2, duty_kW: 0 }); closed(t);
    near(t.outlets.out.T_K, m.T_K, 1e-6, `${model}, tank and mixer`); near(m.T_K, model === "ENRTL" ? 351.49 : 352.06, 0.02, model); assert.ok(!t.notes.some(n => /density/.test(n)), "a density that was compared");
    const one = () => go("cstr", sys, ins[1], { reactions: [], V_m3: 2, T_K: 333 }), hot = () => go("cstr", sys, ins[1], { reactions: [], V_m3: 2, T_K: 393 });
    if (model === "PITZER") refused(one, "NOT_AVAILABLE", /CSTR cannot take strong acid or caustic/); else { assert.ok(!one().notes.some(n => /density/.test(n)), "50 % caustic was measured there"); assert.ok(hot().notes.some(n => /The density of the solution is an extrapolation: it is at 120 °C, and measured solutions go from 0 to 100 °C \(NaOH\)/.test(n)), JSON.stringify(hot().notes)); }
  }
  // a pH as target
  const [p, e] = ["PITZER", "ENRTL"].map(model => runFlowsheet({ components: ["water", "HCl", "NaOH"], thermo: { model }, blocks: [{ id: "A", type: "feed", spec: { flow_kmol_h: { water: 55, HCl: 2 }, T_K: T0, P_kPa: P } }, { id: "B", type: "feed", spec: { flow_kmol_h: { water: 25, NaOH: 1 }, T_K: T0, P_kPa: P } },
    { id: "T", type: "cstr", spec: { reactions: [], V_m3: 2, duty_kW: 0 } }, { id: "O", type: "product" }], streams: [{ id: "1", from: "A.out", to: "T.in" }, { id: "2", from: "B.out", to: "T.in" }, { id: "3", from: "T.out", to: "O.in" }],
    designSpecs: [{ id: "pH", vary: { block: "B", key: "flow_kmol_h", component: "NaOH", min: 0, max: 4 }, target: { stream: "3", quantity: "pH", value: 2 } }] }));
  near(e.designSpecs[0].target.reached, 2, 1e-3, "pH"); near(e.designSpecs[0].varied.value, p.designSpecs[0].varied.value, 0.01, "caustic to pH 2");
});

test("the densities of commercial acid and caustic", () => {
  // percent, kg/m3 at 20 °C: International Critical Tables 3 (1928), pages 54 to 59, 79 and 87 (the same six as before decision 2026-12-31-04, when NaOH was up to 27 % too light)
  for (const [id, w, rho] of [["hydrogen-chloride", 36, 1178.9], ["nitric-acid", 65, 1391.3], ["sulfuric-acid", 70, 1610.5], ["sodium-hydroxide", 40, 1430.0], ["sodium-hydroxide", 50, 1525.3], ["potassium-hydroxide", 50, 1510.72]]) {
    const sys = system({ components: ["water", id], model: "ENRTL", solids: [] }), s = feedOf(sys, { water: (100 - w) / 18.015268, [id]: w / componentRecord(id).MW }, 293.15, 200);
    near(100 * (sys.water.read(293.15, s.phases[0].composition).kg_m3 / rho - 1), 0, 0.3, `${id} ${w} %`);
  }
});

test("density of salt solutions against measured ones", () => {
  const allowed = { NaCl: 0.2, KCl: 0.1, Na2SO4: 0.2, Na2CO3: 0.3, CaCl2: 0.4 }, d = read("validation/data/electrolytes/densities_measured.json").salts;
  for (const [salt, most] of Object.entries(allowed)) for (const [w, t, rho] of d[salt]) {
    const sys = PZ(["water", salt]), n = w / componentRecord(sys.ids[1]).MW, s = feedOf(sys, { water: (100 - w) / 18.015268, [salt]: n }, t + 273.15, 200), L = s.phases.find(p => p.type === "liquid");
    if (s.phases.length === 1) near(100 * (sys.water.read(t + 273.15, L.composition).kg_m3 / 1000 / rho - 1), 0, most, `${salt} ${w} % ${t} °C`);
  }
});

test("the two examples: a neutralisation with gas, crystals and a recycle; a saponification in a tank and a tube", () => {
  const run = f => { const r = runFlowsheet(readProject(read(f)).flowsheet); for (const v of Object.values(r.balance.material_kmol_h)) near(v, 0, 1e-5, "material"); near(r.balance.energy_kW, 0, 1e-3, "energy"); return r; };
  const n = run("examples/neutralisation-ph-co2-glauber.chepta.json"), s = run("examples/saponification-tank-tube.chepta.json");
  near(n.designSpecs[0].target.reached, 7, 1e-3, "pH"); near(n.designSpecs[0].varied.value, 12724, 15, "soda"); near(s.designSpecs.find(d => d.target.quantity === "pH").target.reached, 7, 1e-3, "pH");
  const list = r => Object.values(r.streams);
  assert.ok(list(n).some(q => q.phases.some(p => /10/.test(p.crystal ?? ""))), "Glauber's salt"); assert.ok(list(n).some(q => q.VF === 1 && q.mass_kg_h > 700), "CO2");
  const tank = Object.values(s.blocks).find(b => b.reaction?.kinetic?.kind === "cstr"); near(tank.reaction.keyConversion["ethyl-acetate"], 0.769, 0.002, "tank");
});

test("random feeds: what a mixer calculates, the tank and the tube calculate, and the balances close", () => {
  let seed = 7; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), salts = ["NaCl", "KCl", "Na2SO4", "Na2CO3", "HCl", "KOH", "acetic-acid"];
  const st = { "ethyl-acetate": -1, "OH-": -1, "acetate ion": 1, ethanol: 1 };
  for (let i = 0; i < 15; i++) {
    const a = salts[Math.floor(rnd() * 7)], b = salts[Math.floor(rnd() * 7)], comps = [...new Set(["water", "ethyl-acetate", "ethanol", "acetic-acid", "CO2", "NaOH", "CH3COONa", a, b])], sys = PZ(comps);
    const flows = { water: 55 }; for (const c of ["ethyl-acetate", "NaOH", a, b]) flows[c] = (flows[c] ?? 0) + 10 ** (-3 + 2.5 * rnd());
    const T = 285 + 45 * rnd(), f = feedOf(sys, flows, T), m = go("mixer", sys, f, {}).outlets.out; assert.ok(m.H_kW !== 0);
    for (const [u, spec] of [["cstr", { V_m3: 0.4 }], ["pfr", { L_m: 10, D_m: 0.2 }]]) closed(go(u, sys, f, { ...spec, reactions: ["sap"], ...(rnd() < 0.5 ? { duty_kW: 0 } : { T_K: T }) }, sap({}, st)));
  }
});

test("a neutralisation tank: a CSTR with a volume and no reaction; without ions a reaction stays needed", () => {
  const f = (model, comps = ["water", "HCl", "NaOH"], acid = { HCl: 0.5 }, base = { NaOH: 0.4 }) => ({ components: comps, thermo: { model }, blocks: [{ id: "A", type: "feed", spec: { flow_kmol_h: { water: 55, ...acid }, T_K: T0, P_kPa: P } }, { id: "B", type: "feed", spec: { flow_kmol_h: { water: 55, ...base }, T_K: T0, P_kPa: P } },
    { id: "T", type: "cstr", spec: { reactions: [], V_m3: 2, duty_kW: 0 } }, { id: "P", type: "product" }], streams: [{ id: "1", from: "A.out", to: "T.in" }, { id: "2", from: "B.out", to: "T.in" }, { id: "3", from: "T.out", to: "P.in" }] });
  const r = runFlowsheet({ ...f("PITZER"), designSpecs: [{ id: "pH", vary: { block: "B", key: "flow_kmol_h", component: "NaOH", min: 0, max: 1 }, target: { stream: "3", quantity: "pH", value: 7 } }] }), q = r.blocks.T.reaction;
  near(q.water.pH, 7, 1e-3, "pH"); near(r.streams["3"].T_K - T0, 0.5 * 56.5e3 / (110 * 75.3), 0.15, "warming"); near(q.kinetic.residence_s, 2 * 3600 / q.kinetic.Q_m3_h, 1e-9, "time");
  assert.throws(() => runFlowsheet(f("NRTL", ["water", "ethanol"], { ethanol: 1 }, { ethanol: 1 })), /the reactions \(with their kinetics\)/);
});

test("the project file, the assistant's text, Excel and the cost list of the saponification", () => {
  const project = read("examples/saponification-tank-tube.chepta.json"), doc = readProject(project).flowsheet, r = runFlowsheet(doc);
  const check = checkProject(project); assert.ok(check.ok, JSON.stringify(check.problems)); assert.equal(project.fugacity_project, 15);
  const text = resultSummary(request({ capability: "solve_flowsheet", input: { project } }));
  assert.match(text, /Reactor R1: pH 12\.11, solution 998\.7 kg\/m³, 0\.9014 mPa s, 1797 s in it, 76\.8\d % of ethyl-acetate converted/); assert.match(text, /Stream PRODUCT: .*, pH 7, liquid 993\.9 kg/);
  const sheets = JSON.stringify(flowsheetSheets(doc, r, {})); assert.ok(sheets.includes("pH of the liquid") && sheets.includes("Density of the solution, kg/m3"));
  const cost = request({ capability: "cost_flowsheet", input: { project } }).value.machines, tank = cost.find(m => m.id === "R1"), tube = cost.find(m => m.id === "R2");
  assert.equal(tank.kind, "stirred tank"); near(tank.size.liquid_m3 ?? tank.size.volume_m3 * 0.8, 5, 1.3, "the tank's volume"); assert.equal(tube.kind, "tubular reactor");
  assert.equal(targetText({ stream: "S", quantity: "pH" }), "pH in S");
  // a reaction written with ions, saved in a flowsheet
  const ions = structuredClone(doc); ions.reactions[0].stoichiometry = { "ethyl-acetate": -1, "OH-": -1, "CH3COO-": 1, ethanol: 1 };
  near(runFlowsheet(ions).streams.S2.flow_kmol_h["ethyl-acetate"], r.streams.S2.flow_kmol_h["ethyl-acetate"], 1e-7, "with ions");
});
