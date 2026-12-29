// The Cost tab of the flowsheet without its page (src/ui/cost-logic.js; decision 2026-12-27-01): changes to the project's cost section and the steps back,
// the engine's words without field names, the files, the project round trip, and the person's price file that must not leak. Prices typed in here are invented.
// The page itself is checked in a browser: scripts/check-cost-screen.mjs.
// Method (docs/METHOD_SELECTION.md): the example projects as they are.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as L from "../src/ui/cost-logic.js";
import { notSolved } from "../src/ui/cost-view.js";
import { flowsheetRun } from "../src/flowsheet/document.js";
import { costFlowsheet } from "../src/cost/cost.js";
import { readOwnPrices } from "../src/cost/own-prices.js";
import { ITEM_KINDS } from "../src/cost/items.js";
import { MACHINE_KINDS } from "../src/cost/machine.js";
import { applyPatch } from "../src/ui/app-logic.js";
import { projectOf, projectText, stateFromProject } from "../src/ui/project.js";
import { tabsOf, tabLabel, tabOf } from "../src/ui/canvas-tabs.js";
import { xlsx } from "../src/ui/xlsx.js";

const root = new URL("../examples/", import.meta.url), solved = new Map();
const at = f => solved.get(f) ?? (solved.set(f, (() => { const p = JSON.parse(readFileSync(new URL(`${f}.chepta.json`, root), "utf8")); return { project: p, flowsheet: p.flowsheet, userData: p.user_data ?? null, result: flowsheetRun(p).result }; })()), solved.get(f));
const cost = (f, section = null, file = null) => L.estimate({ ...at(f), cost: section, file });
const machine = (c, id) => c.machines.find(m => m.id === id);

test("the tab: after Design specs, in the flowsheet only", () => {
  assert.equal(tabLabel("cost", "flowsheet"), "Cost");
  assert.deepEqual(tabsOf("flowsheet").map(t => t.id).slice(2, 4), ["design", "cost"]);
  assert.equal(tabOf("cost", "flash"), "plot");
});

test("no price without a solution that is current", () => {
  assert.match(notSolved({ stale: true, result: null })[0], /has changed since/);
  assert.equal(notSolved({ stale: true, result: null })[2], true, "with a Solve button");
  assert.match(notSolved({ pending: true })[0], /being solved/);
  assert.match(notSolved({ error: "x", result: null })[0], /not solved/);
  assert.match(notSolved({ result: null, status: { message: "E1 needs a temperature." } })[1], /E1 needs a temperature/);
  assert.ok(notSolved(null));
  assert.equal(notSolved({ result: {} }), null);
});

test("every number is the engine's: the same answer as costFlowsheet", () => {
  const { project, result } = at("heater-flash");
  assert.deepEqual(cost("heater-flash"), costFlowsheet(project, result));
});

test("a change of one machine, taken back field by field and all at once", () => {
  let c = L.setMachine(null, "E1", { size: { area_m2: 30 }, material: "stainless" });
  assert.deepEqual(c, { machines: { E1: { size: { area_m2: 30 }, material: "stainless" } } });
  assert.equal(machine(cost("heater-flash", c), "E1").size.area_m2, 30);
  c = L.setMachine(c, "E1", { size: { area_m2: null } });
  assert.deepEqual(c, { machines: { E1: { material: "stainless" } } });
  assert.equal(L.isChanged(c, "E1"), true);
  assert.equal(L.resetMachine(c, "E1"), null, "nothing left: no section, so the project keeps its old format");
  // the price file's note for the machine goes with a reset
  assert.equal(L.resetMachine(L.useFile(c, ["E1"], true), "E1"), null);
  // another kind keeps the sizes it knows, and drops a material it cannot have
  const k = L.setMachine({ machines: { E1: { size: { area_m2: 30 }, material: "carbon steel, stainless tubes" } } }, "E1", { kind: "fired heater" });
  assert.deepEqual(k, { machines: { E1: { kind: "fired heater" } } });
  assert.equal(machine(cost("heater-flash", k), "E1").kind, "fired heater");
  // a wrong value is the engine's refusal, not a silent change
  assert.throws(() => cost("heater-flash", L.setMachine(null, "E1", { size: { area_m2: -1 } })), e => e.code === "BAD_INPUT" && L.plainText(e.message).includes("area (m²) must be above 0"));
});

test("proposed materials are confirmed in one press; the prices stay", () => {
  const before = cost("evaporator-citric-acid"), c = L.confirmMaterials(null, before.machines), after = cost("evaporator-citric-acid", c);
  assert.equal(before.machines.filter(m => m.material_assumed).length, 6);
  assert.equal(after.machines.filter(m => m.material_assumed).length, 0);
  assert.equal(after.total.price, before.total.price);
});

test("one step back and forward", () => {
  const ui = {}, state = { cost: null };
  const set = (patch, { history = null } = {}) => { const was = state.cost; state.cost = patch.cost; L.recordCost(ui, was, state.cost, history); };
  const a = L.setMachine(null, "E1", { spare: 1 }), b = L.setSetting(a, "site", "new");
  set({ cost: a }); set({ cost: b });
  L.stepCost(state, set, ui, "undo"); assert.deepEqual(state.cost, a);
  L.stepCost(state, set, ui, "undo"); assert.equal(state.cost, null);
  assert.equal(L.stepCost(state, set, ui, "undo"), false);
  L.stepCost(state, set, ui, "redo"); L.stepCost(state, set, ui, "redo"); assert.deepEqual(state.cost, b);
});

test("the settings: a default is not written", () => {
  let c = L.setSetting(null, "site", "new"); c = L.setSetting(c, "phase", "solids"); c = L.setSetting(c, "pressure_margin_bar", 3, { assumption: true });
  assert.deepEqual(c, { site: "new", phase: "solids", assumptions: { pressure_margin_bar: 3 } });
  assert.equal(cost("heater-flash", c).site, "new");
  c = L.setSetting(c, "site", "existing"); c = L.setSetting(c, "phase", "fluids"); c = L.setSetting(c, "pressure_margin_bar", 1.7, { assumption: true });
  assert.equal(c, null);
});

test("Add equipment: every kind the engine knows is offered once, and its form makes an item the engine takes", () => {
  const kinds = L.ITEM_GROUPS.flatMap(([, l]) => l.map(([k]) => k));
  assert.deepEqual([...kinds].sort(), [...Object.keys(ITEM_KINDS), ...Object.keys(MACHINE_KINDS), L.VACUUM_PUMP].sort());
  const text = { gas: "steam", tubes: "plain" }, whole = { trays: 20 };
  for (const kind of kinds) {
    const F = L.itemForm(kind), size = Object.fromEntries(F.sizes.map(k => [k, text[k] ?? whole[k] ?? 5]));
    const item = L.itemOf({ id: "N-1", kind, size, material: F.material[0], pressure_bar: F.pressure ? 0 : null, price: F.price === "needed" ? { value: 9000, currency: "USD", year: 2025, basis: "purchased" } : null, note: kind === "other" ? "bagging line" : "" });
    const m = machine(cost("heater-flash", L.addItem(null, item)), "N-1");
    // a price, a limit that is named, or no rule for this kind: never a size that the form forgot to ask
    assert.ok(m.status === "priced" || m.status === "refused" || /no rule/.test(m.reason), `${kind}: ${m.reason}`);
    assert.deepEqual(F.sizes.filter(k => !L.SIZE_WORDS[k]), [], `${kind}: every field has a name`);
  }
  assert.equal(L.freeId("storage tank", ["TK-1", "E1"]), "TK-2");
  const c = L.addItem(null, L.itemOf({ id: "TK-1", kind: "storage tank", size: { volume_m3: 500 }, material: "carbon steel", pressure_bar: 0, number: 2 }));
  assert.equal(machine(cost("heater-flash", L.setItem(c, "TK-1", { size: { volume_m3: 300 } })), "TK-1").size.volume_m3, 300);
  assert.equal(L.removeItem(c, "TK-1"), null);
});

test("numbers as typed: a comma is a decimal mark, a thousands mark is refused", () => {
  assert.equal(L.typedNumber("2,5"), 2.5); assert.equal(L.typedNumber("0,125"), 0.125); assert.equal(L.typedNumber(""), null);
  assert.match(L.typedNumber("2,000").error, /Write 2000/); assert.match(L.typedNumber("20.000", { money: true }).error, /Write 20000/);
  assert.equal(L.typedNumber("1.500"), 1.5); assert.match(L.typedNumber("ten").error, /not a number/);
});

test("the design pressure: under vacuum a pressure of 0 is not written", () => {
  assert.deepEqual(L.pressureWords({ pressure_bar: 0, vacuum: true }), ["vacuum", null]);
  assert.deepEqual(L.pressureWords({ pressure_bar: 1.7, vacuum: true }), ["1.7", "vacuum"]);
  assert.deepEqual(L.pressureWords({ pressure_bar: 0, vacuum: false }), ["0", null]);
  assert.deepEqual(L.pressureWords({ pressure_bar: 0, vacuum: true, pressure_text: "vacuum" }), ["vacuum", null], "the engine's own words go first");
  assert.deepEqual(L.pressureWords({ pressure_bar: 2.69, vacuum: false, pressure_text: "2.69 bar" }), ["2.69", null]);
  assert.deepEqual(L.pressureWords({ pressure_bar: 3, vacuum: true, pressure_text: "3 bar in the shell, vacuum in the tubes" }), ["3 bar in the shell, vacuum in the tubes", null]);
});

test("the page shows no field names of the engine, in the eight examples and in its refusals", () => {
  const seen = [], add = (t, where) => seen.push([L.plainText(t), where]);
  const look = (c, f) => {
    for (const m of c.machines) { for (const t of [...m.assumptions, ...(m.remarks ?? []), ...(m.warnings ?? []), m.range_rests_on, m.includes]) if (t) add(t, `${f}, ${m.id}`); if (m.reason) { add(m.reason, `${f}, ${m.id}`); seen.push([L.giveWords(m.give), `${f}, ${m.id}, give`]); } }
    for (const t of L.remarksOf(c)) seen.push([t, f]);
  };
  for (const f of readdirSync(root).filter(x => x.endsWith(".chepta.json")).map(x => x.replace(".chepta.json", ""))) look(cost(f), f);
  look(cost("tpa-recrystallization", { machines: { D1: { size: { volume_m3: 9000 } }, D2: { kind: "storage tank", size: { volume_m3: 9 } }, D3: { kind: "tray column" }, CR1: { assume: { residence_s: 600, tank_fill: 0.7 } }, E1: { size: { area_m2: 30 }, assume: { U_W_m2K: 500 } }, PU1: { kind: "blower" } }, assumptions: { cooling_water_K: [290, 300] } }), "changed");
  assert.ok(seen.length > 100);
  for (const [t, where] of seen) assert.doesNotMatch(t.replace(/\S+\.(md|js|json|py)\S*/g, ""), /[a-z]_[a-zA-Z0-9]|\bsize\.|\bassume\./, `${where}: ${t}`);
});

test("the files: range, label, and what they are not", () => {
  const c = cost("tpa-recrystallization"), csv = L.costCsvFile(c), sheets = L.costSheets(c, { title: "Test plant", version: "0" });
  assert.match(csv, /An estimate, not an offer\./); assert.match(csv, /low_USD_2025/); assert.match(csv, /Equipment \(at least/);
  assert.deepEqual(sheets.map(s => s.name), ["Total", "Machines", "Beside the process", "Without a price"]);
  assert.match(csv, /Not in the plant cost: .*storage/); assert.match(csv, /proven kind/);
  const [note, head, ...rows] = sheets[1].rows, col = t => head.findIndex(h => h.v.startsWith(t));
  assert.equal(note[0], L.NOT_AN_OFFER); assert.equal(rows.length, c.machines.length);
  const row = rows.find(r => r[0] === "PU1"), m = machine(c, "PU1");
  assert.deepEqual([row[col("Price")], row[col("Low")], row[col("High")], row[col("Label")]], [Math.round(m.in_total.price), ...m.in_total.range.map(Math.round), "rough"]);
  assert.ok(xlsx(sheets).length > 1000);
  assert.equal(L.costFileName("a/b: c", "csv"), "a-b- c - cost.csv");
});

test("the project keeps the cost settings: saved, opened, the same estimate", () => {
  const { project } = at("heater-flash"), first = stateFromProject(JSON.stringify(project));
  assert.equal(projectOf(first).fugacity_project < 15, true, "no cost settings: the format of before");
  let c = L.setMachine(null, "E1", { size: { area_m2: 25 }, spare: 1 }); c = L.addItem(c, L.itemOf({ id: "TK-1", kind: "storage tank", size: { volume_m3: 500 }, material: "carbon steel", pressure_bar: 0 })); c = L.setSetting(c, "site", "new");
  const state = applyPatch(first, { cost: c }), text = projectText(projectOf(state)), again = stateFromProject(text);
  assert.equal(JSON.parse(text).fugacity_project, 15);
  assert.deepEqual(again.cost, c);
  assert.equal(cost("heater-flash", again.cost).total.price, cost("heater-flash", c).total.price);
  assert.equal(applyPatch(state, { cost: null }).cost, null);
  assert.throws(() => applyPatch(first, { cost: { nonsense: 1 } }), e => e.code === "BAD_INPUT");
});

test("the person's price file: used, and in no project and no file; only the price found for a machine that uses it", () => {
  const file = readOwnPrices("equipment,size,unit,material,max. pressure in bar,price,currency,year,includes\nheat exchanger,10,m2,carbon steel,10,31847,USD,2025,ZORBLAX quote\nheat exchanger,50,m2,carbon steel,10,78123,USD,2025,ZORBLAX quote\npump,4711,m3/h,carbon steel,10,cheap,USD,2025,ZORBLAX\n");
  const secret = /31847|31,847|78123|78,123|ZORBLAX|4711/, all = c => L.costCsvFile(c) + JSON.stringify(L.costSheets(c));
  // beside the estimate: nothing changes
  const beside = cost("heater-flash", null, file);
  assert.equal(beside.total.price, cost("heater-flash").total.price);
  assert.ok(machine(beside, "E1").own_file.price_each > 31847);
  assert.doesNotMatch(all(beside), secret); assert.ok(!all(beside).includes(String(Math.round(machine(beside, "E1").own_file.price_each))), "a price that is not used is in no file");
  // used for E1
  const section = L.useFile(null, ["E1"], true), used = cost("heater-flash", section, file);
  assert.deepEqual(section, { own_price_file: { used: true, machines: ["E1"] } });
  assert.equal(machine(used, "E1").label, "user");
  assert.doesNotMatch(all(used), secret);
  assert.doesNotMatch(projectText(projectOf(applyPatch(stateFromProject(JSON.stringify(at("heater-flash").project)), { cost: section }))), secret);
  // the block is gone: no error; without the file: CHEPTA's own estimate
  assert.equal(cost("heater-flash", { own_price_file: { used: true, machines: ["GONE"] } }, file).total.price, beside.total.price);
  assert.equal(cost("heater-flash", section).total.price, beside.total.price);
  assert.equal(L.useFile(section, ["E1"], false), null);
});
