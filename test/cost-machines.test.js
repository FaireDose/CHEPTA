// The list of machines from a solved flowsheet (src/cost/machine.js, sizes.js, machines.js; docs/models/machines.md).
// 1. The sizes of the five published plants made in Python (validation/data/cost/five-plants-equipment.json) come back from
//    the same duties and temperatures (five-plants-lab.json), through listMachines. Lab's file keeps no compositions, so a
//    stream here is ONE component of its kind (water, or ethyl acetate for an organic liquid) with Lab's temperatures, and
//    with the flow that gives Lab's volume; the rules only ask whether a liquid is mostly water.
// 2. One hand calculation for each kind of machine. 3. Every block type once. 4. The user's changes, and what is missing.
// Method (docs/METHOD_SELECTION.md): "ideal" where no equilibrium is calculated (the results are made here by hand);
// ethanol + water with NRTL and an ideal vapour at 1 atm for the solved column; PR for gases.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unitTypes } from "../src/units/units.js";
import { flowsheetRun, flowsheetSystem } from "../src/flowsheet/document.js";
import "../src/index.js";
import { stream } from "../src/stream/stream.js";
import { pure } from "../src/thermo/pure.js";
import { drumGeometry } from "../src/sizing/sizing.js";
import { checkMachine, MACHINE_KINDS } from "../src/cost/machine.js";
import { ASSUMPTIONS, overall, lmtd, pairU, processExchanger, tubeReactor, vesselShape, stirredTank, U_BOIL_ORGANIC, utilityExchanger } from "../src/cost/sizes.js";
import { listMachines } from "../src/cost/machines.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const lab = read("validation/data/cost/five-plants-lab.json").plants, reg = read("validation/data/cost/five-plants-equipment.json").items;
const python = (plant, item) => { const i = reg.find(r => r.plant === plant && r.item === item); assert.ok(i, `${plant}: ${item}`); return i; };
const near = (a, b, rel, what) => assert.ok(Math.abs(a / b - 1) <= rel, `${what}: ${a} instead of ${b}`);
const plain = (key = k => ASSUMPTIONS[k]?.value ?? null, own = {}) => k => own[k] ?? key(k);
const find = (l, id) => { const m = l.machines.find(x => x.id === id); assert.ok(m, `${id} in ${l.machines.map(x => x.id)}`); return m; };

/** A project and a result made by hand: blocks { id: { type, spec, in: {port: [stream]}, out: {...}, ...result } }. */
function made(components, blocks, { thermo = { model: "ideal" }, energyStreams, cost } = {}) {
  const doc = { components, thermo, blocks: [], streams: [], ...(energyStreams ? { energyStreams } : {}) }, result = { components, blocks: {}, streams: {} };
  const sys = flowsheetSystem({ components, thermo });
  let n = 0;
  for (const [id, { type, spec = {}, in: ins = {}, out = {}, ...r }] of Object.entries(blocks)) {
    doc.blocks.push({ id, type, spec });
    if (!r.unsolved) result.blocks[id] = { type, duty_kW: 0, ...r };
    for (const [dir, ports] of [["to", ins], ["from", out]]) for (const [port, s] of Object.entries(ports)) {
      const sid = `S${++n}`;
      doc.streams.push({ id: sid, [dir]: `${id}.${port}` });
      result.streams[sid] = s.phases ? s : stream(sys, s);
    }
  }
  return { project: { fugacity_project: 6, workbench: {}, flowsheet: doc, ...(cost ? { cost } : {}) }, result, sys };
}
const list = (m, options) => listMachines(m.project, m.result, options);

// ---------------------------------------------------------------- 1. the five plants

const KIND = { water: "water", organic: "ethyl-acetate", acid: "acetic-acid" };
const IDS = Object.values(KIND);
/** A stream of one component at a given state; it need not be the equilibrium state of that component. */
function pureStream(kind, T_K, P_kPa, F_kmol_h, VF) {
  const flows = IDS.map(i => (i === KIND[kind] ? F_kmol_h : 0)), z = flows.map(v => (v ? 1 : 0)), MW = pure(KIND[kind]).MW;
  const ph = [["vapour", VF], ["liquid", 1 - VF]].filter(([, f]) => f > 0).map(([type, f]) => ({ type, fraction: f, F_kmol_h: f * F_kmol_h, composition: z }));
  return { components: IDS, flows, z, F_kmol_h, mass_kg_h: F_kmol_h * MW, MW, T_K, P_kPa, VF, phases: ph };
}
const kmolOf = (kind, T, m3_h) => m3_h * pure(KIND[kind]).property("liquidDensity", T) / pure(KIND[kind]).MW;

test("five plants: every exchanger with cooling water, chilled water, brine or steam has the area made in Python", () => {
  const cases = [   // plant, register item, duty key(s), hot-to-cold streams, kind, VF in and out, steam level
    ["ethyl acetate", "2", ["HTXR2"], "S3", "S4", "organic", 0, 0], ["ethyl acetate", "6", ["HTXR6"], "S8", "S9", "organic", 1, 0],
    ["ethyl acetate", "10", ["HTXR10"], "S12", "S13", "organic", 0, 0], ["ethyl acetate", "17", ["HTXR17"], "S22", "S24", "water", 0, 0],
    ["ethyl acetate", "18", ["HTXR18"], "S26", "S27", "organic", 0, 0], ["ethyl acetate", "19", ["HTXR19"], "S20M", "S28", "water", 0, 0],
    ["ethyl acetate", "8 cooler", ["EXTR8"], "S10", "S11", "organic", 0, 0], ["ethyl acetate", "finishing condenser", ["COND", "COOL"], "SV", "SCC", "organic", 1, 0],
    ["butyl acetate", "R-101 preheater", ["R101"], "3p", "4r", "organic", 0, 0], ["butyl acetate", "E-101", ["E101"], "6v", "7", "organic", 0, 0], ["butyl acetate", "E-102", ["E102"], "13", "14", "organic", 0, 0],
    ["ethylene glycol", "E-100", ["E100"], "22", "3", "water", 0, 0], ["ethylene glycol", "E-102", ["E102"], "7", "17", "water", 1, 0], ["ethylene glycol", "E-104", ["E104"], "16", "20", "water", 1, 0],
    ["ethylene glycol", "E-103", ["E103"], "18", "19", "water", 1, 0], ["ethylene glycol", "E-101", ["E101"], "WATER-REC", "12", "water", 1, 0],
    ["benzene (HDA)", "heater after the flash", ["HTR18"], "18", "18h", "organic", 0, 0], ["benzene (HDA)", "product cooler", ["PCOOL"], "dist", "15", "organic", 0, 0],
  ];
  const steam = { "ethyl acetate": [398], "butyl acetate": [398], "ethylene glycol": [], "benzene (HDA)": [448] };
  for (const [plant, item, keys, a, b, kind, v1, v2] of cases) {
    const p = lab[plant], [i, o] = [p.streams[a], p.streams[b]], duty_kW = keys.reduce((s, k) => s + p.duties[k], 0);
    const m = made(IDS, { E1: { type: "heater", in: { in: pureStream(kind, i.T_K, i.P_kPa, 1, v1) }, out: { out: pureStream(kind, o.T_K, o.P_kPa, 1, v2) }, duty_kW } });
    const e = find(list(m, { assumptions: { steam_levels_K: steam[plant] } }), "E1");
    near(e.size.area_m2, python(plant, item).size, 0.002, `${plant} ${item}`);
    near(e.size.duty_kW, Math.abs(duty_kW), 1e-9, item);
    assert.ok(e.assumptions.some(t => /U = .*W\/\(m² K\)/.test(t)) && e.assumptions.some(t => /°C/.test(t)), "the assumptions stand beside the size");
  }
});

test("five plants: two blocks joined by an energy stream are one exchanger (ethylene glycol, E-105)", () => {
  const p = lab["ethylene glycol"], s = p.streams, w = python("ethylene glycol", "E-105");
  const side = (kind, a, b) => ({ in: { in: pureStream(kind, s[a].T_K, s[a].P_kPa, 1, 0) }, out: { out: pureStream(kind, s[b].T_K, s[b].P_kPa, 1, 0) } });
  // the product loses 5,441 kW in Lab's run; the feed takes 4,515 kW of it, which is the duty Python uses
  const l = list(made(IDS, { HOT: { type: "heater", ...side("organic", "21", "MEG-To-Storage"), duty_kW: -p.duties.E105C }, COLD: { type: "heater", ...side("water", "2", "22"), duty_kW: p.duties.E105C } },
    { energyStreams: [{ id: "Q1", from: "HOT", to: "COLD" }] }));
  assert.equal(l.machines.length, 1);
  near(find(l, "COLD").size.area_m2, w.size, 0.002, "E-105");
  assert.match(l.no_machine.find(n => n.block === "HOT").reason, /one exchanger/);
});

test("five plants: every column with its condenser, reflux drum, reflux pump and reboiler", () => {
  const cases = [["ethyl acetate", "11", "SCDS11", "organic", "organic", [398]], ["ethyl acetate", "15", "SCDS15", "organic", "water", [398]], ["ethyl acetate", "5", "SCDS5", "organic", "organic", []],
    ["ethyl acetate", "finishing column", "FIN", "organic", "organic", [398]], ["butyl acetate", "T-101", "T101", "organic", "organic", []], ["butyl acetate", "T-102", "T102", "water", "organic", []],
    ["butyl acetate", "T-103", "T103", "organic", "organic", []], ["benzene (HDA)", "stabiliser", "STAB", "organic", "organic", [448]], ["benzene (HDA)", "benzene column", "COL", "organic", "organic", [448]],
    ["ethylene glycol", "Dehydration Tower", "DEH", "water", "organic", []], ["ethylene glycol", "Purification Tower", "MEGCOL", "organic", "organic", []]];
  const printedTrays = { DEH: 15, MEGCOL: 26 };   // the paper prints them, so Python does not calculate them
  for (const [plant, item, key, top, bottom, steam_levels_K] of cases) {
    const c = lab[plant].columns[key], what = `${plant} ${item}`, total = c.condenser === "total", T = c.T_top_K;
    // a partial condenser's outlet (stabiliser): Python cools to 38 °C, the temperature of the stage itself
    const L = c.reflux_m3_h ? kmolOf(top, T, c.reflux_m3_h) : 1, D = total ? L / c.reflux_ratio : 1;
    const m = made(IDS, { T1: { type: "column", sizing: { dimensions: { D_m: c.D_m } }, state: { mode: "rigorous", condenser: c.condenser, stages: c.stages, P_kPa: c.P_kPa, T_distillate_K: T, T_bottoms_K: c.T_bottom_K,
      ...(c.condenser_kW ? { condenser_kW: c.condenser_kW } : {}), ...(c.reboiler_kW ? { reboiler_kW: c.reboiler_kW } : {}) },
      profile: [{ stage: 1, name: "condenser", T_K: T, P_kPa: c.P_kPa, L_kmol_h: L, x: { [KIND[top]]: 1 } }],
      in: { feed: pureStream(bottom, T, c.P_kPa, 1, 0) }, out: { distillate: pureStream(top, T, c.P_kPa, D, total ? 0 : 1), bottoms: pureStream(bottom, c.T_bottom_K, c.P_kPa, 1, 0) } } });
    const l = list(m, { assumptions: { steam_levels_K }, machines: item === "T-101" ? { T1: { number: 2 } } : {} }), t = find(l, "T1"), r = python(plant, item).dimensions;
    near(t.size.diameter_m, r.diameter_m, 1e-3, what);
    if (printedTrays[key]) assert.ok(r.trays === printedTrays[key] && t.size.trays * t.number > r.trays, `${what}: ${t.size.trays} calculated, ${r.trays} printed`);
    else { assert.equal(t.size.trays * t.number, r.trays, what); near(t.size.height_m, r.height_m, 1e-6, what); }
    if (c.condenser_kW) near(find(l, "T1-condenser").size.area_m2, python(plant, `${item} condenser`).size, 0.003, `${what} condenser`);
    if (c.reboiler_kW) near(find(l, "T1-reboiler").size.area_m2, python(plant, `${item} reboiler`).size, 0.002, `${what} reboiler`);
    if (c.reflux_m3_h > 0.1) {
      near(find(l, "T1-reflux-drum").size.volume_m3, python(plant, `${item} reflux drum`).size, 0.002, `${what} reflux drum`);
      const p = find(l, "T1-reflux-pump");
      near(p.size.flow_m3_h, python(plant, `${item} reflux pump`).size, 0.002, `${what} reflux pump`);
      assert.deepEqual([p.number, p.spare], [1, 1]);
    }
    if (!c.condenser_kW) assert.ok(!l.machines.some(x => /condenser|reflux/.test(x.id)), what);
    assert.equal(t.vacuum, c.P_kPa < 95, what);
  }
});

test("five plants: gas against steam and water, evaporators, extractor, drums, reactors", () => {
  const h = lab["benzene (HDA)"], g = lab["ethylene glycol"], e = lab["ethyl acetate"], get = plain();
  // the heater of the gas feed: steam 25 K above it, the film of a gas of 10.3 kg/m3
  near(utilityExchanger({ duty_kW: h.duties.HTR, T_in_K: h.streams["4a"].T_K, T_out_K: h.streams["4"].T_K, side: { gas: h.streams["4"].vapour.rho } }, get).area_m2, python("benzene (HDA)", "heater").size, 0.002, "HDA heater");
  near(utilityExchanger({ duty_kW: h.duties.COOL, T_in_K: h.streams["9"].T_K, T_out_K: h.streams["9c"].T_K, side: { gas: 5 }, hydrogen: true }, get).area_m2, python("benzene (HDA)", "effluent cooler").size, 0.002, "HDA effluent cooler");
  near(utilityExchanger({ duty_kW: e.duties.KREA4, T_in_K: e.streams.S6.T_K, T_out_K: e.streams.S6.T_K, side: "boiling organic" }, plain(undefined, { steam_levels_K: [398] })).area_m2, python("ethyl acetate", "4 heating surface").size, 0.002, "reactor's heating surface");
  for (const [tag, key, T, hot] of [["EVA_1", "EVA1", "7", g.streams["7"].T_K + 25], ["EVA_2", "EVA2", "16", g.streams["7"].T_K], ["EVA_3", "EVA3", "18", g.streams["16"].T_K]]) {
    near(processExchanger({ duty_kW: g.duties[key], hot: { side: "condensing steam" }, cold: { side: "boiling" }, dT_K: hot - g.streams[T].T_K }, get).area_m2, python("ethylene glycol", tag).size, 0.002, tag);
  }
  const drum = (l, v) => drumGeometry({ WL_kg_s: l.kg_h / 3600, WV_kg_s: v.kg_h / 3600, rhoL: l.rho, rhoV: v.rho }).dimensions.volume_m3;
  near(drum(h.streams.liq1.liquid, h.streams["9c"].vapour), python("benzene (HDA)", "high-pressure flash").size, 0.002, "high-pressure flash");
  near(drum(h.streams["18"].liquid, h.streams["17"].vapour), python("benzene (HDA)", "low-pressure flash").size, 0.002, "low-pressure flash");
  const q = e.streams.S10.kg_h / e.streams.S10.liquid.rho + e.streams.S19.kg_h / e.streams.S19.liquid.rho, F = kmolOf("organic", 300, q);
  const x = find(list(made(IDS, { X1: { type: "extraction", state: { stages: 2, T_K: 300, P_kPa: 100 }, in: { feed: pureStream("organic", 300, 100, F, 0) }, out: { raffinate: pureStream("organic", 300, 100, F, 0) } } })), "X1");
  near(x.size.volume_m3, python("ethyl acetate", "8").size, 0.002, "extractor");
  assert.equal(x.number, python("ethyl acetate", "8").number);
  // the methanol reactors: six of 33,000 tubes in Python's register; the later decision 2026-12-26-01 makes 24 shells of 4.8 m of them
  const t = tubeReactor({ tubes: 6 * 33000, D_m: 0.0375, L_m: 12.5 }, get), six = python("methanol", "REACTOR1, REACTOR2");
  near(t.size.area_m2 * t.shells, six.size * six.number, 1e-4, "methanol reactor area");
  assert.ok(t.shells >= 24 && t.shells <= 25 && t.size.shell_diameter_m <= 4.8, `${t.shells} shells`);
  // the ethylene glycol reactor, one pipe
  near(tubeReactor({ tubes: 1, D_m: 0.55, L_m: 77.8 }, get).size.volume_m3, python("ethylene glycol", "Hydration Reactor").size, 0.002, "pipe reactor");
  // the stirred reactor of 300 m3: a motor of 66 kW
  near(stirredTank(240, 0.2, get).mixer_kW, python("ethyl acetate", "4").dimensions.motor_kW, 1e-6, "mixer");
});

test("the methanol paper's exchangers: the same areas as Python's check, and the hydrogen rule brings the cooler HE7 near the paper", () => {
  const s = read("validation/data/cost/five-plants-lab.json").methanol_paper_streams.streams, paper = read("validation/data/cost/five-plants-paper.json").methanol.exchangers;
  const check = read("validation/data/cost/five-plants-equipment.json").method_check.exchangers, get = plain();
  const ours = k => check.find(r => r.item === k).our_m2, gas = k => ({ gas: (s[k].vapour ?? s[k].liquid).rho }), t = k => s[k].T_K, kW = k => 1000 * paper[k].duty_MW;
  near(utilityExchanger({ duty_kW: -kW("HE1"), T_in_K: t("3"), T_out_K: t("4"), side: gas("3") }, get).area_m2, ours("HE1"), 0.002, "HE1");
  near(utilityExchanger({ duty_kW: -kW("HE7"), T_in_K: t("22"), T_out_K: t("23"), side: gas("33") }, get).area_m2, ours("HE7"), 0.002, "HE7");
  near(utilityExchanger({ duty_kW: -kW("HE7"), T_in_K: t("22"), T_out_K: t("23"), side: gas("33"), hydrogen: true }, get).area_m2, paper.HE7.area_m2, 0.12, "HE7 with the hydrogen rule, against the paper");
  const pair = (k, hot, cold) => near(processExchanger({ duty_kW: kW(k), hot: { T_in_K: t(hot[0]), T_out_K: t(hot[1]), side: hot[2] }, cold: { T_in_K: t(cold[0]), T_out_K: t(cold[1]), side: cold[2] } }, get).area_m2, ours(k), 0.002, k);
  pair("HE2", ["6", "7", gas("6")], ["35", "36-REC", gas("35")]); pair("HE4", ["19", "20", gas("19")], ["13", "14", gas("14")]); pair("HE5", ["20", "21", gas("19")], ["28", "29", "organic liquid"]);
});

// ---------------------------------------------------------------- 2. by hand

test("by hand: condenser E-104 of COST_METHOD.md section 23, the coefficients, a vessel's shape", () => {
  const dT = (144.4 - 123.5) / Math.log(144.4 / 123.5);
  near(lmtd(174.4, 143.5, 20, 30), dT, 1e-3, "mean difference");
  near(1000 * 12886 / 1500 / dT, 64.3, 0.002, "E-104");
  // steam to an organic liquid: films 15,000 and 2,600 x (1/3)^0.8, fouling 0.0001 and 0.0002
  near(overall("condensing steam", "organic liquid"), 1 / (1 / 15000 + 1e-4 + 1 / (2600 * (1 / 3) ** 0.8) + 2e-4), 1e-9, "U");
  near(U_BOIL_ORGANIC, 803, 0.001, "U of an organic reboiler");
  assert.equal(pairU("condensing steam", "water", { coolingWater: true }).U, 1500);
  const v = vesselShape(10, 3);
  near(Math.PI / 4 * v.diameter_m ** 2 * v.length_m + Math.PI / 12 * v.diameter_m ** 3, 10, 1e-12, "volume");
});

const GAS = ["hydrogen", "methane", "benzene"], PR = { thermo: { model: "PR" } };
test("by hand: compressor with its motor, blower, expander, pump, fired heater, tubular reactor, membrane, hydrogen-rich cooler", () => {
  const g = (T_K, P_kPa, flow = { methane: 100 }) => ({ flow_kmol_h: flow, T_K, P_kPa });
  const m = made(GAS, {
    K1: { type: "compressor", state: { power_kW: 200, efficiency: 0.75 }, in: { in: g(300, 200) }, out: { out: g(420, 600) } },
    K2: { type: "compressor", state: { power_kW: 5, efficiency: 0.75 }, in: { in: g(300, 101.325) }, out: { out: g(306, 108) } },
    X1: { type: "expander", state: { power_kW: -80, efficiency: 0.8 }, in: { in: g(400, 1000) }, out: { out: g(340, 300) } },
    P1: { type: "pump", state: { power_kW: 14, efficiency: 0.75, volume_m3_h: 16, dP_kPa: 2390 }, in: { in: g(298.15, 190, { benzene: 180 }) }, out: { out: g(299, 2580, { benzene: 180 }) } },
    H1: { type: "heater", duty_kW: 5807, in: { in: g(498, 2520) }, out: { out: g(873, 2500) } },
    H2: { type: "heater", duty_kW: 900, in: { in: g(498, 2520) }, out: { out: g(700, 2500) } },
    R1: { type: "pfr", spec: {}, duty_kW: -500, reaction: { kinetic: { kind: "pfr", tubes: 1000, D_m: 0.04, L_m: 6, V_m3: 1000 * Math.PI * 0.0004 * 6 } }, in: { in: g(500, 2000) }, out: { out: g(520, 1950) } },
    M1: { type: "membrane", state: { A_m2: 4000, P_feed_kPa: 2390, T_K: 311 }, duty_kW: -6, in: { in: g(311, 2390) }, out: { retentate: g(311, 2380) } },
    C1: { type: "heater", duty_kW: -10695.8, in: { in: g(952.29, 2400, { hydrogen: 700, methane: 150, benzene: 150 }) }, out: { out: g(311.15, 2390, { hydrogen: 700, methane: 150, benzene: 150 }) } },
  }, PR);
  const l = list(m), k = find(l, "K1");
  assert.deepEqual(l.missing, []);
  // ideal gas: 100 kmol/h x 8.314 x 300 / 200 = 1,247 m3/h; methane at 2 bar is within 1 % of it
  near(k.size.flow_m3_h, 1247, 0.01, "suction flow");
  assert.deepEqual([k.kind, k.size.shaft_kW, k.size.p_in_bar_abs, k.size.p_out_bar_abs, k.size.gas, k.driver], ["compressor", 200, 2, 6, "methane", "motor"]);
  near(k.pressure_bar, 6 - 1.01325 + 1.7, 1e-9, "design pressure: 10 %, at least 1.7 bar, on top");
  const motor = find(l, "K1-motor");
  assert.deepEqual([motor.kind, motor.size.shaft_kW, motor.drives, motor.material, motor.pressure_bar], ["motor", 200, "K1", null, null]);
  near(motor.electric_kW, 200 / 0.95, 1e-9, "electricity");
  assert.equal(find(l, "K2").kind, "blower");
  assert.deepEqual([find(l, "X1").kind, find(l, "X1").size], ["turbine", { shaft_kW: 80, gas: "methane" }]);
  const p = find(l, "P1"), rho = pure("benzene").property("liquidDensity", 298.15);
  near(p.size.head_m, 2390e3 / (rho * 9.80665), 1e-9, "head");
  assert.deepEqual([p.size.flow_m3_h, p.size.shaft_kW, p.spare], [16, 14, 1]);
  // 600 °C and 427 °C: no steam condenses there; stainless tubes above 500 °C
  assert.deepEqual([find(l, "H1").kind, find(l, "H1").size], ["fired heater", { duty_kW: 5807, tubes: "stainless" }]);
  assert.deepEqual([find(l, "H2").kind, find(l, "H2").size.tubes, find(l, "H2").material], ["fired heater", "plain", "carbon steel"]);
  const r = find(l, "R1");   // 1,000 tubes of 40 mm: π x 0.04 x 6 x 1,000 = 754 m2; 44 mm outside
  near(r.size.area_m2, 753.98, 1e-4, "tubes"); near(r.size.shell_diameter_m, 4.8 * Math.sqrt(1000 / (9600 * (38.1 / 44) ** 2)), 1e-9, "shell");
  assert.ok(!l.machines.some(x => x.id === "R1-cooler") && r.assumptions.some(t => /passes the tube walls/.test(t)));
  assert.deepEqual([find(l, "M1").size.area_m2, find(l, "M1").material], [4000, null]);
  near(find(l, "C1").size.area_m2, python("benzene (HDA)", "effluent cooler").size, 0.002, "effluent cooler, through the hydrogen rule");
  assert.equal(find(l, "C1").material, "stainless");
});

test("by hand: feed drum, stirred tank, reactor vessel, packed column, kettle, storage tank and other items", () => {
  const F = kmolOf("organic", 300, 60), o = pureStream("organic", 300, 200, F, 0), v = (P, T = 350) => pureStream("organic", T, P, 10, 0);
  const col = { type: "column", sizing: { dimensions: { D_m: 2 } }, state: { mode: "rigorous", condenser: "none", stages: 10, P_kPa: 100, T_top_K: 345, T_bottom_K: 350, reboiler_kW: 1000 }, profile: [], in: { feed: v(100) }, out: { distillate: v(100), bottoms: v(100) } };
  const l = list(made(IDS, {
    V1: { type: "flash", state: { T_K: 300, P_kPa: 200 }, in: { in: o }, out: { liquid: o } },
    R1: { type: "cstr", reaction: { kinetic: { kind: "cstr", V_m3: 8 } }, in: { in: o }, out: { out: o } },
    R2: { type: "conversion-reactor", in: { in: o }, out: { out: o } },
    T1: col,
  }, { cost: { items: [{ id: "TK-1", kind: "storage tank", size: { volume_m3: 500 }, material: "carbon steel" }] } }),
  { machines: { R2: { assume: { residence_s: 600 } }, T1: { kind: "packed column", assume: { packed_height_m: 9 } }, "T1-reboiler": { kind: "kettle reboiler" } } });
  near(find(l, "V1").size.volume_m3, 10, 1e-6, "60 m3/h, 5 min, half full");
  near(find(l, "R1").size.volume_m3, 10, 1e-9, "8 m3, 80 % full"); near(find(l, "R1").size.mixer_kW, (0.8 + 0.3) / 0.8, 1e-9, "0.1 kW/m3, least gland loss 0.3 kW");
  assert.equal(find(l, "R1").kind, "stirred tank");
  near(find(l, "R2").size.volume_m3, 10, 1e-6, "60 m3/h for 600 s"); assert.equal(find(l, "R2").kind, "reactor vessel");
  assert.deepEqual([find(l, "T1").kind, find(l, "T1").size.height_m], ["packed column", 13]); near(find(l, "T1").size.packing_m3, 9 * Math.PI, 1e-9, "packing");
  const k = find(l, "T1-reboiler"); assert.equal(k.kind, "kettle reboiler"); near(k.size.area_m2, 1e6 / U_BOIL_ORGANIC / 25, 1e-9, "kettle");
  assert.deepEqual([find(l, "TK-1").kind, find(l, "TK-1").simulated], ["storage tank", false]);
});

// ---------------------------------------------------------------- 3. every block type, and solved flowsheets

test("every block type of CHEPTA gives a machine, a missing machine or \"no machine\"", () => {
  const s = pureStream("water", 330, 101.325, 100, 0), blocks = {};
  for (const u of unitTypes()) blocks[`B-${u.type}`] = { type: u.type, in: Object.fromEntries(u.inlets.map(p => [p.port, s])), out: Object.fromEntries(u.outlets.map(p => [p.port, s])) };
  blocks.LATE = { type: "pump", unsolved: true };
  const l = list(made(IDS, blocks)), seen = new Set([...l.machines, ...l.no_machine].map(x => x.block));
  assert.ok(unitTypes().length >= 21);
  for (const id of Object.keys(blocks)) assert.ok(seen.has(id), `${id} is forgotten`);
  for (const t of ["feed", "product", "mixer", "splitter", "valve", "pipe"]) assert.ok(l.no_machine.some(n => n.block === `B-${t}` && n.reason), t);
  assert.match(l.missing.find(x => x.id === "B-separator").reason, /balance, not a machine.*give its size, or your own price/);
  assert.match(l.missing.find(x => x.id === "LATE").reason, /not calculated/);
  assert.equal(l.missing.length, l.machines.filter(m => m.missing).length);
  for (const m of l.machines) if (m.missing) for (const v of Object.values(m.size)) assert.notEqual(v, 0, `${m.id}: missing is never zero`);
});

test("the example projects, solved: the same result with and without the list, and the evaporator's own areas", () => {
  for (const [f, ids] of [["heater-flash", ["E1", "V1"]], ["flowsheet-recycle", ["V1", "V1-heater"]], ["extraction-acetic-acid", ["EXT1", "EXT1-heater"]], ["crystallizer-succinic-acid", ["CR1", "CR1-cooler"]], ["membrane-co2", ["MB1"]],
    ["evaporator-citric-acid", ["EV1-effect1", "EV1-effect1-drum", "EV1-effect2", "EV1-effect2-drum", "EV1-effect3", "EV1-effect3-drum"]]]) {
    const p = read(`examples/${f}.chepta.json`), { result } = flowsheetRun(p), before = JSON.stringify(result), l = listMachines(p, result);
    assert.equal(JSON.stringify(result), before, "the list does not touch the result");
    assert.deepEqual(l.machines.map(m => m.id), ids, f);
    for (const m of l.machines) { checkMachine(m); assert.ok(m.simulated); }
    if (f.startsWith("evap")) {
      result.profile = null;
      result.blocks.EV1.profile.forEach((e, k) => near(find(l, `EV1-effect${k + 1}`).size.area_m2, e.A_m2, 1e-12, "effect"));
      assert.ok(l.warnings.some(w => w.code === "VACUUM") && l.machines.every(m => m.vacuum));
    }
    if (f.startsWith("cryst")) assert.match(l.missing[0].reason, /residence/);
  }
});

test("a solved column: diameter from its profile, five machines, water and ethanol told apart", () => {
  const doc = { components: ["ethanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
    blocks: [{ id: "F1", type: "feed", spec: { T_K: 340, P_kPa: 101.325, flow_kmol_h: { ethanol: 30, water: 70 } } }, { id: "T1", type: "column", spec: { mode: "rigorous", stages: 12, feed_stage: 8, condenser: "total", reflux_ratio: 2, distillate_kmol_h: 35, P_kPa: 101.325 } },
      { id: "P1", type: "product" }, { id: "P2", type: "product" }],
    streams: [{ id: "S1", from: "F1.out", to: "T1.in" }, { id: "S2", from: "T1.distillate", to: "P1.in" }, { id: "S3", from: "T1.bottoms", to: "P2.in" }] };
  const { result } = flowsheetRun(doc), l = listMachines(doc, result);
  assert.deepEqual(l.missing, []);
  assert.deepEqual(l.machines.map(m => m.id), ["T1", "T1-condenser", "T1-reflux-drum", "T1-reflux-pump", "T1-reboiler"]);
  assert.equal(find(l, "T1").size.trays, Math.ceil(10 / 0.65));
  // by hand: about 105 kmol/h of vapour of 41 kg/kmol at 1.45 kg/m3 at 80 % of about 2.3 m/s, 90 % of the area
  assert.ok(find(l, "T1").size.diameter_m > 0.6 && find(l, "T1").size.diameter_m < 0.9, String(find(l, "T1").size.diameter_m));
  assert.ok(find(l, "T1-reboiler").assumptions.some(t => /steam that boils water/.test(t)), "the bottoms are mostly water");
  // the shortcut column gives its two ends only (benzene + toluene, PR: METHOD_SELECTION.md, hydrocarbons)
  const sc = { components: ["benzene", "toluene"], thermo: { model: "PR" }, streams: doc.streams,
    blocks: doc.blocks.map(b => (b.id === "T1" ? { ...b, spec: { mode: "shortcut", light_key: "benzene", heavy_key: "toluene", recovery_light_key_in_distillate: 0.95, recovery_heavy_key_in_bottoms: 0.95, reflux_over_minimum: 1.3, condenser: "total", P_kPa: 110 } }
      : b.id === "F1" ? { ...b, spec: { VF: 0, P_kPa: 120, flow_kmol_h: { benzene: 50, toluene: 50 } } } : b)) };
  const short = flowsheetRun(sc).result;
  const s = listMachines(sc, short);
  assert.deepEqual(s.missing, []);
  assert.equal(s.machines.length, 5);
  assert.ok(find(s, "T1").size.diameter_m > 0.4 && find(s, "T1").size.diameter_m < 1.5 && find(s, "T1").assumptions.some(t => /shortcut/.test(t)));
});

test("a column's other parts: a decanter, a pumparound with its pump, a stage heater", () => {
  const f = pureStream("water", 360, 101.325, 50, 0), T = 360, L = kmolOf("water", T, 6), d = pureStream("water", T, 101.325, L / 2, 0), x = { water: 1 };
  const l = list(made(IDS, { T1: { type: "column", sizing: { dimensions: { D_m: 1 } }, in: { in: f }, out: { distillate: d, bottoms: f },
    state: { condenser: "decanter", stages: 12, P_kPa: 101.325, T_distillate_K: T, T_bottoms_K: 373, condenser_kW: 1000, reboiler_kW: 1100, stage_duties_kW: [{ stage: 5, duty_kW: 80 }],
      pumparounds: [{ from_stage: 4, to_stage: 2, flow_kmol_h: L, T_drawn_K: 360, return_T_K: 340, duty_kW: -40 }] },
    profile: [{ stage: 1, T_K: T, P_kPa: 101.325, L_kmol_h: L, x }, { stage: 4, T_K: 360, P_kPa: 101.325, x }, { stage: 5, T_K: 362, P_kPa: 101.325, x }] } }));
  assert.deepEqual(l.machines.map(m => m.id), ["T1", "T1-condenser", "T1-reflux-drum", "T1-reflux-pump", "T1-reboiler", "T1-pumparound1", "T1-pumparound1-pump", "T1-stage5"]);
  assert.equal(find(l, "T1-reflux-drum").part, "decanter");
  near(find(l, "T1-reflux-drum").size.volume_m3, 9 / 6, 1e-6, "9 m3/h for 10 min, full");
  near(find(l, "T1-pumparound1").size.area_m2, 40000 / overall("water", "water") / lmtd(360, 340, 293.15, 303.15), 1e-9, "pumparound");
  near(find(l, "T1-pumparound1-pump").size.shaft_kW, 6 / 3600 * 400 / 0.75, 1e-6, "pumparound pump");
  near(find(l, "T1-stage5").size.area_m2, 80000 / 1500 / 25, 1e-9, "stage heater");
});

// ---------------------------------------------------------------- 4. the user's changes, warnings, refusals

const cooler = () => made(IDS, { E1: { type: "heater", duty_kW: -500, in: { in: pureStream("organic", 360, 300, 1, 0) }, out: { out: pureStream("organic", 320, 290, 1, 0) } }, P1: { type: "pump", state: { volume_m3_h: 20, dP_kPa: 0, power_kW: 0, efficiency: 0.75 }, in: { in: pureStream("water", 300, 100, 1, 0) }, out: { out: pureStream("water", 300, 100, 1, 0) } } });

test("the user changes anything, and the list says so; a material is a proposal until the user gives it", () => {
  const m = cooler(), a = find(list(m), "E1");
  assert.deepEqual([a.material, a.material_assumed], ["carbon steel", true]);
  assert.ok(list(m).warnings.some(w => w.code === "MATERIAL" && /E1/.test(w.message)));
  const b = find(list(m, { machines: { E1: { size: { area_m2: 100, p_shell_bar: 6 }, material: "stainless", pressure_bar: 10, number: 2, spare: 1 } } }), "E1");
  assert.deepEqual([b.size.area_m2, b.size.p_shell_bar, b.material, b.material_assumed, b.pressure_bar, b.number, b.spare], [100, 6, "stainless", undefined, 10, 2, 1]);
  assert.ok(b.assumptions.some(t => /Heat transfer area 100 m²: given by you \(calculated: /.test(t)));
  near(find(list(m, { machines: { E1: { assume: { U_W_m2K: 1000 } } } }), "E1").size.area_m2, 1000 * 500 / 1000 / lmtd(360, 320, 293.15, 303.15), 1e-9, "own U");
  const c = find(list(m, { assumptions: { cooling_water_K: [298.15, 308.15], pressure_margin_bar: 2 } }), "E1");
  assert.ok(c.size.area_m2 > a.size.area_m2 && c.assumptions.some(t => /Changed by you: cooling water in and out = 298.15 to 308.15 K/.test(t)));
  near(c.pressure_bar, a.pressure_bar + 0.3, 1e-9, "margin of 2 instead of 1.7 bar"); near(c.size.p_tube_bar, a.size.p_tube_bar + 0.3, 1e-9, "margin in the tubes");
  assert.deepEqual([find(list(m, { material: "stainless", exchanger_material: "carbon steel, stainless tubes" }), "E1").material, find(list(m, { material: "stainless" }), "P1").material], ["carbon steel, stainless tubes", "stainless"]);
  const gone = list(m, { machines: { E1: { leave_out: true } } });
  assert.ok(!gone.machines.some(x => x.id === "E1") && gone.no_machine.some(n => /left out by you/.test(n.reason)));
});

test("missing: the machine stays, with the reason and what to give; a size or an own price ends it", () => {
  const m = cooler(), p = find(list(m), "P1");
  assert.match(p.missing, /no pressure rise.*Give its head and its shaft power/);
  assert.deepEqual(p.size, { flow_m3_h: 20 });
  assert.equal(p.spare, 1);
  assert.equal(find(list(m, { machines: { P1: { size: { head_m: 20, shaft_kW: 1.5 } } } }), "P1").missing, undefined);
  const priced = find(list(m, { machines: { P1: { own_price: { price: 9000, currency: "EUR", year: 2025, includes: "purchased" } } } }), "P1");
  assert.deepEqual([priced.missing, priced.own_price.price], [undefined, 9000]);
  assert.match(find(list(m, { machines: { P1: { size: { head_m: 20 } } } }), "P1").missing, /its shaft power/);
  // too cold for brine
  const cold = made(IDS, { E1: { type: "heater", duty_kW: -5, in: { in: pureStream("organic", 260, 300, 1, 1) }, out: { out: pureStream("organic", 250, 290, 1, 0) } } });
  assert.match(find(list(cold), "E1").missing, /no coolant of the list is cold enough.*temperatures in and out/);
  assert.equal(find(list(cold, { machines: { E1: { assume: { coolant_K: [235, 240] } } } }), "E1").missing, undefined);
});

test("wrong options are refused by name", () => {
  const m = cooler(), no = (o, re) => assert.throws(() => list(m, o), e => e.code === "BAD_INPUT" && re.test(e.message), String(re));
  no({ machines: { E9: { number: 2 } } }, /no machine is called "E9".*The list has: E1, P1/);
  no({ machines: { E1: { size: { volume_m3: 3 } } } }, /has no size field "volume_m3"/);
  no({ machines: { E1: { size: { area_m2: 0 } } } }, /above 0/);
  no({ machines: { E1: { colour: "red" } } }, /unknown field "colour"/);
  no({ machines: { E1: { material: "wood" } } }, /material must be one of/);
  no({ machines: { P1: { material: "carbon steel, stainless tubes" } } }, /is for exchangers/);
  no({ machines: { E1: { kind: "toaster" } } }, /unknown kind/);
  no({ machines: { E1: { assume: { luck: 1 } } } }, /unknown assumption "luck"/);
  no({ assumptions: { tray_efficiency: 65 } }, /a share, at most 1/);
  no({ assumptions: { cooling_water_K: 293 } }, /\[in, out\]/);
  no({ materials: "stainless" }, /unknown option "materials"/);
  no({ machines: { P1: { own_price: { price: 1, currency: "EUR" } } } }, /year is needed/);
});

test("warnings: a methanol reactor far from the usual size, a tall column; vacuum", () => {
  const ids = ["hydrogen", "carbon-dioxide", "methanol", "water"], gas = { hydrogen: 750, "carbon-dioxide": 250 };
  // 1,000 kmol/h of gas = 22,414 m3/h (0 °C, 1 atm); usual: 8,771 per hour, 2.56 m3; the paper: 593, 37.8 m3
  const reactor = V => list(made(ids, { R1: { type: "pfr", reaction: { generation: [-60, -20, 20, 20], kinetic: { kind: "pfr", tubes: 3000, D_m: 0.0375, L_m: V / 3000 / (Math.PI / 4 * 0.0375 ** 2), V_m3: V } },
    in: { in: { flow_kmol_h: gas, T_K: 500, P_kPa: 7000 } }, out: { out: { flow_kmol_h: gas, T_K: 520, P_kPa: 6900 } } } }, PR));
  const w = reactor(37.8).warnings.find(x => x.code === "REACTOR_SIZE");
  assert.match(w.message, /R1 is about 15 times larger than usual/);
  assert.ok(!reactor(2.6).warnings.some(x => x.code === "REACTOR_SIZE"));
  assert.ok(find(reactor(2.6), "R1").assumptions.some(t => /usual: 8,771/.test(t)));
  const v = pureStream("organic", 350, 15, 10, 0), tall = made(IDS, { T1: { type: "column", sizing: { dimensions: { D_m: 2 } }, state: { condenser: "none", stages: 80, P_kPa: 15, T_top_K: 340, T_bottom_K: 350, reboiler_kW: 100 }, profile: [], in: { feed: v }, out: { distillate: v, bottoms: v } } });
  assert.ok(list(tall).warnings.some(x => x.code === "TALL_COLUMN") && list(tall).warnings.some(x => x.code === "VACUUM" && /T1/.test(x.message)));
  assert.deepEqual([find(list(tall), "T1").pressure_bar, find(list(tall), "T1").vacuum], [0, true]);
  assert.equal(find(list(tall, { machines: { T1: { number: 2 } } }), "T1").number, 2);
});

test("a machine is checked: kinds, units, no zero for a missing size", () => {
  const m = { id: "E-101", block: "HX1", kind: "heat exchanger", size: { area_m2: 50, duty_kW: 900, p_shell_bar: 0, p_tube_bar: 5 }, pressure_bar: 5, vacuum: false, material: "carbon steel", number: 1, spare: 0, simulated: true, assumptions: [] };
  assert.deepEqual(checkMachine(m), m);
  const no = (o, re) => assert.throws(() => checkMachine({ ...m, ...o }), e => e.code === "BAD_INPUT" && re.test(e.message), String(re));
  assert.deepEqual(checkMachine({ ...m, size: { area_m2: 50 } }).size, { area_m2: 50 });      // the area is enough for the price (2026-12-27)
  no({ size: { duty_kW: 900 } }, /needs area_m2/); no({ size: { area_m2: 0, duty_kW: 1 } }, /never 0/); no({ pressure_bar: -0.5 }, /vacuum true/);
  no({ number: 0 }, /at least 1/); no({ material: "not given" }, /material must be/); no({ price: 3 }, /unknown field "price"/); no({ kind: "other" }, /needs a name/);
  assert.equal(checkMachine({ ...m, size: {}, missing: "no duty" }).missing, "no duty");
  assert.equal(Object.keys(MACHINE_KINDS).length, 18);
});
