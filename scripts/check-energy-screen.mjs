// A browser check, run by hand (not part of `npm test`): the Energy tab of the built workbench, as a person uses it.
//  1. the first tables; the temperature difference with the keyboard, a wrong value, Undo; the settings start no new solution and are saved;
//  2. the boxes of the streams: one part of a column, every stream left out and back, a press right after typing, a reactor, an exchanger;
//  3. the charts: the value under the pointer, on a tap and with the arrow keys; the points in their fold;
//  4. the empty states: nothing solved yet, changed since it was solved, only heating, nothing with a path of temperatures, a saved name that is gone;
//  5. no sideways scroll and nothing cut off from 375 to 1680 px, light and dark, folds open; names for every control; text contrast.
// Needs `npm run build` and the preinstalled Playwright and Chromium.
//   node scripts/check-energy-screen.mjs [folder for screenshots]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2], dir = mkdtempSync(join(tmpdir(), "chepta-energy-"));
if (shots) mkdirSync(shots, { recursive: true });
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), bundle = read("dist/chepta.js").replace(/<\/script/gi, "<\\/script"), example = f => JSON.parse(read(`examples/${f}.chepta.json`));
const COLUMN = "heat-targets-benzene-toluene", browser = await chromium.launch();
let n = 0;

/** The workbench with a project (or an example by its name), its Energy tab open; `ready`: what to wait for. */
async function open(project, { width = 1280, height = 900, scheme = "light", ready = "energy-answer", touch = false, scale = 1 } = {}) {
  const file = join(dir, `${++n}.html`);
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="app"></div><script>${bundle}</script>
<script>window.w = CHEPTA.app("#app", { project: ${JSON.stringify(typeof project === "string" ? example(project) : project).replace(/</g, "\\u003c")} }); w.update({ view: "flowsheet" });</script></body></html>`);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, hasTouch: touch, deviceScaleFactor: scale }), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(pathToFileURL(file).href);
  const at = k => page.locator(`[data-fk="${k}"]`), calm = () => page.waitForTimeout(80), press = async k => { await at(k).click(); await calm(); };
  const heat = () => page.evaluate(() => w.state.flowsheet.heatIntegration ?? null), focus = () => page.evaluate(() => document.activeElement?.dataset?.fk ?? null), says = k => at(k).innerText();
  await press("tab-energy"); await at(ready).waitFor({ timeout: 20000 });
  const close = async () => { assert.deepEqual(errors, []); await page.close(); };
  return { page, at, press, heat, focus, says, calm, close };
}
/** A project with an exchanger between feed and product, a heater and a reactor at one temperature. */
function withReactor() {
  const p = example(COLUMN);
  p.flowsheet = { components: ["carbon-dioxide", "hydrogen", "methanol", "water"], thermo: { model: "PR" }, reactions: [{ id: "R", stoichiometry: { "carbon-dioxide": -1, hydrogen: -3, methanol: 1, water: 1 }, phase: "vapour" }],
    blocks: [{ id: "F1", type: "feed", x: 0, y: 0, spec: { flow_kmol_h: { "carbon-dioxide": 100, hydrogen: 300 }, T_K: 320, P_kPa: 5000 } }, { id: "X1", type: "hx", x: 150, y: 0, spec: { dTmin_K: 20 } }, { id: "E1", type: "heater", x: 300, y: 0, spec: { T_K: 500 } }, { id: "R1", type: "conversion-reactor", x: 450, y: 0, spec: { reactions: [{ reaction: "R", key: "carbon-dioxide", conversion: 0.2 }], T_K: 500 } }, { id: "P1", type: "product", x: 600, y: 0 }],
    streams: [{ id: "S1", from: "F1.out", to: "X1.cold" }, { id: "S2", from: "X1.cold", to: "E1.in", tear: true, guess: { flow_kmol_h: { "carbon-dioxide": 100, hydrogen: 300 }, T_K: 470, P_kPa: 5000 } }, { id: "S3", from: "E1.out", to: "R1.in" }, { id: "S4", from: "R1.out", to: "X1.hot" }, { id: "S5", from: "X1.hot", to: "P1.in" }] };
  return p;
}

const parts = [];   // each has a browser window of its own: they run at the same time
// ---- 1: the tables and the temperature difference
parts.push((async () => {
  const { page, at, press, heat, focus, says, calm, close } = await open(COLUMN);
  assert.match(await says("energy-headline"), /^Heat the plant could reuse: 545\u00a0kW\s+This is the limit from the temperatures, not a design\./);
  assert.match((await says("energy-answer")).replace(/\s+/g, " "), /Heating 3,144 2,599 545 17 Cooling 3,071 2,526 545 18/); assert.match((await says("energy-places")).replace(/\s+/g, " "), /E1 heater .* 400 of 588 E3 cooler .* 145 of 369 Together 545/);
  const seen = await page.locator(".fa-heat").innerText(); assert.doesNotMatch(seen, /pinch|would be enough|dTmin/i, "the words of the method stand in a fold only");
  const key = await page.evaluate(() => w.state.flowsheet.blocks.length), solves = () => page.evaluate(() => document.querySelectorAll('[data-fk="fs-solving"]').length);
  await at("energy-dt").fill("20"); await page.keyboard.press("Tab"); await calm(); assert.deepEqual(await heat(), { dTmin_K: 20 }); assert.equal(await solves(), 0); assert.doesNotMatch(await says("energy-headline"), /545/); assert.notEqual(await focus(), "energy-dt", "Tab goes on");
  await at("energy-dt").fill("abc"); await page.keyboard.press("Tab"); await calm(); assert.match(await page.locator(".fa-cost-wrong").innerText(), /"abc" is not a number/); assert.equal(await at("energy-dt").inputValue(), "abc"); assert.deepEqual(await heat(), { dTmin_K: 20 });
  await at("energy-dt").fill("-5"); await page.keyboard.press("Enter"); await calm(); assert.match(await page.locator(".fa-cost-wrong").innerText(), /0 or more/);
  await at("energy-dt").fill("2,5"); await page.keyboard.press("Enter"); await calm(); assert.deepEqual(await heat(), { dTmin_K: 2.5 }); assert.equal(await page.locator(".fa-cost-wrong").count(), 0); assert.equal(await focus(), "energy-dt");
  await press("fs-undo"); assert.deepEqual(await heat(), { dTmin_K: 20 }); await press("fs-undo"); assert.equal(await heat(), null); assert.match(await says("energy-headline"), /545/); await press("fs-redo"); assert.equal(await at("energy-dt").inputValue(), "20");
  // saved with the project, and read again; the usual value is not written
  const saved = await page.evaluate(() => { const p = JSON.parse(JSON.stringify(w.save())); w.load(p); return [p.fugacity_project, p.flowsheet.heatIntegration]; }); assert.deepEqual(saved, [15, { dTmin_K: 20 }]); await at("energy-answer").waitFor(); assert.equal(await at("energy-dt").inputValue(), "20");
  await at("energy-dt").fill(""); await page.keyboard.press("Enter"); await calm(); assert.equal(await heat(), null); assert.equal(await at("energy-dt").inputValue(), "10"); assert.ok(key);
  await close();
})());
// ---- 2: the streams
parts.push((async () => {
  const { page, at, press, heat, focus, says, calm, close } = await open(COLUMN);
  await press("energy-s-T1:condenser"); assert.deepEqual(await heat(), { exclude: ["T1:condenser"] }); assert.equal(await focus(), "energy-s-T1:condenser"); assert.match(await says("energy-out"), /Not counted: T1 condenser \(2,517 kW, left out by you\)/);
  await page.keyboard.press("Space"); await calm(); assert.equal(await heat(), null); assert.equal(await at("energy-out").count(), 0);
  // a press right after typing: both count
  await at("energy-dt").fill("15"); await press("energy-s-E2:hot"); await calm(); assert.deepEqual(await heat(), { dTmin_K: 15, exclude: ["E2"] });
  for (const s of ["E1:cold", "T1:condenser", "T1:reboiler", "E3:hot"]) await press(`energy-s-${s}`);
  assert.match(await says("energy-none"), /No stream is counted\.\s+Tick a stream below/); await press("energy-s-E3:hot"); assert.match(await says("energy-headline"), /No heat to reuse\s+The plant only needs cooling/);
  await press("energy-usual"); assert.equal(await heat(), null); assert.match(await says("energy-headline"), /545/);
  // a block that goes takes its settings with it
  await press("energy-s-E3:hot"); await page.evaluate(() => { const f = JSON.parse(JSON.stringify(w.state.flowsheet)); const s = f.streams.find(x => x.from === "E3.out"), before = f.streams.find(x => x.to === "E3.in"); before.to = s.to; f.streams = f.streams.filter(x => x !== s); f.blocks = f.blocks.filter(b => b.id !== "E3"); w.update({ flowsheet: f }); });
  await calm(); assert.equal(await heat(), null); await close();
})());
parts.push((async () => {
  const { at, press, heat, says, close } = await open(withReactor());
  assert.match(await says("energy-out"), /R1 \([\d,.]+ kW, a reactor\)/); assert.equal(await at("energy-s-R1:hot").isChecked(), false);
  await press("energy-s-R1:hot"); assert.deepEqual(await heat(), { include: ["R1"] }); assert.equal(await at("energy-out").count(), 0); assert.match(await says("energy-headline"), /could reuse/);
  await press("energy-s-X1:cold"); assert.deepEqual(await heat(), { include: ["R1"], exclude: ["X1"] }); assert.equal(await at("energy-s-X1:hot").isChecked(), false, "both sides of an exchanger go together"); await close();
})());
// ---- 3: the charts
parts.push((async () => {
  const { page, at, press, says, calm, close } = await open(COLUMN, { touch: true });
  const c = at("energy-chart-composite"), g = at("energy-chart-grand"); await c.scrollIntoViewIfNeeded(); let b = await c.boundingBox();
  await page.mouse.move(b.x + b.width * 0.56, b.y + b.height / 2); await calm(); assert.match(await says("energy-read-composite"), /^[\d,]+ kW: give heat at [\d.]+ °C, take heat at [\d.]+ °C$/);
  b = await g.boundingBox(); await page.touchscreen.tap(b.x + b.width * 0.5, b.y + b.height * 0.3); await calm(); assert.match(await says("energy-read-grand"), /^[\d.]+ °C: [\d,]+( to [\d,]+)? kW$/);
  await g.focus(); await page.keyboard.press("End"); const top = await says("energy-read-grand"); assert.match(top, /: 2,599 kW$/, "at the top the heating needed"); await page.keyboard.press("Home"); assert.match(await says("energy-read-grand"), /: 2,526 kW$/, "at the bottom the cooling"); await page.keyboard.press("ArrowUp"); assert.notEqual(await says("energy-read-grand"), top);
  const texts = await page.locator(".fa-heat-plot svg text").allTextContents(); for (const t of ["Heat, kW", "T, °C", "Heat flow, kW", "Shifted T, °C"]) assert.ok(texts.includes(t), t);
  await press("energy-fold-points"); assert.ok(await page.locator(".fa-heat-points tbody tr").count() > 100); await press("energy-fold-words"); assert.match(await page.locator(".fa-heat-words").innerText(), /Pinch[\s\S]*86\.2 °C for the streams that give heat, 76\.2 °C/);
  await close();
})());
// ---- 4: nothing to show
parts.push((async () => {
  const one = await open("heater-flash"); assert.match(await one.says("energy-headline"), /No heat to reuse\s+The plant only needs heating/); assert.equal(await one.at("energy-places").count(), 0);
  await one.press("fs-auto"); await one.page.evaluate(() => { const f = JSON.parse(JSON.stringify(w.state.flowsheet)); f.blocks.find(b => b.type === "feed").spec.T_K += 1; w.update({ flowsheet: f }); });
  await one.at("energy-solve").waitFor(); assert.match(await one.says("energy-none"), /has changed since it was solved/); assert.equal(await one.at("energy-answer").count(), 0); await one.press("energy-solve"); await one.at("energy-answer").waitFor(); await one.close();
  const none = await open("membrane-co2", { ready: "energy-streams" }); assert.match(await none.says("energy-none"), /no path of temperatures\. Draw a heater or a cooler/); assert.equal(await none.page.locator(".fa-heat input[type=checkbox]:disabled").count(), 1); await none.close();
  const bare = example("heater-flash"); bare.flowsheet = { components: ["ethanol", "water"], thermo: { model: "NRTL", vapour: "ideal" }, blocks: [], streams: [] }; const start = await open(bare, { ready: "energy-none" }); assert.match(await start.says("energy-none"), /flowsheet/); await start.close();
  const gone = example(COLUMN); gone.fugacity_project = 15; gone.flowsheet.heatIntegration = { exclude: ["E9"] }; const odd = await open(gone, { ready: "energy-error" }); assert.match(await odd.says("energy-error"), /name E9, which is not in the flowsheet/); await odd.press("energy-usual"); assert.match(await odd.says("energy-headline"), /545/); await odd.close();
})());
await Promise.all(parts);

// ---- 5: the widths, both themes
await Promise.all([[COLUMN, 375, "light"], [COLUMN, 375, "dark"], [COLUMN, 768, "light"], ["tpa-recrystallization", 1280, "light"], [COLUMN, 1280, "light"], [COLUMN, 1280, "dark"], [COLUMN, 1680, "light"]].map(async ([ex, width, scheme]) => {
  const { page, press, close } = await open(ex, { width, scheme, scale: shots ? 2 : 1 });
  if (shots) { await page.locator(".fa-heat").screenshot({ path: join(shots, `${ex}-${width}-${scheme}.png`) }); if (width >= 1280) await page.screenshot({ path: join(shots, `${ex}-${width}-${scheme}-page.png`) }); }
  await press("energy-s-" + (ex === COLUMN ? "E2:hot" : await page.locator(".fa-heat input[type=checkbox]").first().getAttribute("data-fk").then(k => k.slice(9))));
  for (const f of ["words", "points", "limits"]) await press(`energy-fold-${f}`);
  const [need, has] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(need <= has, `${ex} at ${width} px scrolls sideways (${need} px)`);
  const found = await page.evaluate(() => {
    const root = document.querySelector(".fa-heat"), b = root.getBoundingClientRect(), all = [...root.querySelectorAll("*")].filter(e => e.getClientRects().length);
    const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const ground = e => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (!/, 0\)$|transparent/.test(c)) return c; } return "rgb(255, 255, 255)"; };
    return { cut: all.filter(e => e.getBoundingClientRect().right > b.right + 1 && !e.closest("svg")).map(e => e.outerHTML.slice(0, 90)), scroll: [...root.querySelectorAll(".fug-scroll:not(.fa-tab-scroll)")].filter(e => e.scrollWidth > e.clientWidth + 1).length,
      small: [...root.querySelectorAll("svg text")].filter(t => parseFloat(getComputedStyle(t).fontSize) * Math.hypot(t.getScreenCTM().a, t.getScreenCTM().b) < 10.9).length,
      faint: all.filter(e => !e.closest("svg") && !e.disabled && [...e.childNodes].some(x => x.nodeType === 3 && x.data.trim())).filter(e => { const [p, q] = [lum(getComputedStyle(e).color), lum(ground(e))].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05) < 4.5; }).map(e => e.outerHTML.slice(0, 90)),
      nameless: [...root.querySelectorAll("input, button, a, [tabindex='0']")].filter(e => !(e.labels?.length || e.textContent.trim() || e.getAttribute("aria-label"))).map(e => e.outerHTML.slice(0, 90)) };
  });
  assert.deepEqual(found, { cut: [], scroll: 0, small: 0, faint: [], nameless: [] }, `${ex} at ${width} px, ${scheme}`); await close();
}));
await browser.close();
console.log("The Energy tab: every check passed.");
