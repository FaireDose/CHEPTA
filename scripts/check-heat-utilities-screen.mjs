// A browser check, run by hand (not part of `npm test`): "Steam, cooling water and refrigeration" on the Energy tab of the built workbench, as a person uses it.
//  1. one utility only stays as it was; start, prices, pressure, temperatures, a wrong value, add, take out, back, Undo; the price of gas is the Cost page's;
//  2. the design below names the utility of each heater and cooler; Excel and the page to print hold the tables;
//  3. the benzene plant of the first page, with four exchangers; what no utility serves;
//  4. no sideways scroll, nothing cut off, contrast, names and text size from 375 to 1680 px, light and dark; with a finger.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-heat-utilities-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-site-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script");
const COLUMN = JSON.parse(read("examples/heat-targets-benzene-toluene.chepta.json")), HDA = JSON.parse(read("docs/images/hda-plant/hda-plant.chepta.json")), TWO = JSON.parse(read("examples/heat-network-benzene-toluene.json"));
const PLANT = { exchangers: [{ id: "X1", hot: "COOL:hot", cold: "FURN:cold", duty_kW: 7515.785691, hot_after: "X4" }, { id: "X2", hot: "COOL:hot", cold: "HTR:cold", duty_kW: 4223.935171, hot_after: "X1" }, { id: "X3", hot: "COL:condenser", cold: "HTR18:cold", duty_kW: 230 }, { id: "X4", hot: "COOL:hot", cold: "COL:reboiler", duty_kW: 269 }] };
const browser = await chromium.launch();
let n = 0;
async function open(project, { width = 1280, height = 900, scheme = "light", touch = false, scale = 1 } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(project).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, hasTouch: touch, deviceScaleFactor: scale }), errors = [];
  page.setDefaultTimeout(8000); page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`), calm = () => page.waitForTimeout(80), press = async k => { await at(k).click(); await calm(); }, tap = async k => { await at(k).tap(); await calm(); };
  const says = async k => (await at(k).innerText()).replace(/\s+/g, " ").trim(), list = () => page.evaluate(() => w.state.flowsheet.heatIntegration?.utilities ?? null), cost = () => page.evaluate(() => w.state.cost ?? null);
  const type = async (k, v) => { await at(k).fill(v); await page.keyboard.press("Tab"); await calm(); }, choose = async (k, v) => { await at(k).focus(); await at(k).selectOption(v); await calm(); }, focus = () => page.evaluate(() => document.activeElement?.dataset?.fk ?? null);
  await press("tab-energy"); await at("energy-site").waitFor({ timeout: 60000 });
  const close = async () => { assert.deepEqual(errors, []); await page.close(); };
  return { page, at, press, tap, says, list, cost, type, choose, focus, calm, close };
}
/** The list started, with prices: gas of the United States, 85 % for the fired heater, cooling water at an invented 0.05 $/m³. */
async function start(v) { await v.press("energy-site-start"); await v.choose("energy-site-fuel", "gas-us-2025"); await v.type("energy-site-price-Fired heater", "85"); await v.type("energy-site-price-Cooling water", "0.05"); }
const parts = [];

// ---- 1: the list
parts.push((async () => {
  const v = await open(COLUMN), { page, at, press, says, list, cost, type, choose, focus, close } = v;
  assert.equal(await at("energy-site-table").count(), 0); assert.equal(await page.locator(".fa-site-name").count(), 0); const before = await says("energy-answer"), solves = await page.evaluate(() => JSON.stringify(w.state.flowsheet.blocks));
  await press("energy-site-start"); assert.equal((await list()).length, 7); assert.match(await says("energy-site-line"), /The least amount of each utility/); assert.match(await says("energy-site-lacks"), /LP steam: the price of gas/); assert.equal(await says("energy-answer"), before, "the answer above does not change");
  await choose("energy-site-fuel", "gas-us-2025"); assert.deepEqual((await cost()).operating.utilities, { fuel: { suggested: "gas-us-2025" } }); assert.equal(await focus(), "energy-site-fuel"); await type("energy-site-price-Cooling water", "0,05");
  assert.match(await says("energy-site-line"), /584,000 \$ a year today and 482,000 \$ at the least/); assert.match(await says("energy-site-compare"), /LP steam 588 – 1,442 MP steam 2,556 2,599 1,157 Cooling water 3,071 2,526 2,526 Cost per year, \$ 584,000 482,000 482,000/);
  assert.deepEqual(await page.locator(".fa-site-name").allTextContents(), ["LP steam", "MP steam", "Cooling water"]);
  // values: a pressure, a temperature, a wrong one that is not taken, another unit
  await type("energy-site-p-LP steam", "3"); assert.equal((await list())[0].P_kPa, 300); await type("energy-site-p-LP steam", "abc"); assert.match(await page.locator(".fa-site .fa-cost-wrong").innerText(), /"abc" is not a number/); assert.equal(await at("energy-site-p-LP steam").inputValue(), "abc"); assert.equal((await list())[0].P_kPa, 300);
  await type("energy-site-p-LP steam", "9999"); assert.match(await page.locator(".fa-site .fa-cost-wrong").innerText(), /does not condense/); await type("energy-site-p-LP steam", "2.39"); assert.equal(await page.locator(".fa-site .fa-cost-wrong").count(), 0);
  await type("energy-site-T_out_K-Cooling water", "15"); assert.match(await page.locator(".fa-site .fa-cost-wrong").innerText(), /it cools/i); await type("energy-site-T_out_K-Cooling water", "28"); assert.equal((await list())[4].T_out_K, 301.15); await type("energy-site-T_out_K-Cooling water", "30");
  await choose("energy-site-way-LP steam", "USD|t"); assert.equal(await at("energy-site-price-LP steam").inputValue(), ""); await type("energy-site-price-LP steam", "8"); assert.deepEqual((await list())[0].price, { price: 8, per: "t", currency: "USD" }); await choose("energy-site-way-LP steam", "EUR|t"); assert.equal((await list())[0].price.currency, "EUR");
  // cheaper low pressure steam: now the levels save money beside one utility only
  const c = (await says("energy-site-compare")).match(/Cost per year, \$ ([\d,]+) ([\d,]+) ([\d,]+)/).slice(1).map(x => +x.replace(/,/g, "")); assert.ok(c[2] < c[1] && c[1] < c[0], c.join(" "));
  await choose("energy-site-add", "made"); assert.match(await says("energy-site-table"), /Own steam raised from surplus heat/); await type("energy-site-p-Own steam", "0.2"); assert.match(await says("energy-site-table"), /Own steam.*−[\d,]+/); await press("energy-site-del-Own steam"); assert.equal((await list()).length, 7);
  await choose("energy-site-fuel", "own"); await type("energy-site-fuel-own", "30"); assert.deepEqual((await cost()).operating.utilities.fuel, { price: 30, per: "MWh", currency: "USD" }); await choose("energy-site-fuel-unit", "EUR|MWh"); assert.equal((await cost()).operating.utilities.fuel.currency, "EUR");
  // the Cost page shows the same price, and a change there comes back
  await press("tab-cost"); await page.waitForTimeout(400); await page.evaluate(() => { const c = JSON.parse(JSON.stringify(w.state.cost)); c.operating.utilities.fuel = { suggested: "gas-de-2025" }; w.update({ cost: c }); }); await press("tab-energy"); assert.equal(await at("energy-site-fuel").inputValue(), "gas-de-2025");
  // take out what is needed: it is said what no utility serves
  for (const id of ["MP steam", "HP steam", "Fired heater"]) await press(`energy-site-del-${id}`); assert.match(await says("energy-site-open"), /cannot be served.*T1-reboiler: no utility of the list is hot enough/); assert.match(await says("energy-site-compare"), /No utility fits 2,556/);
  await press("fs-undo"); assert.equal(await at("energy-site-open").count(), 0); await press("energy-site-none"); assert.equal(await list(), null); assert.equal(await at("energy-site-table").count(), 0); assert.equal(await says("energy-answer"), before); assert.equal(await page.evaluate(() => JSON.stringify(w.state.flowsheet.blocks)), solves);
  await press("fs-undo"); const saved = await page.evaluate(() => { const p = JSON.parse(JSON.stringify(w.save())); w.load(p); return [p.fugacity_project, p.flowsheet.heatIntegration.utilities.length]; }); assert.equal(saved[0], 15); await at("energy-site-table").waitFor(); assert.equal((await list()).length, saved[1]);
  await close();
})());
// ---- 2: the design below, and the files
parts.push((async () => {
  const v = await open({ ...COLUMN, fugacity_project: 15, flowsheet: { ...COLUMN.flowsheet, heatIntegration: { network: TWO.network ?? TWO } } }, { scale: shots ? 2 : 1 }), { page, at, press, says, close } = v; await start(v);
  assert.match(await says("energy-site-compare"), /With your design .*Cost per year, \$ 584,000 482,000 482,000 483,000/); assert.match(await page.locator('[data-fk="energy-hx-grid"] svg').textContent(), /MP steam/); await press("energy-fold-hx-open"); assert.match(await says("energy-hx-open"), /T1 reboiler heating MP steam 2,556/);
  const file = async k => { const [d] = await Promise.all([page.waitForEvent("download"), at(k).click()]); return readFileSync(await d.path()); };
  const html = (await file("energy-hx-report")).toString("utf8"); assert.match(html, /<h2>Utilities<\/h2>[\s\S]*LP steam[\s\S]*<h2>Cost of the utilities<\/h2>[\s\S]*Cost per year/); assert.ok((await file("energy-hx-xlsx")).length > 5000);
  if (shots) await page.locator(".fa-heat").screenshot({ path: join(shots, "column.png") });
  await press("energy-site-none"); assert.doesNotMatch(await page.locator('[data-fk="energy-hx-grid"] svg').textContent(), /steam/); await close();
})());
// ---- 3: the benzene plant
parts.push((async () => {
  const v = await open({ ...HDA, fugacity_project: 15, flowsheet: { ...HDA.flowsheet, heatIntegration: { network: PLANT } } }, { width: 1500, scheme: "dark", scale: shots ? 2 : 1 }), { page, says, close } = v; await start(v);
  const s = await says("energy-site-compare"); assert.match(s, /LP steam 230 – 47 –|LP steam 230 – 47/); assert.match(s, /Fired heater 11,740 – –/); assert.match(await says("energy-site-line"), /2\.72 million \$ a year today and 435,000 \$ at the least/);
  if (shots) { await page.locator(".fa-site").screenshot({ path: join(shots, "plant.png") }); await page.locator(".fa-heat-charts").screenshot({ path: join(shots, "plant-curves.png") }); console.log(s); }
  await close();
})());
parts.push((async () => {
  const v = await open(COLUMN, { width: 375, touch: true, scale: shots ? 2 : 1 }); await v.tap("energy-site-start"); await v.choose("energy-site-fuel", "gas-de-2025"); await v.tap("energy-site-del-HP steam"); assert.equal((await v.list()).length, 6);
  if (shots) await v.at("energy-site").screenshot({ path: join(shots, "phone.png") }); await v.close();
})());
await Promise.all(parts);

// ---- 4: the widths, both themes
await Promise.all([[375, "light"], [375, "dark"], [768, "light"], [1280, "light"], [1280, "dark"], [1680, "light"]].map(async ([width, scheme]) => {
  const v = await open(COLUMN, { width, scheme }), { page, press, close } = v; await start(v); await press("energy-fold-site");
  const [need, has] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(need <= has, `${width} px scrolls sideways (${need} px)`);
  const found = await page.evaluate(() => {
    const root = document.querySelector(".fa-site"), b = root.getBoundingClientRect(), all = [...root.querySelectorAll("*")].filter(e => e.getClientRects().length);
    const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ground = e => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (!/, 0\)$|transparent/.test(c)) return c; } return "rgb(255, 255, 255)"; };
    return { cut: all.filter(e => e.getBoundingClientRect().right > b.right + 1).map(e => e.outerHTML.slice(0, 90)), scroll: [...root.querySelectorAll(".fug-scroll")].filter(e => e.scrollWidth > e.clientWidth + 1).length,
      small: [...document.querySelectorAll(".fa-heat-charts svg text, .fa-net svg text")].filter(t => parseFloat(getComputedStyle(t).fontSize) * Math.hypot(t.getScreenCTM().a, t.getScreenCTM().b) < 10.9).map(t => t.textContent),
      faint: all.filter(e => !e.disabled && [...e.childNodes].some(x => x.nodeType === 3 && x.data.trim())).filter(e => { const [p, q] = [lum(getComputedStyle(e).color), lum(ground(e))].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05) < 4.5; }).map(e => e.outerHTML.slice(0, 90)),
      nameless: [...root.querySelectorAll("input, button, select")].filter(e => !(e.labels?.length || e.textContent.trim() && e.tagName === "BUTTON" || e.getAttribute("aria-label"))).map(e => e.outerHTML.slice(0, 90)) };
  });
  assert.deepEqual(found, { cut: [], scroll: 0, small: [], faint: [], nameless: [] }, `${width} px, ${scheme}`); await close();
}));
await browser.close();
console.log("Utilities on the Energy tab: every check passed.");
