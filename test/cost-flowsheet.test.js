// The cost of a solved flowsheet (src/cost/cost.js; decision 2026-12-26-06): the two halves joined, the design pressure, what a project keeps (format 15),
// the command line, the assistant interface, and the user's price file that must not leak. Prices typed in here are invented.
// Method (docs/METHOD_SELECTION.md): the examples as they are; PR for the gases of the methanol reactor; its result is made by hand, nothing is solved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as CHEPTA from "../src/index.js";
import { flowsheetRun, flowsheetSystem } from "../src/flowsheet/document.js";
import { stream } from "../src/stream/stream.js";
import { costFlowsheet, saveCost, COST_FORMAT } from "../src/cost/cost.js";
import { costCsv, costSummary, costText, moneyText, rangeText } from "../src/cost/report.js";
import { listMachines } from "../src/cost/machines.js";
import { pricePlant } from "../src/cost/plant.js";
import { costSection } from "../src/cost/section.js";
import { ASSUMPTIONS, designPressure } from "../src/cost/sizes.js";
import { PROJECT_FORMAT, projectOf, projectText, readProject, stateFromProject } from "../src/ui/project.js";
import { run } from "../src/api/dispatcher.js";
import { mcpTools, resultSummary } from "../src/api/mcp.js";

const root = new URL("../", import.meta.url), read = f => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const near = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} against ${b}`);
const example = f => read(`examples/${f}.chepta.json`), solved = new Map();
const solve = f => solved.get(f) ?? (solved.set(f, { project: example(f), result: flowsheetRun(example(f)).result }), solved.get(f));
const cost = (f, options, section) => { const { project, result } = solve(f); return costFlowsheet(section ? { ...project, fugacity_project: 15, cost: section } : project, result, options); };
const at = (c, id) => { const m = c.machines.find(x => x.id === id); assert.ok(m, `${id} in ${c.machines.map(x => x.id)}`); return m; };
const bad = (f, re) => assert.throws(f, e => e.code === "BAD_INPUT" && re.test(e.message), String(re));

// ---------------------------------------------------------------- 1. end to end

const EXAMPLES = { "ammonia-stripper": [], "hcl-gas-scrubber": [], "neutralisation-ph-co2-glauber": ["CR1"], "saponification-tank-tube": ["R1", "R2"], "acid-dilution-neutralisation": [], "brine-evaporator": [], "ethanol-calcium-chloride": [], "crystallizer-succinic-acid": ["CR1"], "design-spec-ethyl-acetate": [], "evaporator-citric-acid": [], "exchanger-tubes-ethanol": [], "extraction-acetic-acid": [], "flowsheet-recycle": [], "glauber-salt-cooling": ["CR1"], "hydrogen-chloride-from-acid": ["B1", "D1"], "heat-targets-benzene-toluene": [], "heater-flash": [], "membrane-co2": ["MB1"], "own-method-co2-compression": ["D1"], "salt-crystallizer-nacl": ["CR1"], "strong-acid-caustic-neutralisation": [], "sulfur-dioxide-scrubber": [], "tpa-recrystallization": ["D1", "D2", "D3", "CR1"] };
test("the example projects: every machine has a price or a clear reason with what to give", () => {
  assert.deepEqual(readdirSync(new URL("examples/", root)).filter(f => /\.chepta\.json$/.test(f)).map(f => f.replace(".chepta.json", "")).sort(), Object.keys(EXAMPLES).sort());
  for (const [f, missing] of Object.entries(EXAMPLES)) {
    const c = cost(f);
    assert.deepEqual(c.missing.map(m => m.id), missing, f);
    for (const m of c.missing) assert.ok(m.reason.length > 20 && /own price/.test(m.give.text), `${f}, ${m.id}`);
    let sum = 0;
    for (const m of c.machines) {
      assert.ok(Array.isArray(m.assumptions) && typeof m.size_text === "string" && m.kind && m.units >= 1, m.id);
      if (m.status !== "priced") { assert.ok(["missing", "refused"].includes(m.status)); assert.equal(m.in_total, null); assert.equal(m.price, null); continue; }
      sum += m.in_total.price;
      assert.ok(m.price > 0 && m.range[0] < m.price && m.price < m.range[1] && m.label && m.range_rests_on && m.includes && m.second_opinion && m.installed.factor > 1, `${f}, ${m.id}`);
      for (const s of m.source_ids) assert.ok(c.sources[s].citation, s);
    }
    if (sum) { near(sum, c.total.price, 1e-12, `${f}: sum`); near(c.machines.reduce((s, m) => s + (m.in_total?.share ?? 0), 0), 1, 1e-12, "shares"); } else assert.equal(c.total.price, null);
    assert.equal(c.total.at_least, missing.length > 0, f);
    assert.ok(costText(c).includes(c.total.text)); assert.equal(costCsv(c).trim().split("\r\n").length, c.machines.length + 1);
    assert.doesNotMatch(costText(c) + costCsv(c), /undefined|NaN|\[object/, f);
  }
});

test("costFlowsheet adds nothing of its own: it is listMachines, then pricePlant", () => {
  const { project, result } = solve("evaporator-citric-acid"), c = cost("evaporator-citric-acid", { phase: "mixed" }), p = pricePlant(listMachines(project, result).machines, { phase: "mixed" });
  assert.equal(c.total.price, p.total.price); assert.deepEqual(c.total.range, p.total.range); assert.equal(c.installed.by_type.price, p.installed.by_type.price); assert.equal(c.installed.check.price, p.installed.check.price);
  assert.deepEqual([c.phase, c.year, c.currency], ["mixed", 2025, "USD"]);
  assert.deepEqual(c.largest[0], "EV1-effect3-drum"); assert.equal(c.largest.length, 5);
  // a flowsheet without a machine, and wrong options
  const empty = costFlowsheet({ components: ["water"], thermo: { model: "ideal" }, blocks: [], streams: [] }, { blocks: {}, streams: {} });
  assert.deepEqual([empty.machines, empty.total.price, empty.total.at_least, empty.cost_section], [[], null, false, null]); assert.match(costSummary(empty).text, /no machine/);
  bad(() => cost("heater-flash", { colour: 1 }), /unknown option "colour"/); bad(() => cost("heater-flash", { phase: "gas" }), /phase must be one of/); bad(() => cost("heater-flash", { use_own_prices: true }), /needs the price file/);
});

test("a price of the user that cannot be moved to today makes the machine missing, not the whole estimate", () => {
  const own = (currency, year) => cost("heater-flash", { machines: { V1: { own_price: { price: 5000, currency, year } } } });
  for (const [c, y, re] of [["GBP", 2024, /USD or EUR/], ["EUR", 2005, /only from 2010/]]) { const m = at(own(c, y), "V1"); assert.equal(m.status, "missing"); assert.match(m.reason, re); }
  assert.equal(at(own("USD", 2025), "V1").price, 5000);
});

test("money in words", () => {
  assert.deepEqual([63289, 9.35e6, 155e6, 1346e6, 996000, 0].map(moneyText), ["63,000 $", "9.3 million $", "155 million $", "1,346 million $", "1.0 million $", "0 $"]);
  assert.deepEqual([rangeText([5.8e6, 13e6]), rangeText([320000, 1.5e6]), rangeText([5300, 33000])], ["5.8 to 13.0 million $", "320,000 $ to 1.5 million $", "5,300 to 33,000 $"]);
});

// ---------------------------------------------------------------- 2. the design pressure

const usual = k => ASSUMPTIONS[k].value;
test("design pressure: 10 % more, at least 1.7 bar; a vacuum stays a vacuum; an open tank gets nothing; the user can change it", () => {
  for (const [op, d] of [[0, 1.7], [10, 11.7], [17, 18.7], [30, 33], [70, 77]]) near(designPressure(op, usual), d, 1e-12, `${op} bar`);
  const c = cost("evaporator-citric-acid"), e1 = at(c, "EV1-effect1"), { project, result } = solve("evaporator-citric-acid"), steam = result.blocks.EV1.state.steam_P_kPa / 100 - 1.01325;
  near(e1.size.p_shell_bar, steam + 1.7, 1e-9, "steam side"); assert.equal(e1.size.p_tube_bar, 0); assert.equal(e1.vacuum, true);
  assert.deepEqual([at(c, "EV1-effect3").pressure_bar, at(c, "EV1-effect3").size.p_shell_bar, at(c, "EV1-effect3-drum").pressure_bar], [0, 0, 0]);
  const off = listMachines(project, result, { assumptions: { pressure_margin_share: 0, pressure_margin_bar: 0 } }).machines[0]; near(off.size.p_shell_bar, steam, 1e-9, "nothing added"); assert.ok(off.assumptions.some(t => /nothing added/.test(t)));
  const tank = (P_kPa, more = {}) => at(cost("crystallizer-succinic-acid", { machines: { CR1: { assume: { residence_s: 7200 }, ...more } } }), "CR1");
  assert.equal(tank().pressure_bar, 0); assert.ok(tank().assumptions.some(t => /open to the air/.test(t))); assert.equal(tank().label, "rough");
  // the user's own design pressure holds for both sides of an exchanger
  const hx = at(cost("heater-flash", { machines: { E1: { pressure_bar: 25 } } }), "E1"); assert.deepEqual([hx.pressure_bar, hx.size.p_shell_bar, hx.size.p_tube_bar, hx.label], [25, 25, 25, "rough"]);
});

// The five published plants with the margin put on the machines of the fixture (Python lists exchangers and one pump with their absolute pressure). The totals
// without it are those of test/cost-plant.test.js; the new rough estimates touch none of the 131 machines.
export const withMargin = m => {
  if (m.pressure_bar == null || m.vacuum || m.kind === "stirred tank") return m;
  const absolute = ["heat exchanger", "condenser", "kettle reboiler"].includes(m.kind) || m.id === "PUMP", d = bar => designPressure(bar, usual), size = { ...m.size };
  for (const k of ["p_tube_bar", "p_shell_bar"]) if (size[k] != null) size[k] = d(size[k]);
  const gauge = Math.max(m.pressure_bar - (absolute ? 1 : 0), 0);
  // a pump keeps the pressure at its outlet beside the design pressure, as the machine list gives it (decision 2026-12-26-06, point 1)
  return { ...m, pressure_bar: d(gauge), ...(m.kind === "pump" ? { outlet_bar: gauge } : {}), size };
};
test("five plants: what the design pressure does to each total, and which machines pass a limit", () => {
  const plants = read("validation/fixtures/cost-plants.json").plants, seen = {}, crossed = [];
  for (const [name, p] of Object.entries(plants)) for (const reactors of name === "methanol" ? ["usual", "as drawn"] : ["usual"]) {
    const a = pricePlant(p.machines, { reactors }), b = pricePlant(p.machines.map(withMargin), { reactors });
    assert.equal(b.missing.length, 0, name);
    seen[`${name}, ${reactors}`] = [a.total.text, b.total.text, +(100 * (b.total.price / a.total.price - 1)).toFixed(1)];
    if (reactors === "usual") a.machines.forEach((m, i) => { if (m.label !== b.machines[i].label) crossed.push(`${m.id}: ${m.label} to ${b.machines[i].label}`); });
  }
  assert.deepEqual(seen, { "methanol, usual": ["155 million $", "156 million $", 0.6], "methanol, as drawn": ["441 million $", "455 million $", 3.2], "ethyl acetate, usual": ["9.4 million $", "9.4 million $", 0], "butyl acetate, usual": ["15.7 million $", "15.7 million $", 0.4],
    "ethylene glycol, usual": ["11.1 million $", "11.1 million $", 0.1], "benzene (HDA), usual": ["7.7 million $", "7.8 million $", 0.5] });
  assert.deepEqual(crossed, []);        // no pump passes a limit since its outlet pressure counts (accepted 2026-12-26)
});

// ---------------------------------------------------------------- 3. what one half hands to the other

const GAS = ["hydrogen", "carbon-monoxide", "carbon-dioxide", "methanol", "water", "nitrogen", "oxygen"], PR = { model: "PR" };
/** A flowsheet of single blocks with a result made by hand; in, out: feed specifications. */
function made(blocks) {
  const doc = { components: GAS, thermo: PR, blocks: [], streams: [] }, result = { components: GAS, blocks: {}, streams: {} }, sys = flowsheetSystem(doc);
  let n = 0;
  for (const [id, { type, spec = {}, in: i, out: o, ...r }] of Object.entries(blocks)) {
    doc.blocks.push({ id, type, spec }); result.blocks[id] = { type, duty_kW: 0, ...r };
    for (const [dir, port, s] of [["to", "in", i], ["from", "out", o]]) { const sid = `S${++n}`; doc.streams.push({ id: sid, [dir]: `${id}.${port}` }); result.streams[sid] = stream(sys, s); }
  }
  return [{ fugacity_project: 6, workbench: {}, flowsheet: doc }, result, sys];
}
const gas = (flow, T_K, P_kPa) => ({ flow_kmol_h: flow, T_K, P_kPa });

test("a methanol reactor: the balance gives the tonnes a day, and reactors of the usual size are the main number", () => {
  const V = n => n * Math.PI / 4 * 0.0339 ** 2 * 7, mol = 1000, tubes = 48000;
  const [p, r, sys] = made({ R1: { type: "pfr", duty_kW: -25000, reaction: { generation: [-2 * mol, -mol, 0, mol, 0, 0, 0], kinetic: { kind: "pfr", tubes, D_m: 0.0339, L_m: 7, V_m3: V(tubes) } },
    in: gas({ hydrogen: 8000, "carbon-monoxide": 1500 }, 498, 6100), out: gas({ hydrogen: 6000, "carbon-monoxide": 500, methanol: 1000 }, 523.15, 6000) } });
  const c = costFlowsheet(p, r), m = at(c, "R1"), t_day = mol * sys.MW[3] * 24 / 1000;
  near(m.size.methanol_t_day, t_day, 1e-12, "769 t/day"); assert.equal(m.usual_size.far, true); near(m.usual_size.number_of_reactors, t_day / 1488, 1e-9, "usual reactors");
  assert.equal(c.reactors, "usual"); assert.equal(m.in_total.price, m.usual_size.price); assert.equal(c.total.price, m.usual_size.price); near(c.as_drawn.total.price, m.price, 1e-12, "as drawn"); assert.ok(c.as_drawn.total.price > 5 * c.total.price);
  // water boils outside the tubes, at 250 °C: 39.8 bar (IAPWS), + 10 %
  near(m.size.p_shell_bar, (39.76 - 1.01325) * 1.1, 1e-3, "steam in the shell"); near(m.size.p_tube_bar, (61 - 1.01325) * 1.1, 1e-9, "gas in the tubes"); near(m.size.tubes * m.number, tubes, 1e-9, "tubes");
  const drawn = costFlowsheet(p, r, { reactors: "as drawn" }); near(drawn.total.price, m.price, 1e-12, "the user's choice"); assert.equal(drawn.as_drawn, undefined);
  assert.match(costSummary(c).text, /With the reactors as drawn, not of the usual size/);
  // more tubes: area, volume and shell follow, and the price with them
  const twice = at(costFlowsheet(p, r, { reactors: "as drawn", machines: { R1: { size: { area_m2: 2 * m.size.area_m2 } } } }), "R1"); near(twice.size.tubes, 2 * m.size.tubes, 1e-12, "tubes"); assert.ok(twice.price > 1.7 * m.price);
});

test("an expander gets no steam turbine's price; air is air", () => {
  const air = { nitrogen: 790, oxygen: 210 }, blocks = { X1: { type: "expander", state: { power_kW: -20000, efficiency: 0.8 }, in: gas({ hydrogen: 5000 }, 500, 6000), out: gas({ hydrogen: 5000 }, 400, 2000) },
    K1: { type: "compressor", state: { power_kW: 100, efficiency: 0.75 }, in: gas(air, 298, 101.325), out: gas(air, 450, 900) }, K2: { type: "compressor", state: { power_kW: 20000, efficiency: 0.75 }, in: gas({ hydrogen: 5000 }, 300, 1000), out: gas({ hydrogen: 5000 }, 420, 3000) } };
  const [p, r] = made(blocks), c = costFlowsheet(p, r, { machines: { K2: { assume: { driver: "turbine" } } } });
  assert.equal(at(c, "X1").status, "refused"); assert.match(at(c, "X1").reason, /no expander for a process gas; this one runs on hydrogen/); assert.match(at(c, "X1").give.text, /own price/);
  assert.equal(at(c, "K1").size.gas, "air"); assert.match(at(c, "K1").includes, /plant air/); assert.deepEqual(at(c, "K1-motor").inside, ["K1"]);
  assert.equal(at(c, "K2-turbine").label, "rough"); assert.match(at(c, "K2-turbine").remarks[0], /generator/);
});

test("exchangers with hydrogen-rich gas are named among the plant's warnings: their price can carry the whole total", () => {
  const h2 = { hydrogen: 900, "carbon-dioxide": 100 }, [p, r] = made({ E1: { type: "heater", duty_kW: 2000, in: gas(h2, 350, 7000), out: gas(h2, 420, 6900) } }), code = o => costFlowsheet(p, r, o).warnings.filter(w => w.code === "HYDROGEN_AREA");
  assert.match(code()[0].message, /area of E1 is rough, because the gas is rich in hydrogen.*9 of 12.*temperature difference inside the exchanger/); assert.deepEqual(code()[0].references, ["decision 2026-12-26-09"]); assert.deepEqual(code({ machines: { E1: { assume: { U_W_m2K: 500 } } } }), []); assert.deepEqual(code({ machines: { E1: { size: { area_m2: 50 } } } }), []);
});

test("fields that only the price half used can be given for a machine of the list", () => {
  const c = cost("crystallizer-succinic-acid", { machines: { CR1: { size: { volume_m3: 60, mixer_kW: 12, coil: true, jacket: true }, phase: "solids", built_on_site: true } } }), m = at(c, "CR1");
  assert.match(m.includes, /with a coil with a jacket/); assert.equal(m.phase, "solids"); assert.equal(c.total.at_least, false);
  bad(() => cost("crystallizer-succinic-acid", { machines: { CR1: { size: { volume_m3: 60, mixer_kW: 12, coil: 1 } } } }), /coil must be true or false/); bad(() => cost("heater-flash", { machines: { V1: { phase: "gas" } } }), /phase must be one of/);
});

// ---------------------------------------------------------------- 4. the project file, format 15

const now = new Date("2026-12-26T00:00:00Z"), save = q => projectOf(stateFromProject(q), { version: "1", now });
const SECTION = { items: [{ id: "K-101", kind: "belt-conveyor", size: { width_in: 24, length_m: 20 } }], phase: "solids", material: "stainless", exchanger_material: "carbon steel", assumptions: { pressure_margin_bar: 1 }, machines: { E1: { size: { area_m2: 30 }, spare: 1 }, V1: { leave_out: true } }, own_price_file: { used: true, machines: ["E1"] } };

test("the user's settings are used from the file, an option goes before them, and cost_section saves both", () => {
  const c = cost("heater-flash", {}, SECTION), e = at(c, "E1");
  assert.deepEqual([c.phase, e.size.area_m2, e.spare, e.material, e.material_assumed], ["solids", 30, 1, "carbon steel", undefined]);
  assert.ok(!c.machines.some(m => m.id === "V1") && c.no_machine.some(n => n.id === "V1")); assert.equal(at(c, "K-101").simulated, false); near(e.size.p_tube_bar, 1, 1e-9, "margin of 1 bar");
  assert.deepEqual(c.cost_section, SECTION); assert.match(c.warnings.map(w => w.message).join(), /last priced with your own price file for E1.*give it again/);
  const d = cost("heater-flash", { phase: "mixed", machines: { E1: { size: { duty_kW: 700 }, number: 2 } } }, SECTION);
  assert.deepEqual(d.cost_section, { ...SECTION, phase: "mixed", machines: { ...SECTION.machines, E1: { size: { area_m2: 30, duty_kW: 700 }, spare: 1, number: 2 } } });
  assert.deepEqual([at(d, "E1").size.area_m2, at(d, "E1").number], [30, 2]);
  // a change for a block that is gone is said, never a crash; one given now is refused
  assert.match(cost("heater-flash", {}, { machines: { "T9-condenser": { spare: 1 } } }).warnings.map(w => w.code + w.message).join(), /OLD_CHANGE.*T9-condenser/);
  bad(() => cost("heater-flash", { machines: { "T9-condenser": { spare: 1 } } }), /no machine is called "T9-condenser"/);
  assert.equal(costSection({ items: [], machines: {} }), null);
});

test("format 15: written only with a cost section, read back the same, refused with a lower number; older files as before", () => {
  assert.equal(PROJECT_FORMAT, COST_FORMAT);
  for (const f of Object.keys(EXAMPLES)) {
    const p = example(f), plain = save(p), q = saveCost(p, SECTION), withCost = save(q);
    assert.ok(!("cost" in plain) && (plain.fugacity_project < 15 || ["ammonia-stripper", "ethanol-calcium-chloride", "hcl-gas-scrubber", "own-method-co2-compression", "acid-dilution-neutralisation", "brine-evaporator", "exchanger-tubes-ethanol", "salt-crystallizer-nacl", "hydrogen-chloride-from-acid", "glauber-salt-cooling", "strong-acid-caustic-neutralisation", "sulfur-dioxide-scrubber", "neutralisation-ph-co2-glauber", "saponification-tank-tube"].includes(f)), f);   // (these are format 15 for their own methods, their salts and calculated tubes)
    assert.deepEqual(save({ ...p, cost: { items: [] } }), plain, `${f}: an empty section is none`);
    assert.equal(withCost.fugacity_project, 15); assert.deepEqual(withCost.cost, SECTION); assert.deepEqual(save(projectText(withCost)), withCost);
    const { cost: _, ...rest } = withCost; assert.deepEqual({ ...rest, fugacity_project: plain.fugacity_project }, plain);
    assert.deepEqual(saveCost(p, null), p); assert.ok(!("cost" in saveCost(q, null)));
  }
  const p = example("heater-flash");
  assert.throws(() => readProject({ ...p, cost: SECTION }), /needs format 15 \(this file says format 2\)/);
  const no = (section, re) => assert.throws(() => readProject({ ...p, fugacity_project: 15, cost: section }), re);
  no({ colour: 1 }, /unknown field "colour"/); no({ phase: "gas" }, /phase must be one of/); no({ machines: { E1: { weight: 3 } } }, /E1: unknown field "weight"/); no({ assumptions: { gravity: 1 } }, /unknown assumption "gravity"/);
  no({ machines: { E1: { own_price: { price: 5, currency: "EUR" } } } }, /year is needed/); no({ own_price_file: { used: true, machines: [], rows: [[1, 2]] } }, /"rows" must not stand in a project/);
});

test("the schema of format 15 names every field of the section", () => {
  const s = read("docs/schema/project-15.json"), sub = s.properties.cost;
  assert.match(s.title, /15/); assert.equal(sub.additionalProperties, false);
  for (const k of Object.keys({ ...SECTION, phase: 1, reactors: 1 })) assert.ok(sub.properties[k], k);
});

// ---------------------------------------------------------------- 5. the user's own price file

// sizes 13 and 77 m² enclose E1 (17.9 m²); the other rows serve no machine. The numbers are secrets of the user.
const FILE = "equipment,size,unit,material,max. pressure in bar,price,currency,year,includes\nheat exchanger,13,m2,carbon steel,25,71113,USD,2025,secret maker\nheat exchanger,77,m2,carbon steel,25,171117,USD,2025,secret maker\npump,31.3,m3/h,carbon steel,25,99119,USD,2025,\ndrum,soup,m3,carbon steel,10,55117,USD,2025,\n";
const SECRETS = /71113|71,113|171117|171,117|99119|99,119|31\.3|55117|55,117|soup/;

test("own price file: beside the estimate, in the total when asked, remembered by machine only, and no row of it anywhere", () => {
  const beside = cost("heater-flash", { own_prices: FILE }), e = at(beside, "E1"), expected = 71113 * (171117 / 71113) ** (Math.log(e.size.area_m2 / 13) / Math.log(77 / 13));
  near(e.own_file.price_each, expected, 1e-9, "between the two rows"); assert.equal(e.label, "tested"); assert.deepEqual(e.own_file.rows, [2, 3]); assert.deepEqual(beside.cost_section.own_price_file, { used: true, machines: [] });
  const used = cost("heater-flash", { own_prices: FILE, use_own_prices: ["E1"] }), u = at(used, "E1");
  near(u.price, expected, 1e-9, "used"); assert.deepEqual([u.label, u.estimate.label], ["user", "tested"]); assert.deepEqual(used.cost_section, { own_price_file: { used: true, machines: ["E1"] } });
  assert.match(used.warnings.map(w => w.message).join(), /1 row with an error, not used: row 5, column "size" \(needed: a number above zero\)/);
  for (const c of [beside, used]) for (const text of [JSON.stringify(c), costText(c), costCsv(c), JSON.stringify(costSummary(c))]) assert.doesNotMatch(text, SECRETS);
  assert.doesNotMatch(projectText(saveCost(example("heater-flash"), used.cost_section)), /71113|secret|price_each|USD/);
  // with the file given again, the machines of last time
  const again = cost("heater-flash", { own_prices: FILE }, used.cost_section); assert.equal(again.total.price, used.total.price);
  assert.equal(at(cost("heater-flash", {}, used.cost_section), "E1").label, "tested");
  // a machine outside the sizes of the file: said without them
  const out = at(cost("heater-flash", { own_prices: FILE, machines: { E1: { size: { area_m2: 500 } } } }), "E1").own_file; assert.match(out.reason, /500 m2 is outside the sizes of the file/); assert.doesNotMatch(out.reason, /13|77/);
});

// ---------------------------------------------------------------- 6. assistants and the command line

test("cost_flowsheet: the same numbers as the library, a short form, and the price file stays in the request", () => {
  const project = example("heater-flash"), full = run({ capability: "cost_flowsheet", input: { project, own_prices: FILE, use_own_prices: true, phase: "mixed" } });
  assert.equal(full.outcome, "ok", full.error?.message); assert.equal(full.value.total.price, cost("heater-flash", { own_prices: FILE, use_own_prices: true, phase: "mixed" }).total.price);
  assert.ok(full.checks.material_kmol_h != null && full.reproduction.method); assert.doesNotMatch(JSON.stringify(full), SECRETS); assert.doesNotMatch(resultSummary(full), SECRETS);
  const short = run({ capability: "cost_flowsheet", input: { project: example("tpa-recrystallization"), form: "summary" } }).value;
  assert.deepEqual(short.missing.map(m => m.id), EXAMPLES["tpa-recrystallization"]); assert.deepEqual(short.largest.map(m => m.id), ["PU1", "E1", "CR1-cooler"]); assert.equal(short.total.at_least, true); assert.ok(short.labels.rough.machines === 3 && short.warnings.length);
  assert.match(short.text, /^Equipment: at least .*, range .*US dollars of 2025/); assert.match(short.text, /do not compare routes/);
  const said = resultSummary(run({ capability: "cost_flowsheet", input: { project: example("membrane-co2") } })); assert.match(said, /MB1: there is no rule for membranes/);
  assert.equal(run({ capability: "cost_flowsheet", input: { project, form: "short" } }).outcome, "invalid_input"); assert.equal(run({ capability: "cost_flowsheet", input: { project, machines: { Z: { spare: 1 } } } }).outcome, "invalid_input");
  assert.ok(mcpTools().some(t => t.name === "cost_flowsheet"));
  // a saved section goes in with the project
  assert.equal(run({ capability: "cost_flowsheet", input: { project: saveCost(project, SECTION) } }).value.phase, "solids");
});

test("chepta cost: a table, JSON, CSV, a saved project; wrong arguments", () => {
  const dir = mkdtempSync(join(tmpdir(), "chepta-cost-")), cli = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL("bin/chepta.mjs", root)), "cost", ...a], { encoding: "utf8" });
  try {
    const p = fileURLToPath(new URL("examples/heater-flash.chepta.json", root)), prices = join(dir, "prices.csv"), kept = join(dir, "kept.chepta.json"), csv = join(dir, "t.csv");
    writeFileSync(prices, FILE);
    const text = cli(p, "--prices", prices, "--use-prices", "E1", "--phase", "mixed", "--save", kept);
    assert.equal(text.status, 0, text.stderr); assert.match(text.stdout, /E1 +heat exchanger +17.9 m²/); assert.match(text.stdout, /whole plant \(mixed\)/); assert.match(text.stdout, / user\n/); assert.doesNotMatch(text.stdout, SECRETS);
    assert.match(text.stderr, /prices.csv: Row 5, column "size"/);      // the full message only on the screen
    const doc = readProject(readFileSync(kept, "utf8")); assert.deepEqual([doc.fugacity_project, doc.cost], [15, { phase: "mixed", own_price_file: { used: true, machines: ["E1"] } }]); assert.doesNotMatch(readFileSync(kept, "utf8"), /secret|71113/);
    const json = JSON.parse(cli(p, "--format", "json", "--compact").stdout); assert.equal(json.capability, "cost_flowsheet"); assert.equal(json.value.total.price, cost("heater-flash").total.price); assert.ok("engine_commit" in json.reproduction);
    assert.equal(cli(p, "--format", "csv", "--out", csv).stdout, ""); assert.equal(readFileSync(csv, "utf8"), costCsv(cost("heater-flash")));
    for (const wrong of [[], [p, "--site", "new"], [p, "--use-prices", "E1"], [p, "--colour", "red"], [p, "--save", p]]) assert.equal(cli(...wrong).status, 1, wrong.join(" "));
    assert.equal(cli(p, "--prices", prices, "--use-prices", "Z9").status, 2);
  } finally { rmSync(dir, { recursive: true }); }
});

test("the library offers the estimate and its parts", () => {
  for (const k of ["costFlowsheet", "saveCost", "costSummary", "costText", "costCsv", "listMachines", "priceMachine", "pricePlant", "readOwnPrices"]) assert.equal(typeof CHEPTA[k], "function", k);
  for (const k of ["COST_ASSUMPTIONS", "MACHINE_KINDS", "ITEM_KINDS"]) assert.equal(typeof CHEPTA[k], "object", k);
});
