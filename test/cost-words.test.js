// What a person reads of a cost estimate (src/cost/words.js; decision 2026-12-27-02): no decision numbers, section numbers, index codes, file names or field
// names of the program in the reasons, the warnings, the remarks and "how the size was found"; the references stand in a field of their own; the design
// pressure in words. Method (docs/METHOD_SELECTION.md): the examples as they are. Prices typed in here are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { flowsheetRun } from "../src/flowsheet/document.js";
import "../src/index.js";
import { costFlowsheet } from "../src/cost/cost.js";
import { costCsv, costText } from "../src/cost/report.js";
import { ITEM_KINDS } from "../src/cost/items.js";
import { MACHINE_KINDS, MATERIALS } from "../src/cost/machine.js";
import { priceMachine } from "../src/cost/price.js";
import { pricePlant } from "../src/cost/plant.js";
import { pressureText, reference, splitReferences } from "../src/cost/words.js";

const root = new URL("../", import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const NOT_FOR_PEOPLE = /decision \d|section \d|sections \d|proposal \d|WPU\d|\bC28\d*\b|\bC2529\b|\b[a-z][a-z0-9]*_[A-Za-z0-9_]+|\b(src|validation|docs)\/|\.(md|json|js|py)\b|\b(size|assume)\.\w|⟦|undefined|NaN|\[object/;
const texts = m => [...(m.assumptions ?? []), ...(m.remarks ?? []), ...(m.warnings ?? []), m.reason, m.missing, m.give?.text, m.range_rests_on, m.includes, m.pressure_text, m.installed?.note, m.index?.title, ...(m.figures ?? []).map(f => f.from),
  ...["what", "reason", "remark", "note"].map(k => m.second_opinion?.[k]), m.own_file?.reason, ...(m.own_file?.remarks ?? []), ...(m.estimate ? texts(m.estimate) : [])].filter(t => t != null);
const clean = (list, who) => { for (const t of list) assert.doesNotMatch(t, NOT_FOR_PEOPLE, who); return list.length; };
const examples = readdirSync(new URL("examples/", root)).filter(f => /\.chepta\.json$/.test(f)).map(f => { const project = read(`examples/${f}`); return { f, project, result: flowsheetRun(project).result }; });

test("the examples: every text of the estimate and of the operating cost is in plain words; references stand apart", () => {
  let n = 0; const refs = new Set();
  for (const { f, project, result } of examples) for (const o of [{}, { assumptions: { cooling_water_K: [298.15, 308.15], steam_levels_K: [450] }, operating: true }, { operating: { raise_steam: true, sell_power: true } }]) {
    const c = costFlowsheet(project, result, o);
    for (const m of c.machines) { n += clean(texts(m), `${f}, ${m.id}`); (m.references ?? []).forEach(r => refs.add(r)); }
    clean([...c.warnings.map(w => w.message), ...c.no_machine.map(x => x.reason), ...(c.installed?.remarks ?? []), costText({ ...c, operating: undefined })], f);
    if (c.operating) clean([...c.operating.missing.map(m => m.text), ...c.operating.notes, ...c.operating.warnings.map(w => w.message), ...c.operating.lines.map(l => l.how ?? "")], `${f}, operating`);
    c.warnings.forEach(w => (w.references ?? []).forEach(r => refs.add(r)));
  }
  assert.ok(n > 500); assert.ok(refs.has("decision 2026-12-25-11") && refs.has("decision 2026-12-26-06"), [...refs].join("; "));
});

test("every kind of machine at every size, without a size and outside the limits: the reasons are in plain words", () => {
  const states = new Set();
  const look = m => { const r = priceMachine(m); states.add(r.status); clean(texts(r), `${m.kind} ${m.item_kind ?? ""} ${JSON.stringify(m.size)}`); };
  const gas = { gas: "hydrogen", p_in_bar_abs: 5, p_out_bar_abs: 30 };
  for (const kind of Object.keys(MACHINE_KINDS)) for (const material of [...MATERIALS, undefined]) for (const vacuum of [false, true]) for (const pressure_bar of [0, 20, 300, undefined]) for (const x of [null, 0.01, 1, 30, 900, 1e5]) {
    const size = x == null ? {} : Object.fromEntries(Object.entries(MACHINE_KINDS[kind]).filter(([, d]) => !d.optional).map(([k, d]) => [k, d.unit === "text" ? "plain" : x]));
    look({ id: "A", kind, material, vacuum, pressure_bar, size: kind === "compressor" && x != null ? { ...size, ...gas } : size, ...(kind === "other" ? { name: "bagging line" } : {}) });
  }
  for (const [item_kind, d] of Object.entries(ITEM_KINDS)) for (const x of [null, 0.01, 5, 24, 1e6]) look({ id: "A", kind: "other", item_kind, name: d.name, size: x == null ? {} : Object.fromEntries(Object.keys(d.size).map(k => [k, x])) });
  for (const size of [{ shaft_kW: 100, gas: "air", p_out_bar_abs: 30 }, { shaft_kW: 900, train_kW: 5, ...gas }, { area_m2: 30, methanol_t_day: 5, tubes: 10, tube_wall_m: 1 }]) look({ id: "A", kind: "area_m2" in size ? "tubular reactor" : "compressor", material: "carbon steel", pressure_bar: 5, size });
  look({ id: "A", kind: "drum", size: { volume_m3: 5 }, material: "carbon steel", pressure_bar: 5, own_price: { price: 10, currency: "EUR", year: 2015 } });
  assert.deepEqual([...states].sort(), ["missing", "priced", "refused"]);
  for (const p of Object.values(read("validation/fixtures/cost-plants.json").plants)) { const r = pricePlant(p.machines); clean([...r.warnings, ...r.installed.remarks, ...r.installed.items.map(i => i.factor.note ?? "")], "a plant"); }
  // the program's name of the field stands beside the words
  const r = priceMachine({ id: "V", kind: "drum", size: { volume_m3: 1000 }, material: "carbon steel", pressure_bar: 5 });
  assert.equal(r.reason, "the volume, 1,000 m³, is above 520: drums are priced from 0.1 to 520 m³"); assert.equal(r.limit.field, "size.volume_m3");
  assert.equal(priceMachine({ id: "V", kind: "drum", size: {}, material: "carbon steel", pressure_bar: 5 }).missing_field, "size.volume_m3");
});

test("a marked reference is taken out of the sentence", () => {
  assert.deepEqual(splitReferences(`Height 4 m (as usual${reference("decision 1")}).${reference("a.md")} Check it.`), { text: "Height 4 m (as usual). Check it.", references: ["decision 1", "a.md"] });
});

test("the design pressure in words: a vacuum is no 0, and an exchanger says which side has what", () => {
  const { project, result } = examples.find(e => /evaporator-citric/.test(e.f)), c = costFlowsheet(project, result), at = id => c.machines.find(m => m.id === id);
  assert.equal(at("EV1-effect1").pressure_text, "2.69 bar in the shell, vacuum in the tubes"); assert.equal(at("EV1-effect1").vacuum_side, "tubes");
  assert.ok(at("EV1-effect1").assumptions.some(t => /; the tubes are under vacuum\.$/.test(t)));
  assert.deepEqual(["EV1-effect1-drum", "EV1-effect2", "EV1-effect3-drum"].map(id => at(id).pressure_text), ["vacuum", "vacuum", "vacuum"]);
  const [head, ...rows] = costCsv(c).trim().split("\r\n").map(l => l.split(",")), col = head.indexOf("design_pressure"); assert.equal(rows[1][col], "vacuum"); assert.equal(rows[1][col + 1], "");
  // the user's own word on it
  const own = o => costFlowsheet(project, result, { machines: { "EV1-effect1": o } }).machines[0];
  assert.deepEqual([own({ pressure_bar: 5 }).pressure_text, own({ vacuum: false }).pressure_text, own({ vacuum: false }).vacuum_side], ["5 bar, also a vacuum", "2.69 bar", undefined]);
  const m = (pressure_bar, vacuum, more = {}) => pressureText({ kind: "drum", size: {}, pressure_bar, vacuum, ...more });
  assert.deepEqual([m(11.7, false), m(0, false), m(0, true), m(1.7, true), m(null, false), m(null, true)], ["11.7 bar", "atmospheric", "vacuum", "1.7 bar, also a vacuum", "", "vacuum"]);
  assert.equal(m(6, true, { kind: "condenser", vacuum_side: "shell", size: { p_shell_bar: 0, p_tube_bar: 6 } }), "6 bar in the tubes, vacuum in the shell");
});
