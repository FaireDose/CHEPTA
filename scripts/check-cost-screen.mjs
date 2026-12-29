// A browser check, run by hand (not part of `npm test`): the Cost tab of the built workbench, as a person uses it.
//  1. the states: a flowsheet that changed since it was solved shows no price; a machine without a price says what to give;
//  2. changes with the mouse and the keyboard: undo, reset, own price, leave out, added equipment, a wrong value;
//  3. the person's price file: its content is looked for in the project, the browser's storage, the console, every request
//     and both downloads;
//  4. running the plant: what is missing leads to its field, prices, roles, official statistics, people, starting values, undo, a private price file
//     that is looked for in the same places, nothing old after a change of the flowsheet, settings that no longer fit;
//  5. no sideways scroll of the page from 375 to 1680 px, light and dark, in both parts.
// Needs `npm run build` and the preinstalled Playwright and Chromium. All prices typed in here are invented.
//   node scripts/check-cost-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-cost-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script");
const browser = await chromium.launch();

/** The workbench with an example, its Cost tab open. */
async function open(example, { project = null, width = 1280, height = 900, scheme = "light" } = {}) {
  const file = join(dir, `${example}-${width}-${scheme}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${(project ? JSON.stringify(project) : read(`examples/${example}.chepta.json`)).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, acceptDownloads: true }), said = [], sent = [], errors = [];
  page.on("console", m => said.push(m.text())); page.on("pageerror", e => errors.push(e.message)); page.on("request", r => sent.push(r.url() + (r.postData() ?? "")));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`), calm = () => page.waitForTimeout(60);
  const press = async k => { await at(k).click(); await calm(); }, cost = () => page.evaluate(() => w.state.cost ?? null), focus = () => page.evaluate(() => document.activeElement?.dataset?.fk ?? null);
  const type = async (k, v) => { await at(k).fill(v); await page.keyboard.press("Tab"); await calm(); }, wrong = () => page.locator(".fa-cost-wrong").allInnerTexts();
  await press("tab-cost"); await at("cost-total").waitFor();
  return { page, at, press, type, cost, focus, wrong, calm, said, sent, errors };
}
const shot = (page, name) => (shots ? page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) : null);

const parts = [];   // each has a browser window of its own: they run at the same time
// ---- 1 and 2: states and changes
parts.push((async () => {
  const { page, at, press, type, cost, focus, wrong, calm, errors } = await open("tpa-recrystallization");
  assert.match(await at("cost-total").innerText(), /at least/);
  await press("cost-give-CR1");
  assert.equal(await focus(), "cost-f-CR1-volume_m3", "the link of a missing machine leads to its field");
  await type("cost-f-CR1-residence_s", "1800");
  assert.deepEqual(await cost(), { machines: { CR1: { assume: { residence_s: 1800 } } } });
  assert.equal(await focus(), "cost-f-CR1-tank_fill", "Tab goes on to the next field");
  await type("cost-f-CR1-volume_m3", "-3");
  assert.match((await wrong())[0], /must be above 0/); assert.equal(await at("cost-f-CR1-volume_m3").inputValue(), "-3");
  // a press right after typing is not lost
  await at("cost-f-CR1-volume_m3").fill(""); await press("cost-row-D1");
  assert.equal(await page.locator(".fa-cost-row.is-open").getAttribute("data-machine"), "D1");
  await type("cost-f-D1-volume_m3", "2.5"); await at("cost-f-D1-material").selectOption("carbon steel"); await calm();
  await press("cost-f-D1-reset"); assert.equal((await cost()).machines.D1, undefined); assert.equal(await focus(), "cost-row-D1");
  await page.keyboard.press("Control+z"); await calm(); assert.deepEqual((await cost()).machines.D1, { size: { volume_m3: 2.5 }, material: "carbon steel" });
  await press("fs-undo"); assert.deepEqual((await cost()).machines.D1, { size: { volume_m3: 2.5 } }, "the toolbar's Undo acts on the page that is shown");
  await press("cost-row-D2"); await press("cost-fold-price"); await at("cost-f-D2-own").fill("20.000"); await press("cost-f-D2-own-use"); assert.match((await wrong())[0], /thousands mark/);
  await at("cost-f-D2-own").fill("20000"); await at("cost-f-D2-own-currency").selectOption("EUR"); await at("cost-f-D2-own-year").fill("2024"); await press("cost-f-D2-own-use");
  assert.deepEqual((await cost()).machines.D2.own_price, { price: 20000, currency: "EUR", year: 2024, includes: "purchased" });
  await press("cost-row-PU1"); await press("cost-f-PU1-leave"); assert.equal(await at("cost-row-PU1").count(), 0);
  await press("cost-back-PU1"); assert.equal(await focus(), "cost-row-PU1");
  await press("cost-add"); await at("cost-new-volume_m3").fill("500"); await page.keyboard.press("Enter"); await calm(); assert.match((await wrong())[0], /material/);
  await at("cost-new-material").selectOption("carbon steel"); await press("cost-new-go");
  assert.deepEqual((await cost()).items, [{ id: "TK-1", kind: "storage tank", size: { volume_m3: 500 }, material: "carbon steel", pressure_bar: 0 }]);
  await press("cost-confirm-all"); assert.equal(await at("cost-propose").count(), 0);
  await shot(page, "changes");
  // the project keeps it all
  const kept = JSON.stringify(await cost());
  assert.equal(await page.evaluate(() => { const p = JSON.parse(JSON.stringify(w.save())); w.load(p); return JSON.stringify(w.state.cost); }), kept);
  await calm(); assert.equal(await at("cost-undo").isDisabled(), true, "the steps back belong to the project that was open");
  // changed since it was solved: no price on the page
  await press("fs-auto");
  await page.evaluate(() => { const f = JSON.parse(JSON.stringify(w.state.flowsheet)); f.blocks.find(b => b.type === "feed").spec.T_K += 1; w.update({ flowsheet: f }); });
  await at("cost-none").waitFor(); assert.match(await at("cost-none").innerText(), /has changed since/); assert.doesNotMatch(await page.locator(".fa-cost").innerText(), /\d \$/);
  await shot(page, "changed");
  await press("cost-solve"); await at("cost-total").waitFor({ timeout: 30000 });
  assert.deepEqual(errors, []); await page.close();
})());

// ---- 3: the price file
parts.push((async () => {
  const { page, at, press, cost, calm, said, sent, errors } = await open("heater-flash");
  const secrets = ["31847", "78123", "ZORBLAX", "4711"], csv = ["equipment,size,unit,material,max. pressure in bar,price,currency,year,includes",
    "heat exchanger,10,m2,carbon steel,10,31847,USD,2025,ZORBLAX quote", "heat exchanger,50,m2,carbon steel,10,78123,USD,2025,ZORBLAX quote", "pump,4711,m3/h,carbon steel,10,cheap,USD,2025,ZORBLAX"].join("\n");
  await press("cost-fold-file");
  await page.locator(".fa-cost input[type=file]").setInputFiles({ name: "ZORBLAX-prices.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }); await calm();
  assert.match(await at("cost-file-read").innerText(), /2 rows read\. 1 of 2 machines/); assert.match(await at("cost-file-errors").innerText(), /Row 4, column "price"/);
  assert.equal(await cost(), null, "a file that only stands beside leaves no trace");
  await press("cost-use-E1-yes"); assert.deepEqual(await cost(), { own_price_file: { used: true, machines: ["E1"] } });
  await shot(page, "price-file");
  const files = [];
  for (const k of ["cost-xlsx", "cost-csv"]) { const [d] = await Promise.all([page.waitForEvent("download"), at(k).click()]); files.push(readFileSync(await d.path(), "utf8")); }
  assert.match(files[1], /An estimate, not an offer/);
  await page.waitForTimeout(1200);   // the automatic copy of the project
  const places = await page.evaluate(async () => ({ project: JSON.stringify(w.save()), state: JSON.stringify(w.state), local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }), databases: JSON.stringify(await indexedDB.databases?.() ?? []), address: location.href }));
  assert.match(places.local, /own_price_file/, "the automatic copy was written");
  for (const [where, text] of Object.entries({ ...places, excel: files[0], csv: files[1], console: said.join("\n"), requests: sent.join("\n") })) for (const s of secrets) assert.ok(!text.includes(s), `${s} of the price file is in: ${where}`);
  // opened again: the file is gone, CHEPTA's own estimate stands there, and the page says why
  await page.evaluate(() => w.load(JSON.parse(JSON.stringify(w.save())))); await calm(); await press("cost-fold-file");
  assert.match(await page.locator(".fa-cost").innerText(), /Choose the file again/);
  assert.deepEqual(errors, []); await page.close();
})());

// ---- 4: running the plant
parts.push((async () => {
  const { page, at, press, type, cost, focus, wrong, calm, errors } = await open("evaporator-citric-acid"), pick = async (k, v) => { await at(k).selectOption(v); await calm(); }, op = async () => (await cost())?.operating;
  await press("cost-part-running"); assert.equal(await cost(), null, "to look at it changes nothing");
  assert.match(await at("cost-run-missing").innerText(), /things are missing/); assert.match(await at("cost-run-total").innerText(), /Choose the main product/);
  // each missing thing leads to its field
  for (const [need, field] of [["product", "cost-run-product"], ["FEED", "cost-p-s-FEED"], ["VAPOUR", "cost-role-VAPOUR"], ["steam", "cost-p-u-steam-0"], ["labour", "cost-p-labour-people"]]) { await press(`cost-need-${need}`); assert.equal(await focus(), field); }
  await pick("cost-run-product", "PRODUCT"); await pick("cost-run-part", "citric-acid"); await type("cost-p-product", "1.10");
  assert.deepEqual(await op(), { product: { stream: "PRODUCT", component: "citric-acid", price: { price: 1.1, per: "kg", currency: "USD" } } });
  assert.match(await at("cost-run-total").innerText(), /at least/); assert.match(await at("cost-part-running").innerText(), /at least .* per kg/);
  // the keyboard alone: price, Tab to the unit, a wrong value
  await at("cost-p-s-FEED").focus(); await page.keyboard.type("0,275"); await page.keyboard.press("Tab"); await calm(); assert.equal(await focus(), "cost-p-s-FEED-unit");
  assert.equal((await op()).streams.FEED.price, 0.275);
  await type("cost-p-s-FEED", "1.000.000"); assert.match((await wrong())[0], /thousands mark/); assert.equal((await op()).streams.FEED.price, 0.275);
  await type("cost-p-s-FEED", "-2"); assert.match((await wrong())[0], /0 or more/); assert.equal(await at("cost-p-s-FEED").inputValue(), "-2"); await shot(page, "running-wrong");
  await type("cost-p-s-FEED", "0.3"); assert.deepEqual(await wrong(), []);
  await press("cost-line-s-FEED"); await type("cost-p-s-FEED-low", "0.4"); assert.match((await wrong())[0], /low/); await type("cost-p-s-FEED-low", "0.25"); await type("cost-p-s-FEED-high", "0.4");
  assert.deepEqual((await op()).streams.FEED, { price: 0.3, per: "kg", currency: "USD", low: 0.25, high: 0.4 });
  // a role waits for its price; 0 is an answer
  await pick("cost-role-VAPOUR", "waste"); assert.equal((await op()).streams.VAPOUR, undefined); assert.equal(await at("cost-role-VAPOUR").inputValue(), "waste");
  await type("cost-p-s-VAPOUR", "0"); assert.deepEqual((await op()).streams.VAPOUR, { price: 0, per: "kg", currency: "USD", role: "waste" });
  await pick("cost-role-CONDENSATE", "by-product"); await pick("cost-p-s-CONDENSATE-unit", "EUR|t"); await type("cost-p-s-CONDENSATE", "0.5"); assert.equal((await op()).streams.CONDENSATE.role, "by-product");
  await type("cost-p-u-steam-0", "25");
  // the table of energy prices: only looked at, it changes nothing; this plant buys no electricity, so there is nothing to click
  { const before = JSON.stringify(await cost()); await press("cost-fold-run-energy"); assert.equal(await page.locator('[data-fk^="cost-take-"]').count(), 0); assert.match(await at("cost-energy-table").innerText(), /Germany/); assert.equal(JSON.stringify(await cost()), before); await press("cost-fold-run-energy"); }
  // people by an official statistic: named, with its source; hours are asked, never assumed
  await type("cost-p-labour-people", "8"); await pick("cost-p-labour-suggested", "wage-de-2025"); assert.equal((await op()).labour, undefined);
  assert.match(await at("cost-p-labour-source").innerText(), /Germany.*2025/); assert.match(await page.locator('[data-fk="cost-p-labour-source"] a').getAttribute("href"), /eurostat/);
  await type("cost-p-labour-hours_per_person", "1700"); assert.deepEqual((await op()).labour, { suggested: "wage-de-2025", people: 8, hours_per_person: 1700 });
  assert.equal(await at("cost-run-missing").count(), 0); assert.doesNotMatch(await at("cost-run-total").innerText(), /at least/); assert.match(await at("cost-run-total").innerText(), /Net present value/);
  // the answer is one table; the operating time in percent and in hours are the same number
  assert.match(await at("cost-run-parts").innerText(), /Raw materials[\s\S]*The plant itself[\s\S]*Total[\s\S]*Lowest[\s\S]*Highest/);
  assert.equal(await at("cost-a-hours_percent").inputValue(), "90"); await type("cost-a-hours_percent", "85"); assert.equal((await op()).hours_per_year, 7446); assert.equal(await at("cost-a-hours_per_year").inputValue(), "7446");
  await type("cost-a-hours_percent", "120"); assert.match((await wrong())[0], /up to 100/); assert.equal((await op()).hours_per_year, 7446); await type("cost-a-hours_per_year", "8000"); assert.equal(await at("cost-a-hours_percent").inputValue(), "91.32"); assert.deepEqual(await wrong(), []);
  await press("cost-a-hours_percent-back"); assert.equal((await op()).hours_per_year, undefined); assert.equal(await at("cost-a-hours_per_year").inputValue(), "7884");
  await press("cost-fold-run-about"); assert.match(await at("cost-run-about").innerText(), /Usually still missing[\s\S]*Without income tax/); await press("cost-fold-run-about");
  // the starting values: mine, and back with one press
  await press("cost-fold-run-values");
  await type("cost-a-interest", "13"); assert.equal((await op()).interest, 0.13); await press("cost-a-interest-back"); assert.equal((await op()).interest, undefined); assert.equal(await at("cost-a-interest").inputValue(), "10");
  await press("cost-fold-run-more"); await type("cost-set-levels", "125; 150"); assert.equal((await cost()).assumptions.steam_levels_K.length, 2); await type("cost-set-levels", ""); assert.equal((await cost()).assumptions, undefined);
  await type("cost-p-plant", "3000000"); assert.equal((await op()).plant_cost.price, 3e6); await press("cost-undo"); assert.equal((await op()).plant_cost, undefined);
  // the owner's costs, a part that is replaced, the low and high values, and what stands beside the process
  await press("cost-fold-run-owner"); await type("cost-a-owner", "25"); assert.equal((await op()).shares.owner, 0.25); await press("cost-a-owner-back"); assert.equal((await op()).shares, undefined); await type("cost-a-owner", "25");
  await press("cost-repl-add"); assert.equal(await at("cost-need-replaced-catalyst").count(), 1, "without a price it is missing, not zero"); await press("cost-need-replaced-catalyst");
  await type("cost-repl-0-price", "4000000"); await type("cost-repl-0-life_years", "3"); assert.deepEqual((await op()).replaced, [{ name: "catalyst", currency: "USD", price: 4000000, life_years: 3 }]);
  assert.match(await at("cost-run-table").innerText(), /catalyst, replaced/); assert.equal(await at("cost-run-matters").locator("tbody tr").count(), 5);
  await press("cost-fold-run-ranges"); assert.match(await page.locator(".fa-run-folds").innerText(), /life of catalyst/); await type("cost-range-interest-high", "20"); assert.deepEqual((await op()).ranges, { interest: [0.05, 0.2] }); assert.match(await page.locator(".fa-run-folds").innerText(), /interest, 5 to 20 %/);
  await type("cost-range-size-low", "5"); assert.ok((await page.locator(".fa-cost-wrong").allInnerTexts()).length, "a low value above zero is refused"); await press("cost-range-all"); assert.equal((await op()).ranges, undefined); assert.equal(await at("cost-range-size-low").inputValue(), "−50");
  await press("cost-part-machines"); await press("cost-fold-about"); await press("cost-fold-beside"); await pick("cost-beside-storage", "left out"); assert.deepEqual((await cost()).beside, { storage: "left out" }); assert.match(await at("cost-beside-says").innerText(), /storage \(left out by you\).*9 to 54 %/);
  await press("cost-beside-storage-back"); assert.equal((await cost()).beside, undefined); await pick("cost-beside-storage", "left out"); await press("cost-part-running");
  const kept = JSON.stringify(await cost());
  assert.equal(await page.evaluate(() => { w.load(JSON.parse(JSON.stringify(w.save()))); return JSON.stringify(w.state.cost); }), kept); await calm();
  await press("cost-part-running"); await shot(page, "running-complete");
  // with tax and building time: the choice, every kind of setting, a wrong one, and back; the simple answer stays as it was
  const simple = /([\d.]+) \$/.exec(await at("cost-run-total").innerText())[1], plain = JSON.stringify(await cost()); assert.equal(await at("cost-fold-run-tax").count(), 0, "no settings while the simple method is chosen");
  await press("cost-way-after tax"); assert.equal((await op()).method, "after tax"); assert.equal(await focus(), "cost-way-after tax"); assert.match(await at("cost-part-running").innerText(), /per kg after tax/);
  assert.match(await at("cost-run-parts").innerText(), /Tax and building time/); await press("cost-fold-run-about"); assert.match(await at("cost-run-about").innerText(), /21 % income tax, 3 years of building.*Still left out: land, a loan/); await press("cost-fold-run-about");
  await press("cost-fold-run-tax"); assert.match(await at("cost-run-steps").innerText(), new RegExp(`The simple method\\s+${simple.replace(".", "\\.")} \\$[\\s\\S]*The income tax`));
  await shot(page, "running-after-tax");
  await type("cost-t-tax", "30"); assert.equal((await op()).after_tax.tax, 0.3); await press("cost-t-tax-back"); assert.equal((await op()).after_tax, undefined);
  await type("cost-t-building", "50; 40"); assert.match((await wrong())[0], /add up to 1/); assert.equal(await at("cost-t-building").inputValue(), "50; 40"); await type("cost-t-building", "50; 50"); assert.deepEqual((await op()).after_tax.building, [0.5, 0.5]);
  await pick("cost-t-depreciation", "straight"); assert.equal((await op()).after_tax.depreciation, "straight line"); await type("cost-t-depreciation_years", "12"); await pick("cost-t-depreciation", "7"); assert.deepEqual((await op()).after_tax, { building: [0.5, 0.5], depreciation_years: 7 });
  await type("cost-t-loan", "60"); await type("cost-t-loan_years", "40"); assert.match((await wrong())[0], /longer than the plant/); await type("cost-t-loan_years", "8"); assert.equal((await op()).after_tax.loan_years, 8); await type("cost-p-land", "200000"); assert.equal((await op()).after_tax.land.price, 200000);
  assert.match(await at("cost-run-steps").innerText(), /The land[\s\S]*The loan/); await shot(page, "running-after-tax-all");
  await press("cost-way-simple"); assert.equal(await at("cost-fold-run-tax").count(), 0); assert.equal((await op()).after_tax.loan, 0.6, "kept for later"); await press("cost-way-after tax"); await press("cost-t-all"); assert.equal((await op()).after_tax, undefined); await press("cost-way-simple"); assert.equal(JSON.stringify(await cost()), plain);
  const files = []; for (const k of ["cost-run-xlsx", "cost-run-csv"]) { const [d] = await Promise.all([page.waitForEvent("download"), at(k).click()]); files.push(d.suggestedFilename(), readFileSync(await d.path(), "utf8")); }
  assert.match(files[1], /Cost lines/); assert.match(files[2], /running cost\.csv/); assert.match(files[3], /An estimate, not an offer/);
  // changed since it was solved: no number of either part
  await press("fs-auto"); await page.evaluate(() => { const f = JSON.parse(JSON.stringify(w.state.flowsheet)); f.blocks.find(b => b.type === "feed").spec.T_K += 1; w.update({ flowsheet: f }); });
  await at("cost-none").waitFor(); assert.doesNotMatch(await page.locator(".fa-cost").innerText(), /\d \$/);
  await press("cost-solve"); await at("cost-run-total").waitFor({ timeout: 30000 });
  // a setting that no longer fits takes only this part away, and one press helps
  await page.evaluate(() => { const c = JSON.parse(JSON.stringify(w.state.cost)); c.operating.streams.FEED.of = "methane"; w.update({ cost: c }); }); await calm();
  assert.match(await at("cost-run-trouble").innerText(), /FEED: it holds no/); await press("cost-part-machines"); await at("cost-total").waitFor(); await press("cost-part-running"); await press("cost-run-help"); await at("cost-run-total").waitFor();
  assert.equal((await op()).streams.FEED, undefined); assert.ok((await op()).streams.VAPOUR);
  assert.deepEqual(errors, []); await page.close();
})());
// the private prices: in this window only
parts.push((async () => {
  const { page, at, press, cost, calm, said, sent, errors } = await open("heater-flash"), secrets = ["0.7331", "27.913", "ZORBLAX"];
  await press("cost-part-running"); await press("cost-fold-run-file");
  const give = async text => { await at("cost-prices-input").setInputFiles({ name: "ZORBLAX.json", mimeType: "application/json", buffer: Buffer.from(text) }); await calm(); };
  await give("price;1"); assert.match((await page.locator(".fa-cost-wrong").allInnerTexts())[0], /not JSON/); assert.equal(await cost(), null);
  await give(JSON.stringify({ streams: { S1: { price: 0.7331, per: "kg", currency: "USD", note: "ZORBLAX" } }, utilities: { steam: { price: 27.913, per: "t", currency: "USD" } } }));
  assert.deepEqual(await cost(), { operating_price_file: { used: true } }); assert.equal(await at("cost-need-S1").count(), 0, "the price of the file counts"); assert.match(await at("cost-p-s-S1-private").innerText(), /0\.7331 \$\/kg from your price file/);
  await shot(page, "running-private"); await page.waitForTimeout(1200);
  const places = await page.evaluate(() => ({ project: JSON.stringify(w.save()), state: JSON.stringify(w.state), local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }), address: location.href }));
  assert.match(places.local, /operating_price_file/);
  for (const [where, text] of Object.entries({ ...places, console: said.join("\n"), requests: sent.join("\n") })) for (const s of secrets) assert.ok(!text.includes(s), `${s} of the private prices is in: ${where}`);
  await page.evaluate(() => w.load(JSON.parse(JSON.stringify(w.save())))); await calm(); await press("cost-part-running"); await press("cost-fold-run-file");
  assert.equal(await at("cost-prices-again").count(), 1); assert.equal(await at("cost-need-S1").count(), 1);
  assert.deepEqual(errors, []); await page.close();
})());

// two steam temperatures, a hot unit that could raise steam, and an expander: one price for all steam or one for each, and the two incomes
parts.push((async () => {
  const blocks = [["F", "feed", { flow_kmol_h: { methanol: 50, water: 50 }, T_K: 300, P_kPa: 1000 }], ["H1", "heater", { T_K: 350, P_kPa: 1000 }], ["H2", "heater", { T_K: 520, P_kPa: 1000 }], ["X1", "expander", { P_kPa: 300, efficiency: 0.75 }], ["C1", "heater", { T_K: 420, P_kPa: 300 }], ["D", "product"]].map(([id, type, spec]) => ({ id, type, ...(spec ? { spec } : {}) }));
  const project = { fugacity_project: 2, workbench: {}, flowsheet: { components: ["methanol", "water"], thermo: { model: "PR" }, blocks, streams: blocks.slice(1).map((b, i) => ({ id: `S${i + 1}`, from: `${blocks[i].id}.out`, to: `${b.id}.in` })) } };
  const { page, at, press, type, cost, calm, errors } = await open("steam-levels", { project }), op = async () => (await cost())?.operating;
  await press("cost-part-running"); assert.notEqual(await at("cost-run-product").inputValue(), "", "the only stream that leaves is the product");
  const rows = await page.locator('[data-line^="u-steam"]').count(); assert.equal(rows, 2);
  await type("cost-p-u-steam-0", "25"); assert.equal((await op()).utilities.steam.price, 25); assert.equal(await at("cost-need-steam").count(), 0);
  await page.locator('[data-line^="u-steam"] .fa-cost-open').first().click(); await press("cost-steam-each"); assert.equal((await op()).utilities.steam.length, 2);
  await type("cost-p-u-steam-1", "32"); assert.deepEqual((await op()).utilities.steam.map(x => x.price), [25, 32]);
  await type("cost-p-u-steam-0", ""); assert.match(await page.locator('[data-line^="u-steam"]').first().innerText(), /hotter steam/);
  await press("cost-undo"); await press("cost-steam-one"); assert.equal((await op()).utilities.steam.price, 25);
  await press("cost-fold-run-more"); await press("cost-set-raise"); await press("cost-set-sell"); assert.deepEqual([(await op()).raise_steam, (await op()).sell_power], [true, true]);
  await at("cost-p-u-electricity sold").fill("0.06"); await page.keyboard.press("Tab"); await calm();
  assert.equal(await page.locator('[data-line^="u-raised"]').count(), 1); assert.match(await page.locator('[data-line="u-electricity sold"]').innerText(), /income/);
  await shot(page, "running-steam-power"); assert.deepEqual(errors, []); await page.close();
})());

// ---- 4b: a price of a country by a click
parts.push((async () => {
  const { page, at, press, cost, focus, errors } = await open("tpa-recrystallization"), op = async () => (await cost())?.operating;
  await press("cost-part-running"); await press("cost-energy-electricity"); assert.equal(await focus(), "cost-fold-run-energy"); assert.equal(await cost(), null, "to look at prices changes nothing");
  await press("cost-energy-size-large"); await press("cost-take-electricity-de-2025-large"); assert.deepEqual((await op()).utilities.electricity, { suggested: "electricity-de-2025-large" });
  assert.match(await at("cost-p-u-electricity-source").innerText(), /Germany, 2025\. Source/); await press("cost-line-u-electricity"); assert.match(await at("cost-run-table").innerText(), /use of 70,000/); assert.equal(await at("cost-p-u-electricity").inputValue(), "144.35"); assert.equal(await at("cost-take-electricity-de-2025-large").getAttribute("aria-pressed"), "true");
  await shot(page, "energy-prices"); await press("cost-undo"); assert.equal((await op())?.utilities, undefined); assert.deepEqual(errors, []); await page.close();
})());

// ---- 4c: the country of the starting values; what was typed stays. All prices and the plant cost are invented
parts.push((async () => {
  const { page, at, press, type, cost, errors } = await open("heater-flash"), op = async () => (await cost())?.operating;
  await press("cost-part-running"); await press("cost-country-DE"); assert.deepEqual(await op(), { country: "DE" }); await press("cost-way-after tax");
  await press("cost-fold-run-tax"); assert.match(await at("cost-t-tax").inputValue(), /^30\.18/); assert.equal(await at("cost-t-losses").inputValue(), "60"); assert.equal(await at("cost-t-depreciation").inputValue(), "straight"); assert.equal(await at("cost-t-depreciation_years").inputValue(), "10");
  await press("cost-fold-run-about"); assert.match(await at("cost-run-about").innerText(), /price level of the United States[\s\S]*not tax advice/);
  await type("cost-t-tax", "28"); await press("cost-country-US"); assert.equal(await at("cost-t-tax").inputValue(), "28", "a typed value stays"); assert.equal(await at("cost-t-losses").inputValue(), "100"); assert.equal(await at("cost-t-depreciation").inputValue(), "5");
  await press("cost-country-DE"); await press("cost-t-tax-back"); await at("cost-t-depreciation").selectOption("falling"); assert.deepEqual((await op()).after_tax, { depreciation: "falling" }); await press("cost-t-depreciation-back"); assert.equal((await op()).after_tax, undefined);
  for (const s of await page.locator('[data-fk^="cost-p-s-"]:is(input)').all()) { await s.fill("0.4"); await page.keyboard.press("Tab"); }
  await shot(page, "germany"); assert.deepEqual(errors, []); await page.close();
})());

await Promise.all(parts);

// ---- 5: the widths, both themes
await Promise.all([["heater-flash", 375, "light"], ["evaporator-citric-acid", 375, "dark"], ["tpa-recrystallization", 768, "light"], ["evaporator-citric-acid", 1280, "light"], ["tpa-recrystallization", 1280, "dark"], ["heater-flash", 1680, "light"]].map(async ([ex, width, scheme]) => {
  const { page, press, errors } = await open(ex, { width, scheme });
  await page.locator(".fa-cost-open").first().click(); await press("cost-fold-settings"); await press("cost-add");
  const fits = async part => {
    const [need, has] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(need <= has, `${ex}, ${part}, at ${width} px scrolls sideways (${need} px)`);
    const cut = await page.evaluate(() => { const b = document.querySelector(".fa-cost").getBoundingClientRect(); return [...document.querySelectorAll(".fa-cost *")].filter(e => e.getClientRects().length && !e.closest(".fa-visually-hidden, thead, .fug-scroll") && e.getBoundingClientRect().right > b.right + 1).map(e => e.outerHTML.slice(0, 90)); });
    assert.deepEqual(cut, [], `${ex}, ${part}, at ${width} px: cut off`);
  };
  await fits("machines"); await shot(page, `${ex}-${width}-${scheme}`);
  await press("cost-part-running"); for (const f of ["more", "energy", "file", "values", "owner", "about"]) await press(`cost-fold-run-${f}`); await page.locator('.fa-run-row .fa-cost-open').first().click(); await fits("running"); await press("cost-way-after tax"); await press("cost-country-DE"); await press("cost-fold-run-tax"); await fits("running after tax, Germany");
  await shot(page, `${ex}-${width}-${scheme}-running`); assert.deepEqual(errors, []); await page.close();
}));
await browser.close();
console.log("The Cost tab: every check passed.");
