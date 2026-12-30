// A browser check, run by hand (not part of `npm test`): "Try heat exchangers" on the Energy tab of the built workbench, as a person uses it.
//  1. benzene and toluene with the mouse: two exchangers with the heat offered, 3,144 to 2,600 kW; one marked in all places; too much is refused; Undo; saved;
//  2. the same with the keyboard only; 3. with a finger at 375 px;
//  4. the benzene plant of docs/images/hda-plant with 8 streams: seconds are for the plant, an exchanger takes milliseconds; moving one along its stream;
//  5. a changed flowsheet: a deleted cooler, a stream left out, what stands after; a new block with the old name takes nothing over;
//  6. a loaded design with branches; the files; 7. 375 to 1680 px, light and dark: nothing cut off, names, contrast, size of the text.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-heat-network-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-net-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script");
const COLUMN = JSON.parse(read("examples/heat-targets-benzene-toluene.chepta.json")), HDA = JSON.parse(read("docs/images/hda-plant/hda-plant.chepta.json")), TWO = JSON.parse(read("examples/heat-network-benzene-toluene.json"));
const withDesign = (p, network, more = {}) => ({ ...p, fugacity_project: 15, flowsheet: { ...p.flowsheet, heatIntegration: { ...more, network } } });
const BRANCHES = { splits: [{ id: "S1", stream: "E1:cold", branches: [0.7, 0.3] }], exchangers: [{ id: "X1", hot: "T1:condenser", cold: "E1:cold", duty_kW: 200, cold_after: "S1.1" }, { id: "X2", hot: "E3:hot", cold: "E1:cold", duty_kW: 100, cold_after: "S1.2" }, { id: "C1", hot: "E3:hot", utility: "cold", hot_after: "X2" }] };
const PLANT = { exchangers: [{ id: "X1", hot: "COOL:hot", cold: "FURN:cold", duty_kW: 7515.785691, hot_after: "X4" }, { id: "X2", hot: "COOL:hot", cold: "HTR:cold", duty_kW: 4223.935171, hot_after: "X1" }, { id: "X3", hot: "COL:condenser", cold: "HTR18:cold", duty_kW: 230 }, { id: "X4", hot: "COOL:hot", cold: "COL:reboiler", duty_kW: 269 }] };
const browser = await chromium.launch();
let n = 0;

/** The workbench with a project, its Energy tab open. */
async function open(project, { width = 1280, height = 900, scheme = "light", touch = false, scale = 1, ready = "energy-hx-answer" } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(project).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, hasTouch: touch, deviceScaleFactor: scale }), errors = [];
  page.setDefaultTimeout(8000); page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`), calm = () => page.waitForTimeout(80), press = async k => { await at(k).click(); await calm(); }, tap = async k => { await at(k).tap(); await calm(); };
  const net = () => page.evaluate(() => w.state.flowsheet.heatIntegration?.network ?? null), says = async k => (await at(k).innerText()).replace(/\s+/g, " ").trim(), focus = () => page.evaluate(() => document.activeElement?.dataset?.fk ?? null);
  const choose = async (k, v) => { await at(k).selectOption(v); await calm(); }, line = async (name, how = "click") => { await page.locator(".fa-net-line", { hasText: name }).first()[how]({ position: { x: 40, y: 14 } }); await calm(); };
  await press("tab-energy"); await at(ready).waitFor({ timeout: 90000 });
  const close = async () => { assert.deepEqual(errors, []); await page.close(); };
  return { page, at, press, tap, net, says, focus, calm, choose, line, close };
}

const parts = [];
// ---- 1: with the mouse
parts.push((async () => {
  const { page, at, press, net, says, calm, choose, line, close } = await open(COLUMN);
  assert.match(await says("energy-hx-answer"), /Heating 3,144 3,144 2,599 0 Cooling 3,071 3,071 2,526 0/); assert.equal(await net(), null); assert.equal(await at("energy-hx-list").count(), 0);
  await line("T1 condenser"); await line("E1 heater"); assert.match(await says("energy-hx-most"), /^The largest that works here: 40\d\.\d kW\. Then the streams come as close as 10 K\./);
  // too much is refused with what would work, and nothing is placed
  await at("energy-hx-kw").fill("900"); await press("energy-hx-save"); assert.match(await says("energy-hx-wrong"), /only 588.* kW left at this place\. The largest that works here: 40\d\.\d kW\./); assert.equal(await net(), null); assert.equal(await at("energy-hx-kw").inputValue(), "900");
  await at("energy-hx-kw").fill("abc"); await press("energy-hx-save"); assert.match(await says("energy-hx-wrong"), /"abc" is not a number/);
  await at("energy-hx-kw").fill("400"); await press("energy-hx-save"); assert.deepEqual(await net(), { exchangers: [{ id: "X1", hot: "T1:condenser", cold: "E1:cold", duty_kW: 400 }] }); assert.match(await says("energy-hx-said"), /X1 is placed: 400\.0 kW, closest difference 10\.0 K/);
  await choose("energy-hx-hot", "E3:hot"); await choose("energy-hx-cold", "E1:cold"); assert.equal(await at("energy-hx-cold-after").inputValue(), "X1");
  await at("energy-hx-kw").fill("144"); await page.keyboard.press("Enter"); await calm(); assert.deepEqual((await net()).exchangers, TWO.exchangers); assert.match(await says("energy-hx-answer"), /Heating 3,144 2,600 2,599 544 Cooling 3,071 2,527 2,526 544/);
  assert.match(await says("energy-hx-list"), /X1 T1 condenser E1 heater 400\.0 86\.2 to 86\.1 25\.0 to 76\.2 10\.0 X2 E3 cooler E1 heater 144\.0 116\.1 to 86\.4 76\.2 to 93\.0 10\.2/);
  // one exchanger is marked in the drawing, the table and on both curves
  const marked = () => page.evaluate(() => [...document.querySelectorAll(".fa-net .is-on")].map(e => `${e.tagName.toLowerCase()} ${e.dataset.x}`).sort()); assert.deepEqual(await marked(), ["g X2", "g X2", "g X2", "tr X2"]);
  await page.locator('.fa-net-band[data-x="X1"] path').first().hover(); assert.deepEqual(await marked(), ["g X1", "g X1", "g X1", "tr X1"]); assert.match(await says("energy-hx-read"), /^X1: T1 condenser to E1 heater, 400\.0 kW, closest difference 10\.0 K$/);
  // a smaller difference is placed with a warning in words; what would break another one is refused by name
  await press("energy-hx-g-X2"); assert.match(await page.locator(".fa-net-form h4").innerText(), /Change X2/); await at("energy-hx-kw").fill("170"); await press("energy-hx-save"); assert.match(await says("energy-hx-list"), /less than the 10 K you chose/); assert.equal((await net()).exchangers[1].duty_kW, 170);
  await press("energy-hx-undo"); assert.equal((await net()).exchangers[1].duty_kW, 144); await press("fs-redo"); assert.equal((await net()).exchangers[1].duty_kW, 170); await press("fs-undo");
  // no new solution; saved and opened again
  assert.equal(await at("fs-solving").count(), 0); const saved = await page.evaluate(() => { const p = JSON.parse(JSON.stringify(w.save())); w.load(p); return [p.fugacity_project, p.flowsheet.heatIntegration]; }); assert.deepEqual(saved, [15, { network: TWO }]); await at("energy-hx-list").waitFor(); assert.match(await says("energy-hx-answer"), /2,600/);
  // the usual settings do not take the design away; the difference is said again for the design
  await at("energy-dt").fill("20"); await page.keyboard.press("Enter"); await calm(); assert.match(await says("energy-hx-list"), /less than the 20 K you chose/); await press("energy-usual"); assert.equal((await net()).exchangers.length, 2);
  await press("energy-hx-del-X1"); assert.deepEqual((await net()).exchangers, [{ id: "X2", hot: "E3:hot", cold: "E1:cold", duty_kW: 144 }]); await press("energy-hx-clear"); assert.equal(await net(), null); assert.match(await says("energy-hx-said"), /empty again/);
  await close();
})());
// ---- 2: with the keyboard only
parts.push((async () => {
  const { page, at, net, says, focus, calm, close } = await open(COLUMN), k = page.keyboard;
  await at("energy-hx-hot").focus(); await k.press("ArrowDown"); await calm(); assert.equal(await focus(), "energy-hx-hot"); await k.press("Tab"); await k.press("ArrowDown"); await calm(); await k.press("Tab"); assert.equal(await focus(), "energy-hx-kw"); await k.press("Tab"); assert.equal(await focus(), "energy-hx-save"); await k.press("Enter"); await calm();
  assert.equal((await net()).exchangers.length, 1); assert.equal(await focus(), "energy-hx-save"); assert.match(await says("energy-hx-said"), /X1 is placed/);
  await at("energy-hx-g-X1").focus(); await k.press("Enter"); await calm(); assert.equal(await focus(), "energy-hx-g-X1"); await at("energy-hx-kw").focus(); await k.press("Control+A"); await k.type("100"); await k.press("Enter"); await calm(); assert.equal((await net()).exchangers[0].duty_kW, 100);
  await at("energy-hx-row-X1").focus(); await k.press("Space"); await calm(); await at("energy-hx-out").focus(); await k.press("Enter"); await calm(); assert.equal(await net(), null); await close();
})());
// ---- 3: with a finger
parts.push((async () => {
  const { page, at, tap, net, says, choose, line, close } = await open(COLUMN, { width: 375, height: 800, touch: true });
  await line("E3 cooler", "tap"); await line("E1 heater", "tap"); assert.match(await says("energy-hx-most"), /The largest/); await tap("energy-hx-save"); assert.equal((await net()).exchangers.length, 1);
  await tap("energy-hx-g-X1"); await choose("energy-hx-hot", "T1:condenser"); await tap("energy-hx-save"); assert.equal(await at("energy-hx-wrong").count(), 0); assert.equal((await net()).exchangers[0].hot, "T1:condenser"); await tap("energy-hx-del-X1"); assert.equal(await net(), null);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await close();
})());
// ---- 4: a plant with 8 streams
parts.push((async () => {
  const { page, at, press, net, says, choose, close } = await open(HDA);
  const add = async (hot, cold) => { await choose("energy-hx-hot", hot); await choose("energy-hx-cold", cold); const t0 = Date.now(); await press("energy-hx-save"); return Date.now() - t0; };
  assert.ok(await add("COOL:hot", "FURN:cold") < 1500); await add("COOL:hot", "HTR:cold"); await add("COL:condenser", "HTR18:cold"); assert.equal((await net()).exchangers.length, 3); assert.match(await says("energy-hx-answer"), /Heating 14,376 2,407 2,137/);
  // moved along its stream: after X2 there is not enough heat, so the design stays; X2 before X1 would cross
  await press("energy-hx-row-X1"); await choose("energy-hx-hot-after", "X2"); assert.match(await says("energy-hx-most"), /The largest|Not possible/); await press("energy-hx-save"); assert.match(await says("energy-hx-wrong"), /cross|left/); assert.equal((await net()).exchangers[0].hot_after, undefined); await press("energy-hx-close");
  await choose("energy-hx-hot", "COOL:hot"); await choose("energy-hx-cold", "COL:reboiler"); assert.equal(await at("energy-hx-hot-after").inputValue(), "", "the first place, because no heat is hot enough after the others"); await press("energy-hx-save"); assert.match(await says("energy-hx-answer"), /Heating 14,376 2,137 2,137/); assert.equal((await net()).exchangers.find(x => x.id === "X1").hot_after, "X4");
  assert.equal(await page.locator(".fa-net-x").count(), 4); await close();
})());
// ---- 5: a changed flowsheet
parts.push((async () => {
  const { page, at, press, net, says, close } = await open(withDesign(COLUMN, TWO));
  await press("energy-s-T1:condenser"); assert.match(await says("energy-hx-lost"), /X1, X2 have no place any more and are not counted.*X1 The stream T1 condenser is not counted \(left out by you\).*X2 It stands after X1, which has no place any more/); assert.equal((await net()).exchangers.length, 2); await press("energy-s-T1:condenser"); assert.equal(await at("energy-hx-lost").count(), 0);
  await page.evaluate(() => { const f = JSON.parse(JSON.stringify(w.state.flowsheet)), s = f.streams.find(x => x.from === "E3.out"), before = f.streams.find(x => x.to === "E3.in"); before.to = s.to; f.streams = f.streams.filter(x => x !== s); f.blocks = f.blocks.filter(b => b.id !== "E3"); w.update({ flowsheet: f }); });
  await at("energy-hx-lost").waitFor({ timeout: 30000 }); assert.match(await says("energy-hx-lost"), /X2 has no place any more and is not counted.*X2 E3 was deleted from the flowsheet/); assert.equal((await net()).exchangers[1].hot, "E3 (deleted):hot");
  await press("energy-hx-again-X2"); assert.equal(await at("energy-hx-hot").inputValue(), ""); await at("energy-hx-hot").selectOption("E2:hot"); await page.waitForTimeout(100); await press("energy-hx-del-X2"); assert.equal(await at("energy-hx-lost").count(), 0); await close();
})());
// ---- 6: branches and files
parts.push((async () => {
  const { page, at, press, net, says, close } = await open(withDesign(COLUMN, BRANCHES));
  assert.match(await says("energy-hx-splits"), /divides a stream into branches/); assert.match(await page.locator(".fa-net-draw svg").evaluate(e => e.textContent), /70 %.*30 %/); await press("energy-hx-row-X1"); assert.equal(await at("energy-hx-hot").count(), 0); await at("energy-hx-kw").fill("150"); await press("energy-hx-save"); assert.deepEqual((await net()).splits, BRANCHES.splits); assert.equal((await net()).exchangers[0].duty_kW, 150); assert.equal((await net()).exchangers[0].cold_after, "S1.1");
  for (const [k, name] of [["energy-hx-report", /\.html$/], ["energy-hx-xlsx", /\.xlsx$/], ["energy-hx-csv", /\.csv$/], ["energy-hx-grid-svg", /drawing\.svg$/], ["energy-hx-grid-png", /drawing\.png$/], ["energy-hx-curves-svg", /curves\.svg$/]]) {
    const [d] = await Promise.all([page.waitForEvent("download"), at(k).click()]); assert.match(d.suggestedFilename(), name); const f = join(dir, d.suggestedFilename()); await d.saveAs(f); assert.ok(readFileSync(f).length > 200);
    if (k === "energy-hx-report") { const r = await browser.newPage({ viewport: { width: 1000, height: 800 } }); await r.goto(pathToFileURL(f).href); assert.equal(await r.locator("svg").count(), 2); assert.match(await r.locator("body").innerText(), /With this design[\s\S]*X1\tT1 condenser[\s\S]*A study/); await r.close(); }
    if (k === "energy-hx-csv") assert.match(readFileSync(f, "utf8"), /^\uFEFFName,Gives heat,Takes heat,Heat \(kW\)/);
  }
  await close();
})());
const all = async list => { const bad = (await Promise.allSettled(list)).filter(r => r.status === "rejected"); for (const b of bad) console.error(b.reason?.stack ?? b.reason); if (bad.length) { await browser.close(); process.exit(1); } };   // every part is told, not only the first that fails
await all(parts);

if (shots) {   // the page to print, of the example's design
  const { page, at, close } = await open(withDesign(COLUMN, TWO)), [d] = await Promise.all([page.waitForEvent("download"), at("energy-hx-report").click()]), f = join(dir, "report.html"); await d.saveAs(f);
  const r = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1.5 }); await r.goto(pathToFileURL(f).href); await r.screenshot({ path: join(shots, "report.png"), fullPage: true }); await r.close(); await close();
}
// ---- 7: the widths, both themes
await all([[COLUMN, TWO, "column"], [HDA, PLANT, "plant"]].flatMap(([p, net, what]) => [[375, "light"], [375, "dark"], [768, "light"], [1280, "light"], [1280, "dark"], [1680, "light"]].map(async ([width, scheme]) => {
  const { page, press, close } = await open(withDesign(p, net), { width, scheme, scale: shots ? 2 : 1 });
  await press("energy-hx-row-X1"); if (shots) await page.locator(".fa-net").screenshot({ path: join(shots, `${what}-${width}-${scheme}.png`) });
  if (what === "column") await press("energy-fold-hx-why"); await press("energy-fold-hx-open"); await press("energy-fold-hx-more");
  const [need, has] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(need <= has, `${what} at ${width} px scrolls sideways (${need} px)`);
  const found = await page.evaluate(() => {
    const root = document.querySelector(".fa-net"), b = root.getBoundingClientRect(), all = [...root.querySelectorAll("*")].filter(e => e.getClientRects().length);
    const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x = c.startsWith("color(") ? +x : x / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ground = e => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (!/, 0\)$|transparent|\/ 0/.test(c)) return c; } return "rgb(255, 255, 255)"; };
    // names on the drawing do not cover each other
    const texts = [...root.querySelectorAll(".fa-net-draw text")].map(t => [t.textContent, t.getBoundingClientRect()]), over = texts.flatMap(([w, p], i) => texts.slice(i + 1).filter(([, q]) => p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 2 && q.top < p.bottom - 2).map(([v]) => `${w} | ${v}`));
    const bands = [...root.querySelectorAll(".fa-net-band text")].map(t => [t.textContent, t.getBoundingClientRect()]), cover = bands.flatMap(([w, p], i) => bands.slice(i + 1).filter(([, q]) => p.left < q.right && q.left < p.right && p.top < q.bottom - 2 && q.top < p.bottom - 2).map(([v]) => `${w} | ${v}`));
    return { cut: all.filter(e => e.getBoundingClientRect().right > b.right + 1 && !e.closest("svg")).map(e => e.outerHTML.slice(0, 90)), scroll: [...root.querySelectorAll(".fug-scroll:not(.fa-tab-scroll)")].filter(e => e.scrollWidth > e.clientWidth + 1).length, over, cover,
      small: [...root.querySelectorAll("svg text")].filter(t => parseFloat(getComputedStyle(t).fontSize) * Math.hypot(t.getScreenCTM().a, t.getScreenCTM().b) < 10.9).length,
      faint: all.filter(e => !e.closest("svg") && !e.closest(".is-on") && !e.disabled && [...e.childNodes].some(x => x.nodeType === 3 && x.data.trim())).filter(e => { const [p, q] = [lum(getComputedStyle(e).color), lum(ground(e))].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05) < 4.5; }).map(e => e.outerHTML.slice(0, 90)),
      nameless: [...root.querySelectorAll("input, select, button, a, [tabindex='0']")].filter(e => !(e.labels?.length || e.textContent.trim() || e.getAttribute("aria-label"))).map(e => e.outerHTML.slice(0, 90)) };
  });
  assert.deepEqual(found, { cut: [], scroll: 0, over: [], cover: [], small: 0, faint: [], nameless: [] }, `${what} at ${width} px, ${scheme}`); await close();
})));
await browser.close();
console.log("Try heat exchangers: every check passed.");
