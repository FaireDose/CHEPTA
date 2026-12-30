// The Energy page of the flowsheet without its page (src/ui/energy-logic.js; decision 2026-12-29-05), and the settings it saves (src/flowsheet/heat-settings.js):
// the engine's numbers in the two tables, the boxes of the streams, the project round trip, the request and the command line with saved settings.
// The page itself is checked in a browser: scripts/check-energy-screen.mjs.
// Method (docs/METHOD_SELECTION.md): the example projects as they are; ethanol + water on NRTL with an ideal vapour; the CO2 + H2 reactor at 50 bar on PR.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as L from "../src/ui/energy-logic.js";
import { runFlowsheet, utilityTargets, heatTargetsText } from "../src/index.js";
import { normalizeFlowsheet } from "../src/flowsheet/document.js";
import { checkHeatSettings, forgetGoneBlocks } from "../src/flowsheet/heat-settings.js";
import { run } from "../src/api/dispatcher.js";
import { buildSection } from "../src/api/section.js";
import { applyPatch, calculatedFlowsheet } from "../src/ui/app-logic.js";
import { flowsheetKey } from "../src/ui/flowsheet-view.js";
import { projectOf, readProject, stateFromProject } from "../src/ui/project.js";
import { deleteBlock } from "../src/ui/flowsheet-logic.js";
import { tabsOf, tabLabel, tabOf } from "../src/ui/canvas-tabs.js";

const file = new URL("../examples/heat-targets-benzene-toluene.chepta.json", import.meta.url), project = JSON.parse(readFileSync(file, "utf8")), copy = v => JSON.parse(JSON.stringify(v));
const solved = doc => { const flowsheet = doc.flowsheet ?? doc; return { flowsheet, result: copy(runFlowsheet(doc)), blocks: new Map(flowsheet.blocks.map(b => [b.id, b])) }; };
const column = solved(project), answer = (s, settings = null) => L.heatAnswer({ ...s, settings });
const withHeat = heatIntegration => ({ ...copy(project), fugacity_project: 15, flowsheet: { ...copy(project.flowsheet), heatIntegration } });
const bad = re => e => e.code === "BAD_INPUT" && re.test(e.message);
const number = t => Number(t.replace(/,/g, ""));

/** Two streams that exchange heat over an energy stream, then a heater. */
const LINKED = { components: ["ethanol", "water"], thermo: { model: "NRTL", vapour: "ideal" },
  blocks: [{ id: "F1", type: "feed", spec: { flow_kmol_h: { ethanol: 40, water: 60 }, T_K: 370, P_kPa: 101.325 } }, { id: "E1", type: "heater", spec: { T_K: 320 } }, { id: "P1", type: "product" },
    { id: "F2", type: "feed", spec: { flow_kmol_h: { water: 1200 }, T_K: 290, P_kPa: 101.325 } }, { id: "E2", type: "heater", spec: {} }, { id: "E3", type: "heater", label: "Last heater", spec: { T_K: 350 } }, { id: "P2", type: "product" }],
  streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "P1.in" }, { id: "S3", from: "F2.out", to: "E2.in" }, { id: "S4", from: "E2.out", to: "E3.in" }, { id: "S5", from: "E3.out", to: "P2.in" }],
  energyStreams: [{ id: "Q1", from: "E1", to: "E2" }] };
/** A heater and a reactor at one temperature, whose heat could warm the feed. */
const REACTOR = { components: ["carbon-dioxide", "hydrogen", "methanol", "water"], thermo: { model: "PR" }, reactions: [{ id: "R", stoichiometry: { "carbon-dioxide": -1, hydrogen: -3, methanol: 1, water: 1 }, phase: "vapour" }],
  blocks: [{ id: "F1", type: "feed", spec: { flow_kmol_h: { "carbon-dioxide": 100, hydrogen: 300 }, T_K: 320, P_kPa: 5000 } }, { id: "E1", type: "heater", spec: { T_K: 500 } }, { id: "R1", type: "conversion-reactor", spec: { reactions: [{ reaction: "R", key: "carbon-dioxide", conversion: 0.2 }], T_K: 500 } }, { id: "P1", type: "product" }],
  streams: [{ id: "S1", from: "F1.out", to: "E1.in" }, { id: "S2", from: "E1.out", to: "R1.in" }, { id: "S3", from: "R1.out", to: "P1.in" }] };

test("the tab: between Design specs and Cost, in the flowsheet only", () => {
  assert.equal(tabLabel("energy", "flowsheet"), "Energy"); assert.deepEqual(tabsOf("flowsheet").map(t => t.id).slice(2, 5), ["design", "energy", "cost"]); assert.equal(tabOf("energy", "flash"), "plot");
});

test("the first table and the headline show the engine's numbers, and the places add up to them", () => {
  const t = answer(column), rows = L.answerRows(t);
  assert.deepEqual(rows, [["Heating", "3,144", "2,599", "545", "17 %"], ["Cooling", "3,071", "2,526", "545", "18 %"]]);
  assert.equal(number(rows[0][1]), Math.round(t.current.hot_kW)); assert.equal(number(rows[1][2]), Math.round(t.cold_utility_kW));
  assert.equal(L.headline(t)[0], "Heat the plant could reuse: 545\u00a0kW"); assert.match(L.headline(t)[1], /not a design/);
  const p = L.placeRows(t, column.blocks); assert.deepEqual(p.rows.map(r => r.name), ["E1 heater", "E3 cooler"]); assert.match(p.rows[0].why, /a hot stream of the plant could heat it/);
  assert.ok(Math.abs(p.rows.reduce((a, r) => a + r.kW, 0) - p.total) < 1e-6); assert.ok(p.rows[0].of > p.rows[0].kW);
  // no word of the method, and no name of the code, in what is seen first
  assert.doesNotMatch([...L.headline(t), ...rows.flat(), ...p.rows.flatMap(r => [r.name, r.why])].join(" "), /pinch|dTmin|would be enough|_K|exclude/i);
});

test("numbers of one table have the same decimals; a rounding is not a minus", () => {
  const f = L.kwFormat([225.6, 0.6]); assert.deepEqual([f(225.6), f(0.6), f(-0.01)], ["225.6", "0.6", "0.0"]); assert.equal(L.kwFormat([63700])(63700), "63,700"); assert.equal(L.kwFormat([10])(-9.12), "−9.12"); assert.equal(L.kwFormat([])(0), "0");
  assert.equal(L.share(1, 1000), "< 1 %"); assert.equal(L.share(0, 0), "–"); assert.equal(L.share(0, 5), "0 %");
});

test("nothing to reuse is said in one sentence: only heating, only cooling, at the limit; and a plant that beats the limit", () => {
  const only = solved(JSON.parse(readFileSync(new URL("../examples/heater-flash.chepta.json", import.meta.url), "utf8"))), t = answer(only);
  assert.deepEqual(L.headline(t), ["No heat to reuse", "The plant only needs heating; it has no stream to cool that could give heat."]); assert.deepEqual(L.placeRows(t, only.blocks).rows, []); assert.equal(L.answerRows(t)[1][4], "–");
  const wide = answer(column, { dTmin_K: 1000 }); assert.match(L.headline(wide)[1], /at the limit for 1000 K/);
  // an exchanger with 10 K at its cold end, asked for with 60 K
  const fs = copy(project.flowsheet), at = id => fs.blocks.find(b => b.id === id);
  const beyond = { ...wide, current: { ...wide.current, excess_hot_kW: -50, excess_cold_kW: -50 }, matches: [{ id: "X1", dT_min_K: 10 }] };
  assert.ok(at("E1")); assert.match(L.headline(beyond).join(" "), /already reuses more.*X1 works with 10 K/); assert.equal(L.answerRows(beyond)[0][3], "none");
});

test("a box for each stream: a column's parts one by one, and back to nothing saved", () => {
  const t = answer(column), s = L.toggled(null, t.streams, "T1:condenser", false); assert.deepEqual(s, { exclude: ["T1:condenser"] });
  const less = answer(column, s), rows = L.streamRows(less.streams, column.blocks); assert.deepEqual(rows.filter(r => !r.on).map(r => [r.name, r.reason]), [["T1 condenser", "left out by you"]]);
  assert.match(L.notCounted(less.streams, column.blocks), /^Not counted: T1 condenser \(2,517 kW, left out by you\)\.$/); assert.equal(L.notCounted(t.streams, column.blocks), null);
  assert.equal(L.toggled(s, less.streams, "T1:condenser", true), null); assert.deepEqual(L.toggled(null, t.streams, "E1:cold", false), { exclude: ["E1"] });
  // a column named as a whole: ticking one part leaves the other out
  const whole = answer(column, { exclude: ["T1"] }); assert.deepEqual(L.toggled({ exclude: ["T1"] }, whole.streams, "T1:reboiler", true), { exclude: ["T1:condenser"] });
  // the other settings stay
  assert.deepEqual(L.toggled({ dTmin_K: 20 }, t.streams, "E2:hot", false), { dTmin_K: 20, exclude: ["E2"] });
});

test("a stream that is out because its partner is out brings the partner back; a reactor is taken in and out again", () => {
  const linked = solved(LINKED), s = L.toggled(null, answer(linked).streams, "E1:hot", false), t = answer(linked, s), rows = L.streamRows(t.streams, linked.blocks);
  assert.match(rows.find(r => r.id === "E2:cold").reason, /gives or takes heat from E1 cooler, which is left out/); assert.equal(rows.find(r => r.id === "E3:cold").name, "Last heater"); assert.equal(L.toggled(s, t.streams, "E2:cold", true), null);
  const plant = solved(REACTOR), out = answer(plant), row = L.streamRows(out.streams, plant.blocks).find(r => r.id === "R1:hot"); assert.equal(row.on, false); assert.match(row.reason, /heat comes from the reaction/); assert.ok(!row.fixed);
  const taken = L.toggled(null, out.streams, "R1:hot", true); assert.deepEqual(taken, { include: ["R1"] });
  const t2 = answer(plant, taken); assert.ok(L.reuse(t2).kW > 0); assert.equal(L.toggled(taken, t2.streams, "R1:hot", false), null);
  // left out by name, a reactor needs both steps at once
  assert.deepEqual(L.toggled({ exclude: ["R1"] }, answer(plant, { exclude: ["R1"] }).streams, "R1:hot", true), { include: ["R1"] });
});

test("every stream left out: the error still names the streams, so that they can come back", () => {
  assert.throws(() => answer(column, { exclude: ["E1", "E2", "E3", "T1"] }), e => e.details.reason === "NO_STREAMS" && e.details.streams.length === 5 && L.streamRows(e.details.streams, column.blocks).every(r => !r.on && !r.fixed));
  assert.match(L.errorWords({ message: "Heat targets: exclude: E9 is not a block of the flowsheet." }).text, /^The settings of this page name E9, which is not in the flowsheet/);
  assert.deepEqual(L.errorWords({ message: "Heat targets: R1 is not at one temperature (1 to 2), so its heat has no place on the curves yet: leave it out.", details: { where: [{ block: "R1" }] } }), { text: "R1 is not at one temperature (1 to 2), so its heat has no place on the curves yet.", block: "R1" });
});

test("no answer without a solution that is current", () => {
  assert.equal(L.notYet({ stale: true })[2], "solve"); assert.match(L.notYet({ pending: true })[0], /being solved/); assert.match(L.notYet({ error: "x" })[0], /not solved/); assert.match(L.notYet({ status: { message: "E1 needs a temperature." } })[1], /E1 needs a temperature/); assert.ok(L.notYet(null)); assert.equal(L.notYet({ result: {} }), null);
});

test("the value under the pointer lies on the curve", () => {
  const c = [[0, 10], [100, 20], [100, 30], [200, 30]]; assert.deepEqual(L.curveAt(c, 50), [15]); assert.deepEqual(L.curveAt(c, 100), [20, 30]); assert.deepEqual(L.curveAt(c, 150), [30]); assert.deepEqual(L.curveAt(c, 300), []);
});

test("the settings: checked, only what differs is kept, and a wrong one is refused with a code", () => {
  assert.equal(checkHeatSettings(null), null); assert.equal(checkHeatSettings({ dTmin_K: 10, exclude: [], include: [] }), null); assert.deepEqual(checkHeatSettings({ dTmin_K: 5, exclude: ["E1", "E1"] }), { dTmin_K: 5, exclude: ["E1"] });
  for (const [v, re] of [[[], /must be an object/], [{ dT: 5 }, /unknown key "dT"/], [{ dTmin_K: -1 }, /0 or more/], [{ dTmin_K: "5" }, /0 or more/], [{ exclude: "E1" }, /list of block ids/], [{ include: [3] }, /list of block ids/], [{ exclude: ["E1"], include: ["E1"] }, /choose one/]]) assert.throws(() => checkHeatSettings(v), bad(re), JSON.stringify(v));
  assert.ok(!("heatIntegration" in normalizeFlowsheet({ ...project.flowsheet, heatIntegration: { dTmin_K: 10 } })));
});

test("the project: format 15 only with own settings, a round trip, an older format is refused, and a file without them is as before", () => {
  const plain = projectOf(stateFromProject(project)); assert.ok(plain.fugacity_project < 15); assert.ok(!("heatIntegration" in plain.flowsheet));
  const heat = { dTmin_K: 20, exclude: ["T1:condenser"] }, saved = projectOf(stateFromProject(withHeat(heat))); assert.equal(saved.fugacity_project, 15); assert.deepEqual(saved.flowsheet.heatIntegration, heat); assert.ok(!("cost" in saved));
  assert.throws(() => readProject({ ...withHeat(heat), fugacity_project: 14 }), /Energy page .* need format 15 \(this file says format 14\)/); assert.throws(() => stateFromProject(withHeat({ colour: 1 })), /unknown key "colour"/);
  const s = JSON.parse(readFileSync(new URL("../docs/schema/project-15.json", import.meta.url), "utf8")).$defs.flowsheet.properties.heatIntegration; assert.deepEqual(Object.keys(s.properties), ["dTmin_K", "exclude", "include", "utilities", "network"]);
});

test("the settings start no new solution, and those of a deleted block go with it", () => {
  const a = stateFromProject(project), b = applyPatch(a, { flowsheet: L.withSettings(a.flowsheet, { dTmin_K: 20, exclude: ["E3", "T1:condenser"] }) });
  assert.equal(flowsheetKey(a), flowsheetKey(b)); assert.ok(!("heatIntegration" in calculatedFlowsheet(b)));
  assert.deepEqual(applyPatch(b, { flowsheet: deleteBlock(b.flowsheet, "E3") }).flowsheet.heatIntegration, { dTmin_K: 20, exclude: ["T1:condenser"] }); assert.deepEqual(applyPatch(b, { flowsheet: deleteBlock(b.flowsheet, "T1") }).flowsheet.heatIntegration, { dTmin_K: 20, exclude: ["E3"] });
  // a name that was never a block is not forgotten in silence: the targets refuse it
  const odd = { ...project.flowsheet, heatIntegration: { exclude: ["E9"] } }; assert.equal(forgetGoneBlocks(project.flowsheet, odd), odd); assert.throws(() => utilityTargets(runFlowsheet(odd)), bad(/saved in the project\): E9 is not a block/));
});

test("saved settings are used when none are given: from code, in the request, on the command line; what is given goes first", () => {
  const doc = withHeat({ dTmin_K: 20, exclude: ["E2"] }), r = runFlowsheet(doc), t = utilityTargets(r), asked = utilityTargets(runFlowsheet(project), { dTmin_K: 20, exclude: ["E2"] });
  assert.equal(t.dTmin_K, 20); assert.equal(t.hot_utility_kW, asked.hot_utility_kW); assert.match(t.notes[0], /^Settings saved in the project were used: 20 K as the smallest temperature difference; E2 left out\.$/); assert.ok(!asked.notes.some(n => /saved in the project/.test(n)));
  assert.equal(utilityTargets(r, { dTmin_K: 10, exclude: [] }).hot_utility_kW, utilityTargets(runFlowsheet(project)).hot_utility_kW);
  assert.ok(utilityTargets(r, { include: ["E2"] }).streams.every(s => s.included), "given to take in goes before saved to leave out");
  const q = run({ capability: "heat_targets", input: { project: doc } }); assert.equal(q.outcome, "ok", q.error?.message); assert.equal(q.value.hot_utility_kW, t.hot_utility_kW); assert.equal(run({ capability: "heat_targets", input: { flowsheet: doc.flowsheet, dTmin_K: 5 } }).value.dTmin_K, 5);
  const f = join(mkdtempSync(join(tmpdir(), "chepta-heat-")), "p.chepta.json"); writeFileSync(f, JSON.stringify(doc));
  const cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("../bin/chepta.mjs", import.meta.url)), "heat", f, ...a], { encoding: "utf8" }), text = cli(); assert.equal(text.status, 0, text.stderr); assert.equal(text.stdout, heatTargetsText(t));
  assert.match(cli("--dt-min", "10", "--leave-out", "").stdout, /^This plant uses 3144 kW of heating; 2599 kW/);
});

test("one stream of a block by its name: the more exact name counts, a wrong part is refused, a cut section forgets the settings", () => {
  const r = runFlowsheet(project), t = utilityTargets(r, { exclude: ["T1"], include: ["T1:reboiler"] }), of = id => t.streams.find(s => s.id === id);
  assert.equal(of("T1:condenser").left_out, "user"); assert.equal(of("T1:reboiler").left_out, null); assert.throws(() => utilityTargets(r, { exclude: ["T1:condensor"] }), bad(/T1:condensor is not a block/));
  const doc = withHeat({ exclude: ["E3"] }), request = { capability: "solve_flowsheet", input: { flowsheet: doc.flowsheet } };
  const cut = buildSection(request, { result: run(request), blocks: ["E1"] }); assert.ok(!("heatIntegration" in cut.request.input.flowsheet));
});
