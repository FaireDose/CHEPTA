// "Running the plant" in the Cost tab without its page (src/ui/cost-running-logic.js; decision 2026-12-27-03): every number is costFlowsheet's, prices as they
// are typed, roles and the product, steam by level, what is missing and where it is given, the project round trip, the files, and private prices that must
// not leak. All prices typed in here are invented. The page itself is checked in a browser: scripts/check-cost-screen.mjs.
// Method (docs/METHOD_SELECTION.md): the example projects as they are.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as L from "../src/ui/cost-logic.js";
import * as R from "../src/ui/cost-running-logic.js";
import { flowsheetRun } from "../src/flowsheet/document.js";
import { costFlowsheet } from "../src/cost/cost.js";
import { DEFAULTS, UTILITIES } from "../src/cost/operating-settings.js";
import { suggestedPrices } from "../src/cost/prices.js";
import { readOwnPrices } from "../src/cost/own-prices.js";
import { applyPatch } from "../src/ui/app-logic.js";
import { projectOf, projectText, stateFromProject } from "../src/ui/project.js";

const root = new URL("../examples/", import.meta.url), solved = new Map();
const at = f => solved.get(f) ?? (solved.set(f, (() => { const p = JSON.parse(readFileSync(new URL(`${f}.chepta.json`, root), "utf8")); return { project: p, flowsheet: p.flowsheet, userData: p.user_data ?? null, result: flowsheetRun(p).result }; })()), solved.get(f));
const whole = (f, cost = null, more = {}) => L.estimate({ ...at(f), cost, operating: true, ...more }), run = (f, cost, more) => whole(f, cost, more).operating;
const usd = (price, per, more = {}) => ({ price, per, currency: "USD", ...more });
/** The recycle example with every price, set as the page sets it. */
function full() {
  let c = R.setProduct(null, "S3"); c = R.setRun(c, ["product", "component"], "ethanol"); c = R.setRun(c, ["product", "price"], usd(1.1, "kg"));
  c = R.setRun(c, ["streams", "S1"], usd(0.7, "kg", { of: "ethanol", low: 0.6, high: 0.85 })); c = R.setRun(c, ["streams", "S6"], usd(5, "t", { role: "waste" }));
  c = R.setSteam(c, 385, usd(25, "t", { low: 18, high: 35 }), false); c = R.setRun(c, ["labour"], usd(50000, "year", { people: 5 }));
  return R.setAssumed(c, "hours_per_year", 8000);
}

test("every number is the engine's; the machines are the same with and without the running cost", () => {
  const { project, result } = at("flowsheet-recycle"), c = full();
  assert.deepEqual(whole("flowsheet-recycle", c), costFlowsheet({ ...project, fugacity_project: 15, cost: c }, result));
  assert.deepEqual(whole("flowsheet-recycle").machines, L.estimate({ ...at("flowsheet-recycle") }).machines);
  const o = run("flowsheet-recycle", c);
  assert.equal(o.complete, true); assert.equal(R.missingGroups(o).length, 0);
  assert.deepEqual(R.perKgWords(o.cost_per_kg), { text: R.perKgText(o.cost_per_kg.price), range: o.cost_per_kg.range.map(R.perKgText).join(" to ") });
});

test("nothing is filled in: a new project has no price, and its section stays empty", () => {
  for (const f of readdirSync(root).filter(x => x.endsWith(".chepta.json")).map(x => x.replace(".chepta.json", ""))) {
    const c = whole(f), o = c.operating;
    assert.equal(c.cost_section, null, f);
    assert.ok(o.lines.every(l => l.price == null), `${f}: a price that nobody gave`);
    assert.equal(R.setAssumed(null, "interest", DEFAULTS.interest), null, "a starting value is not written");
    // every missing thing has a place where it is given
    const groups = R.missingGroups(o, c.machines), ids = groups.flatMap(g => g.items);
    assert.ok(groups.length && groups.every(g => g.items.length && g.items.every(i => i.go)), `${f}: ${JSON.stringify(groups)}`);
    assert.ok(o.missing.every(m => m.what !== "price" || ids.some(i => i.id === m.id)), f);
    for (const t of [...groups.map(g => g.text), ...R.runRemarks(o)]) assert.doesNotMatch(t, /[a-z]_[a-zA-Z]|\b(assume|size)\.[a-z]/, `${f}: ${t}`);
  }
  assert.deepEqual(R.missingGroups(run("tpa-recrystallization"), whole("tpa-recrystallization").machines).map(g => g.key), ["product", "price", "leaves", "labour", "power-CR1", "machine"]);
  assert.deepEqual(R.missingGroups(run("tpa-recrystallization"), whole("tpa-recrystallization").machines)[4].items[0].go, ["machine", "CR1", "residence_s"]);
});

test("a price as typed: complete, wrong, or still lacking something", () => {
  const d = (x = {}) => ({ price: "", unit: "USD|kg", low: "", high: "", year: "", suggested: "", ...x });
  assert.deepEqual(R.priceEntry(d({ price: "0,7", low: "0.6" }), "stream"), { entry: { price: 0.7, per: "kg", currency: "USD", low: 0.6 } });
  assert.deepEqual(R.priceEntry(d({ price: "2.000" }), "stream").wrong[0], "price");
  assert.deepEqual(R.priceEntry(d({ price: "3", high: "x" }), "stream").wrong[0], "high");
  assert.match(R.priceEntry(d({ price: "5" }), "out").lacks, /sold or waste/); assert.match(R.priceEntry(d({ role: "waste" }), "out").lacks, /0 if it costs nothing/);
  assert.deepEqual(R.priceEntry(d({ role: "waste", price: "0", unit: "EUR|t" }), "out").entry, { price: 0, per: "t", currency: "EUR", role: "waste" });
  assert.match(R.priceEntry(d({ price: "20", unit: "EUR|hour" }), "labour").lacks, /number of people/);
  assert.match(R.priceEntry(d({ people: "4", suggested: "wage-eu-2025" }), "labour").lacks, /hours that one person/);
  assert.deepEqual(R.priceEntry(d({ people: "4", suggested: "wage-eu-2025", hours_per_person: "1700" }), "labour").entry, { suggested: "wage-eu-2025", people: 4, hours_per_person: 1700 });
  assert.deepEqual(R.priceEntry(d({ people: "0" }), "labour").entry, { people: 0 });
  assert.deepEqual(R.priceEntry(d({ price: "900000", unit: "EUR|" }), "plant").entry, { price: 900000, currency: "EUR" });
  // saved, shown and typed again: the same price
  for (const [e, kind] of [[{ price: 25, per: "t", currency: "USD", year: 2024, low: 18, high: 35, note: "offer" }, "steam"], [{ suggested: "gas-de-2025" }, "fuel"], [{ price: 3, per: "kmol", currency: "EUR", role: "by-product", of: "ethanol" }, "out"], [{ price: 30, per: "hour", currency: "EUR", people: 2, hours_per_person: 1700 }, "labour"]]) assert.deepEqual(R.priceEntry(R.draftOf(e, "USD|kg"), kind).entry, e);
});

test("units and official statistics come from the engine, by name, place, year and source", () => {
  assert.deepEqual(R.unitsFor("steam", "t")[0], "t"); assert.ok(R.unitsFor("cooling water", "m³")[0] === "m3" && R.unitsFor("cooling water").includes("GJ"));
  assert.ok(!R.unitsFor("electricity").includes("kg")); assert.deepEqual(R.unitsFor("labour"), ["hour", "year"]);
  for (const u of [...UTILITIES, "electricity sold", "stream", "product"]) assert.ok(R.unitsFor(u).length, u);
  const listed = ["electricity", "fuel", "labour"].flatMap(k => R.officialFor(k).flatMap(([, l]) => l));
  assert.deepEqual(listed.map(s => s.id).sort(), suggestedPrices().map(s => s.id).sort(), "every one is offered once");
  for (const s of listed) { assert.ok(s.text.includes(s.place) && s.text.includes(String(s.year))); assert.match(R.official(s.id).link, /^https:/); }
  assert.deepEqual(R.officialFor("steam"), []); assert.deepEqual(R.officialFor("electricity").map(([who]) => who), ["US Energy Information Administration", "Eurostat"]);
});

test("the product and the roles: what was said of a stream stays with it", () => {
  let c = R.setRun(R.setProduct(null, "S3"), ["product", "price"], usd(1.1, "kg"));
  c = R.setProduct(c, "S6");
  assert.deepEqual(c.operating, { product: { stream: "S6" }, streams: { S3: { ...usd(1.1, "kg"), role: "by-product" } } });
  assert.ok(run("flowsheet-recycle", c).lines.find(l => l.id === "S3").cost_year < 0, "a by-product is an income");
  assert.deepEqual(R.setProduct(c, "S3").operating, { product: { stream: "S3", price: usd(1.1, "kg") } });
  assert.deepEqual(R.setRole(c, "S3", "waste").operating.streams.S3.role, "waste");
  // the product becomes waste: what it was sold for is not what its disposal costs
  assert.equal(R.setRole(R.setProduct(c, "S3"), "S3", "waste"), null);
  assert.equal(R.setRole(null, "S6", "waste"), null, "a role without a price is not saved");
  // a price per kmol is no selling price per kg: it is not carried over
  assert.deepEqual(R.setProduct({ operating: { streams: { S3: usd(9, "kmol", { role: "by-product" }) } } }, "S3").operating, { product: { stream: "S3" } });
  const s = R.crossing(at("flowsheet-recycle"));
  assert.deepEqual(s.map(x => [x.id, x.direction]), [["S1", "in"], ["S3", "out"], ["S6", "out"]]);
});

test("steam: one price for all, or one for each level; a level without its own shows the one it pays", () => {
  const levels = [{ id: "steam 120 °C", T_K: 393.15 }, { id: "steam 180 °C", T_K: 453.15 }];
  let c = R.setSteam(null, 393.15, usd(25, "t"), false);
  assert.deepEqual(c.operating.utilities.steam, usd(25, "t"));
  c = R.splitSteam(c, levels); assert.equal(c.operating.utilities.steam.length, 2);
  c = R.setSteam(c, 453.15, usd(32, "t"), true);
  assert.deepEqual(c.operating.utilities.steam.map(x => x.price), [25, 32]);
  c = R.setSteam(c, 393.15, null, true);
  assert.deepEqual([R.steamEntry(c.operating.utilities.steam, 393.15).entry.price, R.steamEntry(c.operating.utilities.steam, 393.15).own], [32, false]);
  assert.equal(R.setSteam(c, 453.15, null, true), null);
  assert.deepEqual(R.steamLevels(run("flowsheet-recycle")).map(l => l.id), run("flowsheet-recycle").lines.filter(l => /^steam/.test(l.id)).map(l => l.id));
});

test("starting values: marked as CHEPTA's, changed, and back", () => {
  const c = R.setAssumed(R.setAssumed(null, "interest", 0.13), "overhead", 0.5);
  assert.deepEqual(c.operating, { interest: 0.13, shares: { overhead: 0.5 } });
  assert.deepEqual(run("heater-flash", c).assumptions.filter(a => a.yours).map(a => a.key), ["interest", "overhead"]);
  assert.equal(R.setAssumed(R.setAssumed(c, "interest", null), "overhead", DEFAULTS.overhead), null);
  for (const a of run("heater-flash").assumptions) { assert.ok(R.ASSUMED_WORDS[a.key], a.key); assert.doesNotMatch(R.assumedUnit(a).unit, /share|\//); }
});

test("digits: none is lost, none promises too much", () => {
  assert.deepEqual([0.001, 0.012, 0.0513, 0.05, 0.861, 1.2, 15.36, -0.0042, 0].map(R.perKgText), ["0.001 $", "0.012 $", "0.0513 $", "0.05 $", "0.86 $", "1.20 $", "15.4 $", "-0.0042 $", "0.00 $"]);
  assert.equal(R.amountText(67228091, "kg"), "67,200 t"); assert.equal(R.amountText(33545, "m³"), "33,500 m³"); assert.equal(R.amountText(950, "kg"), "950 kg");
});

test("the project keeps the settings; an old setting that no longer fits is an error the page can name", () => {
  const c = full(), state = applyPatch(stateFromProject(JSON.stringify(at("flowsheet-recycle").project)), { cost: c }), again = stateFromProject(projectText(projectOf(state)));
  assert.deepEqual(again.cost, c);
  assert.equal(run("flowsheet-recycle", again.cost).cost_per_kg.price, run("flowsheet-recycle", c).cost_per_kg.price);
  const old = R.setRun(null, ["streams", "S1"], usd(1, "kg", { of: "methane" }));
  assert.throws(() => run("flowsheet-recycle", old), e => e.code === "BAD_INPUT" && /^S1: it holds no "methane"/.test(L.plainText(e.message)));
  assert.ok(L.estimate({ ...at("flowsheet-recycle"), cost: old, operating: false }).total.price > 0, "the machines keep their price");
});

test("the files hold the answer, what is missing and what they are not", () => {
  const o = run("flowsheet-recycle", full()), csv = R.runCsvFile(o), [sum, lines] = R.runSheets(o, { title: "Test plant" });
  assert.match(csv, /An estimate, not an offer\./); assert.ok(csv.includes(o.profit.text.slice(0, 20)));
  assert.equal(lines.rows.length, 2 + o.lines.length); assert.equal(lines.rows[0][0], L.NOT_AN_OFFER);
  assert.equal(sum.rows.find(r => String(r[0]).startsWith("Cost per kg of"))[1], +o.cost_per_kg.price.toPrecision(4));
  const open = run("tpa-recrystallization");
  assert.match(R.runCsvFile(open), /Not complete, missing:/); assert.ok(R.runSheets(open)[0].rows.some(r => r[0]?.v === "Missing"));
});

test("private prices: used, in no project; without the file only a note that there was one", () => {
  const prices = R.readRunFile(JSON.stringify({ streams: { S1: usd(0.7331, "kg", { note: "ZORBLAX" }) }, utilities: { steam: usd(27.913, "t") } })), secret = /7331|27[.,]9|ZORBLAX/;
  const c = R.useRunFile(R.setRun(null, ["streams", "S6"], usd(5, "t", { role: "waste" })), true), a = whole("flowsheet-recycle", c, { prices });
  assert.equal(a.operating.lines.find(l => l.id === "S1").price.text, "0.7331 $/kg");
  const text = projectText(projectOf(applyPatch(stateFromProject(JSON.stringify(at("flowsheet-recycle").project)), { cost: c })));
  assert.doesNotMatch(text, secret); assert.doesNotMatch(JSON.stringify(a.cost_section), secret); assert.match(text, /"operating_price_file"/);
  assert.ok(run("flowsheet-recycle", c).lines.find(l => l.id === "S1").price == null);
  assert.equal(R.useRunFile(R.useRunFile(null, true), false), null);
  assert.throws(() => R.readRunFile("price;1"), /not JSON/); assert.throws(() => R.readRunFile("{\"interest\":0.1}"), /unknown field/);
  // and the rows of the machine price file are not in the files of the running cost either
  const file = readOwnPrices("equipment,size,unit,material,max. pressure in bar,price,currency,year,includes\nheat exchanger,10,m2,carbon steel,10,31847,USD,2025,ZORBLAX quote\nheat exchanger,50,m2,carbon steel,10,78123,USD,2025,ZORBLAX quote\n");
  const o = run("heater-flash", L.useFile(null, ["E1"], true), { file });
  assert.doesNotMatch(R.runCsvFile(o) + JSON.stringify(R.runSheets(o)), /31,?847|78,?123|ZORBLAX/);
});

test("fields are chosen by what a machine is and does, never by the words of a sentence", () => {
  for (const f of ["heater-flash", "tpa-recrystallization", "evaporator-citric-acid", "crystallizer-succinic-acid"]) {
    const c = whole(f), { result } = at(f), types = new Map(at(f).flowsheet.blocks.map(b => [b.id, b.type]));
    for (const m of c.machines.filter(x => ["heat exchanger", "condenser", "kettle reboiler"].includes(x.kind))) {
      const silent = { ...m, assumptions: [], reason: null }, use = c.operating.utilities.uses.find(u => u.id === m.id), fields = L.assumeFields(silent, types.get(m.block), L.utilitySide(silent, c.operating, result));
      assert.deepEqual([fields.includes("steam_K"), fields.includes("coolant_K")], [use?.utility === "steam", ["cooling water", "chilled water", "brine"].includes(use?.utility)], `${f}, ${m.id}`);
    }
  }
  // a cooler that no coolant of the list can serve, and a compressor on something that was not named: each leads to its field
  const o = missing => ({ missing, utilities: { uses: [], raised: [] } }), go = (m, machine, result) => R.missingGroups(o([m]), [machine], result)[0].items[0].go;
  assert.deepEqual(go({ what: "utility", id: "E1", text: "x", give: "y", effect: "raises" }, { id: "E1", block: "E1", kind: "heat exchanger", simulated: true }, { blocks: { E1: { duty_kW: -500 } } }), ["machine", "E1", "coolant_K"]);
  assert.deepEqual(go({ what: "utility", id: "T1-reboiler", text: "x", give: "y", effect: "raises" }, { id: "T1-reboiler", part: "reboiler", block: "T1", kind: "heat exchanger", simulated: true }, { blocks: { T1: { duty_kW: 0 } } }), ["machine", "T1-reboiler", "steam_K"]);
  assert.deepEqual(go({ what: "power", id: "K1", text: "x", give: "y", effect: "raises" }, { id: "K1", block: "K1", kind: "compressor", simulated: true }), ["machine", "K1", "driver"]);
  assert.deepEqual(go({ what: "power", id: "CV-1", text: "x", give: "y", effect: "raises" }, { id: "CV-1", kind: "other", simulated: false }), ["machine", "CV-1", "power_kW"]);
});
test("the headline's words follow the fields of the answer", () => {
  const o = run("tpa-recrystallization"); assert.equal(R.openIncome(o), "before any income from V1, V2, V3, CRYSTALS, LIQUOR");
  const f = run("flowsheet-recycle", full()); assert.equal(R.openIncome(f), null);
  assert.ok(f.profit.text.endsWith(R.paybackText(f.profit).replace(/^The/, "the")));
});

test("the answer as one table: its parts add up to the total, with and without tax; the operating time in percent", () => {
  assert.equal(R.timePercent(7884), 90); assert.equal(R.hoursOf(90), 7884); assert.equal(R.hoursOf(R.timePercent(8760)), 8760);
  assert.deepEqual([R.kgCell(0.0012, 2.39), R.kgCell(0.6, 2.39), R.kgCell(-0.31, 0.6865), R.kgCell(0, 2.39), R.kgCell(0.002, 0.0234)], ["< 0.01", "0.60", "−0.310", "0.00", "0.0020"]);
  assert.deepEqual([R.yearCell(1528412), R.yearCell(-63140)], ["1,530,000", "−63,100"]);
  const lines = [{ group: "raw materials", cost_year: 60 }, { group: "by-products", cost_year: -10 }, { group: "capital", cost_year: 50 }, { group: "waste", cost_year: null }], groups = { "raw materials": 60, "by-products": -10, capital: 50, waste: 0 };
  const o = { lines, groups, missing: [], year_total: { price: 100, range: [80, 130] }, cost_per_kg: { price: 2, range: [1.6, 2.6] } };
  for (const answer of [o, { ...o, after_tax: { cost_per_kg: { price: 2.4, range: [1.9, 3] } } }]) {
    const rows = R.summaryRows(answer), parts = rows.filter(r => !r.kind), total = rows.find(r => r.kind === "sum"), sum = k => parts.reduce((s, r) => s + r[k], 0);
    assert.ok(Math.abs(sum("kg") - total.kg) < 1e-12); assert.ok(Math.abs(sum("year") - total.year) < 1e-9); assert.ok(Math.abs(sum("share") - 1) < 1e-12);
    assert.equal(total.kg, answer.after_tax ? 2.4 : 2); assert.equal(rows.some(r => r.what === "Tax and building time"), !!answer.after_tax); assert.ok(!parts.some(r => r.what === "Waste"), "nothing without a price");
    assert.deepEqual(rows.slice(-2).map(r => r.kg), answer.after_tax ? [1.9, 3] : [1.6, 2.6]);
  }
  assert.equal(R.summaryRows({ ...o, cost_per_kg: null })[0].kg, null, "without a product only the year"); assert.deepEqual(R.summaryRows({ ...o, lines: [] }), []);
});
