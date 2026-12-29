// Electricity and gas for industry by country (decision 2026-12-29-02): the table against the printed statistics, the names, and that nothing is used unasked.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as CHEPTA from "../src/index.js";
import { run } from "../src/api/dispatcher.js";
import { resultSummary } from "../src/api/mcp.js";
import { ENERGY_NOTES, energyPrices, energyPricesText, namedEnergyPrice } from "../src/cost/energy-prices.js";
import { readPrice, suggestedPrices } from "../src/cost/prices.js";

const read = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8")), RAW = read("validation/data/cost/energy-prices.json"), COST = read("src/data/cost.json");
const near = (a, b, rel, text) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${text}: ${a} against ${b}`);
const row = (country, energy, size) => energyPrices({ what: energy, country }).rows.find(r => r.size === size);

test("energy prices: every European value is the mean of the two printed half-years, and a missing half leaves the year missing", () => {
  const rows = energyPrices().rows; let checked = 0, empty = 0;
  for (const [code, p] of Object.entries(RAW.eurostat)) for (const energy of ["electricity", "gas"]) for (const [size, by] of Object.entries(p[energy])) {
    const r = rows.find(x => x.code === (code === "EU27_2020" ? "EU" : code) && x.energy === energy && x.size === size), seen = t => { const [v, f] = by[t] ?? [null, ""]; return v && !f.includes("C") ? v : null; };
    for (const year of [2023, 2024, 2025]) {
      const a = seen(`${year}-S1`), b = seen(`${year}-S2`), v = r?.values[year] ?? null;
      if (a == null || b == null) { assert.equal(v, null, `${code} ${energy} ${size} ${year}`); empty++; } else { near(v, 500 * (a + b), 1e-5, `${code} ${energy} ${size} ${year}`); checked++; }
    }
  }
  assert.ok(checked > 250 && empty > 30, `${checked} means, ${empty} missing`);
});

test("energy prices: Germany and the United States by hand, in money and in dollars", () => {
  const de = row("Germany", "electricity", "medium"), big = row("DE", "gas", "large"), us = row("United States", "electricity", "all"), gas = row("US", "gas", "all"), eur = COST.usd_per_eur.annual_mean["2025"];
  near(de.values["2025"], 192.7, 1e-9, "0.1932 and 0.1922 €/kWh"); near(de.usd, 192.7 * eur, 1e-5, "in dollars");
  near(big.values["2025"], 46.5, 1e-9, "0.0500 and 0.0430 €/kWh");
  near(us.values["2025"], 85.1, 1e-9, "8.51 cents per kWh"); near(gas.values["2025"], 5 / 1.037 * 3.6 / 1.05505585262, 1e-5, "5.00 $ per 1,000 cubic feet");
  assert.equal(us.states.length, 2); assert.ok(us.states[0].price < 85.1 && us.states[1].price > 85.1);
  const uk = row("United Kingdom", "electricity", "medium"); near(uk.usd, uk.values["2025"] * eur / RAW.gbp_per_eur["2025"], 1e-5, "pounds in dollars");
});

test("energy prices: the names are those of the short list where it has them, with the same price", () => {
  const short = suggestedPrices().filter(s => ["electricity", "fuel"].includes(s.what)), takes = energyPrices().rows.map(r => r.take).filter(Boolean);
  assert.equal(new Set(takes).size, takes.length, "each name once");
  for (const s of short) { assert.ok(takes.includes(s.id), s.id); near(readPrice({ suggested: s.id }, "x").value, readPrice({ price: namedEnergyPrice(s.id).price, per: "MWh", currency: s.currency }, "x").value, 2e-3, s.id); }
  for (const id of takes) { const what = id.startsWith("gas") ? "fuel" : "electricity", p = readPrice({ suggested: id }, "x", { what, takes: ["GJ"] }); assert.ok(p.value > 0 && /official statistics, chosen by you: .*2025/.test(p.how), id); }
  const p = readPrice({ suggested: "electricity-de-2025-large" }, "x", { what: "electricity" });
  near(p.value, 144.35 * COST.usd_per_eur.annual_mean["2025"] / 3.6, 1e-9, "€ per MWh in $ per GJ"); assert.match(p.how, /Germany, 2025; use of 70,000 to 149,999 MWh a year, with network and taxes/);
  assert.throws(() => readPrice({ suggested: "electricity-is-2025-large" }, "x", { what: "electricity" }), /there is no suggested price/, "Iceland publishes no large size");
  assert.throws(() => readPrice({ suggested: "gas-at-2025-large" }, "x", { what: "electricity" }), /is for fuel, not for electricity/);
});

test("energy prices: library, assistant and command line; nothing is put into a cost unasked", () => {
  const r = run({ capability: "energy_prices", input: { what: "gas", country: "Germany" } });
  assert.equal(r.outcome, "ok"); assert.deepEqual(r.value.rows.map(x => x.take), ["gas-de-2025", "gas-de-2025-large"]); assert.match(resultSummary(r), /never put one in unasked[\s\S]*gas-de-2025-large/); assert.doesNotMatch(resultSummary(r), /Electricity, medium/);
  assert.equal(run({ capability: "energy_prices", input: { country: "Atlantis" } }).outcome, "invalid_input");
  assert.equal(CHEPTA.energyPrices({ country: "FR" }).rows.length, 4);
  const cli = (...a) => spawnSync(process.execPath, ["bin/chepta.mjs", "cost", ...a], { encoding: "utf8", cwd: new URL("..", import.meta.url) }), all = cli("--energy-prices"), one = cli("--energy-prices", "electricity", "--country", "Germany");
  assert.equal(all.status, 0); assert.match(all.stdout, /Kosovo +68\.\d +69\.4 +– +– +–/); assert.match(one.stdout, /Country +2023 +2024 +2025 +\$ in 2025 +1st half 2026[\s\S]*Germany +204 +205 +193 € +218 +174 p/); assert.doesNotMatch(one.stdout, /Natural gas/);
  assert.equal(cli("--energy-prices", "oil").status, 1); assert.equal(cli("--country", "Germany", "examples/flowsheet-recycle.chepta.json").status, 1);
  const c = run({ capability: "cost_flowsheet", input: { project: read("examples/flowsheet-recycle.chepta.json"), operating: true } });
  assert.equal(c.outcome, "ok"); assert.ok(c.value.operating.missing.length, "prices are still asked");
  assert.match(energyPricesText(), /no customer of this size/); for (const s of Object.values(ENERGY_NOTES)) assert.ok(s.split(/[.;:] /).every(x => x.split(" ").length <= 32), s);
});
