// A browser check, run by hand (not part of `npm test`): the Cost tab of the built workbench, as a person uses it.
//  1. the states: a flowsheet that changed since it was solved shows no price; a machine without a price says what to give;
//  2. changes with the mouse and the keyboard: undo, reset, own price, leave out, added equipment, a wrong value;
//  3. the person's price file: its content is looked for in the project, the browser's storage, the console, every request
//     and both downloads;
//  4. no sideways scroll of the page at 375, 768 and 1280 px, light and dark.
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
async function open(example, { width = 1280, height = 900, scheme = "light" } = {}) {
  const file = join(dir, `${example}-${width}-${scheme}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${read(`examples/${example}.chepta.json`).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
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

// ---- 1 and 2: states and changes
{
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
}

// ---- 3: the price file
{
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
}

// ---- 4: the widths, both themes
await Promise.all([["heater-flash", 375, "light"], ["evaporator-citric-acid", 375, "dark"], ["tpa-recrystallization", 768, "light"], ["evaporator-citric-acid", 1280, "light"], ["tpa-recrystallization", 1280, "dark"], ["heater-flash", 1680, "light"]].map(async ([ex, width, scheme]) => {
  const { page, press, errors } = await open(ex, { width, scheme });
  await page.locator(".fa-cost-open").first().click(); await press("cost-fold-settings"); await press("cost-add");
  const [need, has] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(need <= has, `${ex} at ${width} px scrolls sideways (${need} px)`);
  const cut = await page.evaluate(() => { const b = document.querySelector(".fa-cost").getBoundingClientRect(); return [...document.querySelectorAll(".fa-cost *")].filter(e => e.getClientRects().length && !e.closest(".fa-visually-hidden, thead, .fug-scroll") && e.getBoundingClientRect().right > b.right + 1).map(e => e.outerHTML.slice(0, 90)); });
  assert.deepEqual(cut, [], `${ex} at ${width} px: cut off`);
  await shot(page, `${ex}-${width}-${scheme}`); assert.deepEqual(errors, []); await page.close();
}));
await browser.close();
console.log("The Cost tab: every check passed.");
