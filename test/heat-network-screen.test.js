// "Try heat exchangers" on the Energy page without its page (src/ui/heat-network-logic.js; proposal 0031, step A6; decision 2026-12-30-02), the largest duty that
// works at a place (networkStudy in src/flowsheet/heat-network.js), and the design saved in the project: round trip, older formats, deleted and new blocks, the
// requests and the command line. The page itself is checked in a browser: scripts/check-heat-network-screen.mjs.
// Method (docs/METHOD_SELECTION.md): the example project as it is (benzene + toluene, PR); the four streams of the NPTEL lecture have constant heat capacities.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as L from "../src/ui/heat-network-logic.js";
import { evaluateNetwork, networkStudy, runFlowsheet, utilityTargets } from "../src/index.js";
import { checkHeatSettings, forgetGoneBlocks } from "../src/flowsheet/heat-settings.js";
import { run } from "../src/api/dispatcher.js";
import { applyPatch } from "../src/ui/app-logic.js";
import { deleteBlock } from "../src/ui/flowsheet-logic.js";
import { flowsheetKey } from "../src/ui/flowsheet-view.js";
import { projectOf, readProject, stateFromProject } from "../src/ui/project.js";
import { toggled, withSettings } from "../src/ui/energy-logic.js";

const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8")), copy = v => JSON.parse(JSON.stringify(v));
const project = read("examples/heat-targets-benzene-toluene.chepta.json"), TWO = read("examples/heat-network-benzene-toluene.json"), t = utilityTargets(runFlowsheet(project)), study = networkStudy(t), K = 273.15;
const blocks = new Map(project.flowsheet.blocks.map(b => [b.id, b])), say = x => L.inWords(x, t.streams, blocks), at = network => study.evaluate(network, { on_problem: "unplaced" });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`), bad = re => e => e.code === "BAD_INPUT" && re.test(e.message);
const st = (id, kind, CP_kW_K, a, b) => ({ id, kind, CP_kW_K, T_supply_K: a + K, T_target_K: b + K });
/** NPTEL, Process Integration, module 5, lecture 28, Table 5.3 (the source: test/heat-network.test.js), and its printed design with two split streams. */
const nptel = { dTmin_K: 10, streams: [st("1", "hot", 3, 200, 65), st("2", "hot", 6, 90, 30), st("3", "cold", 3.5, 30, 142), st("4", "cold", 4, 25, 130)] };
const nptelDesign = { splits: [{ id: "A", stream: "2", branches: [4 / 6, 2 / 6] }, { id: "B", stream: "3", branches: [1.5 / 3.5, 2 / 3.5] }], exchangers: [
  { id: "X2", hot: "1", cold: "4", duty_kW: 113, cold_after: "Y2" }, { id: "X1", hot: "1", cold: "3", duty_kW: 217, hot_after: "X2", cold_after: "B" }, { id: "H", cold: "4", utility: "hot", cold_after: "X2" },
  { id: "Y1", hot: "1", cold: "3", duty_kW: 75, hot_after: "X1", cold_after: "B.1" }, { id: "Y2", hot: "2", cold: "4", duty_kW: 220, hot_after: "A.1" },
  { id: "Y3", hot: "2", cold: "3", duty_kW: 100, hot_after: "A.2", cold_after: "B.2" }, { id: "C", hot: "2", utility: "cold", hot_after: "A" }] };
const withHeat = (heatIntegration, format = 15) => ({ ...copy(project), fugacity_project: format, flowsheet: { ...copy(project.flowsheet), heatIntegration } });

test("the largest duty that works: by hand on straight streams, and never at the cost of another exchanger", () => {
  // hot 2 kW/K 200 to 100 °C, cold 4 kW/K 80 to 130 °C, 10 K: the cold end lets the hot stream go down to 90 °C, so all 200 kW go
  const two = networkStudy({ dTmin_K: 10, streams: [st("h", "hot", 2, 200, 100), st("c", "cold", 4, 80, 130)] }), one = q => ({ exchangers: [{ id: "X1", hot: "h", cold: "c", duty_kW: q }] });
  assert.deepEqual(two.largestDuty(one(5), "X1"), { duty_kW: 200, limit: { reason: "STREAM", stream: "h" } });
  // hot 4 kW/K 120 to 60 °C against cold 2 kW/K 20 to 150 °C: they meet at the hot end, 110 °C, after 180 kW
  const end = networkStudy({ dTmin_K: 10, streams: [st("h", "hot", 4, 120, 60), st("c", "cold", 2, 20, 150)] }).largestDuty(one(5), "X1"); near(end.duty_kW, 180, 1e-6, "hot end"); assert.equal(end.limit.reason, "DIFFERENCE"); assert.equal(end.limit.exchanger, "X1");
  // the same as largest_duty_kW where nothing stands behind it; less where another exchanger needs the heat
  for (const x of evaluateNetwork(t, TWO).exchangers) assert.ok(study.largestDuty(TWO, x.id).duty_kW <= x.largest_duty_kW + 1e-6);
  const own = study.largestDuty({ exchangers: [TWO.exchangers[0]] }, "X1"), d = evaluateNetwork(t, { exchangers: [{ ...TWO.exchangers[0], duty_kW: own.duty_kW }] }); near(d.exchangers[0].dT_min_K, 10, 1e-4, "at the largest duty the closest difference is the chosen one"); near(own.duty_kW, d.exchangers[0].largest_duty_kW, 1e-4, "largest");
  const full = networkStudy({ dTmin_K: 10, streams: [st("h", "hot", 2, 200, 100), st("g", "hot", 2, 200, 100), st("c", "cold", 4, 80, 130)] }), taken = { exchangers: [{ id: "X1", hot: "h", cold: "c", duty_kW: 200, cold_after: "X2" }, { id: "X2", hot: "g", cold: "c", duty_kW: 5 }] };
  const none = full.largestDuty(taken, "X2"); assert.equal(none.duty_kW, 0); assert.equal(none.limit.exchanger, "X1"); assert.equal(L.limitWords(none, "X2", 10, x => x, String), "No heat is left at this place: X1 uses it.");
  assert.throws(() => study.largestDuty(TWO, "X9"), bad(/no exchanger X9/));
});

test("the two exchangers of the example, placed as a person does: 3,144 to 2,600 kW, and the tables show the engine's numbers", () => {
  let network = L.startOf(null, t), d = at(network); assert.deepEqual(network, { exchangers: [] });
  for (const [hot, cold, kW] of [["T1:condenser", "E1:cold", 400], ["E3:hot", "E1:cold", 144]]) { const id = L.freeId(network, blocks), form = { hot, cold }; Object.assign(form, L.bestPlaces(study, d, network, form, id)); const r = L.tried(study, network, d, L.asked(form, id, kW), say); assert.ok(!r.refused, r.refused); ({ network, d } = r); }
  assert.deepEqual(network, TWO); assert.deepEqual(L.designRows(d), [["Heating", "3,144", "2,600", "2,599", "544"], ["Cooling", "3,071", "2,527", "2,526", "544"]]); near(d.saved.hot_utility_kW, d.today.hot_utility_kW - d.remaining.hot_utility_kW, 1e-9, "saved");
  assert.deepEqual(L.exchangerRows(d, t.streams, blocks).map(r => [r.id, r.from, r.to, r.near]), [["X1", "T1 condenser", "E1 heater", false], ["X2", "E3 cooler", "E1 heater", false]]);
  const why = L.reuseRows(d, t.streams, blocks); near(why.rows.reduce((a, r) => a + r.kW, 0), why.total, 1e-3, "the rows add up"); near(why.total, d.remaining.hot_utility_kW - d.targets.hot_utility_kW, 1e-9, "total");
  assert.match(L.unitWords(d), /^2 exchangers, 2 heaters, 3 coolers: together 7\./);
  const seen = JSON.stringify([L.designRows(d), L.exchangerRows(d, t.streams, blocks).map(r => [r.from, r.to]), why.rows.map(r => r.what), L.designNotes(d, t.streams, blocks)]); assert.doesNotMatch(seen, /pinch|dTmin|:hot|:cold|_K/i, "everyday words");
  const x = L.designTables(d, { network, streams: t.streams, blocks, title: "Test", T: v => v - K, unit: "°C" }); assert.deepEqual(x.tables.map(q => q.name).slice(0, 3), ["Heating and cooling", "Exchangers", "Still heated or cooled"]); for (const q of x.tables) for (const r of q.rows) assert.equal(r.length, q.columns.length); near(x.tables[1].rows[0][4], 86.2, 0.05, "in the unit of the screen");
});

test("a refusal says why and what would work, and the design before stays", () => {
  const d = at(TWO), before = copy(TWO), much = L.tried(study, TWO, d, L.asked({ hot: "E3:hot", cold: "E1:cold", cold_after: "X1" }, "X2", 900), say);
  assert.match(much.refused, /^It moves 900 kW, and E\d (cooler|heater) has only [\d.]+ kW left at this place\. The largest that works here: 1\d\d\.\d kW\.$/); assert.deepEqual(TWO, before);
  // X1 larger: X2 behind it finds nothing left
  assert.match(L.tried(study, TWO, d, L.asked({ hot: "T1:condenser", cold: "E1:cold" }, "X1", 500), say).refused, /X\d would not work any more: |The largest that works here/);
  assert.match(L.tried(study, { exchangers: [] }, at({ exchangers: [] }), L.asked({ hot: "E2:hot", cold: "T1:reboiler" }, "X1", 50), say).refused, /temperatures cross.*No other heat works at this place/);
});

test("add in between, move and take out: what stands after an exchanger follows, on both streams and around a split", () => {
  const net = { exchangers: [{ id: "A", hot: "h", cold: "c" }, { id: "B", hot: "h", cold: "k", hot_after: "A" }], splits: [{ id: "S", stream: "h", branches: [0.5, 0.5], after: "B" }] };
  const mid = L.withExchanger(net, { id: "N", hot: "h", cold: "c", hot_after: "A", cold_after: null }); assert.equal(mid.exchangers.find(x => x.id === "B").hot_after, "N"); assert.equal(mid.exchangers.find(x => x.id === "A").cold_after, "N"); assert.equal(mid.splits[0].after, "B");
  assert.deepEqual(L.without(mid, "N"), net); assert.equal(L.without(net, "B").splits[0].after, "A"); assert.equal(L.without(net, "Z"), net);
  const same = L.withExchanger(TWO, { ...TWO.exchangers[0], duty_kW: 300 }); assert.deepEqual(same.exchangers.map(x => [x.id, x.cold_after, x.duty_kW]), [["X1", undefined, 300], ["X2", "X1", 144]], "a changed duty keeps the place and the row");
  assert.deepEqual(L.placesOn(at(TWO), TWO, "E1:cold", "X2").map(p => p.after), [null, "X1"]); assert.deepEqual(L.placesOn(at(TWO), TWO, "E1:cold").map(p => p.after), [null, "X1", "X2"]);
  const n = evaluateNetwork(nptel, nptelDesign); assert.deepEqual(L.placesOn(n, nptelDesign, "3", "Y1"), [], "on a branch the place stays"); assert.deepEqual(L.placesOn(n, nptelDesign, "2").map(p => p.after), [null, "A"], "nothing after a cooler that takes the rest");
});

/** What must hold for every drawing: the order along each stream, one place for each circle, all inside. */
function drawable(d, g) {
  const spot = new Set(), xOf = (id, kind) => g.nodes.find(n => n.id === id)[kind].x;
  for (const n of g.nodes) for (const k of ["hot", "cold"]) if (n[k]) { const key = `${n[k].x} ${n[k].y}`; assert.ok(!spot.has(key), `two exchangers at ${key}`); spot.add(key); assert.ok(n[k].x > 0 && n[k].x < g.W && n[k].y < g.H); }
  for (const s of d.streams) { const xs = s.order.filter(o => d.exchangers.some(x => x.id === o)).map(o => xOf(o, s.kind)); for (let i = 1; i < xs.length; i++) assert.ok(s.kind === "hot" ? xs[i] > xs[i - 1] : xs[i] < xs[i - 1], `${s.id}: ${xs}`); }
  // an upright exchanger passes through no circle of another
  for (const n of g.nodes.filter(q => q.hot && q.cold && q.hot.x === q.cold.x)) for (const o of g.nodes) for (const k of ["hot", "cold"]) if (o !== n && o[k]) assert.ok(o[k].x !== n.hot.x || o[k].y < n.hot.y || o[k].y > n.cold.y, `${n.id} over ${o.id}`);
  // no two temperatures at one place
  for (const [i, a] of g.temps.entries()) for (const b of g.temps.slice(i + 1)) assert.ok(a.y !== b.y || Math.abs(a.x - b.x) > 36 || a.T_K == null || b.T_K == null, `temperatures at ${a.x} and ${b.x}`);
}
test("the grid: the printed four-stream design with two split streams, and eighty random designs, in order and without anything on top of each other", () => {
  const d = evaluateNetwork(nptel, nptelDesign), g = L.gridLayout(d); drawable(d, g);
  assert.equal(g.lines.filter(l => !l.main).length, 2); assert.deepEqual(g.shares.map(s => +s.share.toFixed(2)).sort(), [0.33, 0.43, 0.57, 0.67]); assert.equal(g.nodes.length, 7); assert.deepEqual(g.ends, [], "its heater and cooler are its own");
  const X1 = g.nodes.find(n => n.id === "X1"); assert.equal(X1.hot.x, X1.cold.x); assert.ok(X1.hot.x < g.scarce.x0 && g.nodes.find(n => n.id === "Y2").hot.x > g.scarce.x1, "hot part left, cold part right of the line");
  // the four temperatures of X1 stand beside it
  const beside = T => g.temps.some(q => Math.abs(q.T_K - T) < 1e-9); const x = d.exchangers.find(q => q.id === "X1"); for (const T of [x.hot.T_in_K, x.hot.T_out_K, x.cold.T_in_K, x.cold.T_out_K]) assert.ok(beside(T), String(T));
  let drawn = 0;
  for (const c of read("validation/fixtures/heat-network.json").random) { const e = evaluateNetwork(c, c.network, { on_problem: "unplaced" }); drawable(e, L.gridLayout(e)); drawn++; }
  assert.equal(drawn, 80);
  // X1 first on both streams, X2 after it on both: opposite orders on the grid, so one is drawn slanted
  const S = { dTmin_K: 1, streams: [st("h", "hot", 1, 200, 100), st("c", "cold", 1, 20, 120)] }, o = evaluateNetwork(S, { exchangers: [{ id: "X1", hot: "h", cold: "c", duty_kW: 20 }, { id: "X2", hot: "h", cold: "c", duty_kW: 20, hot_after: "X1", cold_after: "X1" }] }), q = L.gridLayout(o); drawable(o, q); assert.ok(q.nodes.some(n => n.hot.x !== n.cold.x));
});

test("saved in the project: format 15, a round trip, no new solution; an older format is refused and older files are as before", () => {
  const s = stateFromProject(project), b = applyPatch(s, { flowsheet: withSettings(s.flowsheet, L.withNetwork(null, TWO, t)) }), saved = projectOf(b); assert.equal(saved.fugacity_project, 15); assert.deepEqual(saved.flowsheet.heatIntegration, { network: TWO }); assert.equal(flowsheetKey(s), flowsheetKey(b));
  assert.deepEqual(stateFromProject(copy(saved)).flowsheet.heatIntegration.network, TWO); assert.throws(() => readProject(withHeat({ network: TWO }, 14)), /need format 15/);
  const plain = projectOf(stateFromProject(project)); assert.ok(plain.fugacity_project < 15 && !("heatIntegration" in plain.flowsheet)); assert.deepEqual(projectOf(stateFromProject(withHeat({ dTmin_K: 20 }))).flowsheet.heatIntegration, { dTmin_K: 20 });
  // the boxes and the difference keep the design; without exchangers nothing is saved where the flowsheet has none
  assert.deepEqual(toggled({ network: TWO }, t.streams, "E2:hot", false), { exclude: ["E2"], network: TWO }); assert.equal(L.withNetwork({ network: TWO }, { exchangers: [] }, t), null); assert.deepEqual(L.withNetwork(null, { exchangers: [] }, { matches: [{}] }), { network: { exchangers: [] } }); assert.deepEqual(L.withNetwork({ dTmin_K: 5, network: TWO }, null, t), { dTmin_K: 5 });
  for (const [network, re] of [[{}, /give the design as/], [{ exchangers: [{ id: "X1", colour: 1 }] }, /X1: unknown key "colour"/], [{ exchangers: [{ id: "X1", duty_kW: "400" }] }, /duty_kW must be a number/], [{ exchangers: [], dTmin_K: 5 }, /stands beside it/], [{ exchangers: [{ id: "X1" }, { id: "X1" }] }, /used twice/]]) assert.throws(() => checkHeatSettings({ network }), bad(re));
  const p = read("docs/schema/project-15.json").$defs.flowsheet.properties.heatIntegration.properties.network.properties; assert.ok(["id", "hot", "cold", "utility", "duty_kW", "T_hot_out_K", "T_cold_out_K", "hot_after", "cold_after", "U"].every(k => k in p.exchangers.items.properties)); assert.deepEqual(checkHeatSettings({ network: nptelDesign }).network.splits, nptelDesign.splits);
});

test("a changed flowsheet: a deleted block leaves its exchanger without a place, with the reason, and a new block of the same name does not take it over", () => {
  const s = stateFromProject(withHeat({ exclude: ["E3"], network: TWO })), gone = applyPatch(s, { flowsheet: deleteBlock(s.flowsheet, "E3") }).flowsheet; assert.deepEqual(gone.heatIntegration, { network: { exchangers: [TWO.exchangers[0], { ...TWO.exchangers[1], hot: "E3 (deleted):hot" }] } });
  assert.deepEqual(forgetGoneBlocks(gone, { ...gone, blocks: [...gone.blocks, { id: "E3", type: "heater", spec: {} }] }).heatIntegration, gone.heatIntegration);
  const net = gone.heatIntegration.network, d = at(net); assert.deepEqual(d.exchangers.map(x => x.id), ["X1"]); assert.deepEqual(L.unplacedRows(d, net, t.streams, blocks), [{ id: "X2", why: "E3 was deleted from the flowsheet.", split: false, utility: false }]);
  // X1 loses its stream: X2 stands after it on the cold stream and goes too, each with its reason
  const less = utilityTargets(runFlowsheet(project), { exclude: ["T1:condenser"] }), l = networkStudy(less).evaluate(TWO, { on_problem: "unplaced" }), why = L.unplacedRows(l, TWO, less.streams, blocks); assert.deepEqual(why.map(u => u.id), ["X1", "X2"]); assert.match(why[0].why, /^The stream T1 condenser is not counted \(left out by you\)/); assert.match(why[1].why, /stands after X1/); assert.equal(l.remaining.hot_utility_kW, less.current.hot_kW);
  // a heater that is a cooler now
  const other = { exchangers: [{ id: "X1", hot: "T1:condenser", cold: "E2:cold", duty_kW: 5 }] }; assert.match(L.unplacedRows(at(other), other, t.streams, blocks)[0].why, /no stream E2:cold to heat or cool any more/);
});

test("the requests and the command line read the saved design; what is given goes first, and today's exchangers can still be asked for", () => {
  const doc = withHeat({ network: TWO }), r = run({ capability: "heat_network", input: { project: doc } }); assert.equal(r.outcome, "ok", r.error?.message); near(r.value.remaining.hot_utility_kW, 2600, 0.5, "heating"); assert.match(r.value.notes[0], /design saved in the project was used/);
  assert.equal(run({ capability: "heat_network", input: { project: doc, network: "today" } }).value.units.exchangers, 0); assert.equal(run({ capability: "heat_network", input: { project: doc, network: { exchangers: [TWO.exchangers[0]] } } }).value.units.exchangers, 1); assert.equal(run({ capability: "heat_network", input: { project: doc, network: "tomorrow" } }).outcome, "invalid_input");
  const v = run({ capability: "heat_targets", input: { project: doc } }).value; assert.equal(v.saved_design.exchangers, 2); near(v.saved_design.hot_utility_kW, 2600, 0.5, "targets"); assert.match(v.notes.at(-1), /A design of 2 exchangers is saved in the project: with it 2600 kW of heating and 2527 kW of cooling are left/); assert.ok(!("saved_design" in run({ capability: "heat_targets", input: { project } }).value));
  const broken = withHeat({ network: { exchangers: [{ ...TWO.exchangers[0], hot: "E9:hot" }] } }), b = run({ capability: "heat_network", input: { project: broken } }); assert.equal(b.outcome, "ok"); assert.equal(b.value.unplaced[0].id, "X1"); assert.equal(run({ capability: "heat_network", input: { project: broken, on_problem: "refuse" } }).outcome, "invalid_input");
  const f = join(mkdtempSync(join(tmpdir(), "chepta-net-")), "p.chepta.json"), cli = (p, ...a) => { writeFileSync(f, JSON.stringify(p)); return spawnSync(process.execPath, [fileURLToPath(new URL("../bin/chepta.mjs", import.meta.url)), "heat", f, ...a], { encoding: "utf8" }); };
  const c = cli(doc, "--network", "saved"); assert.equal(c.status, 0, c.stderr); assert.match(c.stdout, /heating +3144 +2600 +2599/); assert.match(cli(doc).stdout, /A design of 2 exchangers is saved/); assert.match(cli(doc, "--network", "today").stdout, /heating +3144 +3144/); assert.notEqual(cli(project, "--network", "saved").status, 0);
});
