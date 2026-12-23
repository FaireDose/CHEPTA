// A feed given by pressure and enthalpy, or pressure and entropy (release 0.6.4; decision 2026-12-02-01): the same state as the
// T-P feed it comes from, two-phase included; the molar and the total forms; round trips; the refusals; the project file
// (format 13). The independent reference is the T-P feed of the same flows: its reported H_kW and, for the entropy, the
// entropy that the phases of that stream give by the property package (sys.phase with entropy), not the P-S flash itself.
// Method (docs/METHOD_SELECTION.md): water + ethanol, polar liquids at low pressure: NRTL with an ideal-gas vapour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { system, stream, solveFlowsheet, flowsheetStatus } from "../src/index.js";
import { projectOf, readProject, stateFromProject, PROJECT_FORMAT } from "../src/ui/project.js";
import { initialState } from "../src/ui/app-logic.js";

const sys = system({ components: ["water", "ethanol"], model: "NRTL" });
const flow = { water: 60, ethanol: 40 };
const doc = spec => ({ blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: flow, ...spec } }, { id: "P", type: "product" }], streams: [{ id: "S", from: "F.out", to: "P.in" }] });
const solve = spec => solveFlowsheet(sys, doc(spec)).streams.S;
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b)), `${a} vs ${b}`);
/** The entropy flow of a stream, kW/K, from its phases by the property package (an independent route from the P-S flash). */
const entropyFlow = s => s.phases.reduce((a, p) => a + p.F_kmol_h * sys.phase(p.type, s.T_K, s.P_kPa, p.composition, { entropy: true }).s_J_molK, 0) / 3600;

const STATES = [["subcooled liquid", 330, 101.325], ["two-phase", 358, 101.325], ["superheated vapour", 420, 101.325], ["two-phase at 300 kPa", 387, 300]];

for (const [name, T_K, P_kPa] of STATES) {
  test(`a feed given by P and H_kW or h_J_mol reproduces the T-P feed (${name})`, () => {
    const tp = solve({ T_K, P_kPa });
    if (name.startsWith("two-phase")) assert.ok(tp.VF > 0.05 && tp.VF < 0.95, `a two-phase state: VF ${tp.VF}`);
    const ph = solve({ P_kPa, H_kW: tp.H_kW });
    assert.equal(ph.spec, "PH");
    close(ph.T_K, T_K, 1e-7); close(ph.VF, tp.VF, 1e-6); close(ph.H_kW, tp.H_kW, 1e-9); close(ph.P_kPa, P_kPa, 1e-12);
    assert.equal(ph.phases.length, tp.phases.length);
    // per mole: the same number divided by the flow (100 kmol/h; J/mol × kmol/h / 3600 = kW)
    const molar = solve({ P_kPa, h_J_mol: tp.H_kW * 3600 / 100 });
    close(molar.T_K, T_K, 1e-7); close(molar.H_kW, tp.H_kW, 1e-9);
    // a mass flow: the same enthalpy flow, the same state
    const kg = solveFlowsheet(sys, { ...doc({ P_kPa, H_kW: tp.H_kW }), blocks: [{ id: "F", type: "feed", spec: { flow_kg_h: Object.fromEntries(Object.entries(tp.flow_kmol_h).map(([c, v]) => [c, v * sys.MW[sys.ids.indexOf(c)]])), P_kPa, H_kW: tp.H_kW } }, { id: "P", type: "product" }] }).streams.S;
    close(kg.T_K, T_K, 1e-7);
  });
  test(`a feed given by P and S_kW_K or s_J_molK reproduces the T-P feed (${name})`, () => {
    const tp = solve({ T_K, P_kPa });
    const S = entropyFlow(tp);
    const ps = solve({ P_kPa, S_kW_K: S });
    assert.equal(ps.spec, "PS");
    close(ps.T_K, T_K, 1e-6); close(ps.VF, tp.VF, 1e-5); close(ps.H_kW, tp.H_kW, 1e-6);
    const molar = solve({ P_kPa, s_J_molK: S * 3600 / 100 });
    close(molar.T_K, T_K, 1e-6); close(molar.H_kW, tp.H_kW, 1e-6);
  });
}

test("round trip: T-P → P-H → P-S → T-P comes back to the start", () => {
  const a = solve({ T_K: 361, P_kPa: 150 });
  const b = solve({ P_kPa: 150, H_kW: a.H_kW });
  const c = solve({ P_kPa: 150, S_kW_K: entropyFlow(b) });
  const d = solve({ T_K: c.T_K, P_kPa: 150 });
  close(d.T_K, 361, 1e-6); close(d.H_kW, a.H_kW, 1e-6);
});

test("the feed block through runUnit-level stream(): P-H and P-S streams carry the spec kind", () => {
  const tp = stream(sys, { flow_kmol_h: flow, T_K: 358, P_kPa: 101.325 });
  assert.equal(stream(sys, { flow_kmol_h: flow, P_kPa: 101.325, H_kW: tp.H_kW }).spec, "PH");
  assert.equal(stream(sys, { flow_kmol_h: flow, P_kPa: 101.325, S_kW_K: entropyFlow(tp) }).spec, "PS");
  assert.throws(() => stream(sys, { flow_kmol_h: flow, T_K: 358, S_kW_K: 1 }), /give two of T_K, P_kPa, H_kW, S_kW_K, VF/);
  assert.throws(() => stream(sys, { flow_kmol_h: { water: 0, ethanol: 0 }, P_kPa: 101, S_kW_K: 5 }), /without flow cannot carry an entropy flow/);
});

test("every other pair, and over- or under-specification, is refused with a message", () => {
  const msg = spec => { const st = flowsheetStatus(sys, doc(spec)); assert.equal(st.ready, false, JSON.stringify(spec)); return st.blocks.F.message; };
  assert.match(msg({ P_kPa: 101, H_kW: 1, T_K: 300 }), /T_K cannot go with H_kW: give P_kPa and H_kW/);
  assert.match(msg({ P_kPa: 101, S_kW_K: 1, VF: 0.5 }), /VF cannot go with S_kW_K/);
  assert.match(msg({ P_kPa: 101, H_kW: 1, S_kW_K: 1 }), /only one of H_kW, h_J_mol, S_kW_K or s_J_molK/);
  assert.match(msg({ P_kPa: 101, H_kW: 1, h_J_mol: 1 }), /only one of H_kW, h_J_mol, S_kW_K or s_J_molK/);
  assert.match(msg({ H_kW: 1 }), /missing: the pressure P_kPa \(with H_kW\)/);
  assert.match(msg({ T_K: 300, S_kW_K: 1 }), /missing: the pressure P_kPa/);
  assert.match(msg({}), /two of T_K, P_kPa or VF/);
  // the block itself refuses the same (a request that skips the status), and a molar value on an empty feed
  const run = spec => () => solveFlowsheet(sys, doc(spec));
  assert.throws(run({ T_K: 300, P_kPa: 101, H_kW: 1 }), /too many|T_K cannot go with H_kW/);
  assert.throws(run({ P_kPa: 101, H_kW: "abc" }), /H_kW/);
  assert.throws(() => solveFlowsheet(sys, { ...doc({}), blocks: [{ id: "F", type: "feed", spec: { flow_kmol_h: { water: 0, ethanol: 0 }, P_kPa: 101, h_J_mol: 5 } }, { id: "P", type: "product" }] }), /per mole, and the feed has no flow/);
});

test("project file: a P-H feed is written in format 13, read back and solved; a format-12 file with one is refused", () => {
  assert.ok(PROJECT_FORMAT >= 13);   // 14 since the shortcut's pressure drop (decision 2026-12-09-11)
  const tp = solve({ T_K: 358, P_kPa: 101.325 });
  const fs = { components: ["water", "ethanol"], thermo: { model: "NRTL" }, blocks: doc({ P_kPa: 101.325, H_kW: tp.H_kW }).blocks, streams: doc({}).streams };
  const written = projectOf(initialState({ components: [], flowsheet: fs }), { version: "test" });
  assert.equal(written.fugacity_project, 13);
  const text = JSON.parse(JSON.stringify(written));
  const back = readProject(text);
  assert.equal(back.flowsheet.blocks[0].spec.H_kW, tp.H_kW);
  assert.equal(back.flowsheet.blocks[0].spec.T_K, undefined);
  const st = stateFromProject(back);
  const again = projectOf(st, { version: "test" });
  assert.deepEqual(again.flowsheet.blocks[0].spec, written.flowsheet.blocks[0].spec);
  assert.throws(() => readProject({ ...text, fugacity_project: 12 }), /needs format 13 \(this file says format 12\)/);
  // an entropy feed too; and a plain T-P flowsheet keeps its old format (the new format is written only when used)
  const fsS = { ...fs, blocks: doc({ P_kPa: 101.325, s_J_molK: 150 }).blocks };
  assert.equal(projectOf(initialState({ components: [], flowsheet: fsS }), { version: "test" }).fugacity_project, 13);
  assert.ok(projectOf(initialState({ components: [], flowsheet: { ...fs, blocks: doc({ T_K: 300, P_kPa: 101.325 }).blocks } }), { version: "test" }).fugacity_project < 13);
});
