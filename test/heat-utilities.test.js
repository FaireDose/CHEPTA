// Several hot and cold utilities (proposal 0031, step A4; src/flowsheet/heat-levels.js, src/cost/heat-utilities.js): four printed examples, an independent linear
// program (validation/python/reference_heat_utilities.py -> validation/fixtures/heat-utilities.json), the limits, the prices, the utility of every heater and cooler,
// the agreement with the operating cost, and the requests, the assistant, the command line and the page. Methods (docs/METHOD_SELECTION.md): hydrocarbons, Peng-Robinson.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runFlowsheet, utilityTargets, problemTable, evaluateNetwork, networkStudy, heatUtilities, pricedLevels, usualLevels, costFlowsheet } from "../src/index.js";
import { resolveLevels, shareLevels } from "../src/flowsheet/heat-levels.js";
import { checkHeatSettings } from "../src/flowsheet/heat-settings.js";
import { steamSat } from "../src/thermo/iapws/steam.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";
import * as L from "../src/ui/heat-utilities-logic.js";
import { designTables } from "../src/ui/heat-network-logic.js";

const read = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const ref = read("validation/fixtures/heat-utilities.json"), project = read("examples/heat-targets-benzene-toluene.chepta.json"), design = read("examples/heat-network-benzene-toluene.json"), K = 273.15;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const st = (kind, a, b, CP_kW_K) => ({ kind, CP_kW_K, T_supply_K: a + K, T_target_K: b + K });
const steam = (id, C, more) => ({ id, utility: "steam", T_K: C + K, ...more }), fluid = (id, a, b, utility = "own fluid") => ({ id, utility, T_in_K: a + K, T_out_K: b + K });
const kW = r => Object.fromEntries(r.levels.map(l => [l.id, +l.kW.toFixed(6)])), at = (t, list) => shareLevels(t, resolveLevels(list));
const same = (r, e) => { for (const l of r.levels) near(l.kW, e.kW[l.id], 1e-6, l.id); };
const refused = (f, text) => assert.throws(f, e => { assert.equal(e.code, "BAD_INPUT", e.stack); assert.match(e.message, text); return true; });
const OP = { utilities: { fuel: { suggested: "gas-us-2025" }, electricity: { suggested: "electricity-us-2025" }, "cooling water": { price: 0.05, per: "m3", currency: "USD" } }, fired_heater_efficiency: 0.8 };
const solved = runFlowsheet(project), T = utilityTargets(solved, { dTmin_K: 10 });

test("printed, NPTEL module 5 lecture 31, Table 5.8: 4.75 kW of steam at 252 °C, 5.25 kW at 192.85 °C, new pinch at 187.85 °C", () => {
  const t = problemTable([st("hot", 270, 35, 0.1), st("hot", 220, 60, 0.22), st("cold", 40, 190, 0.18), st("cold", 150, 240, 0.3)], { dTmin_K: 10 }), r = at(t, [steam("HP", 252), steam("LP", 192.85), fluid("CW", 25, 35, "cooling water")]);
  near(t.hot_utility_kW, 10, 1e-9, "heating"); near(t.cold_utility_kW, 14.7, 1e-9, "cooling"); near(kW(r).HP, 4.75, 0.01, "printed HP"); near(kW(r).LP, 5.25, 0.01, "printed LP"); same(r, ref.printed.nptel);
  assert.deepEqual(r.pinches.map(p => [p.T_hot_K, p.T_cold_K].map(x => +(x - K).toFixed(2))), [[192.85, 182.85]]);   // printed 192.83 / 182.83
  assert.deepEqual(r.levels.map(l => [l.from_K, l.to_K].map(x => +(x - K).toFixed(2))), [[182.85, 242], [150, 182.85], [160, 35]], "the plant's own temperatures that each serves");
});
test("printed, NPTEL tutorial 07: two cold utilities, 590 kW at 120 °C and 1850 kW from 35 to 50 °C, utility pinch 130 / 120 °C", () => {
  const t = problemTable([st("hot", 190, 50, 18), st("hot", 160, 50, 42), st("cold", 70, 190, 27), st("cold", 40, 140, 20)], { dTmin_K: 10 }), r = at(t, [fluid("HU", 210, 209), fluid("CU1", 120, 121), fluid("CU2", 35, 50)]);
  assert.deepEqual(kW(r), { HU: 540, CU1: 590, CU2: 1850 }); same(r, ref.printed.tutorial); assert.deepEqual(r.pinches.map(p => +(p.T_shifted_K - K).toFixed(6)), [125]);
});
test("printed, PinchCo case 27, Table 27.3: three steam levels with prices at 15, 20 and 25 K", () => {
  for (const [d, HP] of [[15, 175], [20, 212.5], [25, 250]]) {
    const t = problemTable([st("hot", 105, 25, 10), st("hot", 185, 35, 5), st("cold", 25, 185, 7.5)], { dTmin_K: d }), levels = resolveLevels([fluid("HP", 210, 209), fluid("MP", 160, 159), fluid("LP", 130, 129)]).map((l, i) => ({ ...l, usd_per_GJ: [160, 110, 50][i] })), r = shareLevels(t, levels);
    assert.deepEqual(kW(r), { HP, MP: 75, LP: 62.5 }); same(r, ref.printed.shenoy[d]); assert.equal(r.by_price.hot, true);
  }
});
test("printed, Boğaziçi thesis, Fig. 2.30: at most 460 kW of steam raised at 110 °C out of 2000 kW of cooling, pinch at 115 °C", () => {
  const t = problemTable([st("hot", 180, 40, 20), st("hot", 150, 40, 40), st("cold", 60, 180, 30), st("cold", 30, 130, 22)], { dTmin_K: 10 }), r = at(t, [steam("VLP", 110, { made: true }), fluid("CW", 20, 25, "cooling water"), steam("HU", 210)]);
  assert.deepEqual(kW(r), { VLP: 460, CW: 1540, HU: 600 }); same(r, ref.printed.thesis); assert.deepEqual(r.pinches.map(p => +(p.T_shifted_K - K).toFixed(6)), [115]);
});

test("eighty random plants and utilities against one linear program for the whole plant: every amount, what is not served, and the sums", () => {
  let several = 0, open = 0;
  for (const [i, c] of ref.random.entries()) {
    const t = problemTable(c.streams.map(([kind, a, b, q]) => ({ kind, T_supply_K: a, T_target_K: b, duty_kW: q })), { dTmin_K: c.dTmin_K }), r = shareLevels(JSON.parse(JSON.stringify(t)), c.levels.map(([id, side, a, b, p]) => ({ id, side, T_in_K: a, T_out_K: b, usd_per_GJ: p }))), e = c.expected;
    for (const l of r.levels) near(l.kW, e.kW[l.id], 1e-5, `case ${i}, ${l.id}`);
    for (const [side, k] of [["hot", "hot_kW"], ["cold", "cold_kW"]]) { near(r.not_served[k], e.not_served[k], 1e-5, `case ${i}, not served`); near(r.levels.filter(l => l.side === side).reduce((s, l) => s + l.kW, 0) + r.not_served[k], t[`${side}_utility_kW`], 1e-7 * (1 + t[`${side}_utility_kW`]), `case ${i}: all levels together are the one-utility target`); }
    // with the levels as streams of their own nothing more is needed but what was not served, and the smallest difference holds
    const all = problemTable([...c.streams.map(([kind, a, b, q]) => ({ kind, T_supply_K: a, T_target_K: b, duty_kW: q })), ...r.levels.filter(l => l.kW > 0).map(l => { const [, side, a, b] = c.levels.find(x => x[0] === l.id); return { kind: side, T_supply_K: a, T_target_K: b, duty_kW: l.kW }; })], { dTmin_K: c.dTmin_K });
    near(all.hot_utility_kW, r.not_served.hot_kW, 1e-5, `case ${i}: balanced`);
    several += r.levels.filter(l => l.kW > 1e-6).length > 2; open += Math.max(r.not_served.hot_kW, r.not_served.cold_kW) > 1e-6;
  }
  assert.ok(several >= 10 && open >= 10, `${several} with several, ${open} not served in full`);
});

test("limits: one level alone, a level exactly at a pinch, one that is not hot enough, one a hair away, none of a side", () => {
  const t = problemTable([st("hot", 180, 80, 10), { kind: "cold", T_supply_K: 120 + K, T_target_K: 120 + K, duty_kW: 500 }, st("cold", 100, 200, 10)], { dTmin_K: 10 }), Q = t.hot_utility_kW;
  assert.ok(Q > 0 && t.pinch); assert.deepEqual(kW(at(t, [steam("S", 220)])), { S: +Q.toFixed(6) });
  const pinch = t.pinch.T_hot_K - K, only = C => at(t, [steam("S", C)]);
  near(only(210).levels[0].kW, Q, 1e-9, "exactly 10 K above the hottest"); assert.ok(only(209.9).not_served.hot_kW > 0.9); assert.ok(only(209.9).levels[0].kW > 0);
  // the pinch is at the boiling stream: steam 10 K above it can boil it, steam a little colder cannot
  near(pinch, 130, 1e-9, "pinch"); assert.ok(only(130).levels[0].kW > 0); assert.equal(only(129.99).levels[0].kW, 0); near(only(129.99).not_served.hot_kW, Q, 1e-9, "nothing served");
  const plain = problemTable([st("hot", 180, 80, 10), st("cold", 100, 200, 12)], { dTmin_K: 10 }), p = plain.pinch.T_hot_K; assert.equal(shareLevels(plain, resolveLevels([{ id: "S", utility: "steam", T_K: p }])).levels[0].kW, 0, "above a pinch without boiling nothing is as cold as the pinch");
  near(at(t, []).not_served.hot_kW, Q, 1e-9, "no levels");
  const heating = problemTable([st("cold", 50, 150, 2)], { dTmin_K: 10 }); assert.equal(heating.pinch, null); assert.deepEqual(kW(at(heating, [steam("LP", 110), steam("HP", 200)])), { LP: 100, HP: 100 });
});

test("the benzene and toluene column: usual steam levels, prices from gas, the cost of a year by hand", () => {
  const u = heatUtilities(T, { utilities: usualLevels(), operating: OP }), of = id => u.levels.find(l => l.id === id), gas = 4.57 / 0.85, year = 7884 * 0.0036;
  assert.deepEqual(usualLevels().map(l => l.P_kPa ?? null), [239, 1136, 2859, null, null, null, null]); near(of("LP steam").T_in_K, steamSat({ P_kPa: 239 }).T_K, 1e-9, "IAPWS");
  near(of("LP steam").kW + of("MP steam").kW, T.hot_utility_kW, 1e-7, "heating"); near(of("Cooling water").kW, T.cold_utility_kW, 1e-7, "cooling"); near(of("LP steam").kW, 1441.94, 0.05, "low pressure steam"); assert.equal(of("HP steam").kW, 0);
  near(of("LP steam").cost_year, of("LP steam").kW * year * gas, 1, "steam from gas"); near(of("LP steam").amount.value, of("LP steam").kW * 3.6 / steamSat({ P_kPa: 239 }).hfg_kJ_kg, 1e-6, "t/h of steam");
  near(of("Cooling water").cost_year, of("Cooling water").amount.value * 0.05 * 7884, 1e-3, "m³ of water"); near(u.compare.least.cost_year, T.hot_utility_kW * year * gas + of("Cooling water").cost_year, 1, "a year");
  assert.deepEqual(u.compare.one.by_level, { "MP steam": T.hot_utility_kW, "Cooling water": T.cold_utility_kW }); assert.ok(u.compare.today.cost_year > u.compare.least.cost_year); assert.deepEqual(u.missing_prices, []); assert.equal(u.pinches.length, 1);
  assert.deepEqual(u.today.map(d => [d.id, d.level]), [["E1", "LP steam"], ["T1-condenser", "Cooling water"], ["T1-reboiler", "MP steam"], ["E2", "Cooling water"], ["E3", "Cooling water"]]);
  // cheap high pressure steam takes all; a level without a price: no total, and it is named; nothing is priced by itself
  const cheap = heatUtilities(T, { utilities: [{ id: "LP", utility: "steam", P_kPa: 239, price: { price: 30, per: "t", currency: "USD" } }, { id: "MP", utility: "steam", P_kPa: 1136, price: { price: 10, per: "t", currency: "USD" } }, { id: "CW", utility: "cooling water" }], operating: OP }); assert.deepEqual(Object.keys(cheap.compare.least.by_level), ["MP", "CW"]);
  const bare = heatUtilities(T, { utilities: usualLevels() }); assert.equal(bare.compare.least.cost_year, null); assert.match(bare.missing_prices[0].lacks, /price of gas/); assert.deepEqual(bare.levels.map(l => +l.kW.toFixed(6)), u.levels.map(l => +l.kW.toFixed(6)), "without prices the coldest that is hot enough comes first");
  // steam from surplus heat is an income; a plant of today makes none
  const own = heatUtilities(T, { utilities: [...usualLevels(), { id: "Own", utility: "steam", made: true, T_K: 60 + K, price: { price: 5, per: "GJ", currency: "USD" } }], operating: OP }), o = own.levels.at(-1);
  assert.ok(o.kW > 0 && o.cost_year < 0); assert.ok(!own.today.some(d => d.level === "Own")); assert.match(own.notes.join(" "), /only if somebody uses it/);
});

test("the operating cost and the levels agree: the same steam for each heater, the same amounts and the same money", () => {
  const levels_K = [239, 1136, 2859].map(P_kPa => steamSat({ P_kPa }).T_K), price = { price: 25, per: "t", currency: "USD" }, settings = { utilities: { ...OP.utilities, steam: price }, hours_per_year: 8000 };
  const list = [...levels_K.map((T_K, i) => ({ id: `S${i}`, utility: "steam", T_K })), { id: "CW", utility: "cooling water" }, { id: "CHW", utility: "chilled water" }];
  const u = heatUtilities(T, { utilities: list, operating: settings }), c = costFlowsheet(project, solved, { assumptions: { steam_levels_K: levels_K }, operating: settings }), of = new Map(u.levels.map(l => [l.id, l]));
  assert.equal(c.operating.utilities.uses.filter(x => x.utility !== "electricity").length, u.today.length);
  for (const d of u.today) { const x = c.operating.utilities.uses.find(q => q.id === d.id), l = of.get(d.level); assert.equal(x.utility, l.utility, d.id); near(x.T_K ?? x.T_in_K, l.T_in_K, 1e-6, d.id); near(x.duty_kW, d.kW, 1e-9, d.id); }
  const bought = c.operating.lines.filter(l => l.group === "utilities" && l.id !== "electricity").reduce((s, l) => s + l.cost_year, 0); near(bought / u.compare.today.cost_year, 1, 1e-9, "the utilities of the operating cost");
});

test("a design: every heater and cooler takes the first utility that keeps the smallest difference along its whole duty; a wrong one is refused", () => {
  const levels = pricedLevels(usualLevels(), { operating: OP }), d = evaluateNetwork(T, design, { levels }), by = Object.fromEntries(d.uncovered.map(x => [x.stream, x.level]));
  assert.deepEqual(by, { "E1:cold": "LP steam", "T1:condenser": "Cooling water", "T1:reboiler": "MP steam", "E2:hot": "Cooling water", "E3:hot": "Cooling water" }); for (const x of d.uncovered) assert.ok(x.level_dT_min_K >= 10 - 1e-3, x.stream);
  const { levels: _l, ...rest } = { ...d }, plain = evaluateNetwork(T, design), bare = JSON.parse(JSON.stringify(rest), (k, v) => (/^level/.test(k) ? undefined : v)); assert.deepEqual(bare, JSON.parse(JSON.stringify(plain)), "without levels nothing else changes");
  const u = heatUtilities(T, { levels, operating: OP, design: d }); near(Object.values(u.compare.design.by_level).reduce((a, b) => a + b, 0), d.remaining.hot_utility_kW + d.remaining.cold_utility_kW, 1e-6, "all heat of the design"); assert.ok(u.compare.design.cost_year < u.compare.today.cost_year && u.compare.design.cost_year > u.compare.least.cost_year);
  const heater = level => ({ exchangers: [{ id: "H1", cold: "T1:reboiler", utility: "hot", level }] }), study = networkStudy(T, { levels });
  assert.equal(study.evaluate(heater("HP steam")).exchangers[0].level, "HP steam"); refused(() => study.evaluate(heater("LP steam")), /H1: LP steam is not hot enough: it comes as close as 9\.8 K/); refused(() => study.evaluate(heater("X")), /no utility "X"/); refused(() => study.evaluate(heater("Cooling water")), /cools/);
  assert.match(evaluateNetwork(T, heater("LP steam")).notes.join(" "), /H1 names a utility/); refused(() => study.evaluate({ exchangers: [{ id: "X", hot: "E3:hot", cold: "E1:cold", duty_kW: 1, level: "HP steam" }] }), /two streams/);
  // two heaters in a row on one stream take two levels
  const two = networkStudy({ dTmin_K: 10, streams: [{ id: "C", kind: "cold", T_supply_K: 50 + K, T_target_K: 170 + K, duty_kW: 1200 }] }, { levels }).evaluate({ exchangers: [{ id: "H1", cold: "C", utility: "hot", duty_kW: 600 }, { id: "H2", cold: "C", utility: "hot", cold_after: "H1" }] }); assert.deepEqual(two.exchangers.map(x => x.level), ["LP steam", "MP steam"]);
});

test("a list that is wrong is refused with the reason; settings are saved as given", () => {
  const bad = (x, text) => refused(() => pricedLevels([x], { operating: OP }), text);
  bad({ id: "S", utility: "steam" }, /needs its pressure/); bad({ id: "S", utility: "steam", P_kPa: 239, T_K: 400 }, /needs its pressure/); bad({ id: "S", utility: "steam", P_kPa: 1e6 }, /does not condense/); bad({ id: "", utility: "steam" }, /without an id/); bad({ id: "S", utility: "air" }, /utility is "steam"/);
  bad({ id: "O", utility: "own fluid", T_in_K: 500 }, /two temperatures/); bad({ id: "O", utility: "own fluid", T_in_K: 500, T_out_K: 500 }, /must differ/); bad({ id: "C", utility: "cooling water", T_in_K: 300, T_out_K: 290 }, /it cools/); bad({ id: "F", utility: "fuel", T_K: 900 }, /no temperature/); bad({ id: "F", utility: "fuel", colour: 1 }, /unknown key/);
  bad({ id: "S", utility: "steam", P_kPa: 239, price: { from: "fuel", gives: 1.2 } }, /at most 1/); bad({ id: "S", utility: "steam", P_kPa: 239, price: { price: 3, per: "m3", currency: "USD" } }, /"per"/); bad({ id: "S", utility: "steam", P_kPa: 239, price: { from: "coal" } }, /"fuel" or "electricity"/); refused(() => pricedLevels([usualLevels()[0], usualLevels()[0]]), /used twice/);
  const saved = checkHeatSettings({ dTmin_K: 10, utilities: usualLevels() }); assert.deepEqual(saved, { utilities: usualLevels() }); assert.equal(checkHeatSettings({ utilities: [] }), null); refused(() => checkHeatSettings({ utilities: [{ id: "S", utility: "steam" }] }), /heatIntegration\.utilities/);
});

test("requests, the assistant and the command line: with a list, a saved list and none", () => {
  const plain = run({ capability: "heat_targets", input: { project } }), v = plain.value; assert.equal(v.utilities, undefined);
  const r = run({ capability: "heat_targets", input: { project, utilities: "usual", operating: OP } }); assert.equal(r.outcome, "ok", r.error?.message); const { utilities, ...rest } = r.value; assert.deepEqual(JSON.parse(JSON.stringify(rest)), JSON.parse(JSON.stringify(v)), "the targets do not change by a digit");
  assert.match(resultSummary(r), /LP steam +2\.39 +125\.9 +1442/); assert.match(resultSummary(r), /per year .* 482,000 \$/); assert.doesNotMatch(resultSummary(plain), /LP steam/);
  const p = { ...project, fugacity_project: 15, flowsheet: { ...project.flowsheet, heatIntegration: { utilities: usualLevels(), network: design.network ?? design } }, cost: { operating: OP } }, s = run({ capability: "heat_targets", input: { project: p } }); assert.equal(s.outcome, "ok", s.error?.message); assert.deepEqual(s.value.utilities.levels, utilities.levels); assert.ok(s.value.utilities.compare.design);
  assert.equal(run({ capability: "heat_targets", input: { project: p, utilities: "none" } }).value.utilities, undefined);
  const net = run({ capability: "heat_network", input: { project: p } }); assert.equal(net.outcome, "ok", net.error?.message); assert.match(resultSummary(net), /T1:reboiler +not placed +heating +MP steam/);
  const again = run({ capability: "heat_network", input: { targets: JSON.parse(JSON.stringify(v)), network: design.network ?? design, utilities: "usual", operating: OP } }); assert.equal(again.outcome, "ok", again.error?.message); assert.deepEqual(again.value.utilities.compare.design, net.value.utilities.compare.design);
  const hand = run({ capability: "heat_network", input: { targets: { dTmin_K: 10, streams: [{ id: "C", kind: "cold", T_supply_K: 300, T_target_K: 380, duty_kW: 100 }] }, network: { exchangers: [] }, utilities: "usual" } }); assert.equal(hand.outcome, "ok", hand.error?.message); assert.equal(hand.value.uncovered[0].level, "LP steam"); assert.equal(hand.value.utilities.compare.today, undefined);
  for (const [input, text] of [[{ project, utilities: "all" }, /"usual"/], [{ project, operating: OP }, /no list of utilities/], [{ project, utilities: [{ id: "S", utility: "steam" }] }, /pressure/]]) { const x = run({ capability: "heat_targets", input }); assert.equal(x.outcome, "invalid_input"); assert.match(x.error.message, text); }
  const dir = mkdtempSync(join(tmpdir(), "chepta-site-")), file = join(dir, "op.json"), root = fileURLToPath(new URL("..", import.meta.url)); writeFileSync(file, JSON.stringify(OP));
  try { const c = spawnSync(process.execPath, ["bin/chepta.mjs", "heat", "examples/heat-targets-benzene-toluene.chepta.json", "--utilities", "usual", "--operating-settings", file], { cwd: root, encoding: "utf8", timeout: 60000 }); assert.equal(c.status, 0, c.stderr); assert.match(c.stdout, /Least amount of each utility/); assert.match(c.stdout, /482,000 \$/); } finally { rmSync(dir, { recursive: true }); }
});

test("the page: start, add, change, take out, prices as typed, the comparison and the tables for Excel", () => {
  let s = L.startUtilities({ dTmin_K: 15 }, {}); assert.equal(s.utilities.length, 7); assert.equal(s.dTmin_K, 15); assert.deepEqual(L.noUtilities(s), { dTmin_K: 15 });
  for (const [k] of L.KINDS) { const a = L.addUtility(s, k, { t: T }); s = checkHeatSettings(a.settings); assert.ok(pricedLevels(s.utilities, { operating: OP }).some(l => l.id === a.id), k); } assert.equal(new Set(s.utilities.map(l => l.id)).size, 15);
  s = L.changeUtility(s, "LP steam", { P_kPa: 300 }); assert.equal(s.utilities[0].P_kPa, 300); s = L.dropUtility({ ...s, network: { exchangers: [{ id: "H", cold: "E1:cold", utility: "hot", level: "LP steam" }] } }, "LP steam"); assert.ok(!s.utilities.some(l => l.id === "LP steam")); assert.equal(s.network.exchangers[0].level, undefined);
  const mp = s.utilities[0]; assert.equal(L.priceShown(mp), "85"); assert.deepEqual(L.typedPrice(mp, "fuel", 80), { from: "fuel", gives: 0.8 }); assert.deepEqual(L.typedPrice(mp, "EUR|t", 30), { price: 30, per: "t", currency: "EUR" }); assert.equal(L.typedPrice(mp, "EUR|t", null), null); assert.deepEqual(L.priceWays(mp).map(w => w.key), ["USD|t", "EUR|t", "USD|GJ", "EUR|GJ", "fuel"]);
  assert.equal(L.priceWays({ id: "CW", utility: "cooling water" }, OP)[0].label, "as on the Cost page"); assert.deepEqual(L.energyNeeded({ utilities: usualLevels() }), ["fuel"]); assert.deepEqual(L.energyChoices("fuel").map(c => c.text), ["United States, 2025: 4.57 $/GJ", "Germany, 2025: 0.0566 €/kWh"]);
  const site = L.siteOf({ settings: { utilities: usualLevels() }, cost: { operating: OP } }), d = evaluateNetwork(T, design, { levels: site.levels }), u = site.answer(T, d); assert.equal(L.siteOf({ settings: null }), null);
  assert.deepEqual(L.compareRows(u, true), { heads: ["Today", "Least, one hot and one cold", "Least, all utilities", "With your design"], rows: [["LP steam", "588", "–", "1,442", "44"], ["MP steam", "2,556", "2,599", "1,157", "2,556"], ["Cooling water", "3,071", "2,526", "2,526", "2,527"]], cost: ["584,000", "482,000", "482,000", "483,000"] }); assert.match(L.costLine(u), /584,000 \$ a year today and 482,000 \$ at the least/);
  const names = designTables(d, { uses: u, network: design, streams: T.streams, blocks: new Map(project.flowsheet.blocks.map(b => [b.id, b])), title: "", T: x => x, unit: "K" }).tables.map(x => x.name); assert.ok(names.includes("Utilities") && names.includes("Cost of the utilities"));
  const cold = L.siteOf({ settings: { utilities: [{ id: "LP", utility: "steam", P_kPa: 239 }] } }).answer(T); assert.match(L.unserved(cold).join(" "), /cannot be served.*no utility for/s);
});
