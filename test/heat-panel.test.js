// The heating and cooling of the Results panel, the Excel and the CSV file (decision 2026-12-29-08): every duty on its own side, the same numbers as the
// Energy page where both count the same, and an energy balance that adds up line by line.
// Method (docs/METHOD_SELECTION.md): the example projects as they are; the heaters on NRTL with an ideal vapour; the CO2 + H2 reactor at 50 bar on PR; the columns on PR.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runFlowsheet, utilityTargets } from "../src/index.js";
import { boughtHeat } from "../src/flowsheet/heat-duties.js";
import { heatSides, balanceLines, isNet } from "../src/ui/heat-panel.js";
import { flowsheetSheets } from "../src/ui/flowsheet-excel.js";

const example = f => JSON.parse(readFileSync(new URL(`../examples/${f}.chepta.json`, import.meta.url), "utf8"));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
/** Heating less cooling is the net heat of the energy streams, and the lines add up to the engine's own balance. */
function closes(flowsheet, result, what) {
  const s = heatSides(flowsheet, result), net = Object.values(result.energy).filter(q => !q.internal && q.kind !== "work").reduce((a, q) => a + q.duty_kW, 0), lines = balanceLines(flowsheet, result), scale = 1e-6 * (1 + s.heating_kW + s.cooling_kW);
  near(s.heating_kW - s.cooling_kW, net, scale, `${what}, net`); near(lines.slice(0, -1).reduce((a, l) => a + l[1], 0), lines.at(-1)[1], scale, `${what}, balance`);
  assert.equal(lines.at(-1)[1], result.balance.energy_kW); near(s.rows.reduce((a, r) => a + Math.max(r.duty_kW, 0), 0), s.heating_kW, scale, "the rows");
  return s;
}

test("benzene and toluene: 3,144 and 3,071 kW, as on the Energy page; before, 627 and 554 net", () => {
  const p = example("heat-targets-benzene-toluene"), r = runFlowsheet(p), s = closes(p.flowsheet, r, "column"), t = utilityTargets(r).current;
  near(s.heating_kW, t.hot_kW, 1e-6, "heating"); near(s.cooling_kW, t.cold_kW, 1e-6, "cooling"); assert.equal(Math.round(s.heating_kW), 3144); assert.equal(Math.round(s.cooling_kW), 3071);
  assert.deepEqual(s.rows.map(x => x.name), ["T1 reboiler", "T1 condenser", "E1 heater", "E3 cooler", "E2 cooler"]);
  // the fields of the public interface stay as they were: one net duty per block
  near(r.energy["Q-T1"].duty_kW, r.blocks.T1.state.reboiler_kW - r.blocks.T1.state.condenser_kW, 1e-6, "Q-T1"); assert.ok(isNet(p.flowsheet, r, r.energy["Q-T1"])); assert.ok(!isNet(p.flowsheet, r, r.energy["Q-E1"]));
});

test("the other examples: every duty counts and the balance adds up", () => {
  for (const f of ["heater-flash", "flowsheet-recycle", "crystallizer-succinic-acid", "evaporator-citric-acid", "extraction-acetic-acid", "membrane-co2", "tpa-recrystallization"]) { const p = example(f); closes(p.flowsheet, runFlowsheet(p), f); }
});

test("heat between two units stays inside; pumparounds and heated stages count one by one", () => {
  const water = { components: ["ethanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
    blocks: [{ id: "F1", type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 370, P_kPa: 101.325 } }, { id: "E1", type: "heater", spec: { T_K: 320 } }, { id: "P1", type: "product" },
      { id: "F2", type: "feed", spec: { flow_kmol_h: { water: 1200 }, T_K: 290, P_kPa: 101.325 } }, { id: "E2", type: "heater", spec: {} }, { id: "E3", type: "heater", spec: { T_K: 350 } }, { id: "P2", type: "product" }],
    streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "P1.in" }, { id: "S3", from: "F2.out", to: "E2.in" }, { id: "S4", from: "E2.out", to: "E3.in" }, { id: "S5", from: "E3.out", to: "P2.in" }],
    energyStreams: [{ id: "Q1", from: "E1", to: "E2" }] };
  const r = runFlowsheet(water), s = closes(water, r, "linked"); assert.deepEqual(s.rows.map(x => x.id), ["E3"]); near(s.heating_kW, utilityTargets(r).current.hot_kW, 1e-6, "as the Energy page");
  // a column's result with every kind of part (the list only: no such column is solved here)
  const doc = { blocks: [{ id: "T", type: "column", spec: {} }], streams: [] }, state = { reboiler_kW: 100, condenser_kW: 60, pumparounds: [{ duty_kW: -25 }], stage_duties_kW: [{ stage: 4, duty_kW: 10 }, { stage: 6, duty_kW: -5 }] };
  const b = boughtHeat(doc, { blocks: { T: { duty_kW: 20, state } }, streams: {} }); assert.equal(b.heating_kW, 110); assert.equal(b.cooling_kW, 90); assert.equal(b.duties.length, 5);
});

test("a reactor counts here and not on the Energy page until it is ticked: its heat is needed in the balance", () => {
  const fs = { components: ["carbon-dioxide", "hydrogen", "methanol", "water"], thermo: { model: "PR" }, reactions: [{ id: "R", stoichiometry: { "carbon-dioxide": -1, hydrogen: -3, methanol: 1, water: 1 }, phase: "vapour" }],
    blocks: [{ id: "F1", type: "feed", spec: { flow_kmol_h: { "carbon-dioxide": 100, hydrogen: 300 }, T_K: 320, P_kPa: 5000 } }, { id: "E1", type: "heater", spec: { T_K: 500 } }, { id: "R1", type: "conversion-reactor", spec: { reactions: [{ reaction: "R", key: "carbon-dioxide", conversion: 0.2 }], T_K: 500 } }, { id: "P1", type: "product" }],
    streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "R1.in" }, { id: "S3", from: "R1.out", to: "P1.in" }] };
  const r = runFlowsheet(fs), s = closes(fs, r, "reactor"); near(s.cooling_kW, -r.blocks.R1.duty_kW, 1e-9, "the reactor's cooling");
  assert.equal(utilityTargets(r).current.cold_kW, 0); near(utilityTargets(r, { include: ["R1"] }).current.cold_kW, s.cooling_kW, 1e-6, "ticked: the same"); assert.ok(balanceLines(fs, r).some(l => l[0] === "Released by the reactions" && l[1] > 0));
});

test("the Excel file lists them one by one with their sums", () => {
  const p = example("heat-targets-benzene-toluene"), rows = flowsheetSheets(p.flowsheet, runFlowsheet(p), {}).sheets.find(s => s.name === "Energy and balances").rows, k = rows.findIndex(r => r?.[0]?.v === "Heating and cooling, one by one"), sum = rows[k + 6];
  assert.ok(k > 0); assert.equal(rows[k + 1][0], "T1 reboiler"); assert.equal(sum[0], "Together"); assert.match(JSON.stringify(sum[2]), new RegExp(`SUM\\(C${k + 2}:C${k + 6}\\)`)); assert.match(JSON.stringify(sum[2]), /3144\.1/); assert.match(JSON.stringify(sum[3]), /3071\.1/);
});
