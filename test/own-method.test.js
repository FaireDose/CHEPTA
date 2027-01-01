// Every unit may have its own property method (the maintainer, 2026-12-29; src/units/own-method.js, docs/models/flowsheet.md):
// a stream keeps the method and the temperature of the unit it leaves (2026-12-30); where the next unit has another method, its flows, its
// pressure and its enthalpy are kept at the inlet, and the temperature is found again.
// The check of the border is written out here with the systems' own flashes, not with the functions of the border.
// Methods (docs/METHOD_SELECTION.md): two activity models with their fitted or databank sets for the polar liquids, Peng-Robinson
// for compressed dry gas. Where a test uses a method for another reason, it says so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CHEPTA from "../src/index.js";
import { unitTypes, unitType } from "../src/units/units.js";
import { checkMethod, methodParts, blockSystem } from "../src/units/own-method.js";
import { METHOD_SCOPE, cannotDescribe } from "../src/thermo/method-scope.js";
import { run as request } from "../src/api/dispatcher.js";
import { buildSection, compareSection } from "../src/api/section.js";
import { readProject, projectOf, stateFromProject } from "../src/ui/project.js";
import { materialBalanceRow } from "../src/ui/flowsheet-logic.js";
import { ownTemperature } from "../src/flowsheet/heat-duties.js";

const { system, stream, runUnit, runFlowsheet, specStatus, checkReaction, flowsheetDocStatus } = CHEPTA;
const example = () => JSON.parse(readFileSync(new URL("../examples/own-method-co2-compression.chepta.json", import.meta.url), "utf8"));
const near = (a, b, tol, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const list = v => (Array.isArray(v) ? v : [v]);
/** The border by hand: the state of the same flows, pressure and enthalpy in another system, by that system's own flash. */
const across = (to, s) => (s.F_kmol_h > 0 ? stream(to, { flow_kmol_h: s.flows, P_kPa: s.P_kPa, H_kW: s.H_kW }) : s);
const without = (doc, f = b => { delete b.spec.method; }) => { const d = structuredClone(doc); (d.flowsheet ?? d).blocks.filter(b => b.spec).forEach(f); return d; };

test("which units take a method of their own: all that calculate a fluid, not the splitter and the product", () => {
  const kind = k => unitTypes().filter(u => u.ownMethod === k).map(u => u.type).sort();
  assert.deepEqual(kind("self"), ["column", "extraction"]);
  assert.deepEqual(kind(null), ["product", "splitter"]);
  assert.deepEqual(kind("border").filter(t => !t.startsWith("test-")), ["compressor", "conversion-reactor", "crystallizer", "cstr", "equilibrium-reactor", "evaporator", "expander", "feed", "flash", "gibbs-reactor", "heater", "hx", "membrane", "mixer", "pfr", "pipe", "pump", "separator", "valve", "yield-reactor"]);
  for (const u of unitTypes()) assert.equal(!!u.specKeys?.includes("method"), u.ownMethod !== null, u.type);
  const sys = system({ components: ["ethanol", "water"], model: "NRTL" });
  assert.throws(() => runUnit("splitter", { sys, inlets: { in: stream(sys, { flow_kmol_h: [1, 1], T_K: 300, P_kPa: 100 }) }, spec: { fractions: [0.5, 0.5], method: { model: "PR" } } }), /unknown specification key "method"/);
});

// one case for each kind of unit: [type, system of the flowsheet, own method, feeds by port, spec, more]
const POLAR = { components: ["ethanol", "acetic-acid", "ethyl-acetate", "water"], model: "NRTL" }, OTHER = { model: "UNIQUAC" };
const WET = { components: ["ethanol", "water"], model: "NRTL" }, NONIDEAL = { model: "UNIQUAC", vapour: "PR" };
const GAS = { components: ["ethane", "ethylene", "hydrogen"], model: "PR" }, SRK = { model: "SRK" };   // both equations of state: the border, not the better one
const liquid = { flow_kmol_h: [40, 60], T_K: 320, P_kPa: 300 }, steamy = { flow_kmol_h: [40, 60], T_K: 420, P_kPa: 300 }, mixed = { flow_kmol_h: [40, 60], P_kPa: 300, VF: 0.4 };
const acids = { flow_kmol_h: [50, 50, 1, 5], T_K: 340, P_kPa: 200 }, ethane = { flow_kmol_h: [10, 0, 0], T_K: 791.15, P_kPa: 1500 };
const ester = checkReaction({ id: "E", stoichiometry: { ethanol: -1, "acetic-acid": -1, "ethyl-acetate": 1, water: 1 }, phase: "liquid", reversible: true });
const crack = checkReaction({ id: "A", stoichiometry: { ethane: -1, ethylene: 1, hydrogen: 1 }, phase: "vapour", rate: { form: "power-law", forward: { k: 0.05, orders: { ethane: 1 } } } });
const CASES = [
  ["feed", WET, NONIDEAL, {}, { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 420, P_kPa: 300 }],
  ["mixer", WET, NONIDEAL, { in: [liquid, steamy] }, {}],
  ["separator", WET, NONIDEAL, { in: mixed }, { fractions: { ethanol: [0.9, "rest"], water: [0.1, "rest"] }, outlets: [{ T_K: 420, P_kPa: 300 }, null] }],
  ["flash", WET, NONIDEAL, { in: mixed }, { P_kPa: 150, duty_kW: 0 }],
  ["heater", WET, NONIDEAL, { in: liquid }, { VF: 0.5 }],
  ["hx", WET, NONIDEAL, { hot: steamy, cold: liquid }, { T_cold_out_K: 340 }],
  ["valve", WET, NONIDEAL, { in: steamy }, { P_kPa: 100 }],
  ["pump", WET, NONIDEAL, { in: liquid }, { P_kPa: 900 }],
  ["compressor", WET, NONIDEAL, { in: steamy }, { ratio: 2 }],
  ["expander", WET, NONIDEAL, { in: steamy }, { ratio: 0.8 }],
  ["pipe", WET, NONIDEAL, { in: liquid }, { length_m: 100, diameter_m: 0.05, roughness_m: 4.5e-5 }],
  ["membrane", { components: ["carbon-dioxide", "nitrogen"], model: "PR" }, SRK, { in: { flow_kmol_h: [15, 85], T_K: 320, P_kPa: 1500 } }, { permeances: { "carbon-dioxide": 2e-8, nitrogen: 1e-9 }, permeate_P_kPa: 100, A_m2: 200, flow: "counter-current" }],
  ["conversion-reactor", POLAR, OTHER, { in: acids }, { reactions: [{ reaction: "E", key: "ethanol", conversion: 0.6 }], T_K: 340 }, { reactions: [ester] }],
  ["yield-reactor", POLAR, OTHER, { in: acids }, { key: "ethanol", conversion: 0.3, basis: "mole", yields: { "acetic-acid": -1, "ethyl-acetate": 1, water: 1 }, T_K: 340 }],
  ["equilibrium-reactor", POLAR, OTHER, { in: acids }, { reactions: ["E"], T_K: 340 }, { reactions: [ester] }],
  ["gibbs-reactor", GAS, SRK, { in: ethane }, { T_K: 900 }],
  ["cstr", GAS, SRK, { in: ethane }, { reactions: ["A"], V_m3: 3, T_K: 791.15 }, { reactions: [crack] }],
  ["pfr", GAS, SRK, { in: ethane }, { reactions: ["A"], L_m: 12.2, D_m: 0.1, T_K: 791.15 }, { reactions: [crack] }],
  ["evaporator", { components: ["water", "citric-acid"], model: "MOD-UNIFAC-2" }, { model: "ideal" }, { in: { flow_kg_h: [900, 100], T_K: 330, P_kPa: 101.325 } }, { P_kPa: [20], steam_P_kPa: 200, product_mass_fraction: { "citric-acid": 0.4 } }],   // the ideal solution: only to have a second method
  ["crystallizer", { components: ["water", "succinic-acid"], model: "MOD-UNIFAC-2" }, { model: "NRTL" }, { in: { flow_kg_h: [900, 200], T_K: 345, P_kPa: 101.325 } }, { solute: "succinic-acid", T_K: 290 }, { outletCount: 2 }],
];

test("the border of every kind of unit against flashes done by hand, in at the unit and out at the next one; and its balances close", () => {
  assert.deepEqual(CASES.map(c => c[0]).sort(), unitTypes().filter(u => u.ownMethod === "border" && !u.type.startsWith("test-")).map(u => u.type).sort(), "a case for each kind");
  let moved = 0;
  const bare = ({ method: _, ...s }) => JSON.parse(JSON.stringify(s));
  for (const [type, fs, method, feeds, spec, more = {}] of CASES) {
    const sys = system(fs), own = system({ components: fs.components, ...method });
    const ins = Object.fromEntries(Object.entries(feeds).map(([p, v]) => [p, list(v).map(s => stream(sys, s))]));
    const got = runUnit(type, { sys, inlets: ins, spec: { ...spec, method }, ...more });
    // by hand: the inlets into the other system, and the unit in that system without a method of its own
    const alone = runUnit(type, { sys: own, inlets: Object.fromEntries(Object.entries(ins).map(([p, l]) => [p, l.map(s => across(own, s))])), spec, ...more });
    assert.equal(got.duty_kW, alone.duty_kW, `${type}: the duty is the unit's own`);
    assert.deepEqual(got.reaction?.generation, alone.reaction?.generation);
    for (const [port, v] of Object.entries(alone.outlets)) list(v).forEach((s, k) => {
      const out = list(got.outlets[port])[k];
      // what leaves is what the unit made: its temperature, its phases, its method, to the last digit
      assert.deepEqual(out.method, checkMethod(method), `${type} ${port}`); assert.deepEqual(bare(out), bare(s), `${type} ${port}`);
      if (!(s.F_kmol_h > 0)) return;
      const heat = (sy, to, m) => runUnit("mixer", { sys: sy, inlets: { in: { ...to, id: "S7" } }, spec: m ? { method: m } : {} });
      // the next unit: in the same method nothing is converted; in the flowsheet's the enthalpy is kept
      if (type === "crystallizer" && port === "crystals") { assert.throws(() => heat(sys, out), /crystals/); return; }
      const same = heat(sys, out, method); assert.deepEqual(bare({ ...same.outlets.out, id: null }), bare(s), "the same method again: the same state"); assert.deepEqual(same.state.boundary, []);
      const next = heat(sys, out), q = next.state.boundary[0]; near(next.outlets.out.T_K, across(sys, s).T_K, 1e-9, `${type} ${port}: temperature in the next unit`); near(next.outlets.out.H_kW, s.H_kW, 1e-7 * Math.max(1, Math.abs(s.H_kW)), `${type} ${port}: enthalpy`);
      assert.equal(next.outlets.out.method, undefined); assert.deepEqual([q.stream, q.T_before_K, q.T_after_K, q.from], ["S7", s.T_K, next.outlets.out.T_K, checkMethod(method)]);
      if (Math.abs(q.dT_K) > 0.01) moved++;
    });
    if (type !== "feed") near(got.balance.energy_kW, 0, 1e-6 * Math.max(1, ...Object.values(ins).flat().map(s => Math.abs(s.H_kW))), `${type}: energy balance over the border`);
    assert.equal(got.method.model, method.model); assert.ok((type === "feed" || got.state.boundary.length > 0) && got.notes.some(n => /its own property method/.test(n)), type);
    // and the same method as the flowsheet's: no border, the same digits as without
    const { components: _c, ...same } = fs, twice = runUnit(type, { sys, inlets: ins, spec: { ...spec, method: same }, ...more }), plain = runUnit(type, { sys, inlets: ins, spec, ...more });
    assert.deepEqual(JSON.parse(JSON.stringify(twice.outlets)), JSON.parse(JSON.stringify(plain.outlets)), type); assert.equal(twice.duty_kW, plain.duty_kW); assert.deepEqual(twice.state.boundary, []); assert.equal(twice.method.same_as_flowsheet, true);
  }
  assert.ok(moved >= 15, `the two methods differ in most cases (${moved})`);
});

test("an exchanger between two streams: a method for both sides, or for one", () => {
  const sys = system(WET), own = system({ components: WET.components, ...NONIDEAL }), hot = stream(sys, steamy), cold = stream(sys, liquid), go = method => runUnit("hx", { sys, inlets: { hot, cold }, spec: { T_cold_out_K: 340, method } });
  const both = go(NONIDEAL), each = go({ hot: NONIDEAL, cold: NONIDEAL }), one = go({ hot: NONIDEAL });
  assert.equal(JSON.stringify(both.outlets), JSON.stringify(each.outlets));
  assert.ok(one.state.boundary.every(q => q.port === "hot") && one.state.boundary.length === 1);
  near(one.outlets.cold.T_K, 340, 1e-9, "the cold side stays in the flowsheet's method"); near(one.balance.energy_kW, 0, 1e-6);
  near(one.outlets.hot.T_K, stream(own, { flow_kmol_h: hot.flows, P_kPa: 300, H_kW: hot.H_kW - one.state.duty_kW }).T_K, 1e-7); assert.deepEqual([one.outlets.hot.method, one.outlets.cold.method], [NONIDEAL, undefined]);
  assert.deepEqual(methodParts({ hot: SRK }), [{ side: "hot", method: SRK }]);
  assert.throws(() => runUnit("heater", { sys, inlets: { in: cold }, spec: { T_K: 330, method: { hot: SRK } } }), /hot and the cold side is the heat exchanger's/);
  assert.throws(() => go({ hot: SRK, model: "PR" }), /model cannot stand beside hot and cold/);
});

test("wrong methods are named before the solve, with the unit and in words", () => {
  const sys = system(WET), say = (method, type = "heater", spec = { T_K: 330 }) => specStatus(type, { ...spec, method }, { sys });
  assert.ok(say({ model: "PR" }).ok);
  assert.match(say({ model: "NRTL", solids: [] }).message, /Heater \/ cooler: method: unknown key solids/); assert.match(say({ vapour: "PR" }).message, /needs a model/); assert.match(say({ model: "NRTL", mixing: "MHV1" }).message, /goes with model "PR" or "SRK"/);
  assert.ok(say({ model: "PITZER" }).ok);   // since step E4 of proposal 0035
  // a component without critical constants: Peng-Robinson has no numbers for it
  const heater = method => ({ id: "E1", type: "heater", spec: { T_K: 330, ...(method ? { method } : {}) } });
  const st = method => flowsheetDocStatus({ components: ["water", "succinic-acid"], thermo: { model: "NRTL" }, blocks: [heater(method)], streams: [] }).blocks.E1;
  assert.ok(st().ok); assert.equal(st({ model: "PR" }).status, "invalid"); assert.match(st({ model: "PR" }).message, /^Heater \/ cooler E1: its own property method \(PR\): Succinic acid/);
  assert.throws(() => checkMethod("PR", "Pump"), /^Error: Pump: method must be an object|Pump: method must be an object/);
});

test("the example: wet CO2 in NRTL, the compressors in Peng-Robinson, a recycle that passes the border twice", () => {
  const doc = example(), r = runFlowsheet(doc), plain = runFlowsheet(without(doc)), pr = without(doc); pr.flowsheet.thermo = { model: "PR" };
  const all = runFlowsheet(pr), kW = (x, ids) => ids.reduce((a, id) => a + x.blocks[id].duty_kW, 0);
  near(r.balance.energy_kW, 0, 1e-6, "the plant's energy balance"); assert.equal(r.loops[0].iterations, plain.loops[0].iterations, "the border costs the recycle no pass");
  // the second stage starts at 40 °C in Peng-Robinson either way, so it must be the one of a plant all in Peng-Robinson
  for (const id of ["K2", "E2"]) near(r.blocks[id].duty_kW, all.blocks[id].duty_kW, 2e-2, id);
  // the wet part is that of the plant all in NRTL (METHOD_SELECTION, rule 2: a gas dissolved in water, Henry's law)
  for (const id of ["S2", "S3", "S4"]) near(r.streams[id].F_kmol_h, plain.streams[id].F_kmol_h, 1e-9, id);
  assert.ok(kW(r, ["K1", "K2"]) < kW(plain, ["K1", "K2"]) - 5, "a real gas takes less work"); assert.ok(r.blocks.E2.duty_kW < plain.blocks.E2.duty_kW - 14, "and gives more heat");
  // the temperature you type is the one the stream has, also behind the splitter and at the product; no unit in the same method converts it
  for (const id of ["S8", "S10", "S11", "S12"]) { near(r.streams[id].T_K, 313.15, 1e-9, id); assert.deepEqual(r.streams[id].method, { model: "PR" }); }
  for (const id of ["E1", "K2", "E2", "VL1"]) assert.deepEqual(r.blocks[id].state.boundary, [], id); assert.equal(r.streams.S6.method, undefined);
  assert.ok(r.streams.S13.T_K < 295, "the valve cools a real gas");
  // two borders are left, both at low pressure: into the first compressor, and the returned gas into the mixer
  assert.deepEqual(Object.entries(r.blocks).flatMap(([id, b]) => (b.state?.boundary ?? []).map(q => `${q.stream} ${id}`)), ["S6 K1", "S13 M1"]);
  near(ownTemperature(r.blocks.K1, r.streams.S6, "to"), r.blocks.K1.state.boundary[0].T_after_K, 0); near(ownTemperature(r.blocks.VL1, r.streams.S12, "to"), 313.15, 1e-9);
  // every unit with the flowsheet's own method: to the last digit the plant without
  const same = runFlowsheet(without(doc, b => { b.spec.method = b.type === "splitter" ? undefined : { model: "NRTL", vapour: "ideal" }; if (b.type === "splitter") delete b.spec.method; }));
  assert.equal(JSON.stringify(same.streams), JSON.stringify(plain.streams)); assert.equal(JSON.stringify(same.balance), JSON.stringify(plain.balance)); assert.equal(JSON.stringify(same.loops), JSON.stringify(plain.loops));
  for (const method of ["direct", "wegstein"]) { const d = example(); d.flowsheet.solver = { method }; near(runFlowsheet(d).streams.S13.F_kmol_h, r.streams.S13.F_kmol_h, 1e-5, method); }
});

test("a dry gas in a system with Henry's law has a P-H flash (it had none: the search asked for a bubble point)", () => {
  const sys = system({ components: ["carbon-dioxide", "water"], model: "NRTL" });
  for (const P of [110, 2000]) for (const T of [260, 330, 480]) { const H = sys.flash({ z: [1, 0], T, P }).H_J_mol, r = sys.flash({ z: [1, 0], P, H }); near(r.T, T, 1e-7); assert.equal(r.VF, 1); }
});

const line = (blocks, { model = "NRTL", components = WET.components, vapour = "ideal", ...more } = {}) => ({ components, thermo: { model, vapour, ...(more.solids ? { solids: more.solids } : {}) }, blocks, ...(({ solids: _, ...m }) => m)(more) });

test("a stream that boils in one method at the border: the pump says where it comes from, and the same method helps", () => {
  // Modified UNIFAC 2.0 boils this pair higher than UNIQUAC, so what boils in V is part vapour in P (until 2027-01-01 it was the other way round)
  const plant = pump => line([{ id: "F", type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 350, P_kPa: 101.325 } }, { id: "V", type: "flash", spec: { P_kPa: 101.325, VF: 0.3, method: { model: "MOD-UNIFAC-2" } } },
    { id: "P", type: "pump", spec: { P_kPa: 500, ...pump } }, { id: "A", type: "product" }, { id: "B", type: "product" }],
  { model: "UNIQUAC", streams: [{ id: "S1", from: "F.out", to: "V.in" }, { id: "S2", from: "V.vapour", to: "A.in" }, { id: "S3", from: "V.liquid", to: "P.in" }, { id: "S4", from: "P.out", to: "B.in" }] });
  assert.throws(() => runFlowsheet(plant({})), e => /Pump P: a pump needs a liquid/.test(e.message) && /S3 comes from V in another property method: there its vapour fraction is 0, in the method of P 0\.\d+\. Give P the same property method as V\./.test(e.message));
  const r = runFlowsheet(plant({ method: { model: "MOD-UNIFAC-2" } })); assert.ok(r.blocks.P.duty_kW > 0); near(r.balance.energy_kW, 0, 1e-6);
  near(r.blocks.V.state.VF, 0.3, 1e-9); assert.equal(r.streams.S3.VF, 0, "a boiling liquid stays one on its way");
});

test("two liquids at the border, and one method that sees only one", () => {
  // 1-butanol + water splits in NRTL (measured); the ideal solution on purpose: a method that knows no second liquid
  const c = { components: ["1-butanol", "water"], model: "NRTL" }, sys = system(c), own = system({ components: c.components, model: "ideal" }), s = stream(sys, { flow_kmol_h: [20, 80], T_K: 310, P_kPa: 200 });
  assert.equal(s.phases.length, 2);
  const r = runUnit("heater", { sys, inlets: { in: s }, spec: { T_K: 330, method: { model: "ideal" } } });
  near(r.state.boundary[0].T_after_K, across(own, s).T_K, 1e-9); assert.equal(r.outlets.out.phases.length, 1); assert.equal(runUnit("mixer", { sys, inlets: { in: r.outlets.out } }).outlets.out.phases.length, 2, "two liquids again in the next unit"); near(r.balance.energy_kW, 0, 1e-6);
});

test("crystals: a method that holds the solid keeps it, an equation of state refuses it with the reason", () => {
  const c = ["water", "succinic-acid"], sys = system({ components: c, model: "MOD-UNIFAC-2", solids: ["succinic-acid"] }), s = stream(sys, { flow_kg_h: [900, 200], T_K: 300, P_kPa: 101.325 });
  assert.ok(s.phases.some(p => p.type === "solid"));
  const r = runUnit("heater", { sys, inlets: { in: s }, spec: { T_K: 310, method: { model: "NRTL" } } });
  assert.ok(r.outlets.out.phases.some(p => p.type === "solid" && p.equilibrium)); near(r.balance.energy_kW, 0, 1e-5);
  const s2 = system({ components: ["water", "naphthalene"], model: "MOD-UNIFAC-2", solids: ["naphthalene"] }), slurry = stream(s2, { flow_kmol_h: [99, 1], T_K: 300, P_kPa: 101.325 });
  assert.ok(slurry.phases.some(p => p.equilibrium));
  assert.throws(() => runUnit("valve", { sys: s2, inlets: { in: slurry }, spec: { dP_kPa: 10, method: { model: "PR" } } }), e => e.code === "NOT_AVAILABLE" && /carries crystals, and PR, its own property method, has no solid/.test(e.message));
});

test("energy streams, a design specification that reads a stream, and a feed with a method of its own", () => {
  const F = (id, T, method) => ({ id, type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: T, P_kPa: 300, ...(method ? { method } : {}) } });
  const doc = line([F("F1", 420, NONIDEAL), F("F2", 320), { id: "E1", type: "heater", spec: { T_K: 400, method: NONIDEAL } }, { id: "E2", type: "heater", spec: {} }, { id: "A", type: "product" }, { id: "B", type: "product" }],
    { streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "A.in" }, { id: "S3", from: "F2.out", to: "E2.in" }, { id: "S4", from: "E2.out", to: "B.in" }], energyStreams: [{ id: "Q1", from: "E1", to: "E2" }] });
  const r = runFlowsheet(doc), own = system({ components: WET.components, ...NONIDEAL }), at = T => stream(own, { flow_kmol_h: [40, 60], T_K: T, P_kPa: 300 }).H_kW;
  near(r.streams.S1.H_kW, at(420), 1e-6, "the feed's T and P mean the enthalpy of its own method"); near(r.streams.S1.T_K, 420, 1e-9); assert.deepEqual(r.blocks.E1.state.boundary, []);
  near(r.blocks.E1.duty_kW, at(400) - at(420), 1e-6); near(r.blocks.E2.duty_kW, -r.blocks.E1.duty_kW, 1e-9); near(r.balance.energy_kW, 0, 1e-6);
  near(r.streams.S2.T_K, 400, 1e-9);
  // a target on a stream's temperature is the one of the stream table: that of the unit it leaves
  doc.designSpecs = [{ id: "DS1", vary: { block: "E1", key: "T_K", min: 385, max: 415 }, target: { stream: "S2", quantity: "T_K", value: r.streams.S2.T_K + 3 } }];
  const d = runFlowsheet(doc); near(d.streams.S2.T_K, r.streams.S2.T_K + 3, 1e-3); near(d.designSpecs[0].varied.value, 403, 1e-3, "the temperature typed in the unit is the same one");
});

test("what comes after the solve takes the unit's own method: heat targets, sizes, cost, the request, a section", async () => {
  const doc = example(), r = runFlowsheet(doc), t = CHEPTA.utilityTargets(r, { dTmin_K: 10 }), hot = t.streams.find(s => s.id === "E2:hot");
  near(hot.T_supply_K, r.streams.S9.T_K, 0.05); near(hot.T_target_K, 313.15, 0.05);
  const saved = JSON.parse(JSON.stringify(r)); assert.deepEqual(CHEPTA.utilityTargets(saved, { dTmin_K: 10, project: doc }).streams, t.streams, "also from a saved result");
  const machines = CHEPTA.costFlowsheet(doc, r).machines, k2 = machines.find(m => m.id === "K2"), pr = system({ components: doc.flowsheet.components, model: "PR" }), S8 = r.streams.S8;
  const Z = pr.phase("vapour", 313.15, 470, [1, 0]).Z, flow = S8.F_kmol_h * Z * 8.314462618 * 313.15 / 470;
  near(k2.size.flow_m3_h, flow, 1e-3 * flow, "the compressor's gas volume in Peng-Robinson, at 40 °C");
  const out = await request({ capability: "solve_flowsheet", input: { project: doc } }); assert.equal(out.outcome, "ok");
  assert.deepEqual(out.qualifications.block_methods.K1.pairs.map(p => p.pair.length), [2]); assert.equal(out.qualifications.block_methods.K1.boundary_streams.length, 1); assert.deepEqual(out.value.streams.S11.method, { model: "PR" }); assert.equal(out.reproduction.block_methods.K1.model, "PR");
  const req = { capability: "solve_flowsheet", input: { flowsheet: doc.flowsheet } }, whole = JSON.parse(JSON.stringify(await request(req)));
  const cut = buildSection(req, { blocks: ["K2", "E2"], result: whole, state: "PH" }), again = JSON.parse(JSON.stringify(await request(cut.request)));
  assert.equal(again.outcome, "ok"); assert.deepEqual(compareSection(whole, again, { request: cut.request, blocks: ["K2", "E2"] }).differences, []);
  // a drum: its size with its own densities
  const sys = system(WET), spec = { P_kPa: 150, VF: 0.3, method: NONIDEAL }, b = blockSystem(unitType("flash"), sys, spec); assert.equal(b.vapour, "PR"); assert.equal(blockSystem(unitType("flash"), sys, {}), sys);
  const small = line([{ id: "F", type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 370, P_kPa: 300 } }, { id: "V", type: "flash", spec }, { id: "A", type: "product" }, { id: "B", type: "product" }], { streams: [{ id: "S1", from: "F.out", to: "V.in" }, { id: "S2", from: "V.vapour", to: "A.in" }, { id: "S3", from: "V.liquid", to: "B.in" }] });
  const size = await request({ capability: "size_drum", input: { flowsheet: small, block: "V" } }); assert.equal(size.outcome, "ok"); assert.ok(size.value.drum.dimensions.D_m > 0);
});

test("the saved project: format 15, saved and opened again; an older format says why not", () => {
  const doc = example(), state = stateFromProject(readProject(doc)), back = projectOf(state);
  assert.equal(back.fugacity_project, 15); assert.deepEqual(back.flowsheet.blocks.find(b => b.id === "K1").spec.method, { model: "PR" }); assert.deepEqual(CHEPTA.checkProject(back).problems, []);
  assert.throws(() => readProject({ ...doc, fugacity_project: 14 }), /property method of its own for a unit \(method\) needs format 15/);
  assert.equal(projectOf(stateFromProject(readProject(without(doc)))).fugacity_project, 4, "without one, the format it had");
  const schema = JSON.parse(readFileSync(new URL("../docs/schema/project-15.json", import.meta.url), "utf8")).$defs.block.properties.spec.description; assert.match(schema, /property method of its own/);
});

test("what a method can describe is said in one place, ready for salts (proposal 0035, step E4)", () => {
  // acetic acid is marked as a salt here, only to try the rule; real salts: test/electrolyte-flash.test.js
  const c = { ids: ["water", "ethanol", "acetic-acid"], names: ["Water", "Ethanol", "Acetic acid"], electrolyte: [false, false, true] };
  assert.deepEqual(cannotDescribe("NRTL", c, [90, 10, 0]), null); assert.match(cannotDescribe("NRTL", c, [90, 0, 1]).reason, /Acetic acid is a salt, a strong acid or a base: in water it falls apart into ions/); assert.match(cannotDescribe("pr", c, [0, 0, 1]).reason, /Peng–Robinson knows whole molecules only/);
  assert.equal(cannotDescribe("PITZER", c, [90, 0, 10]), null); assert.match(cannotDescribe("PITZER", c, [70, 25, 5]).reason, /Ethanol is 25 mol % of the stream/); assert.equal(cannotDescribe("PITZER", c, [70, 25, 5], { amountsKnown: false }), null); assert.match(cannotDescribe("PITZER", c, [0, 1, 1]).reason, /comes without water/); assert.match(cannotDescribe("PITZER", c, [0, 1, 0]).reason, /there is no water here/);
  assert.ok(Object.entries(METHOD_SCOPE).every(([, m]) => m.built));
  // in a flowsheet: named before the solve where the salt surely arrives, and at the border where it cannot be known before
  const sys = system({ components: c.ids, model: "NRTL" }); sys.electrolyte = c.electrolyte;
  const plant = (F, method) => ({ blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: F, T_K: 320, P_kPa: 300 } }, { id: "M", type: "mixer", spec: { method: { model: "UNIQUAC" } } }, { id: "E", type: "heater", spec: { T_K: 330, method } }, { id: "A", type: "product" }],
    streams: [{ id: "S1", from: "F.out", to: "M.in" }, { id: "S2", from: "M.out", to: "E.in" }, { id: "S3", from: "E.out", to: "A.in" }] });
  const st = CHEPTA.flowsheetStatus(sys, plant({ water: 90, "acetic-acid": 1 }, OTHER)).blocks;
  assert.match(st.E.message, /^Heater \/ cooler E: UNIQUAC, its own property method, cannot describe stream S2: Acetic acid is a salt.*What to do: /);
  assert.throws(() => runUnit("heater", { sys, inlets: { in: { ...stream(sys, { flow_kmol_h: [90, 0, 1], T_K: 320, P_kPa: 300 }), id: "S9" } }, spec: { T_K: 330, method: OTHER } }), e => e.code === "NOT_AVAILABLE" && /cannot describe the inlet S9: Acetic acid is a salt/.test(e.message));
});

test("the Results row Material balance: judged against the plant's feeds, not in kmol/h", () => {
  const b = (feeds, off, tol = 1e-4) => ({ material_kmol_h: { water: -off, ethanol: 0 }, balanceTolerance: tol, limit_kmol_h: tol * feeds });
  assert.equal(materialBalanceRow(b(1e5, 0))[1], "closed"); assert.equal(materialBalanceRow(b(1e5, 0.02))[1], "closed: feeds and products agree within 0.00002 % of the feeds");
  assert.equal(materialBalanceRow(b(1250, 0.42), c => c.toUpperCase())[1], "not closed: WATER differs by 0.42 kmol/h between feeds and products, 0.03 % of the feeds");
  assert.equal(materialBalanceRow(b(0, 0))[1], "closed");
  // the same line as the engine's own warning
  const r = runFlowsheet(example()); assert.match(materialBalanceRow(r.balance)[1], /^closed/); assert.equal(r.balance.warnings, undefined);
});

test("a salt between two units: two units in one method hand a stream on without the flowsheet's method", () => {
  // the stand-in for step E4: a flowsheet whose own method can calculate nothing at all, as NRTL will not with a salt. UNIQUAC plays the part of Pitzer
  const sys = system({ components: WET.components, model: "NRTL" }), m = OTHER; for (const k of ["flash", "phase", "gammas"]) sys[k] = () => { throw new Error("the flowsheet's method was used"); };
  const fs = { blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 320, P_kPa: 300, method: m } }, { id: "M", type: "mixer", spec: { method: m } }, { id: "E", type: "heater", spec: { T_K: 350, method: m } }, { id: "X", type: "splitter", spec: { fractions: ["rest", 0.2] } }, { id: "V", type: "valve", spec: { dP_kPa: 0, method: m } }, { id: "A", type: "product" }],
    streams: [{ id: "S1", from: "F.out", to: "M.in" }, { id: "S2", from: "M.out", to: "E.in" }, { id: "S3", from: "E.out", to: "X.in" }, { id: "S4", from: "X.out", to: "A.in" }, { id: "S5", from: "X.out", to: "V.in" }, { id: "S6", from: "V.out", to: "M.in", tear: true }] };
  for (const method of ["broyden", "wegstein", "direct"]) { const r = CHEPTA.solveFlowsheet(sys, { ...fs, solver: { method } }); near(r.streams.S4.T_K, 350, 1e-9); near(r.streams.S4.F_kmol_h, 100, 1e-5); assert.ok(Object.values(r.streams).every(s => s.method.model === "UNIQUAC")); near(r.balance.energy_kW, 0, 1e-3); }
  // a tear stream has one method from its first pass on: a guess is meant in it, and a second start from the answer moves nothing
  const r = CHEPTA.solveFlowsheet(sys, fs), s = r.streams.S6; fs.streams[5].guess = { flow_kmol_h: s.flow_kmol_h, T_K: s.T_K, P_kPa: s.P_kPa };
  const again = CHEPTA.solveFlowsheet(sys, fs); assert.ok(again.loops[0].iterations <= 2, `${again.loops[0].iterations} passes`); near(again.streams.S6.T_K, s.T_K, 1e-6);
});

test("a boiling tear stream keeps its phase: the energy of the recycle closes with every solver", () => {
  // the distillate of a total condenser, a liquid at its bubble point, returned to the feed; before 2026-12-30 the default solver lost 909 of 9,402 kW
  for (const method of [undefined, { model: "NRTL", vapour: "ideal" }]) {
    const reb = ["broyden", "wegstein", "direct"].map(solver => {
      const r = runFlowsheet({ components: ["1-butanol", "water"], thermo: { model: method ? "UNIQUAC" : "NRTL" }, solver: { method: solver },
        blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { "1-butanol": 180, water: 180 }, T_K: 350, P_kPa: 101.325 } }, { id: "M", type: "mixer" }, { id: "C", type: "column", spec: { mode: "rigorous", stages: 6, feed_stage: 3, phases: "VLL", reflux_ratio: 2, bottoms_kmol_h: 180, ...(method ? { method } : {}) } }, { id: "X", type: "splitter", spec: { fractions: [0.3, "rest"] } }, { id: "A", type: "product" }, { id: "B", type: "product" }],
        streams: [{ id: "S1", from: "F.out", to: "M.in" }, { id: "S2", from: "M.out", to: "C.in" }, { id: "S3", from: "C.distillate", to: "X.in" }, { id: "S4", from: "X.out", to: "M.in", tear: true }, { id: "S5", from: "X.out", to: "A.in" }, { id: "S6", from: "C.bottoms", to: "B.in" }] });
      near(r.balance.energy_kW, 0, 1e-3, solver); return r.blocks.C.state.reboiler_kW; });
    near(reb[0], reb[2], 1e-2); near(reb[1], reb[2], 1e-2);
  }
});

test("a splitter with inlets of two methods mixes them in the flowsheet's; a column and an extraction hand their products on in their method", () => {
  const sys = system(WET), a = runUnit("heater", { sys, inlets: { in: stream(sys, liquid) }, spec: { T_K: 330, method: OTHER } }).outlets.out, b = stream(sys, liquid);
  const x = runUnit("splitter", { sys, inlets: { in: [a, b] }, spec: { fractions: [0.5, 0.5] } }), y = runUnit("splitter", { sys, inlets: { in: [a, a] }, spec: { fractions: [0.5, 0.5] } });
  assert.equal(x.outlets.out[0].method, undefined); assert.equal(x.state.boundary.length, 1); near(x.balance.energy_kW, 0, 1e-6); assert.deepEqual(y.outlets.out[0].method, OTHER); near(y.outlets.out[0].T_K, 330, 1e-6);
  const col = method => runUnit("column", { sys, inlets: { in: b }, spec: { mode: "rigorous", stages: 10, feed_stage: 5, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 35, P_kPa: 101.325, ...(method ? { method } : {}) }, outletCount: 0 });
  const c = col(OTHER), alone = runUnit("column", { sys: system({ ...WET, ...OTHER }), inlets: { in: across(system({ ...WET, ...OTHER }), b) }, spec: { mode: "rigorous", stages: 10, feed_stage: 5, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 35, P_kPa: 101.325 }, outletCount: 0 });
  for (const k of ["distillate", "bottoms"]) { assert.deepEqual(c.outlets[k].method, OTHER); near(c.outlets[k].T_K, alone.outlets[k].T_K, 1e-6); near(c.outlets[k].T_K, k === "distillate" ? c.state.T_distillate_K : c.state.T_bottoms_K, 1e-5, "the stage's temperature"); }
  assert.equal(col(null).outlets.distillate.method, undefined);
});
